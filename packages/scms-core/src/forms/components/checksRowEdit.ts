import { createContext, useContext } from 'react';

export const ChecksRowEditContext = createContext<() => void>(() => {});

export function useChecksRowEdit(): () => void {
  return useContext(ChecksRowEditContext);
}
