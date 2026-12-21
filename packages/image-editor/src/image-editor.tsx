import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Camera, Crosshair, ImageUp, Loader2, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from './cn.js';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.js';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './dialog.js';
import { RemoveImageDialog } from './remove-image-dialog.js';
import { ImageSourceButtons, useSourceLoader } from './image-sources.js';
import {
  toDataUrl,
  useImageEditorSettings,
  type ImageFraming,
  type ImageUpload,
} from './upload.js';

/**
 * An image you can change — an avatar, a banner, a thumbnail — and the dialog to frame it.
 *
 * The picture (or `fallback`) shows with a camera on hover. A click opens
 * {@link ImageCropDialog} on the current image; an image dropped on it opens the dialog
 * on that one. There it's framed — dragged, zoomed, given a background — in the chosen
 * shape and aspect, and saved at the size it's given (WebP, or PNG where the browser can't
 * write WebP): uploaded with `upload` (or an {@link ImageEditorProvider}'s), or kept as a
 * data URL without one. Removing it gives `null`.
 *
 * To reframe it later from the image as it was chosen, not the saved crop: keep the
 * `original` and `framing` the upload is given, and pass them back as `original`.
 */

/** What's being edited, for the words in the dialog: "photo", "banner", "thumbnail". */
export interface ImageNoun {
  /** "Your photo", "Banner". */
  title: string;
  /** "photo", "banner". */
  noun: string;
  /** What happens when it's removed: "Your initials show in its place." */
  removed: string;
  /** Heading above the other sources: "Or use the photo from your account". */
  sources?: string;
}

export type ImageSource = {
  id: string;
  /** "Google", "GitHub". */
  label: string;
  icon?: ReactNode;
  /** The picture to frame; throw to show the message in the dialog. */
  load: (signal?: AbortSignal) => Promise<File>;
};

export interface ImageEditorProps {
  /** The current image, if any. */
  src?: string | null;
  /** The image as it was chosen, and how it was framed: the dialog opens on this instead of
   *  `src`, framed as it was saved, so it can be reframed without losing what was cut off. */
  original?: { src: string; framing?: ImageFraming | null } | null;
  onChange: (src: string | null) => void;
  /** Shown when there's no image. */
  fallback: ReactNode;
  /** `circle` crops round (an avatar, saved square); `rect` crops to the frame. */
  shape?: 'circle' | 'rect';
  /** Its width over its height (a banner 3, a thumbnail 16 / 9). Fixed: people choose
   *  the framing, not the shape. Ignored for a circle (always square). */
  aspect?: number;
  /** The saved image's width, in pixels; its height follows its aspect. */
  output?: number;
  /** How wide it's shown: pixels, or a CSS width ('100%'). Its height follows its aspect. */
  width?: number | string;
  words?: ImageNoun;
  /** Where the framed image goes; it gives back its address. Defaults to the provider's,
   *  else the image is kept as a data URL. */
  upload?: ImageUpload;
  /** Other places the image can come from, offered in the dialog. */
  sources?: ImageSource[];
  /** Controls whether the dialog is open; without it the picture opens it itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

export const PHOTO: ImageNoun = {
  title: 'Your photo',
  noun: 'photo',
  removed: 'Your initials show in its place.',
};

export function ImageEditor({
  src,
  original,
  onChange,
  fallback,
  shape = 'circle',
  aspect = 1,
  output = 256,
  width = 96,
  words = PHOTO,
  upload,
  sources,
  open,
  onOpenChange,
  className,
}: ImageEditorProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  const shown = open ?? innerOpen;
  const setOpen = (next: boolean) => {
    if (open === undefined) {
      setInnerOpen(next);
    }
    if (!next) {
      setDropped(null);
    }
    onOpenChange?.(next);
  };
  /** An image dropped on the picture, to open the dialog with. */
  const [dropped, setDropped] = useState<File | null>(null);
  /** The current image's own aspect, so the picture is as it was saved. */
  const [ratio, setRatio] = useState<number | null>(null);
  const drop = useDropTarget((file) => {
    setDropped(file);
    setOpen(true);
  });
  const circle = shape === 'circle';
  const label = `Change ${words.noun}`;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => {
          setDropped(null);
          setOpen(true);
        }}
        {...drop.props}
        className={cn(
          'group relative block shrink-0 overflow-hidden outline-offset-2',
          circle ? 'rounded-full' : 'border border-border',
          drop.over && 'outline-2 outline-dashed outline-foreground',
          className,
        )}
        style={{
          width,
          aspectRatio: circle ? 1 : ((src && ratio) ?? aspect),
        }}
      >
        {src ? (
          <img
            src={src}
            alt=""
            className="size-full object-cover"
            draggable={false}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
          />
        ) : (
          fallback
        )}
        <span
          className={cn(
            'absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
            drop.over && 'opacity-100',
          )}
        >
          <Camera className={cn(circle ? 'size-1/3' : 'size-6')} />
        </span>
      </button>
      <ImageCropDialog
        open={shown}
        current={original?.src ?? src ?? null}
        framing={original?.framing}
        file={dropped}
        shape={shape}
        aspect={circle ? 1 : aspect}
        output={output}
        words={words}
        upload={upload}
        sources={sources}
        onClose={() => setOpen(false)}
        onSave={(url) => {
          onChange(url);
          setOpen(false);
        }}
      />
    </>
  );
}

