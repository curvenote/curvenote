import { Children, type ChangeEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import type { FileUploadConfig } from '../../backend/uploads/schema.js';
import { buttonVariants } from '../ui/button.js';
import { cn } from '../../utils/cn.js';

type WorkFileUploadButtonProps = {
  config: Pick<FileUploadConfig, 'label' | 'description' | 'accept' | 'multiple'>;
  error?: string;
  disabled?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  children?: ReactNode;
};

export function WorkFileUploadButton({
  config,
  error,
  disabled,
  onChange,
  children,
}: WorkFileUploadButtonProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap gap-3 items-center">
        <label
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'cursor-pointer focus-within:outline-2 outline-primary outline-offset-2',
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          <Upload className="w-4 h-4" aria-hidden />
          {config.label}
          <input
            type="file"
            className="sr-only"
            multiple={config.multiple}
            accept={config.accept}
            disabled={disabled}
            onChange={onChange}
          />
        </label>
        {config.description && <span className="text-muted-foreground">{config.description}</span>}
      </div>
      {Children.count(children) > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
      )}
      {error && <p className="text-destructive">{error}</p>}
    </div>
  );
}
