import { LEAVE_OUT_SLOT, type FilesAnswers, type WorkFile } from '@curvenote/scms-core/server';

export type AnsweredFile = { path: string; name: string; slot: string; label: string };

export function answeredFiles(
  workFiles: WorkFile[],
  answers: FilesAnswers | undefined,
): AnsweredFile[] {
  return workFiles.flatMap(({ path, name }) => {
    const answer = answers?.files[path];
    if (!answer?.slot || answer.slot === LEAVE_OUT_SLOT) {
      return [];
    }
    return [{ path, name, slot: answer.slot, label: answer.label }];
  });
}
