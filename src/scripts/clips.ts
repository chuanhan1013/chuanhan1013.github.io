/**
 * Moving pictures in the windows of the building (made by tools/building/clips.mjs), and in a room that
 * is opened very early. They are small, so the robots move at once, while the 3D view still needs its
 * time. A clip starts from the still picture of its room, and the 3D room carries on where the clip is.
 * Where 3D cannot run, the clips stay.
 *
 * A browser that plays nothing by itself, like an iPhone that saves power, keeps the still pictures.
 */
interface Clip {
  readonly room: string;
  readonly file: string;
  readonly picture: HTMLElement;
  /** In a window of the building, not in an open room. */
  readonly outside: boolean;
  video?: HTMLVideoElement | undefined;
  near: boolean;
  seen: boolean;
  /** The 3D room has taken over. */
  over: boolean;
}

/** The fade in building.css. */
const FADE = 400;
/** Clips are loaded one screen ahead, and given back beyond that: phones decode only so many at a time. */
const AHEAD = '100% 0px';
/** Giving clips back costs a moment, so it waits until nobody has scrolled for so long, ms. */
const TIDY = 1000;
/** They play a little before they are on the screen, so that nobody sees one start. */
const SOON = '40% 0px';

const plays = (video: HTMLVideoElement | undefined): video is HTMLVideoElement =>
  !!video && (!video.paused || video.ended) && video.classList.contains('is-playing');

export class Clips {
  private readonly clips: Clip[] = [];
  private refused = false;
  private away = false;
  private tidying = 0;
  private begin: () => void = () => undefined;
  /** The first clip plays, or none will. */
  readonly started = new Promise<void>((done) => (this.begin = done));

  constructor(section: HTMLElement, rooms: HTMLElement | null) {
    for (const bay of section.querySelectorAll<HTMLElement>('.bay[data-clip]')) {
      const { room = '', clip: file = '' } = bay.dataset;
      const sheet = rooms?.querySelector(`[data-sheet="${room}"]`);
      for (const [place, outside] of [
        [bay, true],
        [sheet, false],
      ] as const) {
        const picture = place?.querySelector<HTMLElement>('.still');
        if (picture) this.clips.push({ room, file, picture, outside, near: false, seen: false, over: false });
      }
    }
    this.watch(AHEAD, (clip, near) => {
      clip.near = near;
      if (near) this.load(clip);
      this.tidyLater();
    });
    this.watch(SOON, (clip, seen) => {
      clip.seen = seen;
      if (seen) this.load(clip);
      this.sync(clip);
    });
    // a phone stops them when the visitor looks at something else
    const back = () => {
      if (!document.hidden) this.syncAll();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
  }
  private watch(rootMargin: string, change: (clip: Clip, inside: boolean) => void): void {
    const places = new Map(this.clips.map((clip) => [clip.picture.parentElement, clip]));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const clip = places.get(target as HTMLElement);
          if (clip) change(clip, isIntersecting);
        }
      },
      { rootMargin },
    );
    for (const place of places.keys()) if (place) observer.observe(place);
  }

  /** A room is open: nobody sees the windows. */
  set inside(on: boolean) {
    this.away = on;
    this.syncAll();
  }
  /** Whether something moves in the windows. */
  get playing(): boolean {
    return this.clips.some(({ outside, video }) => outside && plays(video));
  }
  /** Where the clip of a room is, in seconds, if somebody can see it. */
  time(room: string): number | null {
    const clip = this.clips.find((one) => one.room === room && plays(one.video) && this.visible(one));
    if (!clip?.video) return null;
    // some browsers stop a little before the end
    return clip.video.ended ? clip.video.duration : clip.video.currentTime;
  }
  /** The 3D room waits until its clip is where the room is: the clip must not begin once more. */
  finish(room: string): void {
    for (const clip of this.clips) if (clip.room === room && clip.video) clip.video.loop = false;
  }
  /** The 3D room is there. */
  end(room: string): void {
    for (const clip of this.clips) {
      if (clip.room !== room) continue;
      const { picture, video } = clip;
      clip.over = true;
      if (!video) continue;
      // the still picture shows the robot somewhere else, and would shine through
      picture.classList.toggle('is-covered', video.classList.contains('is-playing'));
      video.pause();
      setTimeout(() => {
        picture.classList.remove('is-covered');
        if (clip.over) this.unload(clip);
      }, FADE);
    }
  }
  /** The 3D view is over. */
  resume(): void {
    for (const clip of this.clips) {
      clip.over = false;
      if (clip.video) clip.video.loop = true;
      if (clip.seen) this.load(clip);
      this.sync(clip);
    }
  }

  private tidyLater(): void {
    clearTimeout(this.tidying);
    this.tidying = window.setTimeout(() => {
      for (const clip of this.clips) if (!clip.near) this.unload(clip);
    }, TIDY);
  }
  private visible({ outside, seen }: Clip): boolean {
    return seen && !(outside && this.away);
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
    // the visitor comes in through the window
    const window_ = this.clips.find(({ room, outside }) => outside && room === clip.room);
    if (!clip.outside && window_?.video) video.currentTime = window_.video.currentTime;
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
    // some apps show every video over the whole screen
    video.addEventListener('webkitbeginfullscreen', () => {
      (video as HTMLVideoElement & { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.();
      this.refuse();
    });
    clip.picture.after(video);
    clip.video = video;
  }
  private unload(clip: Clip): void {
    const { video } = clip;
    clip.video = undefined;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load(); // gives the decoder back
    video.remove();
  }
  private refuse(): void {
    this.refused = true;
    this.begin();
    for (const clip of this.clips) this.unload(clip);
  }
  private syncAll(): void {
    for (const clip of this.clips) this.sync(clip);
  }
  private sync(clip: Clip): void {
    const { over, video } = clip;
    if (!video || over) return;
    if (!this.visible(clip)) video.pause();
    else
      video.play().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'NotAllowedError') this.refuse();
      });
  }
}
