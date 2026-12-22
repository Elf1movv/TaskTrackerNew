#!/usr/bin/env bash
# Disposable Linux runner only. No SSH or installation here.
set -euo pipefail
umask 077
case "${1:-}" in
  x86_64) arch=amd64 ;;
  aarch64) arch=arm64 ;;
  *) echo 'Unsupported or unknown target architecture' >&2; exit 1 ;;
esac
: "${RUNNER_TEMP:?Use a disposable runner}"
work=$(mktemp -d "$RUNNER_TEMP/control-age.XXXXXXXX")
cd "$work"
# Publisher keys from FiloSottile/age v1.4.0 SIGSUM.md
cat > publisher.pub <<'KEYS'
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIM1WpnEswJLPzvXJDiswowy48U+G+G1kmgwUE2eaRHZG
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAz2WM5CyPLqiNjk7CLl4roDXwKhQ0QExXLebukZEZFS
KEYS
url="https://dl.filippo.io/age/v1.4.0?for=linux/$arch"
fetch() {
  curl --proto '=https' --proto-redir '=https' -fsSL --max-time 90 --retry 2 -o "$2" "$1"
}
fetch "$url" release.tar.gz
fetch "$url&proof" release.proof
GOBIN="$work" GOSUMDB=sum.golang.org GONOSUMDB=none go install sigsum.org/sigsum-go/cmd/sigsum-verify@v0.13.1
./sigsum-verify -k publisher.pub -P sigsum-generic-2025-1 release.proof < release.tar.gz
tar -xOzf release.tar.gz age/age > age
test -s age
chmod 500 age
sha256sum age
printf 'Verified binary: %s/age\n' "$work"