/**
 * Traffic Count — Demo Data Seeder
 * Populates SQLite with sample traffic sessions, count events, hourly summaries,
 * and report records for testing and demonstration.
 */

import { VehicleCategory } from '@/src/constants';
import { SAMPLE_REPORTS, SAMPLE_SESSIONS } from '@/src/data/sampleData';
import { getDatabase } from './connection';

export interface SeedResult {
  sessionsAdded: number;
  eventsAdded: number;
  reportsAdded: number;
}

function generateEventsForSession(
  sessionId: string,
  startIso: string,
  durationMinutes: number,
  counts: { cars: number; motorcycles: number; buses: number; trucks: number },
  confidenceAvg: number
) {
  const startMs = new Date(startIso).getTime();
  const durationMs = Math.max(durationMinutes, 60) * 60 * 1000;

  const categories: VehicleCategory[] = [
    ...Array<VehicleCategory>(counts.cars).fill('car'),
    ...Array<VehicleCategory>(counts.motorcycles).fill('motorcycle'),
    ...Array<VehicleCategory>(counts.buses).fill('bus'),
    ...Array<VehicleCategory>(counts.trucks).fill('truck'),
  ];

  const total = categories.length;
  const events: {
    id: string;
    sessionId: string;
    trackingId: number;
    timestamp: string;
    vehicleCategory: VehicleCategory;
    confidence: number;
    direction: 'inbound' | 'outbound';
    crossingLineId: number;
  }[] = [];

  for (let i = 0; i < total; i++) {
    // Deterministic spread across session duration
    const frac = total > 1 ? i / (total - 1) : 0;
    const ts = new Date(startMs + Math.floor(frac * durationMs)).toISOString();
    events.push({
      id: `${sessionId}-evt-${i + 1}`,
      sessionId,
      trackingId: 1000 + i,
      timestamp: ts,
      vehicleCategory: categories[i],
      confidence: Number((confidenceAvg - 1.5 + ((i * 7) % 30) / 10).toFixed(1)),
      direction: i % 10 < 5 ? 'inbound' : 'outbound',
      crossingLineId: 1,
    });
  }

  return events;
}

export async function seedDemoData(): Promise<SeedResult> {
  const db = await getDatabase();

  let sessionsAdded = 0;
  let eventsAdded = 0;
  let reportsAdded = 0;

  // Adjust first sample session to today so Dashboard shows live today metrics
  const todayBase = new Date();
  todayBase.setHours(7, 0, 0, 0);

  const sessionsToSeed = SAMPLE_SESSIONS.map((s, idx) => {
    if (idx === 0) {
      return {
        ...s,
        startTime: todayBase.toISOString(),
        createdAt: todayBase.toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
    return s;
  });

  await db.withTransactionAsync(async () => {
    for (const s of sessionsToSeed) {
      const existing = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM traffic_sessions WHERE id = ?;',
        [s.id]
      );
      if (existing) continue;

      await db.runAsync(
        `INSERT INTO traffic_sessions (
          id, stationId, locationName, corridor, startTime, endTime, durationMinutes,
          source, status, totalVehicles, cars, motorcycles, buses, trucks,
          confidenceAvg, duplicatesSuppressed, syncStatus, direction, notes, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          s.id,
          s.stationId,
          s.locationName,
          s.corridor ?? null,
          s.startTime,
          s.endTime ?? null,
          s.durationMinutes,
          s.source,
          s.status,
          s.totalVehicles,
          s.cars,
          s.motorcycles,
          s.buses,
          s.trucks,
          s.confidenceAvg,
          s.duplicatesSuppressed,
          s.syncStatus,
          s.direction,
          s.notes ?? null,
          s.createdAt,
          s.updatedAt,
        ]
      );
      sessionsAdded += 1;

      const events = generateEventsForSession(
        s.id,
        s.startTime,
        s.durationMinutes,
        {
          cars: s.cars,
          motorcycles: s.motorcycles,
          buses: s.buses,
          trucks: s.trucks,
        },
        s.confidenceAvg
      );

      // Batch insert events in chunks of 100 (8 params * 100 = 800 <= SQLite 999 limit)
      const CHUNK_SIZE = 100;
      const hourlyMap = new Map<
        number,
        {
          total: number;
          cars: number;
          motorcycles: number;
          buses: number;
          trucks: number;
          inbound: number;
          outbound: number;
        }
      >();

      for (let i = 0; i < events.length; i += CHUNK_SIZE) {
        const chunk = events.slice(i, i + CHUNK_SIZE);
        const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const values: (string | number)[] = [];
        for (const evt of chunk) {
          values.push(
            evt.id,
            evt.sessionId,
            evt.trackingId,
            evt.timestamp,
            evt.vehicleCategory,
            evt.confidence,
            evt.direction,
            evt.crossingLineId
          );

          const h = new Date(evt.timestamp).getHours();
          const cur = hourlyMap.get(h) ?? {
            total: 0,
            cars: 0,
            motorcycles: 0,
            buses: 0,
            trucks: 0,
            inbound: 0,
            outbound: 0,
          };
          cur.total += 1;
          if (evt.vehicleCategory === 'car') cur.cars += 1;
          else if (evt.vehicleCategory === 'motorcycle') cur.motorcycles += 1;
          else if (evt.vehicleCategory === 'bus') cur.buses += 1;
          else if (evt.vehicleCategory === 'truck') cur.trucks += 1;
          if (evt.direction === 'inbound') cur.inbound += 1;
          else cur.outbound += 1;
          hourlyMap.set(h, cur);
        }

        await db.runAsync(
          `INSERT OR IGNORE INTO count_events (
            id, sessionId, trackingId, timestamp, vehicleCategory, confidence, direction, crossingLineId
          ) VALUES ${placeholders};`,
          values
        );
        eventsAdded += chunk.length;
      }

      for (const [hour, stats] of hourlyMap.entries()) {
        await db.runAsync(
          `INSERT OR REPLACE INTO hourly_summaries (
            id, sessionId, hour, totalVehicles, cars, motorcycles, buses, trucks, inbound, outbound
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            `${s.id}-h${String(hour).padStart(2, '0')}`,
            s.id,
            hour,
            stats.total,
            stats.cars,
            stats.motorcycles,
            stats.buses,
            stats.trucks,
            stats.inbound,
            stats.outbound,
          ]
        );
      }
    }

    for (const r of SAMPLE_REPORTS) {
      const existing = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM generated_reports WHERE id = ?;',
        [r.id]
      );
      if (existing) continue;

      await db.runAsync(
        `INSERT INTO generated_reports (
          id, filename, sessionId, format, createdAt, fileSize, fileSizeBytes, recordCount, badge
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          r.id,
          r.filename,
          r.sessionId ?? null,
          r.format,
          r.createdAt,
          r.fileSize,
          r.fileSizeBytes,
          r.recordCount,
          r.badge ?? null,
        ]
      );
      reportsAdded += 1;
    }
  });

  return { sessionsAdded, eventsAdded, reportsAdded };
}

export async function clearAllDatabaseData(): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM count_events;
      DELETE FROM hourly_summaries;
      DELETE FROM traffic_sessions;
      DELETE FROM generated_reports;
    `);
  });
}
