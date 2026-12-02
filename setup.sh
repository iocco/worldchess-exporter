#!/usr/bin/env bash
# Writes your WorldChess profile id into config.js.
#
# The extension refuses to export until this has been run: the configured id is
# the only profile it will touch, so a profile that belongs to somebody else
# cannot be exported by accident.
#
#   ./setup.sh 123456        the number in worldchess.com/profile/123456/games
#   ./setup.sh               asks for it
set -euo pipefail

id="${1:-}"
if [ -z "$id" ]; then
  printf 'WorldChess profile id (the number in worldchess.com/profile/<id>/games): '
  read -r id
fi

# A profile id is a plain number. Anything else is a typo (or a whole URL
# pasted in), and writing it would leave the extension silently unusable.
if ! printf '%s' "$id" | grep -Eq '^[0-9]+$'; then
  echo "setup.sh: '$id' is not a numeric profile id." >&2
  echo "Open your profile and copy the number from the address bar:" >&2
  echo "  https://worldchess.com/profile/123456/games  ->  123456" >&2
  exit 1
fi

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Next to this script when run from an unzipped release, or under src/ when run
# from a clone of the repository.
if [ -f "$here/config.js" ]; then
  target="$here/config.js"
elif [ -f "$here/src/config.js" ]; then
  target="$here/src/config.js"
else
  echo "setup.sh: config.js not found next to this script or in src/." >&2
  echo "Run it from the folder you unzipped, or from the root of the repository." >&2
  exit 1
fi

cat > "$target" <<EOF
// Written by setup.sh on $(date -u '+%Y-%m-%d'). Do not commit this value:
// the profile id belongs to this machine, not to the repository.
window.WC_PROFILE_ID = "$id";
EOF

echo "Profile $id written to $target"
echo
echo "Now load the extension in Chrome:"
echo "  1. chrome://extensions, Developer mode on"
echo "  2. Load unpacked -> pick this folder"
echo "If it was already loaded, press the reload button on its card so the new id is picked up."
