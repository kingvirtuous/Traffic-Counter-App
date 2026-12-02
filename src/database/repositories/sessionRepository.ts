/**
 * Traffic Count — Session Repository
 * CRUD and computed totals for TrafficSession records.
 */

import {
  CountingDirection,
  SessionSource,
  SessionStatus,
  SyncStatus,
  TrafficSession,
} from '@/src/types';
import { getDatabase } from '../connection';

export interface CreateSessionInput {
  id?: string;
  stationId: string;
  locationName: string;
  corridor?: string;
  source: SessionSource;
  direction?: CountingDirection;
  notes?: string;
  startTime?: string;
  status?: SessionStatus;
}

export interface SessionFilters {
  source?: SessionSource;
  status?: SessionStatus;
  search?: string;
}

function mapRowToSession(row: any): TrafficSession {
  return {
    id: row.id,
    stationId: row.stationId,
    locationName: row.locationName,
    corridor: row.corridor ?? undefined,
    startTime: row.startTime,
    endTime: row.endTime ?? undefined,
    durationMinutes: Number(row.durationMinutes ?? 0),
    source: row.source as SessionSource,
    status: row.status as SessionStatus,
    totalVehicles: Number(row.totalVehicles ?? 0),
    cars: Number(row.cars ?? 0),
    motorcycles: Number(row.motorcycles ?? 0),
    buses: Number(row.buses ?? 0),
    trucks: Number(row.trucks ?? 0),
    confidenceAvg: Number(row.confidenceAvg ?? 0),
    duplicatesSuppressed: Number(row.duplicatesSuppressed ?? 0),
    syncStatus: (row.syncStatus ?? 'local') as SyncStatus,
    direction: (row.direction ?? 'bidirectional') as CountingDirection,
    notes: row.notes ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getAllSessions(
  filters?: SessionFilters
): Promise<TrafficSession[]> {
  const db = await getDatabase();
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filters?.source) {
    conditions.push('source = ?');
    params.push(filters.source);
  }
  if (filters?.status) {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(locationName) LIKE ? OR LOWER(stationId) LIKE ? OR LOWER(COALESCE(corridor, \'\')) LIKE ? OR LOWER(COALESCE(notes, \'\')) LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM traffic_sessions ${whereClause} ORDER BY startTime DESC;`,
    params
  );
  return rows.map(mapRowToSession);
}

export async function getSessionById(
  id: string
): Promise<TrafficSession | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<any>(
    'SELECT * FROM traffic_sessions WHERE id = ?;',
    [id]
  );
  return row ? mapRowToSession(row) : null;
}

export async function getActiveSession(): Promise<TrafficSession | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<any>(
    "SELECT * FROM traffic_sessions WHERE status = 'in_progress' ORDER BY startTime DESC LIMIT 1;"
  );
  return row ? mapRowToSession(row) : null;
}

export async function createSession(
  input: CreateSessionInput
): Promise<TrafficSession> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const id =
    input.id ??
    `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const session: TrafficSession = {
    id,
    stationId: input.stationId,
    locationName: input.locationName,
    corridor: input.corridor,
    startTime: input.startTime ?? now,
    endTime: undefined,
    durationMinutes: 0,
    source: input.source,
    status: input.status ?? 'in_progress',
    totalVehicles: 0,
    cars: 0,
    motorcycles: 0,
    buses: 0,
    trucks: 0,
    confidenceAvg: 100,
    duplicatesSuppressed: 0,
    syncStatus: 'local',
    direction: input.direction ?? 'bidirectional',
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  };

  await db.runAsync(
    `INSERT INTO traffic_sessions (
      id, stationId, locationName, corridor, startTime, endTime, durationMinutes,
      source, status, totalVehicles, cars, motorcycles, buses, trucks,
      confidenceAvg, duplicatesSuppressed, syncStatus, direction, notes, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      session.id,
      session.stationId,
      session.locationName,
      session.corridor ?? null,
      session.startTime,
      session.endTime ?? null,
      session.durationMinutes,
      session.source,
      session.status,
      session.totalVehicles,
      session.cars,
      session.motorcycles,
      session.buses,
      session.trucks,
      session.confidenceAvg,
      session.duplicatesSuppressed,
      session.syncStatus,
      session.direction,
      session.notes ?? null,
      session.createdAt,
      session.updatedAt,
    ]
  );

  return session;
}

export async function updateSession(
  id: string,
  updates: Partial<TrafficSession>
): Promise<TrafficSession | null> {
  const db = await getDatabase();
  const existing = await getSessionById(id);
  if (!existing) return null;

  const updated: TrafficSession = {
    ...existing,
    ...updates,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  };

  await db.runAsync(
    `UPDATE traffic_sessions SET
      stationId = ?,
      locationName = ?,
      corridor = ?,
      startTime = ?,
      endTime = ?,
      durationMinutes = ?,
      source = ?,
      status = ?,
      totalVehicles = ?,
      cars = ?,
      motorcycles = ?,
      buses = ?,
      trucks = ?,
      confidenceAvg = ?,
      duplicatesSuppressed = ?,
      syncStatus = ?,
      direction = ?,
      notes = ?,
      updatedAt = ?
    WHERE id = ?;`,
    [
      updated.stationId,
      updated.locationName,
      updated.corridor ?? null,
      updated.startTime,
      updated.endTime ?? null,
      updated.durationMinutes,
      updated.source,
      updated.status,
      updated.totalVehicles,
      updated.cars,
      updated.motorcycles,
      updated.buses,
      updated.trucks,
      updated.confidenceAvg,
      updated.duplicatesSuppressed,
      updated.syncStatus,
      updated.direction,
      updated.notes ?? null,
      updated.updatedAt,
      id,
    ]
  );

  return updated;
}

export async function recalculateSessionTotals(
  sessionId: string
): Promise<TrafficSession | null> {
  const db = await getDatabase();
  const agg = await db.getFirstAsync<{
    total: number;
    cars: number;
    motorcycles: number;
    buses: number;
    trucks: number;
    avgConf: number | null;
  }>(
    `SELECT
      COUNT(*) as total,
      SUM(CASE WHEN vehicleCategory = 'car' THEN 1 ELSE 0 END) as cars,
      SUM(CASE WHEN vehicleCategory = 'motorcycle' THEN 1 ELSE 0 END) as motorcycles,
      SUM(CASE WHEN vehicleCategory = 'bus' THEN 1 ELSE 0 END) as buses,
      SUM(CASE WHEN vehicleCategory = 'truck' THEN 1 ELSE 0 END) as trucks,
      AVG(confidence) as avgConf
    FROM count_events
    WHERE sessionId = ?;`,
    [sessionId]
  );

  const total = Number(agg?.total ?? 0);
  const cars = Number(agg?.cars ?? 0);
  const motorcycles = Number(agg?.motorcycles ?? 0);
  const buses = Number(agg?.buses ?? 0);
  const trucks = Number(agg?.trucks ?? 0);
  const confidenceAvg =
    agg?.avgConf !== null && agg?.avgConf !== undefined
      ? Number(agg.avgConf.toFixed(1))
      : 100;

  return updateSession(sessionId, {
    totalVehicles: total,
    cars,
    motorcycles,
    buses,
    trucks,
    confidenceAvg,
  });
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM traffic_sessions WHERE id = ?;', [id]);
}

export async function getSessionCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM traffic_sessions;'
  );
  return Number(row?.cnt ?? 0);
}