const MAX_BYTES = 10 * 1024 * 1024;
/** The longest side an original is kept at: enough to reframe it at full zoom. */
const ORIGINAL_MAX = 2048;
/** A frame's most height, so a tall one still fits the screen. */
const FRAME_MAX_H = 360;
/** A circle's frame. */
const CIRCLE = 288;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 4;
/** Where zoom 1 (the image just filling the frame) sits along the slider, 0–1. */
const FIT_AT = (1 - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM);
/** How much a pixel of scroll zooms: a mouse notch about 4%, a trackpad’s small turns less. */
const WHEEL = 0.0006;
/** How close to zoom 1 the slider snaps to it. */
const SNAP = 0.06;
/** Backgrounds behind the image where it doesn't fill the frame; `null` is transparent. */
const BACKGROUNDS: (string | null)[] = [
  null,
  '#ffffff',
  '#f4f4f5',
  '#18181b',
  '#0f766e',
  '#b91c1c',
  '#1d4ed8',
  '#f59e0b',
];
/** A checkerboard, for transparent. */
const CHECKER =
  'repeating-conic-gradient(rgb(0 0 0 / 0.08) 0% 25%, transparent 0% 50%) 50% / 16px 16px';

/** The frame for a shape and aspect: a circle's fixed size, else the dialog's full width
 *  (`room`), no taller than {@link FRAME_MAX_H}. */
function frameOf(shape: 'circle' | 'rect', ratio: number, room: number) {
  if (shape === 'circle') return { fw: CIRCLE, fh: CIRCLE };
  const fw = Math.min(room, FRAME_MAX_H * ratio);
  return { fw, fh: fw / ratio };
}

/**
 * The saved image: WebP where the browser can write it (Chrome, Edge, Firefox), else PNG
 * (Safari writes no WebP from a canvas, and hands back PNG instead). Both keep a
 * transparent background.
 */
function encode(canvas: HTMLCanvasElement, type = 'image/webp'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not save the image'))),
      type,
      0.9,
    ),
  );
}

/**
 * The image as chosen, to keep: at most {@link ORIGINAL_MAX} on its long side, as WebP. Where
 * the browser can't write WebP (Safari), a JPEG stays JPEG, far smaller than PNG; anything
 * else is PNG, which keeps its transparency.
 */
async function encodeOriginal(image: HTMLImageElement, type: string): Promise<Blob> {
  const k = Math.min(1, ORIGINAL_MAX / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * k);
  canvas.height = Math.round(image.naturalHeight * k);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not save the image');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await encode(canvas);
  if (blob.type === 'image/webp' || type !== 'image/jpeg') return blob;
  return encode(canvas, 'image/jpeg');
}

/** Why a file can't be used, or null when it can. */
function problemWith(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'That isn’t an image.';
  if (file.size > MAX_BYTES) return 'That image is over 10 MB.';
  return null;
}

/** Drag-and-drop of one image file onto an element: its props, and whether one is over. */
function useDropTarget(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  const has = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!has(e)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        if (!has(e)) return;
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      },
    },
  };
}

/**
 * Choosing and framing an image. It opens on `file` (one just dropped), else the `current`
 * image, else a place to drop or choose one. Drag the image to center what matters in the
 * frame (an edge can come in as far as the middle, the background showing behind), zoom
 * with the slider (or the scroll wheel), and save. A new image can be chosen, or dropped on
 * the frame, at any time; the current one can be removed (saved as `null`, after asking).
 */
