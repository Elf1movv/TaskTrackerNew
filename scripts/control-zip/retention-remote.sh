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
    script=$(base64 -w0 scripts/control-zip/retention-install.sh)
    [[ $script =~ ^[a-zA-Z0-9+/]+=*$ ]]
    package="scripts/control-zip/retention.cjs"
    digest=$(sha256sum "$package" | cut -d' ' -f1)
    [[ $digest =~ ^[0-9a-f]{64}$ ]]
    status=$(remote "-c \"\$(printf %s '$script' | base64 -d)\" install $digest" < "$package")
    result=$(printf '%s' "$status" | tr '\n' ' ')
    [[ $result =~ ^before=[0-9]+\ candidates=[0-9]+\ removed=[0-9]+\ kept=[0-9]+\ aliases=[0-9]+\ after=[0-9]+\ scheduled\ free=[0-9]+$ ]]
    echo "::notice::Retention $result"
    ;;
  *) exit 1 ;;
esac
