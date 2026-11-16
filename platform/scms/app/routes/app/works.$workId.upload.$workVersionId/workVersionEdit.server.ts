import type { AuthorFieldMetadata } from '@curvenote/scms-core';
import type { SecureContext } from '@curvenote/scms-server';
import {
  withValidFormData,
  answerAuthorLookup,
  isAuthorLookupIntent,
  updateWorkVersionTitle,
  updateWorkVersionAuthors,
  updateWorkVersionAuthorMetadata,
} from '@curvenote/scms-server';
import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import type { WorkUploadTarget } from './validateUpload.server';
import { handleWorkVersionFiles } from './workVersionFiles.server';
import { handleWorkVersionPreviews } from './workVersionPreviews.server';

export const uploadFlowFields = {
  force: zfd.text(z.enum(['true', 'false'])).optional(),
  uploadFlowTrigger: zfd
    .text(z.enum(['auto', 'manual_preview_retry', 'manual_extract_rerun']))
    .optional(),
};

const WorkVersionEditSchema = zfd.formData({
  intent: z.enum([
    'stage',
    'complete',
    'remove',
    'update-title',
    'update-authors',
    'update-author-metadata',
    'search-orcid',
    'search-orcid-by-id',
    'fetch-orcid',
    'search-ror',
    'fetch-previews',
    'fetch-preview-figures',
    'extract-metadata',
    'clear-extracted-metadata',
  ]),
  slot: zfd.text(z.string().min(1)).optional(),
  completedFiles: zfd.text(z.string()).optional(),
  path: zfd.text(z.string()).optional(),
  ...uploadFlowFields,
  title: zfd.text(z.string().default('')),
  authors: zfd.text(z.string()).optional(),
  authorMetadata: zfd.text(z.string()).optional(),
  q: zfd.text(z.string()).optional(),
  orcid: zfd.text(z.string()).optional(),
});

type WorkVersionEditPayload = z.infer<typeof WorkVersionEditSchema>;

export function parseAuthorFieldMetadata(raw: string | undefined): AuthorFieldMetadata | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AuthorFieldMetadata>;
    return {
      authors: Array.isArray(parsed.authors) ? parsed.authors : [],
      affiliations: Array.isArray(parsed.affiliations) ? parsed.affiliations : [],
    };
  } catch {
    return null;
  }
}

export async function handleWorkVersionEdit(
  ctx: SecureContext,
  target: WorkUploadTarget,
  formData: FormData,
) {
  const { workVersionId } = target;

  try {
    const payload = WorkVersionEditSchema.parse(formData);
    console.log('payload', payload);
  } catch {
    return data({ error: { type: 'general', message: 'Invalid form data' } }, { status: 400 });
  }

  return withValidFormData(
    WorkVersionEditSchema,
    formData,
    async (payload: WorkVersionEditPayload) => {
      const {
        intent: uploadIntent,
        slot,
        title,
        authors,
        authorMetadata,
        path: targetPath,
        force,
        uploadFlowTrigger,
      } = payload;

      if (isAuthorLookupIntent(uploadIntent)) {
        return answerAuthorLookup(uploadIntent, formData);
      }

      if (uploadIntent === 'update-title') {
        const titleValue = title !== undefined ? title : '';
        console.log('updateWorkVersionTitle', workVersionId, 'title:', titleValue);
        return updateWorkVersionTitle(workVersionId, titleValue);
      }

      if (uploadIntent === 'update-authors') {
        const authorsValue = authors ?? '';
        return updateWorkVersionAuthors(workVersionId, authorsValue);
      }

      if (uploadIntent === 'update-author-metadata') {
        const parsed = parseAuthorFieldMetadata(authorMetadata);
        if (!parsed) {
          return data(
            { error: { type: 'general', message: 'Invalid author metadata payload' } },
            { status: 400 },
          );
        }
        return updateWorkVersionAuthorMetadata(workVersionId, parsed);
      }

      switch (uploadIntent) {
        case 'fetch-previews':
        case 'fetch-preview-figures':
        case 'extract-metadata':
        case 'clear-extracted-metadata':
          return handleWorkVersionPreviews(ctx, target, {
            intent: uploadIntent,
            path: targetPath,
            force,
            uploadFlowTrigger,
          });
        default:
          return handleWorkVersionFiles(ctx, target, { intent: uploadIntent, slot, formData });
      }
    },
  );
}
