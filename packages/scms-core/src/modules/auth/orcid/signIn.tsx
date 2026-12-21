import { OrcidIcon } from '@scienceicons/react/24/solid';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <OrcidIcon className={className} style={{ color: '#A6CE39' }} aria-hidden />;
}

export const signIn = { LoginUI, label: 'ORCID', Mark };
