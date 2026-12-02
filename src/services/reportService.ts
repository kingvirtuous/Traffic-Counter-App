/**
 * Traffic Count — Report Generation Service
 * Builds FHWA/AASHTO CSV and Summary Matrix reports from SQLite data.
 */

import { VehicleCategory } from '@/src/constants';
import {
  createReport,
  deleteReport,
  getAllReports,
  getAllSessions,
  getEventsBySessionId,
  getHourlySummariesBySession,
  getSessionById,
} from '@/src/database';
import { CountEvent, GeneratedReport, HourlySummary, ReportFormat, TrafficSession } from '@/src/types';
import {
  deleteReportFileIfExists,
  getExistingReportFileUri,
  saveTextFile,
  shareFileUri,
} from './exportService';

export interface ReportInclusions {
  rawTimestamps: boolean;
  directionalMatrix: boolean;
  hourlyAggregates: boolean;
  telemetryHash: boolean;
}

export interface GenerateReportOptions {
  mode: 'single' | 'multi';
  sessionId?: string;
  format: ReportFormat;
  inclusions: ReportInclusions;
  share?: boolean;
}

const FHWA_CLASS_MAP: Record<VehicleCategory, { code: string; desc: string }> = {
  motorcycle: { code: '1', desc: 'Motorcycles' },
  car: { code: '2', desc: 'Passenger Cars' },
  bus: { code: '4', desc: 'Buses' },
  truck: { code: '5-13', desc: 'Single-Unit & Combination Trucks' },
};

