#!/usr/bin/env bash
# Fetches everything the 3D rooms are made from (about 600 MB) into ../building-work, next to the repository.
# Set BUILDING_WORK to use another folder.
set -euo pipefail
cd "$(dirname "$0")"
export BUILDING_WORK="${BUILDING_WORK:-$(cd ../../.. && pwd)/building-work}"
work="$BUILDING_WORK"
mkdir -p "$work/room2" "$work/badge"
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install -q -r requirements.txt
[ -d "$work/men" ] || git clone -q --depth 1 https://github.com/google-deepmind/mujoco_menagerie "$work/men"
"$work/venv/bin/python" download.py
cp badge/*.png "$work/badge/"
"$work/venv/bin/python" fonts.py
"$work/venv/bin/python" motions.py
"$work/venv/bin/python" robots.py
