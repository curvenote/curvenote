import { createContext, useContext } from 'react';

/**
 * How an image was framed, to open the editor on it again as it was: its zoom (1 just fills
 * the frame), how far it was moved as a share of the frame's width (`x`) and height (`y`), so
 * it holds at any frame size, and the background behind it (`null` for transparent).
 */
export interface ImageFraming {
  zoom: number;
  x: number;
  y: number;
  background: string | null;
}

/** What's known about an image when it's uploaded. */
export interface ImageUploadInfo {
  /** Its pixels. */
  width: number;
  height: number;
  /** `image/webp`, or `image/png` where the browser can't write WebP. */
  type: string;
  /** What it is, from the editor's words: "photo", "banner", "thumbnail". */
  kind: string;
  /** How it was framed: keep it with the original to reframe it later. */
  framing: ImageFraming;
  /**
   * When a new image was chosen (not one reframed): that image, at most 2048 px on its long
   * side, to keep and reframe later. Made only when asked for. WebP, else JPEG for a JPEG,
   * else PNG.
   */
  original?: () => Promise<Blob>;
  /** The `ImageSource.id` the image came from, when it wasn't chosen or dropped as a file. */
  source?: string;
}

/**
 * Where a framed image goes: given the image, its address once stored (a URL, or anything
 * an `<img src>` takes). Throw to show an error in the dialog and keep it open.
 */
export type ImageUpload = (image: Blob, info: ImageUploadInfo) => Promise<string>;

/** Settings every editor below it shares: today, where images are uploaded. */
export interface ImageEditorSettings {
  /** Without one, images are kept as data URLs. */
  upload?: ImageUpload;
}

const Settings = createContext<ImageEditorSettings>({});

/** Set the upload (the backend) once, for every editor inside. A prop on an editor wins. */
export const ImageEditorProvider = Settings.Provider;

export const useImageEditorSettings = () => useContext(Settings);

/**
 * An {@link ImageUpload} that POSTs the image to `endpoint` as multipart form data, and
 * takes the stored address from the answer: JSON with a `url` (or `src`), or the text
 * itself.
 *
 * ```ts
 * uploadTo('/api/avatars', { headers: { authorization: `Bearer ${token}` } })
 * ```
 */
export function uploadTo(
  endpoint: string,
  {
    field = 'file',
    headers,
    credentials = 'same-origin',
    fetch: doFetch = globalThis.fetch,
  }: {
    /** The form field the image goes in. */
    field?: string;
    headers?: Record<string, string>;
    credentials?: RequestCredentials;
    fetch?: typeof globalThis.fetch;
  } = {},
): ImageUpload {
  return async (image, info) => {
    const body = new FormData();
    const ext = info.type === 'image/webp' ? 'webp' : 'png';
    body.set(field, image, `${info.kind}.${ext}`);
    body.set('width', String(info.width));
    body.set('height', String(info.height));
    const response = await doFetch(endpoint, { method: 'POST', body, headers, credentials });
    if (!response.ok) {
      throw new Error((await response.text()) || `The upload failed (${response.status})`);
    }
    const text = await response.text();
    try {
      const json = JSON.parse(text) as { url?: string; src?: string };
      const url = json.url ?? json.src;
      if (url) return url;
    } catch {
      // Not JSON: the address as text.
    }
    if (!text.trim()) throw new Error('The upload gave no address');
    return text.trim();
  };
}

/** Read a blob as a data URL: what the editor keeps when there's no upload. */
export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });
}
