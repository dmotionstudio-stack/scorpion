#!/usr/bin/env bash
# Publishes the signed fingerprints of a version's Linux packages next to them in the website's bucket: <version>/SHA256SUMS-linux and
# its .asc, which /verify.html reads. A list of their own, because Linux is built apart from the Release workflow, which signs SHA256SUMS.
#   bash scripts/linux-checksums.sh VERSION FILE.deb FILE.AppImage     (files just built: run it BEFORE they are copied to the bucket)
#   bash scripts/linux-checksums.sh VERSION                            (packages already in the bucket; does nothing if they have a list)
# The same version can be built again, which replaces its packages. Earlier lines stay in the list, so a copy somebody already has is
# still recognised. Without the signing key nothing is published: the page says these lists are signed.
# Needs R2_BUCKET, R2_ENDPOINT, APT_SIGNING_KEY and the aws command's own keys.
set -euo pipefail
v="${1:?usage: linux-checksums.sh VERSION [DEB APPIMAGE]}"; shift
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "not a version: $v" >&2; exit 2; }
[ "$#" -eq 0 ] || [ "$#" -eq 2 ] || { echo "give both packages, or none" >&2; exit 2; }
if [ -z "${APT_SIGNING_KEY:-}" ]; then echo "::warning title=No Linux fingerprints::APT_SIGNING_KEY is not set, so none are published."; exit 0; fi

list=SHA256SUMS-linux
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
s3() { aws s3 cp "$1" "$2" --endpoint-url "$R2_ENDPOINT" --no-progress; }
put() { for try in 1 2 3; do s3 "$tmp/$1" "s3://$R2_BUCKET/$v/$1" && return 0; sleep $((try * ${RETRY_SECONDS:-10})); done; return 1; }
# 1 or 0: is it in the bucket. Always read into a variable, never tested in an "if": there, a bucket that cannot be read would look like
# "no list yet", and a new list would replace the one with the earlier lines. This way it stops the script.
has() { aws s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$v/$1" --endpoint-url "$R2_ENDPOINT" --query "length(Contents[?Key=='$v/$1'] || \`[]\`)" --output text; }
sum() { local h; h="$(sha256sum < "$1")"; printf '%s  %s\n' "${h%% *}" "$2" >> "$tmp/new"; }

found="$(has "$list")"
[[ "$found" = [01] ]] || { echo "unexpected answer from the bucket: $found" >&2; exit 1; }

if [ "$#" -eq 2 ]; then
  sum "$1" "scorpion_${v}_amd64.deb"
  sum "$2" "Scorpion-$v.AppImage"
else
  if [ "$found" = 1 ]; then echo "Version $v has its Linux fingerprints."; exit 0; fi
  for n in "scorpion_${v}_amd64.deb" "Scorpion-$v.AppImage"; do
    there="$(has "$n")"
    [ "$there" = 1 ] || { echo "::warning title=No Linux fingerprints::$n is not in the bucket, so version $v gets no list."; exit 0; }
    s3 "s3://$R2_BUCKET/$v/$n" "$tmp/package"
    sum "$tmp/package" "$n"
  done
fi
if [ "$found" = 1 ]; then s3 "s3://$R2_BUCKET/$v/$list" "$tmp/old"; else : > "$tmp/old"; fi
awk 'NF && !seen[$0]++' "$tmp/new" "$tmp/old" > "$tmp/$list" # newest first
bash "$(dirname "$0")/sign-checksums.sh" "$tmp/$list"
[ -s "$tmp/$list.asc" ] || { echo "the list was not signed" >&2; exit 1; }
put "$list"
put "$list.asc"
cat "$tmp/$list"
