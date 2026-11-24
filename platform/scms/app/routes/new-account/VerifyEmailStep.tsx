import { useLoaderData, useRevalidator } from 'react-router';
import type { UserData } from '@curvenote/scms-core';
import type { LoaderData } from './types';
import { TaskListStep } from './TaskListStep';
import { VERIFIED_PAUSE_MS, VerifyEmailForm } from '../../components/VerifyEmailForm';

/**
 * Signup step: prove the account's email address with a code. Signup can't finish until it's
 * done. Someone who signed up by email has already proved theirs, so it's done for them.
 */
export function VerifyEmailStep({
  title,
  open,
  setOpen,
}: {
  title?: string;
  open?: boolean;
  setOpen?: (open: boolean) => void;
}) {
  const { user } = useLoaderData() as LoaderData;
  const revalidator = useRevalidator();
  const userData = (user.data ?? {}) as UserData;
  const stepData = userData.signup?.steps?.['verify-email'] as
    { completed?: boolean; email?: string } | undefined;
  const collected = userData.signup?.steps?.['data-collection'] as { email?: string } | undefined;
  const completed = stepData?.completed ?? false;

  return (
    <TaskListStep
      completed={completed}
      title={title ?? 'Confirm your email'}
      open={open}
      setOpen={setOpen}
    >
      {completed ? (
        <p className="text-sm">
          Confirmed
          {stepData?.email ? (
            <>
              {' '}
              : <span className="font-medium">{stepData.email}</span>
            </>
          ) : (
            ''
          )}
          .
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            We’ll send a six-digit code to your address, so we know it’s yours.
          </p>
          <VerifyEmailForm
            defaultEmail={collected?.email ?? user.email}
            onVerified={() => setTimeout(() => revalidator.revalidate(), VERIFIED_PAUSE_MS)}
          />
        </div>
      )}
    </TaskListStep>
  );
}
