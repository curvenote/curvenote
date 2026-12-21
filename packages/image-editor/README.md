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
  info: {
    width: number;
    height: number;
    type: string;
    kind: string;
    framing: ImageFraming; // how it was framed: see Reframing later
    original?: () => Promise<Blob>; // the image as chosen, when a new one was
    source?: string; // the ImageSource id it came from: see Other sources
  },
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

## Reframing later

The saved image is the crop, so what was cut off is gone. To let people reframe it later
from the image as they chose it, keep the original and its framing beside the crop:

- `info.original()`, given when a new image was chosen (not when one was reframed), makes
  that image at most 2048 px on its long side: WebP, else JPEG for a JPEG, else PNG. It's
  only made when it's called.
- `info.framing` is how it was framed: `{ zoom, x, y, background }`, its move a share of the
  frame, so it holds at any frame size.

Pass them back as `original`, and the dialog opens on the original, framed as it was saved.
The picture still shows `src`, the crop. A save that only reframed gives no `original()`:
keep the one you have, with the new framing.

```tsx
<ImageEditor
  src={user.avatar}
  original={user.avatarOriginal && { src: user.avatarOriginal, framing: user.avatarFraming }}
  upload={uploadAvatarAndOriginal}
  onChange={setAvatar}
  fallback={<Initials />}
/>
```

## Other sources

Besides a file, the dialog can offer images from elsewhere, such as the photo of an account
the person signed in with. Give `sources`, each a button under the frame:

```ts
type ImageSource = {
  id: string;
  label: string; // "Google", "GitHub"
  icon?: ReactNode; // shown before the label, hidden from screen readers
  load: (signal?: AbortSignal) => Promise<File>; // the image to frame; throw to show the message in the dialog
};
```

`signal` aborts when the loading is no longer wanted (a file was chosen, the dialog closed,
another source was picked): pass it to your `fetch` to stop the request. A late image is
dropped either way. An image saved from a source gives its `id` as `info.source`, so you can
say where the photo came from; a chosen or dropped file gives none.

The heading above the buttons is `words.sources` ("Or use the photo from your account");
without it, "Or use another photo" (with `words.noun`).

| When | What happens | What the user sees |
| --- | --- | --- |
| A source loads | The others and Save wait | Its button spins; Save is disabled |
| A file is chosen or dropped meanwhile | The load is aborted; the file wins | The file is framed; the spinner stops |
| The load fails | The error is shown | Its message, or "The photo couldn’t be loaded" (with `words.noun`); buttons are enabled |
| The dialog is closed mid-load | The load is aborted and its late image ignored | Reopened, no spinner and the current image |
| Save is pressed | Only possible once no source is loading | Save is disabled until the image arrives |

```tsx
<ImageEditor
  src={user.avatar}
  sources={[{ id: 'google', label: 'Google', load: () => fetchGooglePhoto() }]}
  onChange={setAvatar}
  fallback={<Initials />}
/>
```

## Opening it from elsewhere

Pass `open` and `onOpenChange` to control the dialog, for an Edit button beside the
picture. The picture still opens it on a click or a drop, through `onOpenChange(true)`.
Without `open`, the picture opens it itself.

```tsx
const [editing, setEditing] = useState(false);

<button onClick={() => setEditing(true)}>Edit</button>;
<ImageEditor
  open={editing}
  onOpenChange={setEditing}
  src={user.avatar}
  onChange={setAvatar}
  fallback={<Initials />}
/>;
```

`RemoveImageDialog` is the dialog's own "Remove the photo?" confirmation, for a Remove
button of your own: `open`, the `noun`, what is `removed` ("Your initials show in its
place."), and `onRemove` / `onCancel`.

```tsx
<RemoveImageDialog
  open={removing}
  noun="photo"
  removed="Your initials show in its place."
  onCancel={() => setRemoving(false)}
  onRemove={() => {
    setRemoving(false);
    setAvatar(null);
  }}
/>
```

## The dialog alone

`ImageCropDialog` is the dialog without the picture, for a trigger of your own: `open`,
the `current` image and its `framing`, an optional dropped `file`, the same `shape`, `aspect`, `output`,
`words`, `upload` and `sources`, and `onSave` / `onClose`.

## Styling

Tailwind classes with the shadcn tokens (`border-border`, `bg-muted`, `text-foreground`…),
like `@curvenote/ui`, which it uses for tooltips. Point Tailwind's `@source` at this
package so its classes are generated. Corners are square, but for the avatar's circle.
