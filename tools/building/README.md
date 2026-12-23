# The building: how the 3D rooms are made

The home page works without any of this. HTML lays the building out (`src/data/building.ts`, `src/components/Building.astro`),
still pictures fill the windows, and `src/building/` replaces them with live 3D when the browser can do it.
This folder makes the data for that 3D: `public/assets/building/`.

```
sets.py ──bake.py──▶ room2/<room>.pkl ──────┐
robots.py ─────────▶ robots.glb ────────────┼─ assemble.py + encode.mjs ─▶ public/assets/building/*
motions.py ────────▶ motions.json ──────────┘                                      │
                                              public/assets/building/still/*.webp ◀─ stills.mjs
```

| File                                                          | What it does                                                                                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `sets.py`                                                     | The rooms. One Python function each: furniture, materials, lamps, where the robot stands. **The file to edit.**                 |
| `kit.py`, `tex.py`, `decal.py`, `look.py`, `arr.py`, `glb.py` | Helpers: shapes, scanned materials, pictures on walls, camera, arrays                                                           |
| `preview.py`                                                  | A quick picture of a room, close to what the site shows                                                                         |
| `bake.py`                                                     | Works out how light falls in a room (Blender Cycles): daylight and lamps separately, plus reflections                           |
| `paths.py`                                                    | Where the work folder is (`BUILDING_WORK` changes it). It stays outside the repository: the dev server watches everything in it |
| `robots.py`, `motions.py`                                     | Robot models with their joints, and joint paths solved with MuJoCo                                                              |
| `humanoid.py`                                                 | The humanoid's two tasks: footsteps, balance, arm and fingers, from the table to the area on the floor and back                 |
| `assemble.py`, `encode.mjs`                                   | Packs all rooms, textures and light into a few small files                                                                      |
| `stills.mjs`                                                  | Takes the still pictures from the real page                                                                                     |
| `card.mjs`                                                    | Takes the picture for shared links (LinkedIn, Slack) from the real page                                                         |

## Once

```sh
sudo apt-get install -y fonts-wqy-zenhei   # Chinese letters in one room
npm ci
tools/building/setup.sh                    # about 600 MB into ../building-work, next to the repository
```

## Change a room

```sh
cd tools/building
alias py=../../../building-work/venv/bin/python
py preview.py astar 760x440 24                            # look: building-work/one_astar.png
py bake.py astar 48 4                                     # samples, processor threads: 2 to 4 minutes
py assemble.py ../../public/assets/building
cd ../.. && npm run dev                                   # and in a second terminal:
node tools/building/stills.mjs http://localhost:4321 astar
node tools/building/card.mjs http://localhost:4321     # the picture for shared links
```

Sizes, texts, order and which part of a room a narrow window shows are in `src/data/building.ts`. Texts never need this folder.

## Add a room

1. `src/data/building.ts`: add the entry. The page is complete with that; without a 3D set the window shows a still picture
   (`public/assets/building/still/<key>.webp`, any photo or render with the room's proportions).
2. For 3D: write `def myroom(S, M)` in `sets.py` and add it to `FLOORS`, `SIZE` and `FN`. `S` holds what never moves, `M` what moves
   (`M.at('name', pivot)` starts a moving part, `robot(M, 'g1', pose, place, turn, scale)` places a robot).
   Widths of a floor add up to 18 m, rooms of one floor share a height. There is space for 16 rooms.
3. Add the key to `FLOORS` in `assemble.py`, then bake, assemble and take the still as above.
4. If something should move or react, add a function with the same key in `src/building/acts.ts`.

## Credits and licences

- Furniture and materials: [Poly Haven](https://polyhaven.com), CC0.
- Robots: [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie). Unitree G1 and Go2, Universal Robots UR5e: BSD-3-Clause.
  Franka FR3: Apache-2.0. Texts in `licences/`; `public/assets/building/LICENCES.txt` is published with the models.
- Letters: Archivo and Inter, Open Font License. The Chinese line in one room is WenQuanYi Zen Hei (only its shapes, as geometry).
- NTU Owls badge: from the website of the University Basketball Association (UBA), unchanged.
