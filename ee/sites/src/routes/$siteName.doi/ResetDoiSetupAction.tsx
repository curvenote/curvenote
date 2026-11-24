import type { FetcherWithComponents } from 'react-router';
import { DoiConfirmAction } from './DoiConfirmAction.js';
import type { DoiActionData } from './doi.utils.js';

type ResetDoiSetupActionProps = {
  occ: number;
  description: string;
  fetcher: FetcherWithComponents<DoiActionData>;
};

export function ResetDoiSetupAction({ occ, description, fetcher }: ResetDoiSetupActionProps) {
  return (
    <DoiConfirmAction
      intent="reset"
      occ={occ}
      confirmTitle="Reset DOI setup?"
      confirmDescription={description}
      buttonLabel="Reset DOI setup"
      confirmVariant="destructive"
      fetcher={fetcher}
    />
  );
}
