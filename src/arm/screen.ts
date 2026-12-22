/** One side of the display: a still picture that gives way to its video once that can play. */
import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  SRGBColorSpace,
  VideoTexture,
  type Texture,
} from 'three';

export interface ScreenMedia {
  /** Identifies the entry; also the still picture. */
  src: string;
  video?: string | undefined;
  fit: 'cover' | 'contain';
  /** CSS object-position, in percent. */
  position: [number, number];
  background: string;
}

const WIDTH = 1280;

export class Screen {
  readonly material = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private readonly canvas = document.createElement('canvas');
  private readonly still: CanvasTexture;
  private readonly aspect: number;
  private video: HTMLVideoElement | null = null;
  private clip: VideoTexture | null = null;
  private ticket = 0;

  constructor(aspect: number) {
    this.aspect = aspect;
    this.canvas.width = WIDTH;
    this.canvas.height = Math.round(WIDTH / aspect);
    this.still = new CanvasTexture(this.canvas);
    this.still.colorSpace = SRGBColorSpace;
    this.still.minFilter = LinearMipmapLinearFilter;
    this.still.anisotropy = 8;
    this.show(this.still);
  }

  private show(texture: Texture): void {
    this.material.map = texture;
    this.material.needsUpdate = true;
  }

  async load(media: ScreenMedia): Promise<void> {
    const ticket = ++this.ticket;
    this.release();
    const image = new Image();
    image.decoding = 'async';
    image.src = media.src;
    await image.decode();
    if (ticket !== this.ticket) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { width: W, height: H } = this.canvas;
    ctx.fillStyle = media.background;
    ctx.fillRect(0, 0, W, H);
    const pad = media.fit === 'contain' ? 0.94 : 1;
    const k =
      pad *
      (media.fit === 'cover'
        ? Math.max(W / image.naturalWidth, H / image.naturalHeight)
        : Math.min(W / image.naturalWidth, H / image.naturalHeight));
    const w = image.naturalWidth * k;
    const h = image.naturalHeight * k;
    const [px, py] = media.position;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, ((W - w) * px) / 100, ((H - h) * py) / 100, w, h);
    this.still.needsUpdate = true;
    this.show(this.still);

    if (!media.video) return;
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = media.video;
    this.video = video;
    video.addEventListener(
      'playing',
      () => {
        if (this.video !== video) return;
        const clip = new VideoTexture(video);
        clip.colorSpace = SRGBColorSpace;
        clip.minFilter = LinearFilter;
        // object-fit: cover, as a crop of the texture.
        const ratio = video.videoWidth / video.videoHeight / this.aspect;
        clip.repeat.set(ratio > 1 ? 1 / ratio : 1, ratio > 1 ? 1 : ratio);
        clip.offset.set(((1 - clip.repeat.x) * px) / 100, ((1 - clip.repeat.y) * (100 - py)) / 100);
        this.clip = clip;
        this.show(clip);
      },
      { once: true },
    );
  }

  play(): void {
    void this.video?.play().catch(() => undefined);
  }
  idle(): void {
    this.video?.pause();
  }
  update(dt: number): void {
    void dt;
  }
  private release(): void {
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video = null;
    }
    this.clip?.dispose();
    this.clip = null;
  }
  dispose(): void {
    this.release();
    this.still.dispose();
    this.material.dispose();
  }
}
