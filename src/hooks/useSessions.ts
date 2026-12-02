/**
 * Traffic Count — useSessions Hook
 */

import { useCallback, useEffect, useState } from 'react';
import { getAllSessions, SessionFilters } from '@/src/database';
import { TrafficSession } from '@/src/types';
import { useDatabaseChangeTick } from './useDatabase';

export function useSessions(filters?: SessionFilters) {
  const [sessions, setSessions] = useState<TrafficSession[]>([]);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const source = filters?.source;
  const status = filters?.status;
  const search = filters?.search;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAllSessions({ source, status, search });
      setSessions(data);
    } finally {
      setLoading(false);
    }
  }, [source, status, search]);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  return { sessions, loading, refresh };
}
