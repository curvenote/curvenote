import { GithubIcon } from '@scienceicons/react/24/solid';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <GithubIcon className={className} aria-hidden />;
}

export const signIn = { LoginUI, label: 'GitHub', Mark };
