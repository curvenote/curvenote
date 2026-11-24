import type { ComponentType, SVGProps } from 'react';
import {
  FileArchive,
  FileBadge,
  FilePen,
  FileSpreadsheet,
  FileText,
  ImageIcon,
  NotebookText,
  Package,
  Video,
} from 'lucide-react';
import type { WorkVersionContentKind } from './contentKinds';

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

function plural(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** How each kind of content is shown: its icon, a short label, and a count in words. */
export const CONTENT_KIND_DISPLAY: Record<
  WorkVersionContentKind,
  { icon: IconComponent; label: string; describe: (count: number) => string }
> = {
  myst: {
    icon: Package,
    label: 'Curvenote Web Package',
    describe: () => 'Curvenote Web Package',
  },
  pdf: { icon: FileBadge, label: 'PDF', describe: (n) => plural(n, 'PDF', 'PDFs') },
  docx: {
    icon: FilePen,
    label: 'Word',
    describe: (n) => plural(n, 'Word document', 'Word documents'),
  },
  image: { icon: ImageIcon, label: 'Image', describe: (n) => plural(n, 'image', 'images') },
  video: { icon: Video, label: 'Video', describe: (n) => plural(n, 'video', 'videos') },
  spreadsheet: {
    icon: FileSpreadsheet,
    label: 'Spreadsheet',
    describe: (n) => plural(n, 'spreadsheet', 'spreadsheets'),
  },
  notebook: {
    icon: NotebookText,
    label: 'Jupyter notebook',
    describe: (n) => plural(n, 'Jupyter notebook', 'Jupyter notebooks'),
  },
  zip: { icon: FileArchive, label: 'Zip', describe: (n) => plural(n, 'zip file', 'zip files') },
  other: { icon: FileText, label: 'File', describe: (n) => plural(n, 'other file', 'other files') },
};
