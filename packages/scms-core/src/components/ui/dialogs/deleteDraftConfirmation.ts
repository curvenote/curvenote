import { capitalize } from '../../../utils/stringReplacements.js';

type DeleteDraftConfirmation = { title: string; description: string };

export function deleteDraftConfirmation(
  objectLabel: string,
  draftTitle: string,
): DeleteDraftConfirmation {
  return {
    title: `Delete Draft ${capitalize(objectLabel)}`,
    description: `Are you sure you want to delete the draft ${objectLabel} "${draftTitle}"? This action cannot be undone.`,
  };
}
