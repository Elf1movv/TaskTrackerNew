#!/usr/bin/env bash
# Executed over SSH on the production host, from the checked Actions commit.
set -euo pipefail

deploy() {
  local sha=$1 digest=$2
  [[ $sha =~ ^[0-9a-f]{40}$ && $digest =~ ^sha256:[0-9a-f]{64}$ ]]
  cd /var/www/tasktracker
  export PRODUCTION_IMAGE="ghcr.io/elf1movv/tasktracker@$digest"

  echo "Checking main and downloading $PRODUCTION_IMAGE"
  test "$(git branch --show-current)" = main
  git diff --quiet HEAD -- docker-compose.yml
  git fetch -q origin refs/heads/main
  test "$(git rev-parse FETCH_HEAD)" = "$sha"
  docker pull -q "$PRODUCTION_IMAGE"
  local expected
  expected=$(docker image inspect --format '{{.Id}}' "$PRODUCTION_IMAGE")
  test -n "$expected"

  # Reject a superseded run, including a retry of an old workflow.
  git fetch -q origin refs/heads/main
  test "$(git rev-parse FETCH_HEAD)" = "$sha"
  git merge --ff-only "$sha"
  test "$(git rev-parse HEAD)" = "$sha"
  docker compose config --images app | grep -Fx "$PRODUCTION_IMAGE"

  echo "Applying migrations for $sha"
  docker compose run --rm -T --no-deps app npx prisma migrate deploy
  docker compose up -d --no-deps app

  echo "Checking running image, API and public homepage"
  local id page attempt
  for attempt in {1..12}; do
    id=$(docker compose ps -q app)
    if [[ -n $id ]] && [[ $(docker inspect --format '{{.Image}}' "$id") == "$expected" ]] &&
       page=$(docker exec "$id" cat /app/dist/index.html) && [[ $page == *'id="root"'* ]] &&
       check_url http://127.0.0.1:3001/api/health '{"ok":true}' &&
       check_url https://mytracker.space/api/health '{"ok":true}' &&
       check_url https://mytracker.space/ "$page"; then
      # Keep manual Compose starts on the last verified local image.
      docker image tag "$expected" mytracker-production:deployed
      echo "Verified production $sha ($digest)"
      return 0
    fi
    sleep 3
  done
  echo "Production verification failed after startup. Check the running app and migrations." >&2
  return 1
}

check_url() {
  local result
  result=$(curl --silent --show-error --max-time 5 --write-out '%{http_code}' "$1") || return 1
  [[ $result == *200 ]] || return 1
  result=${result%200}
  [[ ${result%$'\n'} == "$2" ]]
}

deploy "$@" < /dev/null
