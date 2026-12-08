import { useState } from 'react';
import { useActionData, useLocation } from 'react-router';

export function useSavedKey(): string {
  const { key } = useLocation();
  const actionData = useActionData<{ error?: unknown }>();
  const [savedKey, setSavedKey] = useState(key);
  if (!actionData?.error && key !== savedKey) {
    setSavedKey(key);
  }
  if (actionData?.error) {
    return savedKey;
  }
  return key;
}
