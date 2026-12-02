/**
 * Traffic Count — Export & File System Service
 * Handles writing CSV/backup files via expo-file-system and sharing via expo-sharing.
 */

import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { DATABASE_NAME } from '@/src/database';

const REPORTS_DIR_NAME = 'reports';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getReportsDirectory(): Directory {
  const dir = new Directory(Paths.document, REPORTS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export async function saveTextFile(
  filename: string,
  content: string
): Promise<{ uri: string; sizeBytes: number; formattedSize: string }> {
  const dir = getReportsDirectory();
  const file = new File(dir, filename);
  file.create({ intermediates: true, overwrite: true });
  file.write(content);

  const sizeBytes = file.size ?? content.length;
  return {
    uri: file.uri,
    sizeBytes,
    formattedSize: formatBytes(sizeBytes),
  };
}

export function getExistingReportFileUri(filename: string): string | null {
  const dir = getReportsDirectory();
  const file = new File(dir, filename);
  return file.exists ? file.uri : null;
}

export function deleteReportFileIfExists(filename: string): void {
  const dir = getReportsDirectory();
  const file = new File(dir, filename);
  if (file.exists) {
    file.delete();
  }
}

export async function shareFileUri(
  uri: string,
  options?: { mimeType?: string; dialogTitle?: string }
): Promise<boolean> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return false;
  }
  await Sharing.shareAsync(uri, {
    mimeType: options?.mimeType ?? 'text/csv',
    dialogTitle: options?.dialogTitle ?? 'Share Traffic Count Report',
    UTI: 'public.comma-separated-values-text',
  });
  return true;
}

export function getStorageUsage(): {
  dbSizeBytes: number;
  cacheSizeBytes: number;
  dbFormatted: string;
  cacheFormatted: string;
} {
  let dbSizeBytes = 0;
  try {
    const sqliteFile = new File(Paths.document, 'SQLite', DATABASE_NAME);
    if (sqliteFile.exists) {
      dbSizeBytes = sqliteFile.size ?? 0;
    }
  } catch {
    dbSizeBytes = 0;
  }

  let cacheSizeBytes = 0;
  try {
    const cacheDir = Paths.cache;
    if (cacheDir.exists) {
      const entries = cacheDir.list();
      for (const entry of entries) {
        if (entry instanceof File) {
          cacheSizeBytes += entry.size ?? 0;
        }
      }
    }
  } catch {
    cacheSizeBytes = 0;
  }

  return {
    dbSizeBytes,
    cacheSizeBytes,
    dbFormatted: formatBytes(dbSizeBytes),
    cacheFormatted: formatBytes(cacheSizeBytes),
  };
}

export function clearCacheFiles(): number {
  let clearedBytes = 0;
  try {
    const cacheDir = Paths.cache;
    if (cacheDir.exists) {
      const entries = cacheDir.list();
      for (const entry of entries) {
        if (entry instanceof File) {
          clearedBytes += entry.size ?? 0;
          entry.delete();
        }
      }
    }
  } catch {
    // Ignore protected system cache entries
  }
  return clearedBytes;
}

export async function backupAndShareDatabase(): Promise<{
  uri: string;
  shared: boolean;
}> {
  const sqliteFile = new File(Paths.document, 'SQLite', DATABASE_NAME);
  if (!sqliteFile.exists) {
    throw new Error('SQLite database file not found.');
  }
  const backupName = `traffic_count_backup_${new Date().toISOString().slice(0, 10)}.db`;
  const dir = getReportsDirectory();
  const destFile = new File(dir, backupName);
  if (destFile.exists) {
    destFile.delete();
  }
  sqliteFile.copy(destFile);

  const shared = await shareFileUri(destFile.uri, {
    mimeType: 'application/x-sqlite3',
    dialogTitle: 'Backup Traffic Count SQLite Database',
  });

  return { uri: destFile.uri, shared };
}
