import { useNavigate, useFetcher } from 'react-router';
import { useEffect } from 'react';

type CreateWorkVersionOptions = {
  workBasePath: string;
  canResumeDraft: boolean;
  resumeDraftVersionId?: string;
  resumeDraftUploadPath?: string;
};

type CreateWorkVersionResult = {
  intent?: string;
  success?: boolean;
  workId?: string;
  workVersionId?: string;
  redirectPath?: string;
};

export function useCreateWorkVersion({
  workBasePath,
  canResumeDraft,
  resumeDraftVersionId,
  resumeDraftUploadPath,
}: CreateWorkVersionOptions) {
  const navigate = useNavigate();
  const fetcher = useFetcher<CreateWorkVersionResult>();

  const label = canResumeDraft ? 'Resume Draft Version' : 'Create new version';

  const start = () => {
    if (canResumeDraft && resumeDraftVersionId) {
      navigate(
        resumeDraftUploadPath ?? `${workBasePath}/upload/${resumeDraftVersionId}?from=details`,
      );
      return;
    }
    const formData = new FormData();
    formData.append('intent', 'create-new-version');
    fetcher.submit(formData, { method: 'post', action: workBasePath });
  };

  useEffect(() => {
    if (
      fetcher.data &&
      'intent' in fetcher.data &&
      fetcher.data.intent === 'create-new-version' &&
      fetcher.state === 'idle'
    ) {
      if ('success' in fetcher.data && fetcher.data.success && fetcher.data.workId) {
        if (fetcher.data.redirectPath) {
          navigate(fetcher.data.redirectPath);
          return;
        }
        if (fetcher.data.workVersionId) {
          navigate(`${workBasePath}/upload/${fetcher.data.workVersionId}?from=details`);
        }
      }
    }
  }, [fetcher.state, fetcher.data, navigate, workBasePath]);

  return { label, start, busy: fetcher.state !== 'idle' };
}
