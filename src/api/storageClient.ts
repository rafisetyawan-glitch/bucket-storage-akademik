import { upload as uploadToVercelBlob } from '@vercel/blob/client';
import {
  MAX_UPLOAD_BATCH_BYTES,
  getFileExtension,
  hasValidFileSignature,
  isHtmlPayload,
  isSnapshotLike,
  normalizeSnapshot,
  partitionUploadBatch,
  validateUploadCandidates,
  type StorageSnapshot,
} from '../utils/storageRules';

async function safeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new Error(
      'Tidak dapat terhubung ke server penyimpanan. Periksa koneksi Anda lalu coba lagi.',
    );
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const rawText = await response.text();
  let data: unknown = null;

  if (rawText.trim().length > 0) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (!response.ok) {
        throw new Error(`Terjadi kesalahan server (${response.status}).`);
      }
      throw new Error('Respons server tidak berformat JSON yang valid.');
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Terjadi kesalahan saat memproses permintaan (${response.status}).`;
    throw new Error(message);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Respons server kosong atau tidak valid.');
  }

  return data as T;
}

function requireSnapshot(raw: unknown): StorageSnapshot {
  if (!isSnapshotLike(raw)) {
    throw new Error('Data penyimpanan dari server tidak lengkap.');
  }
  return normalizeSnapshot(raw);
}

export async function fetchStorage(): Promise<StorageSnapshot> {
  const res = await safeFetch('/api/storage');
  const data = await parseJsonOrThrow<unknown>(res);
  return requireSnapshot(data);
}

export async function createBucketApi(
  name: string,
  description: string,
): Promise<{ bucket: StorageSnapshot['buckets'][number]; snapshot: StorageSnapshot }> {
  const res = await safeFetch('/api/buckets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description }),
  });
  const data = await parseJsonOrThrow<{
    bucket?: StorageSnapshot['buckets'][number];
    snapshot?: unknown;
  }>(res);
  if (!data.bucket) {
    throw new Error('Data bucket tidak ditemukan pada respons server.');
  }
  return {
    bucket: data.bucket,
    snapshot: requireSnapshot(data.snapshot),
  };
}

export async function deleteBucketApi(bucketId: string): Promise<{ snapshot: StorageSnapshot }> {
  const res = await safeFetch(`/api/buckets/${encodeURIComponent(bucketId)}`, {
    method: 'DELETE',
  });
  const data = await parseJsonOrThrow<{ snapshot?: unknown }>(res);
  return { snapshot: requireSnapshot(data.snapshot) };
}

export async function createFolderApi(
  bucketId: string,
  parentPath: string,
  name: string,
): Promise<{ folder: StorageSnapshot['folders'][number]; snapshot: StorageSnapshot }> {
  const res = await safeFetch('/api/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucketId, parentPath, name }),
  });
  const data = await parseJsonOrThrow<{
    folder?: StorageSnapshot['folders'][number];
    snapshot?: unknown;
  }>(res);
  if (!data.folder) {
    throw new Error('Data folder tidak ditemukan pada respons server.');
  }
  return {
    folder: data.folder,
    snapshot: requireSnapshot(data.snapshot),
  };
}

export async function deleteFolderApi(
  bucketId: string,
  folderPath: string,
): Promise<{ snapshot: StorageSnapshot }> {
  const res = await safeFetch('/api/folders', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucketId, folderPath }),
  });
  const data = await parseJsonOrThrow<{ snapshot?: unknown }>(res);
  return { snapshot: requireSnapshot(data.snapshot) };
}

interface UploadBatchResponse {
  uploaded?: StorageSnapshot['files'];
  rejected?: string[];
  snapshot?: unknown;
  error?: string;
}

function postUploadBatchXhr(formData: FormData): Promise<UploadBatchResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload', true);
    xhr.withCredentials = true;
    xhr.timeout = 120_000;

    xhr.onload = () => {
      let parsed: UploadBatchResponse | null = null;
      if (xhr.responseText && xhr.responseText.trim().length > 0) {
        try {
          parsed = JSON.parse(xhr.responseText) as UploadBatchResponse;
        } catch {
          parsed = null;
        }
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (!parsed || typeof parsed !== 'object') {
          reject(new Error('Respons server tidak valid setelah mengunggah file.'));
          return;
        }
        resolve(parsed);
        return;
      }

      if (xhr.status === 413) {
        reject(new Error('Ukuran file terlalu besar untuk diunggah dalam satu permintaan.'));
        return;
      }

      const msg =
        parsed && typeof parsed.error === 'string'
          ? parsed.error
          : `Gagal mengunggah file (status ${xhr.status}).`;
      reject(new Error(msg));
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Koneksi ke server terputus saat mengunggah file. Pastikan ukuran maksimal 25 MB per file dan coba lagi.',
        ),
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Waktu unggah habis. Coba unggah file dengan ukuran lebih kecil.'));
    };

    xhr.onabort = () => {
      reject(new Error('Proses unggah file dibatalkan.'));
    };

    xhr.send(formData);
  });
}

async function readFileAsSafeBlob(file: File): Promise<{ name: string; blob: Blob }> {
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new Error(
      `File "${file.name || 'tanpa nama'}" tidak dapat dibaca. Pastikan yang dipilih adalah file, bukan folder.`,
    );
  }

  const ext = getFileExtension(file.name || '');
  const headerBytes = new Uint8Array(buffer.slice(0, 1024));
  if (!hasValidFileSignature(ext, headerBytes)) {
    throw new Error(
      `File "${file.name}" bukan dokumen ${ext || 'yang'} asli atau isinya rusak. Pastikan Anda mengunggah dokumen asli, bukan file hasil unduhan yang gagal.`,
    );
  }

  const blob = new Blob([buffer], { type: file.type || 'application/octet-stream' });
  return { name: file.name || 'dokumen', blob };
}

async function isVercelBlobEnabled(): Promise<boolean> {
  try {
    const res = await fetch('/api/blob-status');
    if (!res.ok) return false;
    const data = (await res.json()) as { enabled?: boolean };
    return Boolean(data.enabled);
  } catch {
    return false;
  }
}

export async function uploadFilesApi(
  bucketId: string,
  folderPath: string,
  files: File[],
): Promise<{
  uploaded: StorageSnapshot['files'];
  rejected: string[];
  oversized: string[];
  snapshot: StorageSnapshot;
}> {
  const { valid, invalidType, oversized } = validateUploadCandidates(files);

  if (valid.length === 0) {
    if (oversized.length > 0 && invalidType.length === 0) {
      throw new Error(
        `Ukuran file melebihi batas 25 MB: ${oversized.join(', ')}.`,
      );
    }
    if (invalidType.length > 0) {
      throw new Error(
        `Format file tidak didukung (${invalidType.join(', ')}). Gunakan PDF, DOCX, XLSX, atau JPG.`,
      );
    }
    throw new Error('Pilih minimal satu file untuk diunggah.');
  }

  const bufferedFiles = await Promise.all(valid.map((file) => readFileAsSafeBlob(file)));

  if (await isVercelBlobEnabled()) {
    const allUploaded: StorageSnapshot['files'] = [];
    let latestSnapshot: StorageSnapshot | null = null;

    for (let idx = 0; idx < valid.length; idx++) {
      const file = valid[idx];
      const safeItem = bufferedFiles[idx];
      const safeName = safeItem.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const pathname = `${bucketId}/${Date.now()}-${safeName}`;

      const blob = await uploadToVercelBlob(pathname, safeItem.blob, {
        access: 'public',
        handleUploadUrl: '/api/blob-upload',
      });

      const regRes = await safeFetch('/api/files/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bucketId,
          folderPath,
          name: safeItem.name,
          sizeBytes: file.size,
          mimeType: file.type || blob.contentType,
          blobUrl: blob.url,
        }),
      });

      const regData = await parseJsonOrThrow<{
        uploaded?: StorageSnapshot['files'];
        snapshot?: unknown;
      }>(regRes);

      if (Array.isArray(regData.uploaded)) {
        allUploaded.push(...regData.uploaded);
      }
      latestSnapshot = requireSnapshot(regData.snapshot);
    }

    if (!latestSnapshot) {
      throw new Error('Data penyimpanan dari server tidak lengkap.');
    }

    return {
      uploaded: allUploaded,
      rejected: [...invalidType],
      oversized,
      snapshot: latestSnapshot,
    };
  }

  const batches = partitionUploadBatch(
    bufferedFiles.map((item, idx) => ({
      name: item.name,
      size: valid[idx].size,
      blob: item.blob,
    })),
    MAX_UPLOAD_BATCH_BYTES,
  );

  const allUploaded: StorageSnapshot['files'] = [];
  const allRejected: string[] = [...invalidType];
  let latestSnapshot: StorageSnapshot | null = null;

  for (const batch of batches) {
    const buildFormData = () => {
      const formData = new FormData();
      formData.append('bucketId', bucketId);
      formData.append('folderPath', folderPath);
      for (const item of batch) {
        formData.append('files', item.blob, item.name);
      }
      return formData;
    };

    let responseData: UploadBatchResponse;
    try {
      responseData = await postUploadBatchXhr(buildFormData());
    } catch (firstErr) {
      const message = firstErr instanceof Error ? firstErr.message : '';
      if (message.includes('Koneksi ke server terputus')) {
        responseData = await postUploadBatchXhr(buildFormData());
      } else {
        throw firstErr;
      }
    }

    if (Array.isArray(responseData.uploaded)) {
      allUploaded.push(...responseData.uploaded);
    }
    if (Array.isArray(responseData.rejected)) {
      allRejected.push(...responseData.rejected);
    }
    latestSnapshot = requireSnapshot(responseData.snapshot);
  }

  if (!latestSnapshot) {
    throw new Error('Data penyimpanan dari server tidak lengkap.');
  }

  return {
    uploaded: allUploaded,
    rejected: allRejected,
    oversized,
    snapshot: latestSnapshot,
  };
}

export async function moveFileApi(
  fileId: string,
  bucketId: string,
  folderPath: string,
): Promise<{ file: StorageSnapshot['files'][number]; snapshot: StorageSnapshot }> {
  const res = await safeFetch(`/api/files/${encodeURIComponent(fileId)}/move`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucketId, folderPath }),
  });
  const data = await parseJsonOrThrow<{
    file?: StorageSnapshot['files'][number];
    snapshot?: unknown;
  }>(res);
  if (!data.file) {
    throw new Error('Data file tidak ditemukan pada respons server.');
  }
  return {
    file: data.file,
    snapshot: requireSnapshot(data.snapshot),
  };
}

export async function deleteFileApi(fileId: string): Promise<{ snapshot: StorageSnapshot }> {
  const res = await safeFetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  const data = await parseJsonOrThrow<{ snapshot?: unknown }>(res);
  return { snapshot: requireSnapshot(data.snapshot) };
}

export function fetchFileBlobApi(fileId: string, inline = false): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/api/files/${encodeURIComponent(fileId)}/download${inline ? '?inline=1' : ''}`;
    xhr.open('GET', url, true);
    xhr.responseType = 'blob';
    xhr.timeout = 120_000;

    xhr.onload = async () => {
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      const blob = xhr.response as Blob | null;

      if (xhr.status >= 200 && xhr.status < 300) {
        if (!blob || blob.size === 0 || contentType.includes('text/html')) {
          reject(
            new Error(
              'Respons unduhan tidak valid. Silakan muat ulang halaman lalu coba unduh kembali.',
            ),
          );
          return;
        }
        try {
          const headBuffer = await blob.slice(0, 512).arrayBuffer();
          if (isHtmlPayload(new Uint8Array(headBuffer))) {
            reject(
              new Error(
                'File terdeteksi berisi halaman HTML (bukan dokumen asli). Silakan muat ulang halaman atau unggah ulang file aslinya.',
              ),
            );
            return;
          }
        } catch {
          // Ignore header read fallback and allow valid blob through
        }
        resolve(blob);
        return;
      }

      if (blob && contentType.includes('application/json')) {
        try {
          const text = await blob.text();
          const parsed = JSON.parse(text) as { error?: unknown };
          if (typeof parsed.error === 'string') {
            reject(new Error(parsed.error));
            return;
          }
        } catch {
          // Ignore JSON parse fallback error
        }
      }

      reject(new Error(`Gagal mengunduh file (status ${xhr.status}).`));
    };

    xhr.onerror = () => {
      reject(new Error('Koneksi terputus saat mengunduh file. Silakan coba lagi.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Waktu unduhan habis. Silakan coba lagi.'));
    };

    xhr.send();
  });
}

export async function downloadFileApi(file: { id: string; name: string }): Promise<void> {
  const blob = await fetchFileBlobApi(file.id, false);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = file.name;
  anchor.rel = 'noopener';
  anchor.className = 'hidden';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 10_000);
}