/**
 * Traffic Count — SQLite Schema Migrations
 */

import type { SQLiteDatabase } from 'expo-sqlite';

const CURRENT_SCHEMA_VERSION = 1;

export async function runMigrations(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER NOT NULL
    );
  `);

  const row = await db.getFirstAsync<{ version: number }>(
    'SELECT version FROM schema_version LIMIT 1;'
  );
  const currentVersion = row?.version ?? 0;

  if (currentVersion < 1) {
    await migrateV1(db);
    if (row) {
      await db.runAsync('UPDATE schema_version SET version = ?;', [
        CURRENT_SCHEMA_VERSION,
      ]);
    } else {
      await db.runAsync('INSERT INTO schema_version (version) VALUES (?);', [
        CURRENT_SCHEMA_VERSION,
      ]);
    }
  }
}

async function migrateV1(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS traffic_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        stationId TEXT NOT NULL,
        locationName TEXT NOT NULL,
        corridor TEXT,
        startTime TEXT NOT NULL,
        endTime TEXT,
        durationMinutes REAL NOT NULL DEFAULT 0,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        totalVehicles INTEGER NOT NULL DEFAULT 0,
        cars INTEGER NOT NULL DEFAULT 0,
        motorcycles INTEGER NOT NULL DEFAULT 0,
        buses INTEGER NOT NULL DEFAULT 0,
        trucks INTEGER NOT NULL DEFAULT 0,
        confidenceAvg REAL NOT NULL DEFAULT 0,
        duplicatesSuppressed INTEGER NOT NULL DEFAULT 0,
        syncStatus TEXT NOT NULL DEFAULT 'local',
        direction TEXT NOT NULL DEFAULT 'bidirectional',
        notes TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_startTime
        ON traffic_sessions(startTime DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_status
        ON traffic_sessions(status);

      CREATE TABLE IF NOT EXISTS count_events (
        id TEXT PRIMARY KEY NOT NULL,
        sessionId TEXT NOT NULL,
        trackingId INTEGER NOT NULL,
        timestamp TEXT NOT NULL,
        vehicleCategory TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 100,
        direction TEXT NOT NULL DEFAULT 'inbound',
        crossingLineId INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY (sessionId) REFERENCES traffic_sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_events_session
        ON count_events(sessionId);
      CREATE INDEX IF NOT EXISTS idx_events_timestamp
        ON count_events(timestamp);
      CREATE INDEX IF NOT EXISTS idx_events_debounce
        ON count_events(sessionId, trackingId, timestamp);

      CREATE TABLE IF NOT EXISTS hourly_summaries (
        id TEXT PRIMARY KEY NOT NULL,
        sessionId TEXT NOT NULL,
        hour INTEGER NOT NULL,
        totalVehicles INTEGER NOT NULL DEFAULT 0,
        cars INTEGER NOT NULL DEFAULT 0,
        motorcycles INTEGER NOT NULL DEFAULT 0,
        buses INTEGER NOT NULL DEFAULT 0,
        trucks INTEGER NOT NULL DEFAULT 0,
        inbound INTEGER NOT NULL DEFAULT 0,
        outbound INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (sessionId) REFERENCES traffic_sessions(id) ON DELETE CASCADE,
        UNIQUE(sessionId, hour)
      );

      CREATE INDEX IF NOT EXISTS idx_hourly_session
        ON hourly_summaries(sessionId, hour);

      CREATE TABLE IF NOT EXISTS generated_reports (
        id TEXT PRIMARY KEY NOT NULL,
        filename TEXT NOT NULL,
        sessionId TEXT,
        format TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        fileSize TEXT NOT NULL,
        fileSizeBytes INTEGER NOT NULL DEFAULT 0,
        recordCount INTEGER NOT NULL DEFAULT 0,
        badge TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_reports_createdAt
        ON generated_reports(createdAt DESC);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
  });
}
