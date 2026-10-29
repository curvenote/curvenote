import React, { useState } from 'react';

/*
 * The app's menus used to slide in from a button on small screens. They fold to a rail of
 * icons now, on every screen, so these are kept only for callers that still use them.
 */

type MobileContextType = {
  open: boolean;
  setMobileOpen: (value: boolean) => void;
};

const MobileContext = React.createContext<MobileContextType>({
  open: false,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  setMobileOpen: (value: boolean): void => {
    return;
  },
});

/** @deprecated The menus fold to icons instead of sliding in; this only holds a flag. */
export function Mobile({ children }: React.PropsWithChildren) {
  const [open, setMobileOpen] = useState(false);
  return (
    <MobileContext.Provider value={{ open, setMobileOpen }}>{children}</MobileContext.Provider>
  );
}

/** @deprecated The menus fold to icons instead of sliding in. */
export function useMobile() {
  return React.useContext(MobileContext);
}

/** @deprecated The menus fold to icons instead of sliding in: this draws nothing. */
export function MobileControls() {
  return null;
}
