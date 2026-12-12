import { useCallback, useEffect, useState } from 'react';

export function useOnlineStatus() {
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOffline] = useState(false);

  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const recheckOnline = useCallback(async (): Promise<boolean> => {
    try {
      const resp = await fetch('/api/auth/verification-status', {
        method: 'GET',
        cache: 'no-store',
      });
      if (resp.ok) {
        setBrowserOnline(true);
        return true;
      }
    } catch {
      // still offline
    }
    const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
    setBrowserOnline(navOnline);
    return navOnline;
  }, []);

  return {
    isOnline: browserOnline && !simulatedOffline,
    browserOnline,
    simulatedOffline,
    setSimulatedOffline,
    recheckOnline,
  };
}
