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
/usr/bin/node -e 'const c=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));if(c.enabled!==false||c.zipEnabled!==false||c.format!=="zip")process.exit(1)' "$cfg"
target=mytracker-control-zip-v1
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
  /usr/bin/node --input-type=module -e 'await import("./control-zip/index.mjs"); await import("./telegram-backup.mjs")'
)
mv -Tn "$work/app" "$target"
[[ ! -e $work/app && -O $target && ! -L $target ]]
echo installed
