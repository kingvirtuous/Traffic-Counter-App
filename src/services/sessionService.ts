/**
 * Traffic Count — Session Service
 * Business logic for creating, updating, counting, and summarizing sessions.
 */

import { VEHICLE_CATEGORIES, VehicleCategory } from '@/src/constants';
import {
  createSession,
  deleteSession,
  getAllSessions,
  getDirectionalSplitForSession,
  getHourlyDistributionForSession,
  getLastEvent,
  getSessionById,
  getSettings,
  getTodayHourlyDistribution,
  insertManualCount,
  recalculateSessionTotals,
  removeLastCountEvent,
  updateSession,
} from '@/src/database';
import { CountingDirection, HourlyDataPoint, TrafficSession } from '@/src/types';

export interface DashboardSummary {
  stationId: string;
  locationName: string;
  corridor: string;
  shiftStart: string;
  shiftEnd: string;
  todayTotal: number;
  liveFlowRate: number;
  lastVehicleAgo: string;
  classification: Record<VehicleCategory, { count: number; percentage: number }>;
  hourlyData: HourlyDataPoint[];
  recentSessions: TrafficSession[];
  activeSession: TrafficSession | null;
}

export interface SessionDetailData {
  session: TrafficSession;
  avgFlowRate: number;
  peakFlowRate: number;
  peakFlowHour: string;
  classificationSplit: {
    category: VehicleCategory;
    label: string;
    count: number;
    percentage: number;
  }[];
  directionalSplit: {
    inbound: { count: number; percentage: number; peakTime: string };
    outbound: { count: number; percentage: number; peakTime: string };
  };
  hourlyDistribution: HourlyDataPoint[];
}

function formatTimeAgo(isoTimestamp: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoTimestamp).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

export async function startLiveSession(params?: {
  stationId?: string;
  locationName?: string;
  corridor?: string;
  direction?: CountingDirection;
}): Promise<TrafficSession> {
  const settings = await getSettings();
  return createSession({
    stationId: params?.stationId ?? 'ST-402',
    locationName: params?.locationName ?? 'Station 104 - Live Survey',
    corridor: params?.corridor ?? 'Northbound Corridor',
    source: 'live_camera',
    direction: params?.direction ?? settings.defaultDirection,
    status: 'in_progress',
    notes: 'Live counting session',
  });
}

export async function recordManualVehicle(
  sessionId: string,
  category: VehicleCategory,
  direction: 'inbound' | 'outbound' = 'inbound'
): Promise<TrafficSession | null> {
  await insertManualCount(sessionId, category, direction);
  return getSessionById(sessionId);
}

export async function undoManualVehicle(
  sessionId: string,
  category: VehicleCategory
): Promise<boolean> {
  return removeLastCountEvent(sessionId, category);
}

export async function completeSession(
  sessionId: string,
  elapsedSeconds?: number
): Promise<TrafficSession | null> {
  const existing = await getSessionById(sessionId);
  if (!existing) return null;

  const endTime = new Date().toISOString();
  const computedMinutes =
    elapsedSeconds !== undefined
      ? Math.max(1, Math.round(elapsedSeconds / 60))
      : Math.max(
          1,
          Math.round(
            (new Date(endTime).getTime() - new Date(existing.startTime).getTime()) /
              60000
          )
        );

  await updateSession(sessionId, {
    endTime,
    durationMinutes: computedMinutes,
    status: 'completed',
  });

  return recalculateSessionTotals(sessionId);
}

export async function pauseOrResumeSession(
  sessionId: string,
  paused: boolean
): Promise<TrafficSession | null> {
  return updateSession(sessionId, {
    status: paused ? 'in_progress' : 'in_progress',
  });
}

export async function removeSession(sessionId: string): Promise<void> {
  await deleteSession(sessionId);
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const [allSessions, settings, hourlyData, lastEvt] = await Promise.all([
    getAllSessions(),
    getSettings(),
    getTodayHourlyDistribution(),
    getLastEvent(),
  ]);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startTodayMs = startOfToday.getTime();

  const todaySessions = allSessions.filter(
    (s) => new Date(s.startTime).getTime() >= startTodayMs
  );

  // Sum today's sessions; if none started today, show 0 for today
  let cars = 0;
  let motorcycles = 0;
  let buses = 0;
  let trucks = 0;
  let totalMinutesToday = 0;

  for (const s of todaySessions) {
    cars += s.cars;
    motorcycles += s.motorcycles;
    buses += s.buses;
    trucks += s.trucks;
    totalMinutesToday += Math.max(1, s.durationMinutes);
  }

  const todayTotal = cars + motorcycles + buses + trucks;
  const pct = (n: number) =>
    todayTotal > 0 ? Number(((n / todayTotal) * 100).toFixed(1)) : 0;

  const liveFlowRate =
    todayTotal > 0 && totalMinutesToday > 0
      ? Math.round((todayTotal / totalMinutesToday) * 60)
      : 0;

  const activeSession =
    allSessions.find((s) => s.status === 'in_progress') ?? null;

  const primaryStation = activeSession ?? allSessions[0] ?? null;

  return {
    stationId: primaryStation?.stationId ?? 'ST-402',
    locationName:
      primaryStation?.locationName ?? 'Station #104 Arterial Bypass',
    corridor: primaryStation?.corridor ?? 'Local SQLite Offline Engine',
    shiftStart: settings.defaultShiftStart,
    shiftEnd: settings.defaultShiftEnd,
    todayTotal,
    liveFlowRate,
    lastVehicleAgo: lastEvt ? formatTimeAgo(lastEvt.timestamp) : 'No events',
    classification: {
      car: { count: cars, percentage: pct(cars) },
      motorcycle: { count: motorcycles, percentage: pct(motorcycles) },
      bus: { count: buses, percentage: pct(buses) },
      truck: { count: trucks, percentage: pct(trucks) },
    },
    hourlyData,
    recentSessions: allSessions.slice(0, 3),
    activeSession,
  };
}

export async function getSessionDetailData(
  sessionId: string
): Promise<SessionDetailData | null> {
  const session = await getSessionById(sessionId);
  if (!session) return null;

  const [hourlyDistribution, directionalSplit] = await Promise.all([
    getHourlyDistributionForSession(sessionId),
    getDirectionalSplitForSession(sessionId),
  ]);

  const hours = Math.max(session.durationMinutes / 60, 0.1);
  const avgFlowRate = Number((session.totalVehicles / hours).toFixed(1));

  let peakFlowRate = 0;
  let peakFlowHour = '--:--';
  for (const h of hourlyDistribution) {
    if (h.value > peakFlowRate) {
      peakFlowRate = h.value;
      peakFlowHour = h.hour;
    }
  }

  const total = session.totalVehicles;
  const countsMap: Record<VehicleCategory, number> = {
    car: session.cars,
    motorcycle: session.motorcycles,
    truck: session.trucks,
    bus: session.buses,
  };

  const classificationSplit = VEHICLE_CATEGORIES.map((cfg) => {
    const count = countsMap[cfg.key];
    return {
      category: cfg.key,
      label: cfg.label,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    };
  });

  return {
    session,
    avgFlowRate,
    peakFlowRate,
    peakFlowHour,
    classificationSplit,
    directionalSplit,
    hourlyDistribution,
  };
}