export function ImageCropDialog({
  open,
  current,
  framing,
  file,
  shape = 'circle',
  aspect = 1,
  output = 256,
  words = PHOTO,
  upload,
  sources,
  onClose,
  onSave,
}: {
  open: boolean;
  /** The image as it is, to reframe or remove. */
  current: string | null;
  /** How `current` was framed, to open on it as it was. */
  framing?: ImageFraming | null;
  /** An image to start from instead (dropped on the picture). */
  file?: File | null;
  shape?: 'circle' | 'rect';
  /** Width over height; fixed. */
  aspect?: number;
  /** The saved image's width, in pixels. */
  output?: number;
  words?: ImageNoun;
  /** Where the framed image goes; defaults to the provider's, else a data URL. */
  upload?: ImageUpload;
  /** Other places the image can come from, offered below the frame. */
  sources?: ImageSource[];
  onClose: () => void;
  /** The saved image's address (uploaded, or a data URL), or `null` when removed. */
  onSave: (src: string | null) => void;
}) {
  const settings = useImageEditorSettings();
  const send = upload ?? settings.upload;
  /** Encoding or uploading: Save waits. */
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** The image being framed: an object URL for a new file, or `current`. */
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [background, setBackground] = useState<string | null>('#ffffff');
  /** The dialog's inner width, which a frame fills. */
  const [room, setRoom] = useState(0);
  const roomRef = useRef<HTMLDivElement | null>(null);
  /** Asking before the image is removed. */
  const [confirming, setConfirming] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  /** The file chosen in this dialog, if one was (the original an upload can keep), and the
   *  `ImageSource.id` it came from, if it came from one. */
  const chosen = useRef<{ file: File; source: string | null } | null>(null);
  const { loadingSource, loadSource, stopLoading } = useSourceLoader({
    take: (picture, source) => take(picture, source),
    setError,
    noun: words.noun,
  });
  /** The framing to put back once `current` has loaded and the frame has its size. */
  const restore = useRef<ImageFraming | null>(null);
  /** The src `image` was loaded from: until the new one loads, it's the last one's. */
  const loadedFrom = useRef<string | null>(null);

  const take = (f: File, source: string | null = null) => {
    stopLoading();
    const problem = problemWith(f);
    if (problem) return setError(problem);
    setError(null);
    chosen.current = { file: f, source };
    restore.current = null;
    setSrc(URL.createObjectURL(f));
  };
  const drop = useDropTarget(take);

  // Each time it opens: the dropped file, else the current image.
  useEffect(() => {
    stopLoading();
    if (!open) {
      return;
    }
    setError(null);
    if (file) take(file);
    else {
      chosen.current = null;
      restore.current = framing ?? null;
      setSrc(current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, file]);

  // A new image: load it, and start it centered and unzoomed.
  useEffect(() => {
    setImage(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      loadedFrom.current = src;
      setImage(img);
    };
    // An image from another origin (a CDN) is asked for with CORS, so the canvas can save
    // it; where that's refused, it's loaded plainly, to show (saving it then explains).
    if (
      /^https?:/.test(src) &&
      new URL(src, window.location.href).origin !== window.location.origin
    ) {
      img.crossOrigin = 'anonymous';
      img.onerror = () => {
        img.onerror = null;
        img.removeAttribute('crossorigin');
        img.src = src;
      };
    }
    img.src = src;
    return () => {
      if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [src]);

  const circle = shape === 'circle';
  const { fw, fh } = frameOf(shape, aspect, room || 600);
  // The image's size in the frame: big enough to cover it at zoom 1, then zoomed.
  const base = image ? Math.max(fw / image.naturalWidth, fh / image.naturalHeight) : 1;
  const sizeAt = (z: number, b = base) =>
    image ? { w: image.naturalWidth * b * z, h: image.naturalHeight * b * z } : null;
  const { w, h } = sizeAt(zoom) ?? { w: fw, h: fh };
  // It can move until an edge reaches the middle of the frame (so half can be background),
  // or, zoomed far out, anywhere it still fits inside.
  const reach = (img: number, frame: number) => Math.max(Math.abs(img - frame), img) / 2;
  const clamp = (o: { x: number; y: number }, ww = w, hh = h, frame = { fw, fh }) => ({
    x: Math.max(-reach(ww, frame.fw), Math.min(reach(ww, frame.fw), o.x)),
    y: Math.max(-reach(hh, frame.fh), Math.min(reach(hh, frame.fh), o.y)),
  });
  const zoomTo = (z: number) => {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    const s = sizeAt(next);
    // Zoom about the center: the offset scales with the image.
    const k = next / zoom;
    setZoom(next);
    if (s) setOffset((o) => clamp({ x: o.x * k, y: o.y * k }, s.w, s.h));
  };

  // Opened on the current image: framed as it was saved, once it's loaded and a frame that
  // fills the dialog has been measured.
  useEffect(() => {
    const f = restore.current;
    if (!open || !f || !image || loadedFrom.current !== src || (!circle && !room)) return;
    restore.current = null;
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, f.zoom));
    const s = sizeAt(z)!;
    setZoom(z);
    setOffset(clamp({ x: f.x * fw, y: f.y * fh }, s.w, s.h));
    setBackground(f.background);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, src, image, room]);

  /** The saved image's pixels: the chosen width, and the height its aspect gives. */
  const out = { w: output, h: Math.round(output / (circle ? 1 : aspect)) };
  const save = async () => {
    if (!image || saving) return;
    const canvas = document.createElement('canvas');
    canvas.width = out.w;
    canvas.height = out.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const k = out.w / fw;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, out.w, out.h);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      ((fw - w) / 2 + offset.x) * k,
      ((fh - h) / 2 + offset.y) * k,
      w * k,
      h * k,
    );
    setSaving(true);
    setError(null);
    const framed = { zoom, x: offset.x / fw, y: offset.y / fh, background };
    const kept = chosen.current;
    const picked = image;
    try {
      const blob = await encode(canvas);
      const url = send
        ? await send(blob, {
            width: out.w,
            height: out.h,
            type: blob.type,
            kind: words.noun,
            framing: framed,
            source: kept?.source ?? undefined,
            original: kept ? () => encodeOriginal(picked, kept.file.type) : undefined,
          })
        : await toDataUrl(blob);
      onSave(url);
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === 'SecurityError'
          ? 'This image is stored where it can’t be reframed here. Choose the file instead.'
          : e instanceof Error
            ? e.message
            : 'The image wasn’t saved',
      );
    } finally {
      setSaving(false);
    }
  };

  /** Follow the dialog body's width, for the frame to fill. */
  const observeRoom = (el: HTMLDivElement | null) => {
    if (el === roomRef.current) return;
    roomRef.current = el;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setRoom(Math.floor(entry!.contentRect.width)));
    observer.observe(el);
  };

  const choose = () => input.current?.click();

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className={cn(circle ? 'max-w-sm' : 'max-w-2xl')}>
          <DialogHeader>
            <DialogTitle>{words.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 p-4" ref={(el) => observeRoom(el)}>
            {src ? (
              <div
                className={cn(
                  'relative mx-auto touch-none overflow-hidden outline-offset-2 select-none',
                  !circle && 'border border-border',
                  drop.over && 'outline-2 outline-dashed outline-foreground',
                )}
                style={{
                  width: fw,
                  height: fh,
                  cursor: image ? 'grab' : 'default',
                  background: background ?? CHECKER,
                }}
                tabIndex={0}
                role="application"
                aria-label={`Drag to move the ${words.noun}; arrow keys nudge it, + and − zoom. Drop an image to replace it.`}
                {...drop.props}
                onPointerDown={(e) => {
                  if (!image) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d) return;
                  setOffset(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                // By how far the wheel turned, gently: a trackpad sends many small turns, a
                // mouse a few big ones, and neither should race.
                onWheel={(e) => {
                  const turn = Math.max(-60, Math.min(60, e.deltaY));
                  zoomTo(zoom * Math.exp(-turn * WHEEL));
                }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 20 : 4;
                  const moves: Record<string, [number, number]> = {
                    ArrowLeft: [step, 0],
                    ArrowRight: [-step, 0],
                    ArrowUp: [0, step],
                    ArrowDown: [0, -step],
                  };
                  const move = moves[e.key];
                  if (move) {
                    e.preventDefault();
                    setOffset((o) => clamp({ x: o.x + move[0], y: o.y + move[1] }));
                  } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1);
                  else if (e.key === '-') zoomTo(zoom - 0.1);
                }}
              >
                {image && (
                  <img
                    src={src}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute max-w-none"
                    style={{
                      width: w,
                      height: h,
                      left: (fw - w) / 2 + offset.x,
                      top: (fh - h) / 2 + offset.y,
                    }}
                  />
                )}
                {/* For an avatar, the circle that's kept, the rest dimmed. */}
                {circle && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90"
                    style={{ boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.55)' }}
                  />
                )}
                {drop.over && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 text-sm font-medium text-white">
                    Drop to use this image
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={choose}
                {...drop.props}
                className={cn(
                  'mx-auto flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border text-sm text-muted-foreground hover:border-foreground hover:text-foreground',
                  drop.over && 'border-foreground bg-muted text-foreground',
                )}
                style={{ width: fw, height: Math.max(fh, 120) }}
              >
                <ImageUp className="size-8" />
                Drop an image here, or choose one
              </button>
            )}
            {src && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Zoom out"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => zoomTo(zoom - 0.25)}
                >
                  <ZoomOut className="size-4" />
                </button>
                <div className="relative flex flex-1 items-center">
                  {/* A notch where the image just fills the frame; the slider snaps to it. */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 h-3 w-px -translate-y-1/2 bg-muted-foreground/60"
                    style={{ left: `calc(8px + (100% - 16px) * ${FIT_AT})` }}
                  />
                  <input
                    type="range"
                    min={MIN_ZOOM}
                    max={MAX_ZOOM}
                    step={0.01}
                    value={zoom}
                    onChange={(e) => {
                      const z = Number(e.target.value);
                      zoomTo(Math.abs(z - 1) < SNAP ? 1 : z);
                    }}
                    aria-label="Zoom"
                    aria-valuetext={`${Math.round(zoom * 100)}%`}
                    className="relative h-1 w-full accent-foreground"
                  />
                </div>
                <button
                  type="button"
                  aria-label="Zoom in"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => zoomTo(zoom + 0.25)}
                >
                  <ZoomIn className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOffset({ x: 0, y: 0 })}
                  className="ml-2 inline-flex h-7 items-center gap-1 border border-border px-2 text-xs hover:bg-muted"
                >
                  <Crosshair className="size-3.5" /> Center
                </button>
              </div>
            )}
            {src && (
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Background">
                <span className="mr-1 text-xs text-muted-foreground">Background</span>
                {BACKGROUNDS.map((bg) => (
                  <button
                    key={bg ?? 'none'}
                    type="button"
                    role="radio"
                    aria-checked={background === bg}
                    aria-label={bg ?? 'Transparent'}
                    title={bg ?? 'Transparent'}
                    onClick={() => setBackground(bg)}
                    className={cn(
                      'size-6 rounded-full border border-border',
                      background === bg &&
                        'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                    )}
                    style={{ background: bg ?? CHECKER }}
                  />
                ))}
                <label
                  title="Another color"
                  className="relative size-6 cursor-pointer overflow-hidden rounded-full border border-border"
                  style={{
                    background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)',
                  }}
                >
                  <input
                    type="color"
                    aria-label="Another color"
                    value={background ?? '#ffffff'}
                    onChange={(e) => setBackground(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
              </div>
            )}
            <p
              className={cn(
                'text-xs',
                error ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground',
              )}
            >
              {error ??
                (src
                  ? `Drag to move it, scroll or use the slider to zoom. Drop another image on it to replace it.`
                  : 'JPG, PNG or WebP, up to 10 MB.')}
            </p>
            {sources && sources.length > 0 && (
              <ImageSourceButtons
                heading={words.sources ?? `Or use another ${words.noun}`}
                sources={sources}
                loadingSource={loadingSource}
                disabled={saving}
                onPick={loadSource}
              />
            )}
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) take(f);
                e.target.value = '';
              }}
            />
          </div>
          <div className="flex items-center gap-2 border-t border-border px-4 py-3">
            <button
              type="button"
              onClick={choose}
              className="inline-flex h-9 items-center gap-1.5 border border-border px-3 text-sm whitespace-nowrap hover:bg-muted"
            >
              <ImageUp className="size-4" /> {src ? 'Replace' : 'Choose'}
            </button>
            {current && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Remove ${words.noun}`}
                    onClick={() => setConfirming(true)}
                    className="group/remove inline-flex size-9 items-center justify-center border border-border text-muted-foreground hover:bg-muted"
                  >
                    <Trash2 className="size-4 transition-colors group-hover/remove:text-red-700 group-focus-visible/remove:text-red-700" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  Remove the {words.noun}. {words.removed}
                </TooltipContent>
              </Tooltip>
            )}
            <span className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="h-9 border border-border px-3 text-sm hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!image || saving || loadingSource !== null}
              className="inline-flex h-9 items-center gap-1.5 bg-foreground px-4 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-50"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? 'Saving' : 'Save'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <RemoveImageDialog
        open={confirming}
        noun={words.noun}
        removed={words.removed}
        onCancel={() => setConfirming(false)}
        onRemove={() => {
          setConfirming(false);
          onSave(null);
        }}
      />
    </>
  );
}
