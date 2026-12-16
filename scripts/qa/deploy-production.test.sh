#!/usr/bin/env bash
# Run from the repository root. No network, Docker daemon or database needed.
set -u
revision=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
digest=sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
html='<div id="root"></div>'
cd() { [[ $1 == /var/www/tasktracker ]]; }
sleep() { :; }
git() {
  case "$1" in
    branch) echo main ;;
    diff) return 0 ;;
    fetch) fetches=$((fetches + 1)) ;;
    rev-parse)
      if [[ $scenario == superseded && $fetches == 2 ]]; then echo old; else echo "$revision"; fi ;;
    merge) [[ $2 == --ff-only && $3 == "$revision" ]] ;;
    *) return 99 ;;
  esac
}
docker() {
  case "$*" in
    "pull -q ghcr.io/elf1movv/tasktracker@$digest") return 0 ;;
    "image inspect "* ) echo image-id ;;
    "compose config --images"*) echo "$PRODUCTION_IMAGE" ;;
    "compose run "*)
      echo MIGRATE
      [[ $scenario != migration-error ]] ;;
    "compose up "* ) echo START ;;
    "compose ps -q app") echo container ;;
    "inspect "*)
      if [[ $scenario == wrong-image ]]; then echo other; else echo image-id; fi ;;
    "exec container cat /app/dist/index.html") echo "$html" ;;
    "image tag image-id mytracker-production:deployed") echo TAG ;;
    *) return 99 ;;
  esac
}
curl() {
  local url
  for url do :; done
  case "$url" in
    http://127.0.0.1:3001/api/health) echo '{"ok":true}200' ;;
    https://mytracker.space/api/health)
      case $scenario in
        unavailable) return 7 ;;
        bad-status) echo '{"ok":true}503' ;;
        bad-body) echo '{"ok":false}200' ;;
        *) echo '{"ok":true}200' ;;
      esac ;;
    https://mytracker.space/)
      if [[ $scenario == old-page ]]; then echo 'old200'; else printf '%s\n200' "$html"; fi ;;
    *) return 99 ;;
  esac
}

for scenario in success superseded migration-error wrong-image unavailable bad-status bad-body old-page; do
  fetches=0
  output=$(source scripts/deploy-production.sh "$revision" "$digest" 2>&1)
  code=$?
  case $scenario in
    success) [[ $code == 0 && $output == *MIGRATE*START*TAG*Verified* ]] ;;
    superseded) [[ $code != 0 && $output != *MIGRATE* ]] ;;
    migration-error) [[ $code != 0 && $output == *MIGRATE* && $output != *START* ]] ;;
    *) [[ $code != 0 && $output == *START* && $output != *TAG* ]] ;;
  esac || { echo "Failed: $scenario ($code) $output" >&2; exit 1; }
  echo "Passed: $scenario"
done
