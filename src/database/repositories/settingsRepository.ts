/**
 * Traffic Count — Settings Repository
 * Persists AppSettings in SQLite key-value store.
 */

import {
  DEFAULT_CAMERA_RESOLUTION,
  DEFAULT_CONFIDENCE_THRESHOLD,
  DEFAULT_COUNTING_DIRECTION,
  DEFAULT_DEBOUNCE_WINDOW,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
} from '@/src/constants';
import { AppSettings } from '@/src/types';
import { getDatabase } from '../connection';

export const DEFAULT_SETTINGS: AppSettings = {
  defaultShiftStart: DEFAULT_SHIFT_START,
  defaultShiftEnd: DEFAULT_SHIFT_END,
  debounceWindow: DEFAULT_DEBOUNCE_WINDOW,
  defaultDirection: DEFAULT_COUNTING_DIRECTION,
  confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
  keepScreenAwake: true,
  lowPowerViewfinder: true,
  cameraResolution: DEFAULT_CAMERA_RESOLUTION,
  thermalSafeMode: true,
  cloudSyncEnabled: false,
  remoteEndpoint: 'https://api.traffic-count.local',
};

export async function getSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings;'
  );

  if (rows.length === 0) {
    return { ...DEFAULT_SETTINGS };
  }

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const parseBool = (k: string, fallback: boolean) => {
    const v = map.get(k);
    if (v === undefined) return fallback;
    return v === 'true';
  };
  const parseNum = (k: string, fallback: number) => {
    const v = map.get(k);
    if (v === undefined) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return {
    defaultShiftStart: map.get('defaultShiftStart') ?? DEFAULT_SETTINGS.defaultShiftStart,
    defaultShiftEnd: map.get('defaultShiftEnd') ?? DEFAULT_SETTINGS.defaultShiftEnd,
    debounceWindow: parseNum('debounceWindow', DEFAULT_SETTINGS.debounceWindow),
    defaultDirection:
      (map.get('defaultDirection') as AppSettings['defaultDirection']) ??
      DEFAULT_SETTINGS.defaultDirection,
    confidenceThreshold: parseNum(
      'confidenceThreshold',
      DEFAULT_SETTINGS.confidenceThreshold
    ),
    keepScreenAwake: parseBool('keepScreenAwake', DEFAULT_SETTINGS.keepScreenAwake),
    lowPowerViewfinder: parseBool(
      'lowPowerViewfinder',
      DEFAULT_SETTINGS.lowPowerViewfinder
    ),
    cameraResolution: map.get('cameraResolution') ?? DEFAULT_SETTINGS.cameraResolution,
    thermalSafeMode: parseBool('thermalSafeMode', DEFAULT_SETTINGS.thermalSafeMode),
    cloudSyncEnabled: parseBool('cloudSyncEnabled', DEFAULT_SETTINGS.cloudSyncEnabled),
    remoteEndpoint: map.get('remoteEndpoint') ?? DEFAULT_SETTINGS.remoteEndpoint,
  };
}

export async function updateSettings(
  partial: Partial<AppSettings>
): Promise<AppSettings> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const [key, value] of Object.entries(partial)) {
      if (value !== undefined) {
        await db.runAsync(
          'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
          [key, String(value)]
        );
      }
    }
  });
  return getSettings();
}

export async function resetSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM app_settings;');
  return { ...DEFAULT_SETTINGS };
}
