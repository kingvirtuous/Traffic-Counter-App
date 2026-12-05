/**
 * Traffic Count — Count Event Repository
 * Handles per-vehicle line-crossing events with duplicate suppression
 * (trackingId + debounce window).
 */

import { DEFAULT_DEBOUNCE_WINDOW, VehicleCategory } from '@/src/constants';
import { CountEvent } from '@/src/types';
import { getDatabase } from '../connection';

export interface InsertCountEventInput {
  id?: string;
  sessionId: string;
  trackingId: number;
  timestamp?: string; // ISO-8601 UTC
  vehicleCategory: VehicleCategory;
  confidence?: number;
  direction?: 'inbound' | 'outbound';
  crossingLineId?: number;
}

export interface InsertCountEventResult {
  inserted: boolean;
  duplicateSuppressed: boolean;
  event?: CountEvent;
}

const CATEGORY_COLUMN: Record<VehicleCategory, string> = {
  car: 'cars',
  motorcycle: 'motorcycles',
  bus: 'buses',
  truck: 'trucks',
};

export async function insertCountEvent(
  input: InsertCountEventInput,
  debounceWindowSeconds: number = DEFAULT_DEBOUNCE_WINDOW
): Promise<InsertCountEventResult> {
  const db = await getDatabase();
  const timestamp = input.timestamp ?? new Date().toISOString();
  const eventMs = new Date(timestamp).getTime();
  const windowMs = Math.max(0, debounceWindowSeconds) * 1000;

  // Duplicate suppression check: same sessionId + trackingId within debounce window
  if (windowMs > 0) {
    const recent = await db.getAllAsync<{ timestamp: string }>(
      'SELECT timestamp FROM count_events WHERE sessionId = ? AND trackingId = ? ORDER BY timestamp DESC LIMIT 5;',
      [input.sessionId, input.trackingId]
    );
    const isDup = recent.some((r) => {
      const diff = Math.abs(eventMs - new Date(r.timestamp).getTime());
      return diff < windowMs;
    });

    if (isDup) {
      await db.runAsync(
        'UPDATE traffic_sessions SET duplicatesSuppressed = duplicatesSuppressed + 1, updatedAt = ? WHERE id = ?;',
        [new Date().toISOString(), input.sessionId]
      );
      return { inserted: false, duplicateSuppressed: true };
    }
  }

  const event: CountEvent = {
    id:
      input.id ??
      `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sessionId: input.sessionId,
    trackingId: input.trackingId,
    timestamp,
    vehicleCategory: input.vehicleCategory,
    confidence: input.confidence ?? 100,
    direction: input.direction ?? 'inbound',
    crossingLineId: input.crossingLineId ?? 1,
  };

  const catCol = CATEGORY_COLUMN[event.vehicleCategory];
  const dirCol = event.direction === 'outbound' ? 'outbound' : 'inbound';
  const hour = new Date(event.timestamp).getHours();
  const hourlyId = `${event.sessionId}-h${String(hour).padStart(2, '0')}`;
  const nowIso = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO count_events (
        id, sessionId, trackingId, timestamp, vehicleCategory, confidence, direction, crossingLineId
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        event.id,
        event.sessionId,
        event.trackingId,
        event.timestamp,
        event.vehicleCategory,
        event.confidence,
        event.direction,
        event.crossingLineId,
      ]
    );

    await db.runAsync(
      `UPDATE traffic_sessions
       SET totalVehicles = totalVehicles + 1,
           ${catCol} = ${catCol} + 1,
           updatedAt = ?
       WHERE id = ?;`,
      [nowIso, event.sessionId]
    );

    await db.runAsync(
      `INSERT INTO hourly_summaries (
        id, sessionId, hour, totalVehicles, cars, motorcycles, buses, trucks, inbound, outbound
      ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(sessionId, hour) DO UPDATE SET
        totalVehicles = totalVehicles + 1,
        ${catCol} = ${catCol} + 1,
        ${dirCol} = ${dirCol} + 1;`,
      [
        hourlyId,
        event.sessionId,
        hour,
        event.vehicleCategory === 'car' ? 1 : 0,
        event.vehicleCategory === 'motorcycle' ? 1 : 0,
        event.vehicleCategory === 'bus' ? 1 : 0,
        event.vehicleCategory === 'truck' ? 1 : 0,
        event.direction === 'inbound' ? 1 : 0,
        event.direction === 'outbound' ? 1 : 0,
      ]
    );
  });

  return { inserted: true, duplicateSuppressed: false, event };
}

let manualTrackingCounter = 10000;

export async function insertManualCount(
  sessionId: string,
  vehicleCategory: VehicleCategory,
  direction: 'inbound' | 'outbound' = 'inbound'
): Promise<CountEvent> {
  manualTrackingCounter += 1;
  const result = await insertCountEvent(
    {
      sessionId,
      trackingId: manualTrackingCounter,
      vehicleCategory,
      confidence: 100,
      direction,
      crossingLineId: 1,
    },
    0 // Manual taps are intentional user counts, do not suppress
  );
  if (!result.event) {
    throw new Error('Failed to insert manual count event');
  }
  return result.event;
}

export async function getEventsBySessionId(
  sessionId: string
): Promise<CountEvent[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<CountEvent>(
    'SELECT * FROM count_events WHERE sessionId = ? ORDER BY timestamp ASC;',
    [sessionId]
  );
  return rows;
}

export async function getTodayEvents(): Promise<CountEvent[]> {
  const db = await getDatabase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const rows = await db.getAllAsync<CountEvent>(
    'SELECT * FROM count_events WHERE timestamp >= ? ORDER BY timestamp ASC;',
    [startOfDay.toISOString()]
  );
  return rows;
}

export async function getLastEvent(
  sessionId?: string
): Promise<CountEvent | null> {
  const db = await getDatabase();
  if (sessionId) {
    return db.getFirstAsync<CountEvent>(
      'SELECT * FROM count_events WHERE sessionId = ? ORDER BY timestamp DESC LIMIT 1;',
      [sessionId]
    );
  }
  return db.getFirstAsync<CountEvent>(
    'SELECT * FROM count_events ORDER BY timestamp DESC LIMIT 1;'
  );
}

export async function getTotalEventsCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM count_events;'
  );
  return Number(row?.cnt ?? 0);
}

export async function removeLastCountEvent(
  sessionId: string,
  vehicleCategory: VehicleCategory
): Promise<boolean> {
  const db = await getDatabase();
  const last = await db.getFirstAsync<CountEvent>(
    'SELECT * FROM count_events WHERE sessionId = ? AND vehicleCategory = ? ORDER BY timestamp DESC, rowid DESC LIMIT 1;',
    [sessionId, vehicleCategory]
  );

  if (!last) return false;

  const catCol = CATEGORY_COLUMN[vehicleCategory];
  const dirCol = last.direction === 'outbound' ? 'outbound' : 'inbound';
  const hour = new Date(last.timestamp).getHours();
  const hourlyId = `${sessionId}-h${String(hour).padStart(2, '0')}`;
  const nowIso = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM count_events WHERE id = ?;', [last.id]);
    await db.runAsync(
      `UPDATE traffic_sessions
       SET totalVehicles = MAX(0, totalVehicles - 1),
           ${catCol} = MAX(0, ${catCol} - 1),
           updatedAt = ?
       WHERE id = ?;`,
      [nowIso, sessionId]
    );
    await db.runAsync(
      `UPDATE hourly_summaries
       SET totalVehicles = MAX(0, totalVehicles - 1),
           ${catCol} = MAX(0, ${catCol} - 1),
           ${dirCol} = MAX(0, ${dirCol} - 1)
       WHERE id = ?;`,
      [hourlyId]
    );
  });

  return true;
}
