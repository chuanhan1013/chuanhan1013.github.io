#!/usr/bin/env bash
# Fetches everything the 3D rooms are made from into tools/building/work (about 600 MB, not in git).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p work/room2 work/badge
python3 -m venv work/venv
work/venv/bin/pip install -q -r requirements.txt
[ -d work/men ] || git clone -q --depth 1 https://github.com/google-deepmind/mujoco_menagerie work/men
work/venv/bin/python download.py
cp ../../public/assets/icons/ntu-owls.png work/badge/uba.png
work/venv/bin/python fonts.py
work/venv/bin/python motions.py
work/venv/bin/python robots.py
