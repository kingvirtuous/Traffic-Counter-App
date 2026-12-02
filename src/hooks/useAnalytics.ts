/**
 * Traffic Count — useAnalytics Hook
 */

import { useCallback, useEffect, useState } from 'react';
import { AnalyticsBundle, getAnalyticsForRange } from '@/src/services';
import { DateRange } from '@/src/types';
import { useDatabaseChangeTick } from './useDatabase';

export function useAnalytics(range: DateRange) {
  const [analytics, setAnalytics] = useState<AnalyticsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAnalyticsForRange(range);
      setAnalytics(data);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  return { analytics, loading, refresh };
}
