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

# Python interpreter, if any (used as a fallback for zipping and listing).
py="$(command -v python3 || command -v python || true)"

# Start fresh.
rm -f "$OUT"

echo "Packing $SRC_DIR"
echo "    ->  $OUT"

# Excluded glob patterns (relative to the folder root).
EXCLUDES=( '*.zip' '*/.git/*' '.git/*' '*/__pycache__/*' '*.pyc' )

if command -v zip >/dev/null 2>&1; then
  # Zip from inside the folder so entries are relative to it (Dockerfile at root).
  zip_excludes=()
  for pat in "${EXCLUDES[@]}"; do zip_excludes+=( -x "$pat" ); done
  ( cd "$SRC_DIR" && zip -r -q "$OUT" . "${zip_excludes[@]}" )
elif [ -n "$py" ]; then
  # Fallback when the 'zip' binary is unavailable (common on Windows).
  echo "note: 'zip' not found, using Python's zipfile." >&2
  SRC_DIR="$SRC_DIR" OUT="$OUT" "$py" - <<'PY'
import fnmatch, os, zipfile
src = os.environ["SRC_DIR"]
out = os.environ["OUT"]
excludes = ["*.zip", "*/.git/*", ".git/*", "*/__pycache__/*", "*.pyc"]

def excluded(rel):
    return any(fnmatch.fnmatch(rel, pat) for pat in excludes)

with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src):
        for name in files:
            full = os.path.join(root, name)
            if os.path.abspath(full) == os.path.abspath(out):
                continue
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            if excluded(rel):
                continue
            z.write(full, rel)
PY
else
  echo "error: neither 'zip' nor 'python' is available to build the archive." >&2
  exit 1
fi

# List archive contents (unzip if available, else Python).
list_archive() {
  if command -v unzip >/dev/null 2>&1; then
    unzip -l "$1"
  else
    "$py" -c "import sys,zipfile;[print(n) for n in zipfile.ZipFile(sys.argv[1]).namelist()]" "$1"
  fi
}

# Capture once (avoids a 'grep -q' SIGPIPE tripping 'set -o pipefail').
archive_list="$(list_archive "$OUT")"

# Sanity check: the Dockerfile must be at the archive root (no path prefix).
if ! grep -qE '(^|[[:space:]])Dockerfile$' <<<"$archive_list"; then
  echo "error: Dockerfile is not at the archive root." >&2
  exit 1
fi

echo
echo "Created $(du -h "$OUT" | cut -f1) archive. Contents:"
printf '%s\n' "$archive_list"

# Keep the window open when the script is double-clicked / run interactively
# (the bash equivalent of the Windows 'pause' command). Skipped when stdin is
# not a terminal, so it never hangs in CI or when piped.
if [ -t 0 ]; then
  echo
  read -n 1 -s -r -p "Press any key to close..." || true
  echo
fi