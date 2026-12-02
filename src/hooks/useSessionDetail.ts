/**
 * Traffic Count — useSessionDetail Hook
 */

import { useCallback, useEffect, useState } from 'react';
import {
  getSessionDetailData,
  removeSession,
  SessionDetailData,
} from '@/src/services';
import { notifyDatabaseChanged, useDatabaseChangeTick } from './useDatabase';

export function useSessionDetail(sessionId?: string) {
  const [detail, setDetail] = useState<SessionDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const refresh = useCallback(async () => {
    if (!sessionId) {
      setDetail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await getSessionDetailData(sessionId);
      setDetail(data);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  const deleteCurrentSession = useCallback(async () => {
    if (!sessionId) return;
    await removeSession(sessionId);
    notifyDatabaseChanged();
  }, [sessionId]);

  return { detail, loading, refresh, deleteCurrentSession };
}
