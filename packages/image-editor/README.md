# @curvenote/image-editor

Choose, frame and save an image in the browser: an avatar, a banner, a thumbnail.

The picture shows with a camera on hover. Click it, or drop an image on it, and a dialog
opens to frame it:

- **drag** to center what matters (an edge can come in as far as the middle);
- **zoom** with the slider (it snaps to "just fills the frame"), the scroll wheel, or `+`
  and `−`; arrow keys nudge;
- **a background** behind it where it doesn't fill the frame: a swatch, any color, or
  transparent;
- **replace** it by choosing another, or dropping one on the frame; **remove** it, after
  asking.

It's saved at a size you set, as WebP (PNG in Safari, which can't write WebP from a
canvas), both keeping transparency. Where it goes is up to you: **uploaded** to your
backend, or kept as a **data URL**.

## Use

```tsx
import { ImageEditor } from '@curvenote/image-editor';

<ImageEditor
  src={user.avatar}
  onChange={(src) => saveAvatar(src)} // the new address, or null when removed
  fallback={<Initials />} // shown when there's no image
/>;
```

A banner or a thumbnail: a frame instead of a circle, its aspect, and its saved width.

```tsx
<ImageEditor
  shape="rect"
  aspect={3} // 3:1, fixed: people choose the framing, not the shape
  output={1500} // saved 1500 × 500
  width="100%" // shown full width
  src={banner}
  onChange={setBanner}
  fallback={<EmptyBanner />}
  words={{ title: 'Banner', noun: 'banner', removed: 'The page shows no banner.' }}
/>
```

## Uploading (the backend)

Without an upload, `onChange` gets a data URL. To store images somewhere, give an
`upload`: a function from the image to its address.

```ts
type ImageUpload = (
  image: Blob,
  info: { width: number; height: number; type: string; kind: string },
) => Promise<string>;
```

Set it on one editor with the `upload` prop, or for every editor inside an
`ImageEditorProvider`. The prop wins.

```tsx
import { ImageEditorProvider, uploadTo } from '@curvenote/image-editor';

<ImageEditorProvider value={{ upload: uploadTo('/api/images') }}>
  <App />
</ImageEditorProvider>;
```

`uploadTo(endpoint, options)` POSTs the image as multipart form data (field `file`, named
for its `kind`, with `width` and `height`) and reads the address from the answer: JSON with
a `url` (or `src`), or the text itself. Options: `field`, `headers`, `credentials` and
`fetch`.

While it uploads, Save shows that it's saving. If the upload throws, its message shows in
the dialog, which stays open to try again. Removing an image calls `onChange(null)`: delete
it on your backend there, if you keep it.

## The dialog alone

`ImageCropDialog` is the dialog without the picture, for a trigger of your own: `open`,
the `current` image, an optional dropped `file`, the same `shape`, `aspect`, `output`,
`words` and `upload`, and `onSave` / `onClose`.

## Styling

Tailwind classes with the shadcn tokens (`border-border`, `bg-muted`, `text-foreground`…),
like `@curvenote/ui`, which it uses for tooltips. Point Tailwind's `@source` at this
package so its classes are generated. Corners are square, but for the avatar's circle.
