#!/usr/bin/env bash
set -euo pipefail
umask 077
export HOME=/home/deploy
test "$(id -un)" = deploy
cd "$HOME"
[[ $(pwd -P) == /home/deploy && -O . && -w . ]]
mode=$(stat -c %a .)
(( (8#$mode & 0022) == 0 ))
target=mytracker-image-retention-v1
[[ $1 =~ ^[0-9a-f]{64}$ && -d $target && ! -L $target && -O $target ]]
cd "$target"
[[ $(pwd -P) == /home/deploy/$target && $(stat -c %a .) == 700 ]]
[[ -f retention.cjs && ! -L retention.cjs && -O retention.cjs ]]
crontab -l | grep -Fq "/home/deploy/$target/retention.cjs"
exec 9>maintenance.lock
/usr/bin/flock -w 60 9
tmp=$(mktemp .update.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp"
printf '%s  %s\n' "$1" "$tmp" | sha256sum --check --status
chmod 500 "$tmp"
ln retention.cjs retention-v1.cjs
mv -T "$tmp" retention.cjs
/usr/bin/node retention.cjs
echo scheduled
sleep 8
echo "free=$(df -BM --output=avail . | tail -1 | tr -dc '0-9')"
