/**
 * Traffic Count — useReports Hook
 */

import { useCallback, useEffect, useState } from 'react';
import {
  generateAndSaveReport,
  GenerateReportOptions,
  listReports,
  removeReport,
  shareExistingReport,
} from '@/src/services';
import { GeneratedReport } from '@/src/types';
import { notifyDatabaseChanged, useDatabaseChangeTick } from './useDatabase';

export function useReports() {
  const [reports, setReports] = useState<GeneratedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listReports();
      setReports(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  const generateReport = useCallback(async (options: GenerateReportOptions) => {
    const result = await generateAndSaveReport(options);
    notifyDatabaseChanged();
    return result;
  }, []);

  const shareReport = useCallback(async (report: GeneratedReport) => {
    return shareExistingReport(report);
  }, []);

  const deleteReportItem = useCallback(async (report: GeneratedReport) => {
    await removeReport(report);
    notifyDatabaseChanged();
  }, []);

  return {
    reports,
    loading,
    refresh,
    generateReport,
    shareReport,
    deleteReport: deleteReportItem,
  };
}
