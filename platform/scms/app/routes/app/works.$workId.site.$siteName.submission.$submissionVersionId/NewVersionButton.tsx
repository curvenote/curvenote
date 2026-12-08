import { ui } from '@curvenote/scms-core';
import { useCreateWorkVersion } from '../works.$workId/useCreateWorkVersion';

type NewVersionButtonProps = Parameters<typeof useCreateWorkVersion>[0];

export function NewVersionButton(props: NewVersionButtonProps) {
  const { label, start, busy } = useCreateWorkVersion(props);
  return (
    <ui.Button type="button" onClick={start} disabled={busy}>
      {label}
    </ui.Button>
  );
}
