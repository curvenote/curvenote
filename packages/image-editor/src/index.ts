/**
 * Choose, frame and save an image in the browser: an avatar, a banner, a thumbnail.
 * Drag, zoom and a background in a dialog; saved as WebP (PNG where WebP can't be written)
 * and uploaded where you say, or kept as a data URL.
 */
export {
  ImageEditor,
  ImageCropDialog,
  PHOTO,
  type ImageEditorProps,
  type ImageSource,
  type ImageNoun,
} from './image-editor.js';
export { RemoveImageDialog } from './remove-image-dialog.js';
export {
  ImageEditorProvider,
  useImageEditorSettings,
  uploadTo,
  toDataUrl,
  type ImageUpload,
  type ImageUploadInfo,
  type ImageFraming,
  type ImageEditorSettings,
} from './upload.js';
