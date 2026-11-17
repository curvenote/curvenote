import type { Route } from './+types/route';
import { data } from 'react-router';
import { unsubscribe, userHasScope, withAppScopedContext } from '@curvenote/scms-server';
import {
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  useDeploymentConfig,
} from '@curvenote/scms-core';
import { actionUpdateNotifications, actionUpdateProfile } from './actionHelpers.server';
import { AccountFacts } from './AccountFacts';
import { EmailAddress } from './EmailAddress';
import { PersonalInformation } from './PersonalInformation';
import { profilePhotoUrl } from '../../../lib/profile-photo.server';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.account.read], {
    redirect: true,
    redirectTo: '/app',
  });
  const user = ctx.user;
  // Email me notifications: what the Email Preferences page showed, for those who could see it.
  const canSeeNotifications = !!user.email && userHasScope(user, scopes.app.settings.emails.read);
  const notifications = canSeeNotifications
    ? {
        on: !(await unsubscribe.dbGetUnsubscribedEmail(user.email!)),
        canChange: userHasScope(user, scopes.app.settings.emails.update),
      }
    : null;
  return {
    user: {
      id: user.id,
      display_name: user.display_name,
      username: user.username,
      email: user.email,
      primaryProvider: user.primaryProvider,
    },
    photo: (await profilePhotoUrl(ctx, user.id)) ?? null,
    canEdit: userHasScope(user, scopes.app.settings.account.update),
    canSeeLinkedAccounts: userHasScope(user, scopes.app.settings.linkedAccounts.read),
    notifications,
  };
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.account.read]);
  const formData = await args.request.formData();
  const intent = formData.get('intent');
  if (intent === 'profile') return actionUpdateProfile(ctx, formData);
  if (intent === 'notifications') return actionUpdateNotifications(ctx, formData);
  return data({ error: { type: 'general', message: 'Unknown intent' } }, { status: 400 });
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('My Account', branding.title) }];
};

/**
 * Settings › My Account: who you are (photo, name, username), your email address and a way to
 * confirm it, whether we email you notifications, and the account's own facts. Email
 * Preferences used to be a page of its own; it's the notifications setting here now, and its
 * old address redirects to it (`settings.emails/route.tsx`).
 */
export default function MyAccount({ loaderData }: Route.ComponentProps) {
  const { user, photo, canEdit, canSeeLinkedAccounts, notifications } = loaderData;
  const { branding } = useDeploymentConfig();
  return (
    <PageFrame
      title="My Account"
      subtitle={`How you appear across ${branding?.title ?? 'the platform'}: on your works, your sites and to the people you work with.`}
      containerClassName="space-y-8"
    >
      <PersonalInformation user={user} photo={photo} canEdit={canEdit} />
      <EmailAddress userId={user.id} email={user.email} notifications={notifications} />
      <AccountFacts
        id={user.id}
        primaryProvider={user.primaryProvider}
        canSeeLinkedAccounts={canSeeLinkedAccounts}
      />
    </PageFrame>
  );
}
