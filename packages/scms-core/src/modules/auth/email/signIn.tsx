import { Mail } from 'lucide-react';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <Mail className={className} aria-hidden />;
}

export const signIn = { LoginUI, label: 'email', Mark };
