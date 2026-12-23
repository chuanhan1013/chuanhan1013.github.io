/** Helpers for the `projects` content collection, shared by pages and components. */
import { getCollection, type CollectionEntry } from 'astro:content';
import type { MediaItem } from '@/data/schemas';

export type ProjectEntry = CollectionEntry<'projects'>;

const byOrder = (a: ProjectEntry, b: ProjectEntry) => a.data.order - b.data.order;

/** All published entries (drafts excluded): research first, then projects, each by `order`. */
export async function getAllProjects(): Promise<ProjectEntry[]> {
  const all = await getCollection('projects', (entry) => !entry.data.draft);
  return [
    ...all.filter((p) => p.data.kind === 'research').sort(byOrder),
    ...all.filter((p) => p.data.kind === 'project').sort(byOrder),
  ];
}

export const projectUrl = (entry: ProjectEntry) => `/projects/${entry.id}.html`;

/** The footage shown in the project's room. */
export const coverOf = (entry: ProjectEntry): MediaItem =>
  entry.data.media.card ?? (entry.data.media.items[0] as MediaItem);
