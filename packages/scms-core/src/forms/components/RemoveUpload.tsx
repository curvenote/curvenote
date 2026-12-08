import { useEffect, useRef } from 'react';
import { useFetcher } from 'react-router';

type RemoveData = { error?: { message?: string } | string };

function removeFailure(data: RemoveData): string | undefined {
  const { error } = data;
  if (!error) {
    return undefined;
  }
  if (typeof error === 'string') {
    return error;
  }
  return error.message ?? 'Could not remove the file';
}

type RemoveUploadProps = {
  path: string;
  slot: string;
  onSettled: (failed: string | undefined) => void;
};

export function RemoveUpload({ path, slot, onSettled }: RemoveUploadProps) {
  const fetcher = useFetcher<RemoveData>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    fetcher.submit({ intent: 'remove', slot, path }, { method: 'post' });
  }, [fetcher, path, slot]);

  useEffect(() => {
    if (!started.current || fetcher.state !== 'idle' || !fetcher.data) {
      return;
    }
    onSettled(removeFailure(fetcher.data));
  }, [fetcher.state, fetcher.data]);

  return null;
}
