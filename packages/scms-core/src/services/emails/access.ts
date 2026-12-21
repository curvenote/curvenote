import { messageTree } from './brand.js';
import type { ScmsBrandEmailProps } from './brand.js';

export type AccessMessage = {
  target: string;
  roleName: string;
  inviter?: string;
  recipientName?: string;
};

export function accessTree({
  recipientName,
  inviter,
  target,
  roleName,
}: AccessMessage): ScmsBrandEmailProps['tree'] {
  return messageTree([
    [`Hi ${recipientName?.trim() || DEFAULT_GREETING_NAME},`],
    [
      inviter ? `${inviter} added you to ` : 'You’ve been added to ',
      { strong: target },
      ` as ${roleName}. You have access now: there’s nothing to accept.`,
    ],
  ]);
}

export function accessDetails({
  label,
  target,
  roleName,
  inviter,
}: Omit<AccessMessage, 'recipientName'> & { label: string }) {
  return [
    { label, value: target, primary: true },
    { label: 'Your role', value: roleName },
    ...(inviter ? [{ label: 'Added by', value: inviter }] : []),
  ];
}

const DEFAULT_GREETING_NAME = 'there';
