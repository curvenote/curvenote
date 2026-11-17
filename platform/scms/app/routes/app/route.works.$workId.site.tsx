import { Outlet } from 'react-router';

export function loader() {
  return null;
}

export default function WorkSiteRoute() {
  // `contents`: a draft draws its own steps menu, which must sit beside its <main> in the app
  // layout's flex row.
  return (
    <div data-name="work-site-route" className="contents">
      <Outlet />
    </div>
  );
}
