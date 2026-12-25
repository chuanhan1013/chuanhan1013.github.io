# chuanhan1013.github.io

Personal robotics and embodied AI portfolio for Chuan-Han Li — <https://chuanhan1013.github.io>.

The home page is a building in section: every room is a project, a job or an award. It is plain HTML
with still pictures; short clips move in the windows at once, and where WebGL is available, the same
rooms are then drawn live in 3D behind it.

Built with [Astro](https://astro.build) as a fully static site: no client framework, small TypeScript
modules, [three.js](https://threejs.org) for the rooms, and all content kept in typed data files.

## Quick start

```bash
nvm use            # Node version from .nvmrc
npm ci             # install exact locked dependencies
npm run dev        # http://localhost:4321 with live reload
```

| Command                 | What it does                                                                |
| ----------------------- | --------------------------------------------------------------------------- |
| `npm run dev`           | Local dev server with hot reload                                            |
| `npm run build`         | Production build into `dist/`                                               |
| `npm run preview`       | Serve the production build locally                                          |
| `npm run check`         | Type-check `.astro` / `.ts` files (catches content typos)                   |
| `npm run lint`          | ESLint + Prettier check                                                     |
| `npm run format`        | Auto-format everything with Prettier                                        |
| `npm run validate:html` | Validate the built HTML (`html-validate`)                                   |
| `npm run cv:pdf`        | Print the built `/cv.html` to `public/assets/chuan-han-li-cv.pdf`           |
| `npm test`              | Playwright tests on the built site (desktop + mobile, a11y, content checks) |
| `npm run verify`        | All of the above in CI order — run this before pushing                      |

First time running tests locally: `npx playwright install chromium`.

## Editing content

Almost every change is a content edit — no HTML or CSS needed.

| To change…                                        | Edit                             |
| ------------------------------------------------- | -------------------------------- |
| A project: its page, and the texts in its room    | `src/content/projects/<slug>.md` |
| Which rooms there are, their windows and labels   | `src/data/building.ts`           |
| Name, role, availability, links, SEO text, footer | `src/data/site.ts`               |
| Experience                                        | `src/data/experience.ts`         |
| Education, skills, awards                         | `src/data/education.ts`          |
| Questions and answers of the guide on the roof    | `src/data/guide.ts`              |
| CV (`/cv.html` and the PDF)                       | `src/data/cv.ts`                 |

Every project is one Markdown file: the front matter holds its facts, validated by the Zod
schema in `src/data/schemas.ts`, and the body is the write-up on `/projects/<slug>.html`.
`npm run check` and the build fail if a field is missing or misspelled.

### Common tasks

- **Add a project.** Copy an existing file in `src/content/projects/` and put its media in
  `public/assets/media/<slug>/`. `glance` is the label under its window. It now has a page; give it a
  room to show it on the home page.
- **Add a room.** Add one entry to a floor in `src/data/building.ts`, with the `project` it is about,
  and a picture `public/assets/building/still/<key>.webp` that shows exactly the front opening of the
  room, wall to wall and floor to ceiling. The page, the Directory, the room view and the small house in
  the dock follow from that entry. Rooms without a 3D set of the same key keep their picture,
  or play `clip/<key>.mp4` if there is one (under 90 KB, beginning with the picture).
- **Change the availability dates.** They are in `src/data/site.ts`, and in one answer in
  `src/data/guide.ts`.
- **Change the CV.** Edit `src/data/cv.ts`, then `npm run build && npm run cv:pdf`. The script fails if
  the PDF is longer than one page.
- **Keep a project unpublished.** Set `draft: true` and keep its media outside `public/` (for
  example in `docs/drafts/`). Drafts never reach the build, and a unit test fails if a draft's
  media sits in `public/`.
- **Add media.** Pick a `fit`:
  - `cover` crops to fill the frame (optional `position`);
  - `contain` letterboxes the whole image (optional `background`);
  - `diagram` shows it on white with an "open" hint.

  Short clips (`.mp4`) need a `poster` image. A room can show its own small loop: add
  `media.card` (same fields as an item); otherwise it uses the first item. Clips play muted while on screen and never autoplay
  with reduced motion. Keep clips to a few hundred KB, for example with
  `ffmpeg -i in.mp4 -an -c:v libx264 -crf 30 -vf scale=960:-2 -movflags +faststart out.mp4`.

- **Add a category.** Add a key to `src/data/categories.ts`; it is the line above a project's title.
- **Add a technology logo.** Chips accept any icon registered in `src/lib/icons.ts` and
  `src/lib/icon-names.ts`. Logos come from the pinned [`devicon`](https://devicon.dev) package.
- **See why the 3D view is slow on a device.** Open the site there with `/?timing` at the end of the
  address: it lists on the page when every room was ready and how long each step took. The rooms in
  sight load first, the others one by one, nearest first (`src/building/building.ts`, "opening").
- **Change colours, type or motion.** Edit the design tokens in `src/styles/tokens.css`. All motion
  lives in `src/styles/motion.css` and respects `prefers-reduced-motion`.

## Project structure

```
public/assets/        3D files, images, clips, logos and diagrams (served as-is at /assets/…)
src/
  content/projects/   One Markdown file per research/project entry
  data/               Rooms, schemas and the remaining site content (typed)
  components/         One Astro component per UI block
  layouts/            Document shell and the shared site layout
  pages/              index → /, projects/[slug] → /projects/<slug>.html, cv → /cv.html
  building/           The 3D view: rooms, robots, light, camera
  scripts/            Page behaviour: entering rooms, Directory, guide, gallery, lightbox, video, sound
  styles/             Design tokens, base styles, one stylesheet per component, motion layer
  lib/                Rooms, projects and media helpers, icon registry
  assets/icons/ui/    Line icons used by the site chrome
tools/                Scripts that make files under public/ (CV as PDF, still pictures)
tests/
  3d/                 Starts the real 3D building once (software renderer), on a phone and a laptop
  e2e/                Playwright browser tests (desktop + Pixel 7) incl. axe a11y scan
  unit/               Content, layout rules, robot arm
docs/
  diagrams/           TikZ sources for the SVG diagrams
  illustrations/      Source of rendered illustration clips (MuJoCo)
  drafts/             Media for draft entries (never deployed)
```

## Deployment

`.github/workflows/ci.yml` runs on every pull request and every push to `main`: type-check → lint → build → HTML
validation → tests. When a push to `main` passes, the built `dist/` is deployed to GitHub Pages.

> **One-time setting:** in the repository's _Settings → Pages_, set **Source** to
> **GitHub Actions**. (Deploying from a branch would publish the raw source instead of the build.)

Dependabot opens weekly grouped PRs for npm packages and monthly PRs for GitHub Actions; CI must
pass before merging them.

## Diagrams

The SVGs in `public/assets/diagrams/` are generated from the TikZ sources in `docs/diagrams/`:

```bash
cd docs/diagrams
pdflatex -interaction=nonstopmode -halt-on-error han-agents.tex
pdftocairo -svg han-agents.pdf ../../public/assets/diagrams/han-agents.svg
```