function escapeCsv(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildFhwaCsvContent(
  sessions: TrafficSession[],
  eventsBySession: Map<string, CountEvent[]>,
  hourlyBySession: Map<string, HourlySummary[]>,
  inclusions: ReportInclusions
): { content: string; recordCount: number } {
  const lines: string[] = [];
  const generatedAt = new Date().toISOString();

  lines.push('# TRAFFIC COUNT — FHWA / AASHTO STANDARD EXPORT');
  lines.push(`# Generated UTC,${generatedAt}`);
  lines.push(`# Sessions Included,${sessions.length}`);

  let totalRecords = 0;

  if (inclusions.hourlyAggregates) {
    lines.push('');
    lines.push('# SECTION 1: HOURLY SUMMARY INTERVALS (60-MIN)');
    lines.push(
      'SessionID,StationID,Location,HourUTC,TotalVehicles,Cars,Motorcycles,Buses,Trucks,Inbound,Outbound'
    );
    for (const s of sessions) {
      const summaries = hourlyBySession.get(s.id) ?? [];
      for (const h of summaries) {
        lines.push(
          [
            escapeCsv(s.id),
            escapeCsv(s.stationId),
            escapeCsv(s.locationName),
            `${String(h.hour).padStart(2, '0')}:00`,
            h.totalVehicles,
            h.cars,
            h.motorcycles,
            h.buses,
            h.trucks,
            inclusions.directionalMatrix ? h.inbound : '',
            inclusions.directionalMatrix ? h.outbound : '',
          ].join(',')
        );
        totalRecords += 1;
      }
    }
  }

  if (inclusions.rawTimestamps) {
    lines.push('');
    lines.push('# SECTION 2: RAW VEHICLE LINE-CROSSING EVENTS (ISO-8601 UTC)');
    lines.push(
      'EventID,SessionID,StationID,TimestampUTC,EpochMs,TrackingID,VehicleCategory,FHWA_Class,FHWA_Description,Direction,ConfidencePct,CrossingLineID'
    );
    for (const s of sessions) {
      const events = eventsBySession.get(s.id) ?? [];
      for (const evt of events) {
        const fhwa = FHWA_CLASS_MAP[evt.vehicleCategory];
        const epochMs = new Date(evt.timestamp).getTime();
        lines.push(
          [
            escapeCsv(evt.id),
            escapeCsv(s.id),
            escapeCsv(s.stationId),
            escapeCsv(evt.timestamp),
            epochMs,
            evt.trackingId,
            evt.vehicleCategory,
            fhwa.code,
            escapeCsv(fhwa.desc),
            inclusions.directionalMatrix ? evt.direction : 'unspecified',
            evt.confidence,
            evt.crossingLineId,
          ].join(',')
        );
        totalRecords += 1;
      }
    }
  }

  if (inclusions.telemetryHash) {
    lines.push('');
    lines.push('# SECTION 3: AUDIT & TELEMETRY METADATA');
    lines.push('SessionID,Status,Source,ConfidenceAvgPct,DuplicatesSuppressed,SyncStatus');
    for (const s of sessions) {
      lines.push(
        [
          escapeCsv(s.id),
          s.status,
          s.source,
          s.confidenceAvg,
          s.duplicatesSuppressed,
          s.syncStatus,
        ].join(',')
      );
    }
  }

  return { content: lines.join('\n'), recordCount: totalRecords };
}

function buildSummaryMatrixCsvContent(
  sessions: TrafficSession[],
  hourlyBySession: Map<string, HourlySummary[]>,
  inclusions: ReportInclusions
): { content: string; recordCount: number } {
  const lines: string[] = [];
  lines.push('# TRAFFIC COUNT — AASHTO SUMMARY MATRIX');
  lines.push(`# Generated UTC,${new Date().toISOString()}`);
  lines.push('');
  lines.push(
    'SessionID,StationID,LocationName,Corridor,StartTimeUTC,EndTimeUTC,DurationMin,TotalVehicles,Cars,Motorcycles,Buses,Trucks,PeakHourVolume,PHF'
  );

  let recordCount = 0;

  for (const s of sessions) {
    const summaries = hourlyBySession.get(s.id) ?? [];
    const peakHourVol =
      summaries.length > 0
        ? Math.max(...summaries.map((h) => h.totalVehicles))
        : s.totalVehicles;
    const avgHourly =
      summaries.length > 0
        ? s.totalVehicles / summaries.length
        : s.totalVehicles;
    const phf = peakHourVol > 0 ? Number((avgHourly / peakHourVol).toFixed(2)) : 1.0;

    lines.push(
      [
        escapeCsv(s.id),
        escapeCsv(s.stationId),
        escapeCsv(s.locationName),
        escapeCsv(s.corridor),
        escapeCsv(s.startTime),
        escapeCsv(s.endTime ?? 'IN_PROGRESS'),
        s.durationMinutes,
        s.totalVehicles,
        s.cars,
        s.motorcycles,
        s.buses,
        s.trucks,
        peakHourVol,
        phf,
      ].join(',')
    );
    recordCount += 1;
  }

  if (inclusions.hourlyAggregates) {
    lines.push('');
    lines.push('# HOURLY INTERVAL PIVOT');
    lines.push('SessionID,Hour,Total,Cars,Motorcycles,Buses,Trucks,Inbound,Outbound');
    for (const s of sessions) {
      const summaries = hourlyBySession.get(s.id) ?? [];
      for (const h of summaries) {
        lines.push(
          [
            escapeCsv(s.id),
            `${String(h.hour).padStart(2, '0')}:00`,
            h.totalVehicles,
            h.cars,
            h.motorcycles,
            h.buses,
            h.trucks,
            h.inbound,
            h.outbound,
          ].join(',')
        );
        recordCount += 1;
      }
    }
  }

  return { content: lines.join('\n'), recordCount };
}

export async function generateAndSaveReport(
  options: GenerateReportOptions
): Promise<{ report: GeneratedReport; uri: string; shared: boolean }> {
  let sessions: TrafficSession[] = [];
  if (options.mode === 'single' && options.sessionId) {
    const s = await getSessionById(options.sessionId);
    if (s) sessions = [s];
  } else {
    sessions = await getAllSessions();
  }

  if (sessions.length === 0) {
    throw new Error('No survey sessions available to export.');
  }

  const eventsBySession = new Map<string, CountEvent[]>();
  const hourlyBySession = new Map<string, HourlySummary[]>();

  for (const s of sessions) {
    const [events, summaries] = await Promise.all([
      options.inclusions.rawTimestamps && options.format === 'fhwa_csv'
        ? getEventsBySessionId(s.id)
        : Promise.resolve([]),
      getHourlySummariesBySession(s.id),
    ]);
    eventsBySession.set(s.id, events);
    hourlyBySession.set(s.id, summaries);
  }

  const built =
    options.format === 'fhwa_csv'
      ? buildFhwaCsvContent(
          sessions,
          eventsBySession,
          hourlyBySession,
          options.inclusions
        )
      : buildSummaryMatrixCsvContent(
          sessions,
          hourlyBySession,
          options.inclusions
        );

  const dateTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const prefix =
    options.mode === 'single' ? sessions[0].stationId : 'MultiStation_Composite';
  const formatTag = options.format === 'fhwa_csv' ? 'FHWA' : 'Matrix';
  const filename = `${prefix}_${formatTag}_${dateTag}.csv`;

  const saved = await saveTextFile(filename, built.content);

  const report: GeneratedReport = {
    id: `report-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    sessionId: options.mode === 'single' ? sessions[0].id : undefined,
    format: options.format,
    createdAt: new Date().toISOString(),
    fileSize: saved.formattedSize,
    fileSizeBytes: saved.sizeBytes,
    recordCount: built.recordCount,
    badge: options.format === 'fhwa_csv' ? 'FHWA Verified' : 'AASHTO Schema',
  };

  await createReport(report);

  let shared = false;
  if (options.share) {
    shared = await shareFileUri(saved.uri, {
      mimeType: 'text/csv',
      dialogTitle: `Share ${filename}`,
    });
  }

  return { report, uri: saved.uri, shared };
}

export async function shareExistingReport(
  report: GeneratedReport
): Promise<boolean> {
  const existingUri = getExistingReportFileUri(report.filename);
  if (existingUri) {
    return shareFileUri(existingUri, {
      mimeType: 'text/csv',
      dialogTitle: `Share ${report.filename}`,
    });
  }

  // Fallback for seeded demo archive items without a physical file yet:
  // regenerate CSV from DB data and share it.
  const result = await generateAndSaveReport({
    mode: report.sessionId ? 'single' : 'multi',
    sessionId: report.sessionId,
    format: report.format,
    inclusions: {
      rawTimestamps: true,
      directionalMatrix: true,
      hourlyAggregates: true,
      telemetryHash: false,
    },
    share: true,
  });
  return result.shared;
}

export async function removeReport(report: GeneratedReport): Promise<void> {
  deleteReportFileIfExists(report.filename);
  await deleteReport(report.id);
}

export async function listReports(): Promise<GeneratedReport[]> {
  return getAllReports();
}
