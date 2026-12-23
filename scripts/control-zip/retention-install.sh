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
test -x /usr/bin/flock
systemctl is-active --quiet cron
original=$(crontab -l)
[[ $original == *mytracker-control-zip-v1/control-zip/daily.mjs* && $original != *mytracker-image-retention* ]]
[[ $1 =~ ^[0-9a-f]{64}$ && ! -e $target && ! -L $target ]]
mkdir -m 700 "$target"
cd "$target"
cat > retention.cjs
printf '%s  retention.cjs\n' "$1" | sha256sum --check --status
chmod 500 retention.cjs
/usr/bin/flock -n maintenance.lock /usr/bin/node retention.cjs
line="17 * * * * /usr/bin/flock -n /home/deploy/$target/maintenance.lock /usr/bin/node /home/deploy/$target/retention.cjs > /home/deploy/$target/status.log 2>&1"
[[ $(crontab -l) == "$original" ]]
printf '%s\n%s\n' "$original" "$line" | crontab -
[[ $(crontab -l) == "$original"$'\n'"$line" ]]
echo scheduled
sleep 5
echo "free=$(df -BM --output=avail . | tail -1 | tr -dc '0-9')"
