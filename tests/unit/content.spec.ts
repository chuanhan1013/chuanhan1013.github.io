/**
 * Content checks that run without a browser: every project file matches the schema, every room has
 * what it needs, and media of drafts is never shipped from public/.
 */
import { expect, test } from '@playwright/test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { door, floors } from '../../src/data/building';
import { awards, education } from '../../src/data/education';
import { experience } from '../../src/data/experience';
import { questions } from '../../src/data/guide';
import type { ProjectData } from '../../src/data/schemas';
import { cvLinks, profile } from '../../src/data/site';
import { projects } from './projects';

const inPublic = (src: string) => existsSync(join(process.cwd(), 'public', src));
const rooms = [...floors.flatMap((floor) => floor.rooms), door];

const mediaPaths = (data: ProjectData) => [
  ...[...data.media.items, ...(data.media.card ? [data.media.card] : [])].flatMap((item) => [
    item.src,
    item.poster,
  ]),
  data.contextLogo?.src,
];

test('published projects only reference media that exists; drafts ship no media', () => {
  for (const { id, data } of projects) {
    const local = mediaPaths(data).filter((src): src is string => !!src && src.startsWith('/'));
    for (const src of local) {
      if (data.draft) expect(inPublic(src), `${id}: draft media must not be in public/: ${src}`).toBe(false);
      else expect(inPublic(src), `${id}: missing ${src}`).toBe(true);
    }
  }
});

test('project titles are unique and every project has a write-up', () => {
  const titles = projects.map(({ data }) => data.title);
  expect(new Set(titles).size).toBe(titles.length);
  for (const { id, body } of projects) expect(body.trim().length, id).toBeGreaterThan(100);
});

test('every room has its own key and a still picture, every 3D room a small clip, and every project has one room', () => {
  const keys = rooms.map((room) => room.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.filter((key) => !inPublic(`/assets/building/still/${key}.webp`))).toEqual([]);
  const sets = JSON.parse(readFileSync('public/assets/building/building.json', 'utf8')) as { rooms: object };
  for (const key of keys.filter((name) => name in sets.rooms && name !== 'open')) {
    const clip = `/assets/building/clip/${key}.mp4`;
    expect(inPublic(clip), `node tools/building/clips.mjs makes ${clip}`).toBe(true);
    expect(statSync(`public${clip}`).size, clip).toBeLessThan(95_000);
  }
  const shown = rooms.flatMap((room) => room.project ?? []).sort();
  expect(shown).toEqual(projects.filter(({ data }) => !data.draft).map(({ id }) => id));
  expect(
    questions.flatMap(({ links }) => links.map(({ room }) => room)).filter((key) => !keys.includes(key)),
  ).toEqual([]);
});

test('profile, CV, timeline, education and award files exist', () => {
  const srcs = [
    profile.avatar.src,
    cvLinks.pdf,
    ...experience.map((job) => job.logo.src),
    ...education.map((degree) => degree.logo.src),
    ...awards.map((award) => award.logo.src),
  ];
  expect(srcs.filter((src) => !inPublic(src))).toEqual([]);
});
