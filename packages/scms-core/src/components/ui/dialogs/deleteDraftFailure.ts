import { plural } from '../../../utils/plural.js';

type DeleteDraftResponse = {
  failed?: number;
  error?: string | { message?: string };
};

export function deleteDraftFailure(
  response: DeleteDraftResponse,
  objectLabel: string,
): string | undefined {
  if (typeof response.error === 'string') {
    return response.error;
  }
  if (response.error?.message) {
    return response.error.message;
  }
  if (response.failed) {
    return `${plural(`%s draft ${objectLabel}(s)`, response.failed)} couldn't be deleted`;
  }
  return undefined;
}
