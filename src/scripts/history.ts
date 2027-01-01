/**
 * Panels above the page (Directory, questions, enlarged pictures) have an entry of their own in the
 * history, so the browser's Back button closes them and does not leave the site. Rooms have an entry
 * with an address (rooms.ts).
 */
type Panel = 'directory' | 'guide' | 'picture';
const panel = () => (history.state as { panel?: Panel } | null)?.panel;
let leaving = false;
window.addEventListener('popstate', () => {
  leaving = false;
  history.scrollRestoration = 'auto';
});

export const isAt = (name: Panel): boolean => panel() === name;
export function enter(name: Panel): void {
  // the page may have been scrolled behind the panel, and stays where it is
  history.scrollRestoration = 'manual';
  history.pushState({ panel: name }, '');
}
/** The visitor closed the panel. Going back takes a moment: a second press must not go further. */
export function exit(name: Panel): void {
  if (!isAt(name) || leaving) return;
  leaving = true;
  history.back();
}
/** A room has opened. From a panel it takes over the panel's entry, so Back leads to the building. */
export function enterRoom(key: string): void {
  // coming back must not undo where the page was scrolled to behind the room
  history.scrollRestoration = 'manual';
  const room = [{ room: key }, '', `#${key}`] as const;
  if (panel()) history.replaceState(...room);
  else history.pushState(...room);
}
