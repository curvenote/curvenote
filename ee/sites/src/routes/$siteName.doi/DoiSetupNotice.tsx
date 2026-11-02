import { Link } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { DOI_ELIGIBLE_KINDS_ID } from './DoiEligibleKindsCard.js';
import type { DoiSetupNotice as Notice } from './setupNotice.js';

type BackToArticleProps = {
  url: string;
  primary: boolean;
};

function BackToArticle({ url, primary }: BackToArticleProps) {
  return (
    <ui.Button asChild size="sm" variant={primary ? 'default' : 'outline'}>
      <Link to={url}>Back to your article</Link>
    </ui.Button>
  );
}

type DoiSetupNoticeProps = {
  notice: Notice;
  siteTitle: string;
};

export function DoiSetupNotice({ notice, siteTitle }: DoiSetupNoticeProps) {
  if (!notice) {
    return null;
  }
  switch (notice.kind) {
    case 'return_after_setup':
      return (
        <ui.SimpleAlert
          type="info"
          size="compact"
          message="When you’re done, we’ll take you back to your article."
        />
      );
    case 'choose_kinds':
      return (
        <ui.SimpleAlert
          type="info"
          size="compact"
          message={
            <>
              <strong className="not-prose">One more step:</strong> choose which kinds of
              submissions get DOIs.
            </>
          }
          action={
            <ui.Button asChild size="sm" variant="outline">
              <a href={`#${DOI_ELIGIBLE_KINDS_ID}`}>Choose kinds</a>
            </ui.Button>
          }
        />
      );
    case 'set_up':
      return (
        <ui.SimpleAlert
          type="success"
          message={
            <>
              <strong className="not-prose">You’re set up.</strong> Eligible articles on {siteTitle}{' '}
              can now get DOIs.
            </>
          }
          action={notice.backUrl && <BackToArticle url={notice.backUrl} primary />}
        />
      );
    case 'awaiting_role':
      return (
        <ui.SimpleAlert
          type="info"
          size="compact"
          message="Your prefix is saved. DOIs can be registered once Curvenote links your Crossref role."
          action={<BackToArticle url={notice.backUrl} primary={false} />}
        />
      );
  }
}
