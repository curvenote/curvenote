import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { FolderUp, Upload } from 'lucide-react';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/cn.js';

const FOLDER_INPUT = { webkitdirectory: '' } as InputHTMLAttributes<HTMLInputElement>;

type DropBarProps = { onFiles: (files: File[]) => void };

function DropBar({ onFiles }: DropBarProps) {
  return (
    <ui.Dropzone
      maxFiles={0}
      onDrop={onFiles}
      onError={(error) => ui.toastError(error.message)}
      className="flex-row gap-3 justify-between px-4 py-2 border-dashed"
    >
      <span className="flex gap-2 items-center text-sm font-normal text-muted-foreground">
        <Upload className="w-4 h-4" aria-hidden />
        Drop more files or a folder
      </span>
      <span className={ui.buttonVariants({ variant: 'outline', size: 'sm' })}>Choose files</span>
    </ui.Dropzone>
  );
}

type FilesDropZoneProps = {
  compact: boolean;
  onFiles: (files: File[]) => void;
};

export function FilesDropZone({ compact, onFiles }: FilesDropZoneProps) {
  function chooseFolder(event: ChangeEvent<HTMLInputElement>) {
    onFiles(Array.from(event.target.files ?? []));
    event.target.value = '';
  }

  if (compact) {
    return <DropBar onFiles={onFiles} />;
  }

  return (
    <div className="flex flex-col gap-2">
      <ui.Dropzone
        maxFiles={0}
        onDrop={onFiles}
        onError={(error) => ui.toastError(error.message)}
        className="gap-2 border-dashed"
      >
        <Upload className="w-5 h-5 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium whitespace-normal">
          Drop the article's files or a whole folder here
        </span>
        <span className="text-xs font-normal whitespace-normal text-muted-foreground">
          Or click to choose files. Each file gets a slot you can change below.
        </span>
      </ui.Dropzone>
      <label
        className={cn(
          ui.buttonVariants({ variant: 'ghost', size: 'sm' }),
          'self-start cursor-pointer focus-within:outline-2 outline-primary outline-offset-2',
        )}
      >
        <FolderUp className="w-4 h-4" aria-hidden />
        Choose a folder
        <input type="file" className="sr-only" multiple onChange={chooseFolder} {...FOLDER_INPUT} />
      </label>
    </div>
  );
}
