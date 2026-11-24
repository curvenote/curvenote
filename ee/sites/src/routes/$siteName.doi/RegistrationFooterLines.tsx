import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import { CONTACT_SALES_URL } from './doi.utils.js';

export function ContactSalesLine() {
  return (
    <p className="flex-1 text-sm font-light min-w-64">
      Want DOIs under your organization&apos;s own prefix?{' '}
      <a
        className="text-primary hover:underline"
        href={CONTACT_SALES_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Contact Sales
      </a>{' '}
      to register them with your Crossref account.
    </p>
  );
}

export function ChangePrefixSupportLine() {
  return (
    <p className="flex-1 text-sm font-light text-muted-foreground min-w-64">
      To change the prefix or role,{' '}
      <CurvenoteSupportLink
        title="Change the DOI prefix or Crossref role"
        prompt="Which prefix or role should this Site use, and why?"
        className="text-primary hover:underline"
      >
        contact Curvenote support
      </CurvenoteSupportLink>
      .
    </p>
  );
}
