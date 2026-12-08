import { useEffect, useRef } from 'react';
import { useFetcher } from 'react-router';
import type { UploadFileInfo, UploadStagingDTO } from '@curvenote/common';
import type { GeneralError } from '../../backend/types.js';
import { handleFileUpload, submitCompletedFiles } from '../../components/upload/utils.js';
import type { FailedUploads } from '../dropMessages.js';
import type { UploadBatch } from '../filesDrop.js';

type ErrorItem = { path: string; error: string };

type StageData = Partial<UploadStagingDTO> & { error?: GeneralError; error_items?: ErrorItem[] };

type CompleteData = { success?: boolean; error?: GeneralError; error_items?: ErrorItem[] };

type Uploaded = { path: string; content_type: string; size: number; md5: string };

type Settled = { uploaded: Uploaded[]; failed: FailedUploads };

function failedAll(batch: UploadBatch<File>, message: string): FailedUploads {
  return Object.fromEntries(batch.files.map(({ path }) => [path, message]));
}

const READABLE_ERRORS: Record<string, string> = {
  duplicate_file_name: 'a file with this name is already on the work',
  duplicate_file_content: 'the same file is already on the work',
};

function failedItems(items: ErrorItem[] | undefined): FailedUploads {
  return Object.fromEntries(
    (items ?? []).map(({ path, error }) => [path, READABLE_ERRORS[error] ?? error]),
  );
}

function infoOf({ file, path, md5, type }: UploadBatch<File>['files'][number]): Uploaded {
  return { path, content_type: type, size: file.size, md5 };
}

type Progress = (path: string, percent: number) => void;

type Staged = { batch: UploadBatch<File>; staged: StageData; onProgress: Progress };

async function uploadStaged({ batch, staged, onProgress }: Staged): Promise<Settled> {
  const failed = failedItems(staged.error_items);
  const byPath = new Map(batch.files.map((item) => [item.path, item]));
  const cached = (staged.cached_items ?? []).flatMap(({ path }) => {
    const item = byPath.get(path);
    return item ? [infoOf(item)] : [];
  });
  const sent = await Promise.all(
    (staged.upload_items ?? []).map(async ({ path, signed_url, upload }) => {
      const item = byPath.get(path);
      if (!item) {
        return [];
      }
      try {
        await handleFileUpload(
          item.file,
          signed_url,
          path,
          (percent) => onProgress(path, percent),
          upload,
        );
        return [infoOf(item)];
      } catch (error) {
        failed[path] = error instanceof Error ? error.message : 'Upload failed';
        return [];
      }
    }),
  );
  return { uploaded: [...cached, ...sent.flat()], failed };
}

function stageForm(batch: UploadBatch<File>): FormData {
  const form = new FormData();
  form.append('intent', 'stage');
  form.append('slot', batch.slot);
  for (const item of batch.files) {
    const info: UploadFileInfo = {
      path: item.path,
      content_type: item.type,
      md5: item.md5,
      size: item.file.size,
    };
    form.append('files', JSON.stringify(info));
  }
  return form;
}

type SlotUploadProps = {
  batch: UploadBatch<File>;
  onProgress: Progress;
  onSettled: (failed: FailedUploads) => void;
};

export function SlotUpload({ batch, onProgress, onSettled }: SlotUploadProps) {
  const stage = useFetcher<StageData>();
  const complete = useFetcher<CompleteData>();
  const started = useRef(false);
  const failedBefore = useRef<FailedUploads>({});

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    stage.submit(stageForm(batch), { method: 'POST' });
  }, [batch, stage]);

  useEffect(() => {
    if (stage.state !== 'idle' || !stage.data) {
      return;
    }
    if (stage.data.error) {
      onSettled(failedAll(batch, stage.data.error.message));
      return;
    }
    uploadStaged({ batch, staged: stage.data, onProgress }).then(({ uploaded, failed }) => {
      if (uploaded.length === 0) {
        onSettled(failed);
        return;
      }
      failedBefore.current = failed;
      submitCompletedFiles(complete, batch.slot, uploaded);
    });
  }, [stage.state, stage.data]);

  useEffect(() => {
    if (complete.state !== 'idle' || !complete.data) {
      return;
    }
    const failed = { ...failedBefore.current, ...failedItems(complete.data.error_items) };
    if (complete.data.error) {
      onSettled({ ...failedAll(batch, complete.data.error.message), ...failed });
      return;
    }
    onSettled(failed);
  }, [complete.state, complete.data]);

  return null;
}
