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
  preflight)
    arch=$(remote '-s' <<'CHECK'
set -eu
[[ $(id -un) == deploy && $(uname -s) == Linux ]]
cd /home/deploy
[[ $(pwd -P) == /home/deploy && -O . && -w . && -x . ]]
mode=$(stat -c %a .)
(( (8#$mode & 0022) == 0 ))
opts=$(findmnt -no OPTIONS -T .)
[[ -n $opts && ,$opts, != *,noexec,* ]]
[[ ! -e mytracker-age-v1.4.0 && ! -L mytracker-age-v1.4.0 ]]
[[ ! -x /usr/bin/age && ! -x /usr/local/bin/age ]]
uname -m
CHECK
)
    [[ $arch == x86_64 || $arch == aarch64 ]]
    printf 'arch=%s\n' "$arch" >> "$GITHUB_OUTPUT"
    ;;
  install)
    [[ $ARCH == x86_64 || $ARCH == aarch64 ]]
    [[ $DIGEST =~ ^[0-9a-f]{64}$ ]]
    binary="$RUNNER_TEMP/verified-age"
    [[ -f $binary && ! -L $binary ]]
    printf '%s  %s\n' "$DIGEST" "$binary" | sha256sum --check --status
    # Quote the fixed script as a single argument for the remote login shell.
    script=$(base64 -w0 scripts/install-control-age.sh)
    [[ $script =~ ^[a-zA-Z0-9+/]+=*$ ]]
    remote "-c \"\$(printf %s '$script' | base64 -d)\" install $DIGEST $ARCH" < "$binary" > /dev/null
    ;;
  verify)
    [[ $DIGEST =~ ^[0-9a-f]{64}$ ]]
    result=$(remote "-s -- $DIGEST" <<'VERIFY'
set -eu
[[ $(id -un) == deploy ]]
cd /home/deploy/mytracker-age-v1.4.0
[[ $(pwd -P) == /home/deploy/mytracker-age-v1.4.0 && -O . && $(stat -c %a .) == 700 ]]
[[ -f age && ! -L age && -O age && $(stat -c %a age) == 500 ]]
printf '%s  age\n' "$1" | sha256sum --check --status
version=$(./age --version)
[[ $version == v1.4.0 || $version == 1.4.0 ]]
echo verified
VERIFY
)
    [[ $result == verified ]]
    echo "::notice::Verified age 1.4.0 on VPS. SHA256 matched. Owner and modes 0700 and 0500 verified."
    ;;
  *) exit 2 ;;
esac
