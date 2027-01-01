/** Two clicks this close in time (ms) and place (px) are one double click. */
const PAUSE = 500;
const NEAR = 12;

const layer = () => document.querySelector(':is(dialog[open], :popover-open, .is-open)');

/**
 * Some people double-click everything. Where the first click opens or closes something, the second one
 * would press whatever appears under the pointer, so it is left out.
 */
export function initDoubleClick(): void {
  let last: { at: number; x: number; y: number; layer: Element | null } | undefined;
  document.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) return; // keyboard
      const { timeStamp: at, clientX: x, clientY: y } = event;
      const now = layer();
      const twice = last && at - last.at < PAUSE && Math.hypot(x - last.x, y - last.y) < NEAR;
      if (last && twice && now !== last.layer) {
        event.preventDefault();
        event.stopImmediatePropagation();
        last.at = at;
      } else last = { at, x, y, layer: now };
    },
    { capture: true },
  );
}
