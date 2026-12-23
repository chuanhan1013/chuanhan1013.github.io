/**
 * Opens and closes the Directory. Like a room it has an entry in the history, so Back closes it.
 * Without this script its button is a link to the first floor.
 */
const isHere = () => !!(history.state as { directory?: true } | null)?.directory;

export function initDirectory(): void {
  const dialog = document.querySelector<HTMLDialogElement>('[data-directory]');
  if (!dialog) return;

  const show = () => {
    if (!dialog.open) dialog.showModal();
  };
  const leave = () => {
    dialog.close();
    if (isHere()) history.back();
  };

  for (const opener of document.querySelectorAll('[data-open="directory"]')) {
    opener.addEventListener('click', (event) => {
      event.preventDefault();
      show();
      history.pushState({ directory: true }, '');
    });
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave();
  });
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element;
    const hall = target.closest<HTMLAnchorElement>('a[data-close]');
    if (hall) {
      // a place further down the page takes over this entry of the history
      event.preventDefault();
      dialog.close();
      location.replace(hall.hash);
    } else if (target === dialog || target.closest('[data-close]')) {
      // a click on the dialog itself is a click beside its content
      leave();
    }
  });
  // rooms take over their part of the history themselves (rooms.ts)
  window.addEventListener('popstate', () => {
    if (isHere()) show();
    else if (dialog.open) dialog.close();
  });
  if (isHere()) show(); // reloaded
}
