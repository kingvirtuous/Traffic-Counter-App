/**
 * Traffic Count — Database Layer Barrel & Initializer
 */

import { getDatabase } from './connection';
import { runMigrations } from './migrations';

let initPromise: Promise<void> | null = null;

export async function initializeDatabase(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = await getDatabase();
      await runMigrations(db);
    })();
  }
  return initPromise;
}

export { getDatabase, closeDatabase, DATABASE_NAME } from './connection';
export { runMigrations } from './migrations';
export { seedDemoData, clearAllDatabaseData } from './seed';
export type { SeedResult } from './seed';

export * from './repositories/sessionRepository';
export * from './repositories/countEventRepository';
export * from './repositories/hourlySummaryRepository';
export * from './repositories/reportRepository';
export * from './repositories/settingsRepository';
