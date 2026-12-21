import * as React from 'react';
import { Toaster as LibraryToaster } from '@curvenote/design/sonner';
import { useTheme } from '../../providers/ThemeProvider.js';

/**
 * The library's toaster, following the SCMS's light or dark theme, in the bottom-right corner
 * (set here so a change to the library's default doesn't move SCMS toasts).
 */
function Toaster(props: React.ComponentProps<typeof LibraryToaster>) {
  const [theme] = useTheme();
  return (
    <LibraryToaster
      theme={theme === 'dark' ? 'dark' : 'light'}
      position="bottom-right"
      {...props}
    />
  );
}

export { Toaster };
