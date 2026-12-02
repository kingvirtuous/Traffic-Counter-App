/**
 * Traffic Count — Generated Reports Repository
 */

import { GeneratedReport } from '@/src/types';
import { getDatabase } from '../connection';

export async function getAllReports(): Promise<GeneratedReport[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<GeneratedReport>(
    'SELECT * FROM generated_reports ORDER BY createdAt DESC;'
  );
  return rows.map((r) => ({
    ...r,
    sessionId: r.sessionId ?? undefined,
    badge: r.badge ?? undefined,
  }));
}

export async function getReportById(id: string): Promise<GeneratedReport | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<GeneratedReport>(
    'SELECT * FROM generated_reports WHERE id = ?;',
    [id]
  );
  if (!row) return null;
  return {
    ...row,
    sessionId: row.sessionId ?? undefined,
    badge: row.badge ?? undefined,
  };
}

export async function createReport(
  report: GeneratedReport
): Promise<GeneratedReport> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO generated_reports (
      id, filename, sessionId, format, createdAt, fileSize, fileSizeBytes, recordCount, badge
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      report.id,
      report.filename,
      report.sessionId ?? null,
      report.format,
      report.createdAt,
      report.fileSize,
      report.fileSizeBytes,
      report.recordCount,
      report.badge ?? null,
    ]
  );
  return report;
}

export async function deleteReport(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM generated_reports WHERE id = ?;', [id]);
}
