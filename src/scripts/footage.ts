/** On phones the footage in a room starts small beside the title; a tap shows it over the full width. */
export function initFootage(): void {
  document.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-enlarge]');
    if (button) button.ariaExpanded = String(button.ariaExpanded !== 'true');
  });
}
