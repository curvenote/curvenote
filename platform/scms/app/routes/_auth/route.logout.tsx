import type { ActionFunction, MetaFunction } from 'react-router';
import { redirect, Form, Link, useNavigation } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { ClientDeploymentConfig } from '@curvenote/scms-core';
import { sessionStorageFactory, createLogoutHeaders } from '@curvenote/scms-server';
import { Spinner } from '@curvenote/design/spinner';

export const meta: MetaFunction = ({ matches }) => {
  const { data } = matches.find(({ id }) => id === 'root') as {
    data: { clientSideConfig: ClientDeploymentConfig };
  };
  const { branding } = data.clientSideConfig;
  return [
    {
      title: `Log out | ${branding?.title ?? 'Curvenote'}`,
    },
  ];
};

export const action: ActionFunction = async ({ request }) => {
  const sessionStorage = await sessionStorageFactory();
  const session = await sessionStorage.getSession(request.headers.get('Cookie'));
  const headers = await createLogoutHeaders(sessionStorage, session, request);
  return redirect('/login', { headers });
};

export default function LogoutRoute() {
  const navigation = useNavigation();
  const isSubmitting = navigation.state === 'submitting';

  return (
    <div className="flex items-center justify-center w-full">
      <div className="px-4 space-y-10">
        <div className="space-y-2">
          <h1>Are you sure you want to log out?</h1>
        </div>
        <Form method="POST">
          <ui.Button size="lg" type="submit" disabled={isSubmitting}>
            {isSubmitting && <Spinner data-icon="inline-start" />}
            Log Out
          </ui.Button>
        </Form>
        <Link to="/" className="block ml-2 underline text-foreground">
          No, keep me logged in!
        </Link>
      </div>
    </div>
  );
}
