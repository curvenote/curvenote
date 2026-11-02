import { useEffect, useRef, useState } from 'react';

export function useJustSetUp(setUp: boolean): boolean {
  const previous = useRef(setUp);
  const [justSetUp, setJustSetUp] = useState(false);
  useEffect(() => {
    if (!previous.current && setUp) {
      setJustSetUp(true);
    }
    if (!setUp) {
      setJustSetUp(false);
    }
    previous.current = setUp;
  }, [setUp]);
  return justSetUp;
}
