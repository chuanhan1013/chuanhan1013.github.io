# Live arm on the home page

The Franka FR3 on the home page is simulated and drawn in the browser. It is a **demo with a textbook
controller**, not the research method, and shows no research results.

| Part                     | What it does                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `src/arm/model.ts`       | Joint frames, limits and the 12 capsules used for distances                                         |
| `src/arm/controller.ts`  | Velocity-damper quadratic program (Faverjon and Tournassoud, 1987): ball, floor, self, joint limits |
| `src/arm/stage.ts`       | three.js scene: arm, ball, display, floor reflection, camera                                        |
| `src/scripts/stage.ts`   | Which act is on, where the arm stands on the page, pointer, quality steps                           |
| `src/scripts/letters.ts` | Letters of the name lean away from the ball                                                         |
| `public/assets/models/`  | Model, licence and list of changes                                                                  |

## When it does not run

The page keeps ordinary pictures and clips when there is no WebGL 2 or no GPU, with reduced motion or data
saving on, and when frames stay slow after two quality steps. Tests and the poster script set
`window.__liveArm = 'force'` to run in software.

## Rebuilding the assets

```bash
git clone --depth 1 https://github.com/google-deepmind/mujoco_menagerie.git /tmp/menagerie
node docs/illustrations/live-arm/convert.mjs /tmp/menagerie/franka_fr3 public/assets/models/fr3.glb
python docs/illustrations/live-arm/fit_capsules.py /tmp/menagerie/franka_fr3   # prints the capsules
npm run build && npx astro preview --port 4350
node docs/illustrations/live-arm/poster.mjs /tmp                               # hero.png, hero-narrow.png
```

`convert.mjs` needs `npm install --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions`.
