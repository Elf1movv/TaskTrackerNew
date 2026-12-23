#!/usr/bin/env bash
# Called only by the approved one-time workflow on a clean runner.
set -euo pipefail
test "$HOST" = 185.65.202.121
test "$LOGIN" = deploy
test -n "$DEPLOY_KEY"
umask 077
dir=$(mktemp -d "$RUNNER_TEMP/production.XXXXXXXX")
trap 'rm -f "$dir/key" "$dir/known_hosts"; rmdir "$dir"' EXIT
printf '%s\n' "$DEPLOY_KEY" > "$dir/key"
unset DEPLOY_KEY
echo '185.65.202.121 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINbfW5BPZ8cmRm/Tl+TThvXCZFgBPc/+s6a8iLogMSEZ' > "$dir/known_hosts"
remote() {
  ssh -F /dev/null -i "$dir/key" -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 \
  -o "UserKnownHostsFile=$dir/known_hosts" -o GlobalKnownHostsFile=none \
  -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 \
  -T -o ClearAllForwardings=yes -o ForwardAgent=no -o UpdateHostKeys=no \
    "$LOGIN@$HOST" "env -i PATH=/usr/bin:/bin LC_ALL=C bash --noprofile --norc $1" 2>/dev/null
}
case "$1" in
  install)
    script=$(base64 -w0 scripts/control-zip/install-vps.sh)
    [[ $script =~ ^[a-zA-Z0-9+/]+=*$ ]]
    package="$RUNNER_TEMP/control.tar"
    digest=$(sha256sum "$package" | cut -d' ' -f1)
    [[ $digest =~ ^[0-9a-f]{64}$ ]]
    status=$(remote "-c \"\$(printf %s '$script' | base64 -d)\" install $digest" < "$package")
    [[ $status == installed ]]
    ;;
  schedule|first)
    status=$(remote "-s -- $1" <<'CHECK'
set -euo pipefail
test "$(id -un)" = deploy
cd /home/deploy/mytracker-control-zip-v1
[[ $(pwd -P) == /home/deploy/mytracker-control-zip-v1 && -O . && $(stat -c %a .) == 700 ]]
umask 077
export HOME=/home/deploy
if [[ $1 == schedule ]]; then
  test "$(date +%z)" = +0000
  systemctl is-active --quiet cron
  test -x /usr/bin/flock
  /usr/bin/node control-zip/enable.mjs </dev/null
else
  /usr/bin/flock -n delivery.lock /usr/bin/node control-zip/daily.mjs --first </dev/null
fi
CHECK
)
    case "$1:$status" in
      schedule:scheduled) echo "::notice::Schedule verified" ;;
      first:delivered) echo "::notice::ZIP delivered with summary" ;;
      first:partial) echo "::warning::ZIP delivered without summary" ;;
      first:already\ delivered) echo "::notice::ZIP previously delivered" ;;
      *) exit 1 ;;
    esac
    ;;
  *) exit 1 ;;
esac
