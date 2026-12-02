/**
 * Traffic Count — Database Initialization & Change Notification Hook
 */

import { useEffect, useState } from 'react';
import { initializeDatabase } from '@/src/database';

type Listener = () => void;
const listeners = new Set<Listener>();
let globalChangeTick = 0;

export function notifyDatabaseChanged(): void {
  globalChangeTick += 1;
  listeners.forEach((fn) => fn());
}

export function useDatabaseChangeTick(): number {
  const [tick, setTick] = useState(globalChangeTick);

  useEffect(() => {
    const listener = () => setTick(globalChangeTick);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return tick;
}

export function useDatabase(): { isReady: boolean; error: Error | null } {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let mounted = true;
    initializeDatabase()
      .then(() => {
        if (mounted) setIsReady(true);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  return { isReady, error };
}
