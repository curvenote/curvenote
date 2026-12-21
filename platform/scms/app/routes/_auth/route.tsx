import { type MetaFunction, Outlet } from 'react-router';
import { AuthFrame, useOwnFrame } from './AuthFrame';

export const meta: MetaFunction = ({ matches }) => {
  const { data } = matches.find(({ id }) => id === 'root') as {
    data: { clientSideConfig: { branding?: { title?: string } } };
  };
  const { branding } = data.clientSideConfig;
  return [
    {
      title: `Login | ${branding?.title ?? 'Curvenote'}`,
    },
  ];
};

export default function Layout() {
  const ownFrame = useOwnFrame();
  if (ownFrame) return <Outlet />;
  return (
    <AuthFrame>
      <Outlet />
    </AuthFrame>
  );
}
