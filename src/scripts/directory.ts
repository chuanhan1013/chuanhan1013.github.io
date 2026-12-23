/** Opens and closes the Directory. Without this script its button is a link to the first floor. */
export function initDirectory(): void {
  const dialog = document.querySelector<HTMLDialogElement>('[data-directory]');
  if (!dialog) return;

  for (const opener of document.querySelectorAll('[data-open="directory"]')) {
    opener.addEventListener('click', (event) => {
      event.preventDefault();
      dialog.showModal();
    });
  }
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element;
    // a click on the dialog itself is a click beside its content
    if (target === dialog || target.closest('[data-close]')) dialog.close();
  });
}
