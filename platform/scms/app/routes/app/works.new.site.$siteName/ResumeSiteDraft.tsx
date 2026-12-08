import { useEffect } from 'react';
import { useFetcher, useNavigate } from 'react-router';
import { MainWrapper, PageFrame, plural, siteSubmissionStartPath, ui } from '@curvenote/scms-core';
import type { DraftInProgress } from './draftsInProgress.server';
import type { action } from './route';

type ResumeSiteDraftProps = { siteName: string };

function draftDetail(draft: DraftInProgress): string {
  return `At ${draft.stepTitle} · ${draft.fileCount} ${plural('file(s)', draft.fileCount)}`;
}

export function ResumeSiteDraft({ siteName }: ResumeSiteDraftProps) {
  const navigate = useNavigate();
  const fetcher = useFetcher<typeof action>();
  const startPath = siteSubmissionStartPath(siteName);
  const message = fetcher.data && 'error' in fetcher.data ? fetcher.data.error.message : undefined;

  useEffect(() => {
    if (message) {
      ui.toastError(message);
    }
  }, [message]);

  return (
    <MainWrapper>
      <PageFrame className="mx-auto max-w-3xl"> </PageFrame>
      <ui.ResumeDraftWorkDialog<DraftInProgress>
        isOpen
        onClose={() => navigate('/app/works')}
        onCreateNew={() =>
          fetcher.submit({ intent: 'start-new' }, { method: 'post', action: startPath })
        }
        onResume={(draft) => navigate(draft.path, { replace: true })}
        fetchAction={startPath}
        deleteAction={startPath}
        title="Resume Previous Submission"
        createButtonLabel="Create New Submission"
        objectLabel="submission"
        resumeButtonLabel="Resume submission"
        renderItemDetails={(draft) => <span>{draftDetail(draft)}</span>}
      />
    </MainWrapper>
  );
}
