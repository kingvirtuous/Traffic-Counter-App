/**
 * Traffic Count — useSettings Hook
 */

import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  getSettings,
  resetSettings,
  updateSettings,
} from '@/src/database';
import { AppSettings } from '@/src/types';
import { notifyDatabaseChanged, useDatabaseChangeTick } from './useDatabase';

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const tick = useDatabaseChangeTick();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSettings();
      setSettings(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, tick]);

  const saveSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const updated = await updateSettings(partial);
    setSettings(updated);
    notifyDatabaseChanged();
    return updated;
  }, []);

  const reset = useCallback(async () => {
    const defaults = await resetSettings();
    setSettings(defaults);
    notifyDatabaseChanged();
    return defaults;
  }, []);

  return { settings, loading, refresh, updateSettings: saveSettings, resetSettings: reset };
}
