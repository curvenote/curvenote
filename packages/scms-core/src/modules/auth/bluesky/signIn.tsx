import { BlueskyIcon } from '@scienceicons/react/24/solid';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <BlueskyIcon className={className} style={{ color: '#1185fe' }} aria-hidden />;
}

export const signIn = { LoginUI, label: 'Bluesky', Mark };
