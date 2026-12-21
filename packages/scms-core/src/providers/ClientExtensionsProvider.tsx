'use client';

import { createContext, useContext } from 'react';
import type { ClientExtension } from '../modules/extensions/types.js';

const ClientExtensionsContext = createContext<ClientExtension[]>([]);

/**
 * The app's client extensions, for routes that live in an extension package and can't import the
 * app's own list (a site's submission page builds its check services from them).
 */
export function ClientExtensionsProvider({
  extensions,
  children,
}: {
  extensions: ClientExtension[];
  children: React.ReactNode;
}) {
  return (
    <ClientExtensionsContext.Provider value={extensions}>
      {children}
    </ClientExtensionsContext.Provider>
  );
}

/** The client extensions the app provides; empty outside a `ClientExtensionsProvider`. */
export function useClientExtensions(): ClientExtension[] {
  return useContext(ClientExtensionsContext);
}
