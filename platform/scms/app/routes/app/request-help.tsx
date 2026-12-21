import { data } from 'react-router';
import type { Route } from './+types/request-help';
import { requireScopes, withAppContext, sanitizeUserInput } from '@curvenote/scms-server';
import { app, KnownResendEvents } from '@curvenote/scms-core';
import { helpRequestEmailSubject } from '@curvenote/scms-core/server';

export async function loader() {
  // This route only handles POST requests
  console.error('This route only handles POST requests');
  return data({}, { status: 405 });
}

export function shouldRevalidate() {
  // Prevent revalidation after help request submissions to avoid closing dialogs
  return false;
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppContext(args);
  // USER and SERVICE hold app:help:request; a system admin passes through the bypass
  requireScopes(ctx.user, [app.help.request]);

  const formData = await args.request.formData();
  const rawMessage = formData.get('message') as string;
  const currentPage = formData.get('currentPage') as string | null;
  const intent = formData.get('intent') as string | null;
  const siteTitle = formData.get('siteTitle') as string | null;

  if (!rawMessage) {
    return data({ success: false, error: 'Missing required fields' }, { status: 400 });
  }

  // Sanitize and validate message
  const message = sanitizeUserInput(rawMessage, 2000);
  if (!message.trim()) {
    return data({ success: false, error: 'Message cannot be empty' }, { status: 400 });
  }

  const supportEmail = ctx.$config.app?.branding?.supportEmail;
  if (!supportEmail) {
    console.error('Support email not configured');
    return data({ success: false, error: 'Support email not configured' }, { status: 500 });
  }

  const userName = ctx.user.display_name || 'Unknown User';
  const userEmail = ctx.user.email || undefined;
  const computeSiteTitle = siteTitle ? sanitizeUserInput(siteTitle, 200) : '';
  const subject =
    intent === 'compute-upsell' && computeSiteTitle
      ? `Adding Compute to ${computeSiteTitle}`
      : helpRequestEmailSubject(userName, {
          ...ctx.$config.app?.branding,
          title: ctx.$config.app?.branding?.title || ctx.$config.name,
        });

  try {
    await ctx.sendEmail({
      eventType: KnownResendEvents.HELP_REQUEST,
      to: supportEmail,
      subject,
      templateProps: {
        userName,
        userEmail,
        message,
        currentPage: currentPage ? sanitizeUserInput(currentPage, 500) || undefined : undefined,
      },
      ignoreUnsubscribe: true,
    });

    return data({ success: true });
  } catch (error) {
    console.error('Failed to send help request email:', error);
    return data({ success: false, error: 'Failed to send email' }, { status: 500 });
  }
}
