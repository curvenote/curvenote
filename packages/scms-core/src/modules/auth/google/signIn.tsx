import logo from './logo.svg';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <img src={logo} alt="" aria-hidden className={className} />;
}

export const signIn = { LoginUI, label: 'Google', Mark };
