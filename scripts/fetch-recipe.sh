#!/usr/bin/env bash
# Fetch one recipe page with a plain GET and save it for parsing.
#
# Usage: scripts/fetch-recipe.sh <https-url>
#
# Some recipe sites return 403 to curl's default User-Agent, so this sends a
# browser-style one. It takes exactly one argument, only fetches https URLs,
# sends no request body, and always writes to the same file, so it can be
# allowed in .claude/settings.json without allowing curl in general.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <https-url>" >&2
  exit 2
fi

url="$1"
case "$url" in
  https://*) ;;
  *) echo "refusing: URL must start with https://" >&2; exit 2 ;;
esac
case "$url" in
  *[[:space:]]*) echo "refusing: URL contains whitespace" >&2; exit 2 ;;
esac

out_dir="${TMPDIR:-/tmp}/recipe-fetch"
out="$out_dir/page.html"
mkdir -p "$out_dir"

code=$(curl --silent --show-error --location \
  --proto '=https' --proto-redir '=https' --max-redirs 5 --max-time 20 \
  --user-agent "Mozilla/5.0" \
  --output "$out" --write-out '%{http_code}' \
  -- "$url")

echo "HTTP $code"
echo "saved to $out"
[ "$code" = "200" ]
