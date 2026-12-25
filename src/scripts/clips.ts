/**
 * Moving pictures in the windows of the building (made by tools/building/clips.mjs). They are small, so
 * the robots move at once, while the 3D view still needs its time. A clip starts from the still picture
 * of its room, and the 3D room carries on where the clip is. Where 3D cannot run, the clips stay.
 *
 * A browser that plays nothing by itself, like an iPhone that saves power, keeps the still pictures.
 */
interface Clip {
  readonly picture: HTMLElement;
  readonly file: string;
  video?: HTMLVideoElement | undefined;
  seen: boolean;
  /** The 3D room has taken over. */
  over: boolean;
}

/** The fade in building.css. */
const FADE = 400;
/** Clips are loaded this far ahead: two screens down, half a screen up. */
const AHEAD = '50% 0px 200%';
/** They play a little before they are on the screen, so that nobody sees one start. */
const SOON = '40% 0px';

export class Clips {
  private readonly clips = new Map<string, Clip>();
  private refused = false;
  private begin: () => void = () => undefined;
  /** The first clip plays, or none will. */
  readonly started = new Promise<void>((done) => (this.begin = done));

  constructor(section: HTMLElement) {
    for (const bay of section.querySelectorAll<HTMLElement>('.bay[data-clip]')) {
      const picture = bay.querySelector<HTMLElement>('.still');
      const { room = '', clip: file = '' } = bay.dataset;
      if (picture) this.clips.set(room, { picture, file, seen: false, over: false });
    }
    const watch = (change: (clip: Clip, inside: boolean) => void, rootMargin: string) => {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            const key = target.closest<HTMLElement>('.bay')?.dataset['room'] ?? '';
            const clip = this.clips.get(key);
            if (clip) change(clip, isIntersecting);
          }
        },
        { rootMargin },
      );
      for (const { picture } of this.clips.values())
        if (picture.parentElement) observer.observe(picture.parentElement);
    };
    watch((clip, near) => {
      if (near) this.load(clip);
    }, AHEAD);
    watch((clip, seen) => {
      clip.seen = seen;
      if (seen) this.load(clip);
      this.sync(clip);
    }, SOON);
  }

  /** Whether this browser plays them. */
  get playing(): boolean {
    return [...this.clips.values()].some(({ video }) => video?.classList.contains('is-playing'));
  }
  /** Where the clip of a room is, in seconds; 0 when it shows the still picture. */
  time(key: string): number {
    const video = this.clips.get(key)?.video;
    return video?.classList.contains('is-playing') ? video.currentTime : 0;
  }
  /** The 3D room is there. */
  end(key: string): void {
    const clip = this.clips.get(key);
    if (!clip) return;
    const { picture, video } = clip;
    clip.over = true;
    clip.video = undefined;
    if (!video) return;
    video.pause();
    // the still picture shows the robot somewhere else, and would shine through
    picture.classList.toggle('is-covered', video.classList.contains('is-playing'));
    setTimeout(() => {
      this.unload(video);
      picture.classList.remove('is-covered');
    }, FADE);
  }
  /** The 3D view is over. */
  resume(): void {
    for (const clip of this.clips.values()) {
      clip.over = false;
      if (clip.seen) this.load(clip);
      this.sync(clip);
    }
  }

  private load(clip: Clip): void {
    if (clip.video || clip.over || this.refused) return;
    const video = document.createElement('video');
    video.className = `${clip.picture.className} still--clip`;
    video.style.cssText = clip.picture.style.cssText;
    video.muted = video.loop = video.playsInline = true;
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.tabIndex = -1;
    video.setAttribute('aria-hidden', 'true');
    video.preload = 'auto';
    video.src = clip.file;
    // until then it would hide the picture, or show a button on some phones
    video.addEventListener(
      'playing',
      () => {
        video.classList.add('is-playing');
        this.begin();
      },
      { once: true },
    );
    // a missing or unknown file: the picture stays
    video.addEventListener('error', this.begin, { once: true });
    clip.picture.after(video);
    clip.video = video;
  }
  private unload(video: HTMLVideoElement): void {
    video.removeAttribute('src');
    video.load(); // gives the decoder back
    video.remove();
  }
  private sync({ video, seen }: Clip): void {
    if (!video) return;
    if (!seen) video.pause();
    else
      video.play().catch((error: unknown) => {
        if (!(error instanceof DOMException) || error.name !== 'NotAllowedError' || this.refused) return;
        this.refused = true;
        this.begin();
        for (const clip of this.clips.values()) {
          if (clip.video) this.unload(clip.video);
          clip.video = undefined;
        }
      });
  }
}
