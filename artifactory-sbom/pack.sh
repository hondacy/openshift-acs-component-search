#!/usr/bin/env bash
#
# Package the entire artifactory-sbom folder into a zip archive.
#
# The archive preserves the folder hierarchy and places the Dockerfile at the
# archive root (Dockerfile, requirements.txt, src/..., alongside each other) so
# the zip can be used directly as a Docker build context.
#
# Usage:
#   ./pack.sh [output.zip]
#
# Default output: <parent-of-this-folder>/artifactory-sbom.zip
#
set -euo pipefail

# Directory this script lives in == the folder we package.
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Resolve the output path (default alongside the folder, not inside it, so the
# archive never tries to include itself). Make it absolute.
OUT="${1:-"$SRC_DIR/../artifactory-sbom.zip"}"
mkdir -p "$(dirname "$OUT")"
OUT="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"

command -v zip >/dev/null 2>&1 || {
  echo "error: 'zip' is not installed." >&2
  exit 1
}

# Start fresh.
rm -f "$OUT"

echo "Packing $SRC_DIR"
echo "    ->  $OUT"

# Zip from inside the folder so entries are relative to it (Dockerfile at root).
( cd "$SRC_DIR" && zip -r -q "$OUT" . \
    -x '*.zip' \
    -x '*/.git/*' \
    -x '*/__pycache__/*' \
    -x '*.pyc' )

# Sanity check: the Dockerfile must be at the archive root.
if ! unzip -l "$OUT" 2>/dev/null | grep -qE '[[:space:]]Dockerfile$'; then
  echo "error: Dockerfile is not at the archive root." >&2
  exit 1
fi

echo
echo "Created $(du -h "$OUT" | cut -f1) archive. Contents:"
unzip -l "$OUT"
