export interface BucketItem {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface FolderItem {
  id: string;
  bucketId: string;
  name: string;
  parentPath: string; // "" for bucket root, or "Data_Mahasiswa" for nested
  path: string; // e.g. "Data_Mahasiswa" or "Data_Mahasiswa/2026"
  createdAt: string;
}

export interface FileItem {
  id: string;
  bucketId: string;
  folderPath: string; // "" for bucket root, or "Data_Mahasiswa"
  name: string;
  extension: string; // "PDF" | "DOCX" | "XLSX" | "JPG"
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedAt: string;
}

export interface StorageSnapshot {
  buckets: BucketItem[];
  folders: FolderItem[];
  files: FileItem[];
}

export const EMPTY_SNAPSHOT: StorageSnapshot = {
  buckets: [],
  folders: [],
  files: [],
};

export function isSnapshotLike(raw: unknown): raw is StorageSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  return (
    Array.isArray(candidate.buckets) &&
    Array.isArray(candidate.folders) &&
    Array.isArray(candidate.files)
  );
}

export function normalizeSnapshot(raw: unknown): StorageSnapshot {
  if (!raw || typeof raw !== 'object') {
    return { buckets: [], folders: [], files: [] };
  }
  const candidate = raw as Record<string, unknown>;
  return {
    buckets: Array.isArray(candidate.buckets) ? (candidate.buckets as BucketItem[]) : [],
    folders: Array.isArray(candidate.folders) ? (candidate.folders as FolderItem[]) : [],
    files: Array.isArray(candidate.files) ? (candidate.files as FileItem[]) : [],
  };
}

export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg'] as const;

export function getFileExtension(filename: string): string {
  const parts = filename.trim().split('.');
  if (parts.length < 2) return '';
  const ext = parts[parts.length - 1].toLowerCase();
  if (ext === 'jpeg') return 'JPG';
  return ext.toUpperCase();
}

export function isAllowedFileExtension(filename: string): boolean {
  const parts = filename.trim().split('.');
  if (parts.length < 2) return false;
  const ext = parts[parts.length - 1].toLowerCase();
  return (ALLOWED_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateBucketName(
  rawName: string,
  existingNames: string[],
): { valid: boolean; normalized: string; error?: string } {
  const normalized = rawName.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Nama bucket wajib diisi.' };
  }
  if (normalized.length < 3 || normalized.length > 48) {
    return { valid: false, normalized, error: 'Nama bucket harus 3–48 karakter.' };
  }
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Gunakan huruf kecil, angka, dan tanda hubung (-) tanpa spasi.',
    };
  }
  if (normalized.includes('--')) {
    return { valid: false, normalized, error: 'Tidak boleh menggunakan dua tanda hubung berurutan.' };
  }
  if (existingNames.some((n) => n.toLowerCase() === normalized)) {
    return { valid: false, normalized, error: `Bucket "${normalized}" sudah ada.` };
  }
  return { valid: true, normalized };
}

export function validateFolderName(
  rawName: string,
  existingFolderNames: string[],
): { valid: boolean; normalized: string; error?: string } {
  const normalized = rawName.trim().replace(/\s+/g, '_');
  if (!normalized) {
    return { valid: false, normalized, error: 'Nama folder wajib diisi.' };
  }
  if (normalized.length > 64) {
    return { valid: false, normalized, error: 'Nama folder maksimal 64 karakter.' };
  }
  if (/[\\/:*?"<>|]/.test(normalized) || normalized === '.' || normalized === '..') {
    return {
      valid: false,
      normalized,
      error: 'Nama folder tidak boleh mengandung karakter / \\ : * ? " < > |',
    };
  }
  if (existingFolderNames.some((n) => n.toLowerCase() === normalized.toLowerCase())) {
    return { valid: false, normalized, error: `Folder "${normalized}" sudah ada di lokasi ini.` };
  }
  return { valid: true, normalized };
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0 || !Number.isFinite(bytes)) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${idx === 0 ? value : value.toFixed(1)} ${units[idx]}`;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const day = date.getDate();
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function computeBucketStats(
  bucketId: string,
  files: FileItem[],
): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  for (const file of files) {
    if (file.bucketId === bucketId) {
      fileCount += 1;
      totalBytes += file.sizeBytes;
    }
  }
  return { fileCount, totalBytes };
}

export function filterFilesByQuery(
  files: FileItem[],
  query: string,
  bucketId?: string,
): FileItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return files.filter((file) => {
    if (bucketId && file.bucketId !== bucketId) return false;
    return (
      file.name.toLowerCase().includes(q) ||
      file.folderPath.toLowerCase().includes(q) ||
      file.extension.toLowerCase().includes(q)
    );
  });
}

export function joinFolderPath(parentPath: string, folderName: string): string {
  return parentPath ? `${parentPath}/${folderName}` : folderName;
}

export const MAX_UPLOAD_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_BATCH_BYTES = 20 * 1024 * 1024;

export interface UploadCandidate {
  name: string;
  size: number;
}

export function validateUploadCandidates<T extends UploadCandidate>(
  candidates: T[],
): {
  valid: T[];
  invalidType: string[];
  oversized: string[];
} {
  const valid: T[] = [];
  const invalidType: string[] = [];
  const oversized: string[] = [];

  for (const item of candidates) {
    if (!isAllowedFileExtension(item.name)) {
      invalidType.push(item.name);
      continue;
    }
    if (item.size > MAX_UPLOAD_FILE_BYTES) {
      oversized.push(item.name);
      continue;
    }
    valid.push(item);
  }

  return { valid, invalidType, oversized };
}

export function partitionUploadBatch<T extends UploadCandidate>(
  files: T[],
  maxBatchBytes: number = MAX_UPLOAD_BATCH_BYTES,
): T[][] {
  if (files.length === 0) return [];
  const batches: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;

  for (const file of files) {
    const fileSize = Math.max(0, file.size);
    if (current.length > 0 && currentBytes + fileSize > maxBatchBytes) {
      batches.push(current);
      current = [file];
      currentBytes = fileSize;
    } else {
      current.push(file);
      currentBytes += fileSize;
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

export function isHtmlPayload(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  const sample = bytes.subarray(0, Math.min(bytes.length, 512));
  let ascii = '';
  for (let i = 0; i < sample.length; i += 1) {
    const code = sample[i];
    if (code === 0) return false;
    ascii += String.fromCharCode(code);
  }
  const trimmed = ascii.replace(/^\uFEFF/, '').trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.startsWith('<script')
  );
}

export function hasValidFileSignature(extension: string, bytes: Uint8Array): boolean {
  if (bytes.length < 4 || isHtmlPayload(bytes)) {
    return false;
  }

  const ext = extension.trim().toUpperCase();
  if (ext === 'PDF') {
    const headerLen = Math.min(bytes.length, 1024);
    let header = '';
    for (let i = 0; i < headerLen; i += 1) {
      header += String.fromCharCode(bytes[i]);
    }
    return header.includes('%PDF-');
  }

  if (ext === 'DOCX' || ext === 'XLSX') {
    const isZip =
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
        (bytes[2] === 0x05 && bytes[3] === 0x06) ||
        (bytes[2] === 0x07 && bytes[3] === 0x08));
    const isOle2 =
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1;
    return isZip || isOle2;
  }

  if (ext === 'JPG' || ext === 'JPEG') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  return false;
}
