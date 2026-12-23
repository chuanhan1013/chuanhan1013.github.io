/**
 * The guide says hello once per visitor. Everything else about it is HTML: the questions are a native
 * popover (components/GuidePanel.astro), so they open, close and answer without this script.
 *
 * While the greeting is shown, `[data-guide]` has the class `is-greeting`: the moment for a figure on
 * the roof to look up and wave.
 */
const SEEN = 'greeted';
/** After the page has loaded: first the visitor sees the name, then somebody speaks. */
const WAIT = 1600;
/** Long enough to read the sentence twice. */
const STAY = 8000;

const seen = () => {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return true; // without storage it would come back on every page
  }
};

/** `busy`: a room is open, so the visitor has found the way already. */
export function initGuide(busy: () => boolean): void {
  const guide = document.querySelector<HTMLElement>('[data-guide]');
  const greeting = document.querySelector<HTMLElement>('[data-greeting]');
  const answers = document.querySelector<HTMLElement>('[data-answers]');
  if (!guide || !greeting || !answers || seen()) return;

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
  const show = () => {
    // too late: the visitor is already looking around, and meets the guide on the next visit
    const away = window.scrollY > window.innerHeight * 0.2 || document.hidden;
    if (away || busy() || document.querySelector('dialog[open], :popover-open')) return;
    localStorage.setItem(SEEN, '1');
    greeting.hidden = false;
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
  const begin = () => window.setTimeout(show, WAIT);
  if (document.readyState === 'complete') begin();
  else window.addEventListener('load', begin, { once: true });
}
