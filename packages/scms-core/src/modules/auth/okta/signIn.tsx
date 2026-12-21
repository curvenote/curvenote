import { cn } from '../../../utils/cn.js';
import icon from './icon.svg';
import { LoginUI } from './ui.js';

function Mark({ className }: { className?: string }) {
  return <img src={icon} alt="" aria-hidden className={cn('dark:invert', className)} />;
}

export const signIn = { LoginUI, label: 'Okta', Mark };
