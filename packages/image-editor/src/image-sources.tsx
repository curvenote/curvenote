import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ImageSource } from './image-editor.js';

type SourceLoaderOptions = {
  take: (file: File, source: string) => void;
  setError: (message: string | null) => void;
  noun: string;
};

/** Loads a picture from a source; one at a time, and a newer request or `stopLoading` cancels it. */
export function useSourceLoader({ take, setError, noun }: SourceLoaderOptions) {
  const pending = useRef<AbortController | null>(null);
  /** The source being loaded: its button spins and the others wait. */
  const [loadingSource, setLoadingSource] = useState<string | null>(null);

  const stopLoading = () => {
    pending.current?.abort();
    pending.current = null;
    setLoadingSource(null);
  };

  useEffect(() => stopLoading, []);

  const loadSource = async (source: ImageSource) => {
    stopLoading();
    const request = new AbortController();
    pending.current = request;
    setLoadingSource(source.id);
    setError(null);
    try {
      const picture = await source.load(request.signal);
      if (!request.signal.aborted) {
        take(picture, source.id);
      }
    } catch (e) {
      if (!request.signal.aborted) {
        stopLoading();
        setError(e instanceof Error ? e.message : `The ${noun} couldn’t be loaded`);
      }
    }
  };

  return { loadingSource, loadSource, stopLoading };
}

type ImageSourceButtonsProps = {
  heading: string;
  sources: ImageSource[];
  loadingSource: string | null;
  disabled: boolean;
  onPick: (source: ImageSource) => void;
};

export function ImageSourceButtons({
  heading,
  sources,
  loadingSource,
  disabled,
  onPick,
}: ImageSourceButtonsProps) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-xs text-muted-foreground">{heading}</span>
      <div className="flex flex-wrap gap-2">
        {sources.map((source) => (
          <button
            key={source.id}
            type="button"
            disabled={loadingSource !== null || disabled}
            onClick={() => onPick(source)}
            className="inline-flex h-9 items-center gap-1.5 border border-border px-3 text-sm whitespace-nowrap hover:bg-muted disabled:opacity-50"
          >
            {loadingSource === source.id ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <span aria-hidden="true" className="inline-flex empty:hidden">
                {source.icon}
              </span>
            )}
            {source.label}
          </button>
        ))}
      </div>
    </div>
  );
}
