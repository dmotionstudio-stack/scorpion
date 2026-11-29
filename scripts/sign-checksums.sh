#!/usr/bin/env bash
# Signs files with Scorpion's release key (the same key that signs the update repository; its public half is website/scorpion.asc and
# os/rootfs/etc/apt/keyrings/scorpion.asc). For each file F it writes F.asc, a detached signature:
#   gpg --verify F.asc F
#   APT_SIGNING_KEY="$(cat private.asc)" bash scripts/sign-checksums.sh SHA256SUMS out/scorpion-os-0.1-amd64.iso.sha256
# Without the key it says so and signs nothing (a release is not stopped by it; nothing then claims to be signed).
set -euo pipefail
[ "$#" -gt 0 ] || { echo "usage: sign-checksums.sh FILE..." >&2; exit 2; }
if [ -z "${APT_SIGNING_KEY:-}" ]; then
  echo "::warning title=Not signed::APT_SIGNING_KEY is not set, so the checksums are published without a signature."
  exit 0
fi
GNUPGHOME="$(mktemp -d)"
export GNUPGHOME
trap 'rm -rf "$GNUPGHOME"' EXIT
printf '%s\n' "$APT_SIGNING_KEY" | gpg --batch --quiet --import
for f in "$@"; do
  [ -f "$f" ] || { echo "no file $f" >&2; exit 1; }
  gpg --batch --yes --armor --detach-sign -o "$f.asc" "$f"
  gpg --batch --verify "$f.asc" "$f" 2>&1 | head -2
done
