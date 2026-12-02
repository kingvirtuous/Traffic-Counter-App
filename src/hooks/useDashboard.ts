/**
 * Traffic Count — useDashboard Hook
 */

import { useCallback, useEffect, useState } from 'react';
import { DashboardSummary, getDashboardSummary } from '@/src/services';
import { useDatabaseChangeTick } from './useDatabase';

export function useDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getDashboardSummary();
      setSummary(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  return { summary, loading, refresh };
}
