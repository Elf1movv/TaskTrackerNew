#!/usr/bin/env bash
# One-command staging deploy (owner rule 2026-11-08: fewer manual steps).
# Run from the repo root in Git Bash / any POSIX shell with SSH access as
# deploy@185.65.202.121. Deploys the given commit of the pushed branch:
#   scripts/staging-deploy.sh            # current HEAD (must be pushed)
#   scripts/staging-deploy.sh <sha>
# Steps: wait for the GitHub-built image → pg_dump backup → checkout →
# STAGING_IMAGE → schema/migrations → restart app → health, log errors,
# record counts, and the production bundle (must not change) → after a
# healthy deploy, delete old staging images (disk filled up, 2026-11-09).
# Never touches production.
set -euo pipefail
SHA=$(git rev-parse "${1:-HEAD}")
SHORT=${SHA:0:7}
HOST=deploy@185.65.202.121
IMAGE=ghcr.io/elf1movv/tasktracker:staging-$SHA
# Fail fast instead of hanging silently on a bad network (2026-11-08 outage:
# the script sat for 20 min with no output). ~20 s to connect; a connection
# that goes dead mid-way is dropped after ~60 s (4 × 15 s keepalives).
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4)

if [[ -n "${STAGING_SSH_DIR:-}" ]]; then
  SSH+=(-F /dev/null -i "$STAGING_SSH_DIR/key" -o IdentitiesOnly=yes -o ForwardAgent=no
        -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519
        -o GlobalKnownHostsFile=none -o "UserKnownHostsFile=$STAGING_SSH_DIR/known_hosts")
elif [[ -n "${GITHUB_ACTIONS:-}" ]]; then
  exit 1
fi

echo "Waiting for $IMAGE (GitHub build takes ~5 min)…"
for _ in $(seq 1 40); do
  "${SSH[@]}" "$HOST" "docker pull -q $IMAGE" >/dev/null 2>&1 && break
  sleep 30
done
"${SSH[@]}" "$HOST" "docker image inspect $IMAGE" >/dev/null 2>&1 || {
  echo "Image not found after 20 min — check the GitHub Actions run, or SSH access ($HOST)." >&2
  exit 1
}

if [[ -n "${STAGING_SSH_DIR:-}" && -f "$STAGING_SSH_DIR/google.env" ]]; then
  # Only send data on stdin. Never interpolate OAuth secrets into shell code.
  installer=$(cat scripts/install-staging-google.py)
  [[ "$installer" != *"'"* ]]
  "${SSH[@]}" "$HOST" "cd /var/www/tasktracker-staging && python3 -c '$installer'" < "$STAGING_SSH_DIR/google.env"
fi

"${SSH[@]}" "$HOST" bash -s -- "$SHA" "$SHORT" "$IMAGE" <<'REMOTE'
set -euo pipefail
SHA=$1 SHORT=$2 IMAGE=$3
umask 077
cd /var/www/tasktracker-staging
C="docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml"
COUNT='select (select count(*) from "user")||'"'"'/'"'"'||(select count(*) from "Note")||'"'"'/'"'"'||(select count(*) from "Task")||'"'"'/'"'"'||(select count(*) from "Goal")||'"'"'/'"'"'||(select count(*) from "CalendarPlan")||'"'"'/'"'"'||(select count(*) from "Reminder")'
count() { $C exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -At" <<<"$COUNT"; }
BEFORE=$(count)
mkdir -p backups
PART=$(mktemp "backups/$(date -u +%Y%m%d-%H%M%S)-$SHORT-XXXXXXXX.dump.partial")
$C exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' < /dev/null > "$PART"
# Read the data blocks too. Listing the archive can succeed on a truncated file.
$C exec -T db pg_restore --format=custom --file=- < "$PART" > /dev/null
DUMP=${PART%.partial}
mv -nT -- "$PART" "$DUMP"
test ! -e "$PART"
echo "Staging backup read successfully: $DUMP"
git fetch -q origin refs/heads/develop < /dev/null 2>/dev/null
test "$(git rev-parse FETCH_HEAD)" = "$SHA"
git checkout -q --detach "$SHA"
grep -q "^STAGING_IMAGE=" .env.staging
sed -i "s|^STAGING_IMAGE=.*|STAGING_IMAGE=$IMAGE|" .env.staging
$C run --rm -T app node scripts/deploy-staging-schema.mjs < /dev/null >/dev/null 2>&1
$C up -d app < /dev/null >/dev/null 2>&1
sleep 8
curl --max-time 10 -fsS http://127.0.0.1:3002/api/health >/dev/null
echo "commit:   $(git log --oneline -1)"
AFTER=$(count)
if [[ "$AFTER" != "$BEFORE" ]]; then echo "Record counts changed"; fi
HEALTH=$(curl -s -o /dev/null -w '%{http_code}' https://test.mytracker.space/api/health)
echo "health:   $HEALTH"
test "$HEALTH" = 200
test "$(docker inspect --format '{{.Config.Image}}' "$($C ps -q app)")" = "$IMAGE"
echo "log errors (1m): $($C logs --since 1m app < /dev/null 2>&1 | grep -ci error || true)"
# The main script tag only — since 2026-11-18 index.html also lists every
# asset in <meta name="app-assets">, which would match too.
echo "prod bundle: $(curl -s https://mytracker.space/ | grep -o 'src="/assets/index-[^"]*\.js' | head -1 | cut -c7-)"
# Each deploy pulls a new ~830 MB staging image; 14 of them filled the disk
# to 85 % (2026-11-09). Keep the one now running plus the newest other one
# (fast rollback; "newest", not "the one before this run" — a redeploy of
# the same sha would otherwise drop the real previous). Older images stay
# in ghcr.io and are pulled again on demand. Only after a healthy deploy.
if [ "$HEALTH" = 200 ]; then
  REMOVED=0 KEPT=""
  # `docker images` lists newest first.
  for img in $(docker images --format '{{.Repository}}:{{.Tag}}' "${IMAGE%:*}" | grep ':staging-'); do
    [ "$img" = "$IMAGE" ] && continue
    if [ -z "$KEPT" ]; then KEPT=$img; continue; fi
    docker rmi "$img" >/dev/null 2>&1 && REMOVED=$((REMOVED + 1)) || true
  done
  echo "old images: removed $REMOVED, kept previous ${KEPT:${#KEPT}-40:7}; disk $(df -h / | awk 'NR==2{print $5}')"
fi
REMOTE
