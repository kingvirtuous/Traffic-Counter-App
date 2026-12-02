/**
 * Traffic Count — Hourly Summary Repository
 */

import { HourlyDataPoint, HourlySummary } from '@/src/types';
import { getDatabase } from '../connection';

export async function getHourlySummariesBySession(
  sessionId: string
): Promise<HourlySummary[]> {
  const db = await getDatabase();
  return db.getAllAsync<HourlySummary>(
    'SELECT * FROM hourly_summaries WHERE sessionId = ? ORDER BY hour ASC;',
    [sessionId]
  );
}

export async function getHourlyDistributionForSession(
  sessionId: string
): Promise<HourlyDataPoint[]> {
  const summaries = await getHourlySummariesBySession(sessionId);
  if (summaries.length === 0) return [];

  const maxVal = Math.max(...summaries.map((s) => s.totalVehicles));
  const currentHour = new Date().getHours();

  return summaries.map((s) => ({
    hour: `${String(s.hour).padStart(2, '0')}h`,
    value: s.totalVehicles,
    isPeak: maxVal > 0 && s.totalVehicles === maxVal,
    isInProgress: s.hour === currentHour,
  }));
}

export async function getTodayHourlyDistribution(): Promise<HourlyDataPoint[]> {
  const db = await getDatabase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  const events = await db.getAllAsync<{ timestamp: string }>(
    'SELECT timestamp FROM count_events WHERE timestamp >= ? ORDER BY timestamp ASC;',
    [startIso]
  );

  if (events.length === 0) {
    return [];
  }

  const hourBuckets = new Map<number, number>();
  for (const evt of events) {
    const h = new Date(evt.timestamp).getHours();
    hourBuckets.set(h, (hourBuckets.get(h) ?? 0) + 1);
  }

  const hours = Array.from(hourBuckets.keys()).sort((a, b) => a - b);
  const maxVal = Math.max(...Array.from(hourBuckets.values()));
  const currentHour = new Date().getHours();

  return hours.map((h) => {
    const val = hourBuckets.get(h) ?? 0;
    const nextH = (h + 1) % 24;
    return {
      hour: `${String(h).padStart(2, '0')}-${String(nextH).padStart(2, '0')}h`,
      value: val,
      isPeak: maxVal > 0 && val === maxVal,
      isInProgress: h === currentHour,
    };
  });
}

export async function getDirectionalSplitForSession(sessionId: string): Promise<{
  inbound: { count: number; percentage: number; peakTime: string };
  outbound: { count: number; percentage: number; peakTime: string };
}> {
  const summaries = await getHourlySummariesBySession(sessionId);
  let inboundTotal = 0;
  let outboundTotal = 0;
  let peakInboundHour = 0;
  let peakInboundVal = -1;
  let peakOutboundHour = 0;
  let peakOutboundVal = -1;

  for (const s of summaries) {
    inboundTotal += s.inbound;
    outboundTotal += s.outbound;
    if (s.inbound > peakInboundVal) {
      peakInboundVal = s.inbound;
      peakInboundHour = s.hour;
    }
    if (s.outbound > peakOutboundVal) {
      peakOutboundVal = s.outbound;
      peakOutboundHour = s.hour;
    }
  }

  const total = inboundTotal + outboundTotal;
  const formatHour = (h: number) => {
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:00 ${suffix}`;
  };

  return {
    inbound: {
      count: inboundTotal,
      percentage: total > 0 ? Number(((inboundTotal / total) * 100).toFixed(1)) : 50,
      peakTime: peakInboundVal > 0 ? formatHour(peakInboundHour) : '--:--',
    },
    outbound: {
      count: outboundTotal,
      percentage: total > 0 ? Number(((outboundTotal / total) * 100).toFixed(1)) : 50,
      peakTime: peakOutboundVal > 0 ? formatHour(peakOutboundHour) : '--:--',
    },
  };
}
