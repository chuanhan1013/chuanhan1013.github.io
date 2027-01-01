/**
 * The guide says hello once per visitor. The questions are a native popover (components/GuidePanel.astro),
 * so they open, close and answer without this script; it only lets Back close them, too.
 *
 * While the greeting is shown, `[data-guide]` has the class `is-greeting`: the moment for a figure on
 * the roof to look up and wave.
 */
import { enter, exit, isAt } from './history';

const SEEN = 'greeted';
/** After the figure has come: first the visitor sees it, then it speaks. Without 3D nobody does. */
const WAIT = 900;
/** Long enough to read the sentence. */
const STAY = 6000;

const seen = () => {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return true; // without storage it would come back on every page
  }
};

/** For browsers without popovers: the same buttons open the panel; a press beside it or Escape closes it. */
function openWithoutPopover(panel: HTMLElement): void {
  document.addEventListener('click', ({ target }) => {
    const button = (target as Element).closest('[popovertarget="guide"]');
    if (button) panel.classList.toggle('is-open');
    else if (!panel.contains(target as Node) || (target as Element).closest('a'))
      panel.classList.remove('is-open');
    panel.dispatchEvent(new Event('toggle'));
  });
  document.addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape') return;
    panel.classList.remove('is-open');
    panel.dispatchEvent(new Event('toggle'));
  });
}

/** The browser's Back button closes the questions, and a press beside them does nothing else. */
function closeLikeAPanel(panel: HTMLElement, native: boolean): void {
  const isOpen = () => panel.matches(native ? ':popover-open' : '.is-open');
  const set = (open: boolean) => {
    if (open === isOpen()) return;
    if (native) panel.togglePopover(open);
    else panel.classList.toggle('is-open', open);
  };
  panel.addEventListener('toggle', () => {
    if (!isOpen()) exit('guide');
    else if (!isAt('guide')) enter('guide');
  });
  window.addEventListener('popstate', () => set(isAt('guide')));
  if (isAt('guide')) set(true); // reloaded

  let wasOpen = false;
  document.addEventListener('pointerdown', () => (wasOpen = isOpen()), { capture: true });
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element;
      if (!wasOpen || event.detail === 0 || panel.contains(target) || target.closest('[popovertarget]'))
        return;
      // nearly everywhere beside them is the window of a room
      event.preventDefault();
      event.stopPropagation();
      if (native) return;
      set(false);
      exit('guide');
    },
    { capture: true },
  );
}

/** `busy`: a room is open, so the visitor has found the way already. */
export function initGuide(busy: () => boolean): void {
  const guide = document.querySelector<HTMLElement>('[data-guide]');
  const greeting = document.querySelector<HTMLElement>('[data-greeting]');
  const answers = document.querySelector<HTMLElement>('[data-answers]');
  if (!answers) return;
  const native = 'popover' in HTMLElement.prototype;
  if (!native) openWithoutPopover(answers);
  closeLikeAPanel(answers, native);
  if (!guide || !greeting || seen()) return;

  const close = new AbortController();
  const { signal } = close;
  const hide = () => {
    close.abort();
    greeting.hidden = true;
    guide.classList.remove('is-greeting');
  };
  /** Do not take the sentence away from somebody who is about to press it. */
  const leave = () => {
    if (greeting.matches(':hover, :focus-visible')) window.setTimeout(leave, 1000);
    else hide();
  };
  /** On phones the greeting is above the dock: inside the lowest window there, not over a room's name. */
  const clear = () => {
    greeting.style.bottom = '';
    const { bottom, height } = greeting.getBoundingClientRect();
    if (bottom < window.innerHeight / 2) return;
    const edges = [...document.querySelectorAll('.bay .window')]
      .map((view) => view.getBoundingClientRect())
      .filter((view) => view.height > height + 16 && view.top + height + 16 < bottom && view.bottom > 0)
      .map((view) => Math.min(view.bottom - 8, bottom));
    if (edges.length > 0) greeting.style.bottom = `${window.innerHeight - Math.max(...edges)}px`;
  };
  const show = () => {
    // too late: the visitor is already looking around, and meets the guide on the next visit
    const away = window.scrollY > window.innerHeight * 0.2 || document.hidden;
    if (
      away ||
      busy() ||
      document.querySelector(native ? 'dialog[open], :popover-open' : 'dialog[open], .is-open')
    )
      return;
    localStorage.setItem(SEEN, '1');
    greeting.hidden = false;
    clear();
    guide.classList.add('is-greeting');
    window.setTimeout(leave, STAY);

    window.addEventListener('scroll', hide, { signal, passive: true });
    answers.addEventListener('toggle', hide, { signal });
    window.addEventListener('popstate', hide, { signal });
    document.addEventListener(
      'pointerdown',
      (event) => {
        // a press on the greeting itself has to become a click first
        if (!greeting.contains(event.target as Node)) hide();
      },
      { signal },
    );
    // rooms can be opened with the keyboard, too
    document.addEventListener('click', () => busy() && hide(), { signal });
  };
  const arrival = new MutationObserver(() => {
    if (!guide.classList.contains('is-live')) return;
    arrival.disconnect();
    window.setTimeout(show, WAIT);
  });
  arrival.observe(guide, { attributes: true, attributeFilter: ['class'] });
}
