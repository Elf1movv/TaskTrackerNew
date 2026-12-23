#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$(id -un)" = deploy
cd /home/deploy
[[ $(pwd -P) == /home/deploy && -O . && -w . ]]
mode=$(stat -c %a .)
(( (8#$mode & 0022) == 0 ))
[[ $(/usr/bin/node --version) =~ ^v(2[2-9]|[3-9][0-9])\. ]]
cfg=.config/mytracker/telegram.json
[[ $(realpath -e "$cfg") == /home/deploy/$cfg && -f $cfg && -O $cfg ]]
[[ $(stat -c %a:%h "$cfg") == 600:1 && $(stat -c %a .config/mytracker) == 700 ]]
/usr/bin/node -e 'const c=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));if(c.enabled!==true||c.zipEnabled!==true||c.format!=="zip")process.exit(1)' "$cfg"
target=mytracker-control-monitor-v1
[[ $1 =~ ^[0-9a-f]{64}$ && ! -e $target && ! -L $target ]]
work=$(mktemp -d .control-install.XXXXXXXX)
trap 'rm -f -- "$work/package.tar"; rmdir "$work" 2>/dev/null || true' EXIT
cat > "$work/package.tar"
printf '%s  %s\n' "$1" "$work/package.tar" | sha256sum --check --status
mkdir -m 700 "$work/app"
tar --no-same-owner --no-same-permissions -xf "$work/package.tar" -C "$work/app"
(
  cd "$work/app"
  /usr/bin/node --check telegram-backup.mjs
  /usr/bin/node --input-type=module -e 'await import("./control-zip/monitor.mjs"); await import("./telegram-backup.mjs")'
)
mv -Tn "$work/app" "$target"
[[ ! -e $work/app && -O $target && ! -L $target ]]
test -x /usr/bin/flock
systemctl is-active --quiet cron
line="* * * * * /usr/bin/flock -n /home/deploy/$target/poll.lock /usr/bin/node /home/deploy/$target/control-zip/monitor.mjs >> /home/deploy/$target/monitor.log 2>&1"
original=$(crontab -l)
[[ $original == *mytracker-control-zip-v1/control-zip/daily.mjs* && $original != *mytracker-control-monitor* ]]
[[ $(crontab -l) == "$original" ]]
printf '%s\n%s\n' "$original" "$line" | crontab -
[[ $(crontab -l) == "$original"$'\n'"$line" ]]
echo installed
cd "$target"
for i in {1..30}; do
  if [[ -f state.json && ! -L state.json && -O state.json ]]; then
    if /usr/bin/node -e 'const s=JSON.parse(require("node:fs").readFileSync("state.json","utf8"));process.exit(s.started && s.polled && s.queue.length===0 ? 0 : 1)' ; then
      echo ready
      break
    fi
  fi
  sleep 4
done
