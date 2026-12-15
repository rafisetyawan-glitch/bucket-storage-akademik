import { del } from '@vercel/blob';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import {
  getFileExtension,
  hasValidFileSignature,
  isAllowedFileExtension,
  isHtmlPayload,
  isSnapshotLike,
  joinFolderPath,
  normalizeSnapshot,
  validateBucketName,
  validateFolderName,
  type BucketItem,
  type FileItem,
  type FolderItem,
  type StorageSnapshot,
} from './src/utils/storageRules.ts';
import {
  SEED_FILE_DETAILS,
  buildSampleFileBuffer,
  createInitialSeedStorage,
} from './server/seedData.ts';

const STORAGE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'bucket-storage')
  : path.resolve(process.cwd(), 'storage');
const OBJECTS_DIR = path.join(STORAGE_DIR, 'objects');
const METADATA_PATH = path.join(STORAGE_DIR, 'metadata.json');

function writeSnapshot(snapshot: StorageSnapshot): void {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const tempPath = `${METADATA_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(normalizeSnapshot(snapshot), null, 2), 'utf8');
  fs.renameSync(tempPath, METADATA_PATH);
}

function isStandardOfficeArchive(filePath: string): boolean {
  try {
    const buf = fs.readFileSync(filePath);
    return (
      buf.length > 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      buf[2] === 0x03 &&
      buf[3] === 0x04 &&
      buf.includes('docProps/core.xml')
    );
  } catch {
    return false;
  }
}

async function upgradeLegacySeedOfficeFiles(snapshot: StorageSnapshot): Promise<boolean> {
  let changed = false;
  for (const file of snapshot.files) {
    if (!file.id.startsWith('file-seed-')) continue;
    if (file.extension !== 'DOCX' && file.extension !== 'XLSX') continue;
    const diskPath = path.join(OBJECTS_DIR, file.storageKey);
    if (!fs.existsSync(diskPath) || !isStandardOfficeArchive(diskPath)) {
      const detail = SEED_FILE_DETAILS[file.id] || 'Dokumen akademik Universitas Pamulang';
      const buffer = await buildSampleFileBuffer(file.extension, file.name, detail);
      fs.writeFileSync(diskPath, buffer);
      file.sizeBytes = buffer.byteLength;
      changed = true;
    } else {
      const actualSize = fs.statSync(diskPath).size;
      if (file.sizeBytes !== actualSize) {
        file.sizeBytes = actualSize;
        changed = true;
      }
    }
  }
  return changed;
}

async function ensureStorageInitialized(): Promise<StorageSnapshot> {
  fs.mkdirSync(OBJECTS_DIR, { recursive: true });
  if (fs.existsSync(METADATA_PATH)) {
    try {
      const raw = fs.readFileSync(METADATA_PATH, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (isSnapshotLike(parsed)) {
        const snapshot = normalizeSnapshot(parsed);
        if (await upgradeLegacySeedOfficeFiles(snapshot)) {
          writeSnapshot(snapshot);
        }
        return snapshot;
      }
    } catch {
      // Fall through to re-seed if metadata file is unreadable or corrupt
    }
  }
  const seed = await createInitialSeedStorage(OBJECTS_DIR);
  writeSnapshot(seed);
  return seed;
}

function readSnapshot(): StorageSnapshot {
  fs.mkdirSync(OBJECTS_DIR, { recursive: true });
  if (fs.existsSync(METADATA_PATH)) {
    try {
      const raw = fs.readFileSync(METADATA_PATH, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (isSnapshotLike(parsed)) {
        return normalizeSnapshot(parsed);
      }
    } catch {
      // Ignore parse errors and return empty normalized fallback until re-seeded
    }
  }
  return { buckets: [], folders: [], files: [] };
}

const MIME_MAP: Record<string, string> = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  JPG: 'image/jpeg',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max per file
    files: 20,
  },
});

export async function createApp() {
  const app = express();
  app.use(express.json());

  await ensureStorageInitialized();

  // Read full storage snapshot
  app.get('/api/storage', (_req: Request, res: Response) => {
    const snapshot = readSnapshot();
    res.json(snapshot);
  });

  // Create bucket
  app.post('/api/buckets', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    const validation = validateBucketName(
      rawName,
      snapshot.buckets.map((b) => b.name),
    );
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const newBucket: BucketItem = {
      id: validation.normalized,
      name: validation.normalized,
      description: description || 'Penyimpanan dokumen akademik',
      createdAt: new Date().toISOString(),
    };

    snapshot.buckets.push(newBucket);
    writeSnapshot(snapshot);
    res.status(201).json({ bucket: newBucket, snapshot });
  });

  // Delete bucket and all nested folders/files
  app.delete('/api/buckets/:bucketId', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const bucketId = String(req.params.bucketId || '');
    const exists = snapshot.buckets.some((b) => b.id === bucketId);
    if (!exists) {
      res.status(404).json({ error: 'Bucket tidak ditemukan.' });
      return;
    }

    const filesToDelete = snapshot.files.filter((f) => f.bucketId === bucketId);
    for (const file of filesToDelete) {
      const targetPath = path.join(OBJECTS_DIR, file.storageKey);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    }

    snapshot.buckets = snapshot.buckets.filter((b) => b.id !== bucketId);
    snapshot.folders = snapshot.folders.filter((f) => f.bucketId !== bucketId);
    snapshot.files = snapshot.files.filter((f) => f.bucketId !== bucketId);
    writeSnapshot(snapshot);

    res.json({ snapshot });
  });

  // Create folder
  app.post('/api/folders', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const bucketId = typeof req.body?.bucketId === 'string' ? req.body.bucketId : '';
    const parentPath = typeof req.body?.parentPath === 'string' ? req.body.parentPath : '';
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';

    if (!snapshot.buckets.some((b) => b.id === bucketId)) {
      res.status(404).json({ error: 'Bucket tujuan tidak ditemukan.' });
      return;
    }

    const siblingNames = snapshot.folders
      .filter((f) => f.bucketId === bucketId && f.parentPath === parentPath)
      .map((f) => f.name);

    const validation = validateFolderName(rawName, siblingNames);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const newFolder: FolderItem = {
      id: `fld-${crypto.randomUUID().slice(0, 8)}`,
      bucketId,
      name: validation.normalized,
      parentPath,
      path: joinFolderPath(parentPath, validation.normalized),
      createdAt: new Date().toISOString(),
    };

    snapshot.folders.push(newFolder);
    writeSnapshot(snapshot);
    res.status(201).json({ folder: newFolder, snapshot });
  });

  // Delete folder and nested contents
  app.delete('/api/folders', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const bucketId = typeof req.body?.bucketId === 'string' ? req.body.bucketId : '';
    const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';

    if (!bucketId || !folderPath) {
      res.status(400).json({ error: 'Parameter folder tidak lengkap.' });
      return;
    }

    const isInsideFolder = (targetPath: string) =>
      targetPath === folderPath || targetPath.startsWith(`${folderPath}/`);

    const filesToDelete = snapshot.files.filter(
      (f) => f.bucketId === bucketId && isInsideFolder(f.folderPath),
    );
    for (const file of filesToDelete) {
      const diskPath = path.join(OBJECTS_DIR, file.storageKey);
      if (fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
    }

    snapshot.folders = snapshot.folders.filter(
      (f) => !(f.bucketId === bucketId && isInsideFolder(f.path)),
    );
    snapshot.files = snapshot.files.filter(
      (f) => !(f.bucketId === bucketId && isInsideFolder(f.folderPath)),
    );
    writeSnapshot(snapshot);

    res.json({ snapshot });
  });

  // Cek apakah Vercel Blob aktif
  app.get('/api/blob-status', (_req: Request, res: Response) => {
    res.json({ enabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN) });
  });

  // Token handler untuk client upload langsung ke Vercel Blob (> 4.5 MB)
  app.post('/api/blob-upload', async (req: Request, res: Response) => {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      res.status(501).json({ error: 'Vercel Blob belum dikonfigurasi.' });
      return;
    }
    try {
      const body = req.body as HandleUploadBody;
      const jsonResponse = await handleUpload({
        body,
        request: req,
        onBeforeGenerateToken: async () => ({
          maximumSizeInBytes: 25 * 1024 * 1024,
          addRandomSuffix: true,
        }),
        onUploadCompleted: async () => {},
      });
      res.json(jsonResponse);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membuat token unggah Blob.';
      res.status(400).json({ error: message });
    }
  });

  // Simpan metadata file setelah berhasil diunggah ke Vercel Blob
  app.post('/api/files/register', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const bucketId = typeof req.body?.bucketId === 'string' ? req.body.bucketId : '';
    const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';
    const name = typeof req.body?.name === 'string' ? path.basename(req.body.name) : '';
    const sizeBytes = typeof req.body?.sizeBytes === 'number' ? req.body.sizeBytes : 0;
    const blobUrl = typeof req.body?.blobUrl === 'string' ? req.body.blobUrl : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';

    if (!snapshot.buckets.some((b) => b.id === bucketId)) {
      res.status(404).json({ error: 'Bucket tujuan tidak ditemukan.' });
      return;
    }
    if (!name || !blobUrl.startsWith('https://')) {
      res.status(400).json({ error: 'Data file Blob tidak valid.' });
      return;
    }
    if (!isAllowedFileExtension(name)) {
      res.status(400).json({ error: `Format file tidak didukung (${name}).` });
      return;
    }
    if (sizeBytes > 25 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran file maksimal 25 MB per file.' });
      return;
    }

    const extension = getFileExtension(name);
    const record: FileItem = {
      id: `file-${crypto.randomUUID().slice(0, 8)}`,
      bucketId,
      folderPath,
      name,
      extension,
      mimeType: MIME_MAP[extension] || rawMime || 'application/octet-stream',
      sizeBytes,
      storageKey: blobUrl,
      uploadedAt: new Date().toISOString(),
    };
    snapshot.files.push(record);
    writeSnapshot(snapshot);
    res.status(201).json({ uploaded: [record], rejected: [], snapshot });
  });

  // Upload files
  app.post('/api/upload', upload.array('files', 20), (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const bucketId = typeof req.body?.bucketId === 'string' ? req.body.bucketId : '';
    const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';

    if (!snapshot.buckets.some((b) => b.id === bucketId)) {
      res.status(404).json({ error: 'Bucket tujuan tidak ditemukan.' });
      return;
    }

    const uploaded = req.files as Express.Multer.File[] | undefined;
    if (!uploaded || uploaded.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu file untuk diunggah.' });
      return;
    }

    const rejected: string[] = [];
    const corruptRejected: string[] = [];
    const createdFiles: FileItem[] = [];

    for (const item of uploaded) {
      const originalName = path.basename(item.originalname || 'dokumen');
      if (!isAllowedFileExtension(originalName)) {
        rejected.push(originalName);
        continue;
      }

      const extension = getFileExtension(originalName);
      if (!hasValidFileSignature(extension, item.buffer)) {
        corruptRejected.push(originalName);
        continue;
      }

      const id = `file-${crypto.randomUUID().slice(0, 8)}`;
      const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageKey = `${id}_${safeName}`;

      fs.writeFileSync(path.join(OBJECTS_DIR, storageKey), item.buffer);

      const record: FileItem = {
        id,
        bucketId,
        folderPath,
        name: originalName,
        extension,
        mimeType: MIME_MAP[extension] || item.mimetype || 'application/octet-stream',
        sizeBytes: item.size,
        storageKey,
        uploadedAt: new Date().toISOString(),
      };
      snapshot.files.push(record);
      createdFiles.push(record);
    }

    if (createdFiles.length === 0 && corruptRejected.length > 0 && rejected.length === 0) {
      res.status(400).json({
        error: `Isi file rusak atau bukan dokumen asli (${corruptRejected.join(', ')}). Unggah dokumen asli yang valid.`,
      });
      return;
    }

    if (createdFiles.length === 0 && (rejected.length > 0 || corruptRejected.length > 0)) {
      const allRejected = [...rejected, ...corruptRejected];
      res.status(400).json({
        error: `Format atau isi file tidak valid (${allRejected.join(', ')}). Gunakan file PDF, DOCX, XLSX, atau JPG asli.`,
      });
      return;
    }

    writeSnapshot(snapshot);
    res.status(201).json({
      uploaded: createdFiles,
      rejected: [...rejected, ...corruptRejected],
      snapshot,
    });
  });

  // Download or inline preview file
  app.get('/api/files/:fileId/download', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const fileId = String(req.params.fileId || '');
    const record = snapshot.files.find((f) => f.id === fileId);
    if (!record) {
      res.status(404).json({ error: 'File tidak ditemukan.' });
      return;
    }
    if (record.storageKey.startsWith('https://')) {
      res.redirect(302, record.storageKey);
      return;
    }

    const diskPath = path.join(OBJECTS_DIR, record.storageKey);
    if (!fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Objek file fisik tidak tersedia di server.' });
      return;
    }

    const inline = req.query.inline === '1';
    const stat = fs.statSync(diskPath);
    const fd = fs.openSync(diskPath, 'r');
    const headerBuf = Buffer.alloc(Math.min(512, stat.size));
    try {
      fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (isHtmlPayload(headerBuf)) {
      res.status(422).json({
        error: `File "${record.name}" terdeteksi rusak (berisi HTML, bukan dokumen ${record.extension} asli). Hapus file ini lalu unggah ulang file aslinya.`,
      });
      return;
    }

    const asciiFallback = record.name.replace(/[^\x20-\x7E]+/g, '_').replace(/"/g, '_');
    const encodedUtf8 = encodeURIComponent(record.name);
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
    );
    fs.createReadStream(diskPath).pipe(res);
  });

  // Move file to another folder/bucket
  app.patch('/api/files/:fileId/move', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const fileId = String(req.params.fileId || '');
    const targetBucketId = typeof req.body?.bucketId === 'string' ? req.body.bucketId : '';
    const targetFolderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';

    const record = snapshot.files.find((f) => f.id === fileId);
    if (!record) {
      res.status(404).json({ error: 'File tidak ditemukan.' });
      return;
    }
    if (!snapshot.buckets.some((b) => b.id === targetBucketId)) {
      res.status(404).json({ error: 'Bucket tujuan tidak ditemukan.' });
      return;
    }

    record.bucketId = targetBucketId;
    record.folderPath = targetFolderPath;
    writeSnapshot(snapshot);
    res.json({ file: record, snapshot });
  });

  // Delete file
  app.delete('/api/files/:fileId', async (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const fileId = String(req.params.fileId || '');
    const record = snapshot.files.find((f) => f.id === fileId);
    if (!record) {
      res.status(404).json({ error: 'File tidak ditemukan.' });
      return;
    }

    if (record.storageKey.startsWith('https://')) {
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        try {
          await del(record.storageKey);
        } catch {
          // Abaikan jika gagal hapus di Blob
        }
      }
    } else {
      const diskPath = path.join(OBJECTS_DIR, record.storageKey);
      if (fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
    }

    snapshot.files = snapshot.files.filter((f) => f.id !== fileId);
    writeSnapshot(snapshot);
    res.json({ snapshot });
  });

  // Search files endpoint
  app.get('/api/search', (req: Request, res: Response) => {
    const snapshot = readSnapshot();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const bucketId = typeof req.query.bucketId === 'string' ? req.query.bucketId : '';
    if (!q) {
      res.json({ results: [] });
      return;
    }

    const results = snapshot.files.filter((f) => {
      if (bucketId && f.bucketId !== bucketId) return false;
      return (
        f.name.toLowerCase().includes(q) ||
        f.folderPath.toLowerCase().includes(q) ||
        f.extension.toLowerCase().includes(q)
      );
    });
    res.json({ results });
  });

  // Guard unknown /api routes so they never fall through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Return JSON errors for Multer / JSON body / unexpected server errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Ukuran file maksimal 25 MB per file.' });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        res.status(400).json({ error: 'Maksimal 20 file dalam sekali unggah.' });
        return;
      }
      res.status(400).json({ error: 'Gagal memproses unggahan file.' });
      return;
    }
    const message =
      err instanceof Error && err.message ? err.message : 'Terjadi kesalahan internal server.';
    res.status(500).json({ error: message });
  });

  return app;
}

async function startServer() {
  const app = await createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Bucket Storage server running on http://localhost:${port}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}
