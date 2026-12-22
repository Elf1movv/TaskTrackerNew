#!/usr/bin/env bash
# Run only after approval as deploy. Binary via stdin, verified SHA256 and uname -m as arguments.
set -euo pipefail
export PATH=/usr/bin:/bin
umask 077
[[ $(id -un) == deploy && $(uname -s) == Linux ]]
[[ ${1:-} =~ ^[0-9a-f]{64}$ && ${2:-} =~ ^(x86_64|aarch64)$ && $(uname -m) == "$2" ]]
cd /home/deploy
[[ $(pwd -P) == /home/deploy && -O . && -w . ]]
mode=$(stat -c %a .)
(( (8#$mode & 0022) == 0 ))
dir=mytracker-age-v1.4.0
mkdir -m 700 -- "$dir"
cd "$dir"
cleanup() {
  rm -f -- age.part
  if [[ ! -e age ]]; then
    cd /home/deploy
    rmdir -- "$dir"
  fi
}
trap cleanup EXIT
cat > age.part
printf '%s  age.part\n' "$1" | sha256sum --check --status
chmod 500 age.part
version=$(./age.part --version)
[[ $version == v1.4.0 || $version == 1.4.0 ]]
mv -T -- age.part age
printf 'age v1.4.0 verified; sender unchanged\n'