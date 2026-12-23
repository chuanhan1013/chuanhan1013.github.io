/** Every file in src/content/projects, read without Astro and checked against the site's own schema. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { projectSchema } from '../../src/data/schemas';

const dir = join(process.cwd(), 'src/content/projects');

export const projects = readdirSync(dir)
  .filter((file) => file.endsWith('.md'))
  .map((file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (!match?.[1]) throw new Error(`${file}: missing front matter`);
    const result = projectSchema.safeParse(parse(match[1]));
    if (!result.success) throw new Error(`${file}: ${result.error.message}`);
    return { id: file.replace(/\.md$/, ''), data: result.data, body: text.slice(match[0].length) };
  });
