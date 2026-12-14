import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_FILE_BYTES,
  computeBucketStats,
  filterFilesByQuery,
  formatBytes,
  getFileExtension,
  hasValidFileSignature,
  isAllowedFileExtension,
  isHtmlPayload,
  isSnapshotLike,
  joinFolderPath,
  normalizeSnapshot,
  partitionUploadBatch,
  validateBucketName,
  validateFolderName,
  validateUploadCandidates,
  type FileItem,
} from './storageRules';

test('validateBucketName enforces naming rules and uniqueness', () => {
  const existing = ['bucket-akademik', 'bucket-dosen'];

  assert.equal(validateBucketName('', existing).valid, false);
  assert.equal(validateBucketName('ab', existing).valid, false);
  assert.equal(validateBucketName('bucket ujian', existing).valid, false);
  assert.equal(validateBucketName('bucket--test', existing).valid, false);
  assert.equal(validateBucketName('bucket-akademik', existing).valid, false);

  const ok = validateBucketName('  Bucket-Ujian-2026 ', existing);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'bucket-ujian-2026');
});

test('validateFolderName normalizes spaces and prevents duplicates or invalid chars', () => {
  const existing = ['Data_Mahasiswa', 'RPS'];

  assert.equal(validateFolderName('', existing).valid, false);
  assert.equal(validateFolderName('data/nilai', existing).valid, false);
  assert.equal(validateFolderName('data_mahasiswa', existing).valid, false);

  const ok = validateFolderName('Kartu Rencana Studi', existing);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'Kartu_Rencana_Studi');
});

test('file extension validation accepts PDF, DOCX, XLSX, JPG/JPEG only', () => {
  assert.equal(isAllowedFileExtension('KRS_2026.pdf'), true);
  assert.equal(isAllowedFileExtension('RPS.DOCX'), true);
  assert.equal(isAllowedFileExtension('Nilai.xlsx'), true);
  assert.equal(isAllowedFileExtension('Diagram.jpg'), true);
  assert.equal(isAllowedFileExtension('Scan.jpeg'), true);

  assert.equal(isAllowedFileExtension('script.exe'), false);
  assert.equal(isAllowedFileExtension('archive.zip'), false);
  assert.equal(isAllowedFileExtension('noextension'), false);

  assert.equal(getFileExtension('Scan.jpeg'), 'JPG');
  assert.equal(getFileExtension('KRS.pdf'), 'PDF');
});

test('formatBytes formats sizes predictably', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1048576), '1.0 MB');
});

test('computeBucketStats and filterFilesByQuery work accurately', () => {
  const files: FileItem[] = [
    {
      id: '1',
      bucketId: 'bucket-akademik',
      folderPath: 'Data_Mahasiswa',
      name: 'Daftar_Mahasiswa.xlsx',
      extension: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: 1200,
      storageKey: '1_Daftar_Mahasiswa.xlsx',
      uploadedAt: '2026-11-17T08:30:00.000Z',
    },
    {
      id: '2',
      bucketId: 'bucket-dosen',
      folderPath: 'RPS',
      name: 'RPS_Cloud_Computing.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      sizeBytes: 800,
      storageKey: '2_RPS_Cloud_Computing.pdf',
      uploadedAt: '2026-11-17T08:30:00.000Z',
    },
  ];

  const stats = computeBucketStats('bucket-akademik', files);
  assert.deepEqual(stats, { fileCount: 1, totalBytes: 1200 });

  assert.equal(filterFilesByQuery(files, 'RPS').length, 1);
  assert.equal(filterFilesByQuery(files, 'RPS', 'bucket-akademik').length, 0);
  assert.equal(filterFilesByQuery(files, 'pdf').length, 1);
  assert.equal(joinFolderPath('', 'Data_Nilai'), 'Data_Nilai');
  assert.equal(joinFolderPath('Data_Nilai', '2026'), 'Data_Nilai/2026');
});

test('isSnapshotLike and normalizeSnapshot safely handle undefined and malformed inputs', () => {
  assert.equal(isSnapshotLike(undefined), false);
  assert.equal(isSnapshotLike(null), false);
  assert.equal(isSnapshotLike({}), false);
  assert.equal(isSnapshotLike({ buckets: [] }), false);
  assert.equal(isSnapshotLike({ buckets: [], folders: [], files: [] }), true);

  assert.deepEqual(normalizeSnapshot(undefined), { buckets: [], folders: [], files: [] });
  assert.deepEqual(normalizeSnapshot({ buckets: 'invalid' }), {
    buckets: [],
    folders: [],
    files: [],
  });
  const partial = normalizeSnapshot({
    buckets: [{ id: 'b1', name: 'b1', description: 'desc', createdAt: '2026-01-01' }],
  });
  assert.equal(partial.buckets.length, 1);
  assert.deepEqual(partial.folders, []);
  assert.deepEqual(partial.files, []);
});

test('validateUploadCandidates and partitionUploadBatch guard sizes, types, and request batches', () => {
  const candidates = [
    { name: 'krs.pdf', size: 12 * 1024 * 1024 },
    { name: 'nilai.xlsx', size: 12 * 1024 * 1024 },
    { name: 'terlalu_besar.pdf', size: MAX_UPLOAD_FILE_BYTES + 1 },
    { name: 'virus.exe', size: 1024 },
  ];

  const validated = validateUploadCandidates(candidates);
  assert.equal(validated.valid.length, 2);
  assert.deepEqual(validated.oversized, ['terlalu_besar.pdf']);
  assert.deepEqual(validated.invalidType, ['virus.exe']);

  const batches = partitionUploadBatch(validated.valid, 20 * 1024 * 1024);
  assert.equal(batches.length, 2);
  assert.equal(batches[0][0].name, 'krs.pdf');
  assert.equal(batches[1][0].name, 'nilai.xlsx');
});

test('isHtmlPayload and hasValidFileSignature reject HTML-disguised and corrupt uploads', () => {
  const htmlBytes = Buffer.from('<!doctype html><html lang="en"><title>Cookie check</title></html>');
  assert.equal(isHtmlPayload(htmlBytes), true);
  assert.equal(hasValidFileSignature('DOCX', htmlBytes), false);
  assert.equal(hasValidFileSignature('XLSX', htmlBytes), false);
  assert.equal(hasValidFileSignature('PDF', htmlBytes), false);
  assert.equal(hasValidFileSignature('JPG', htmlBytes), false);

  assert.equal(hasValidFileSignature('DOCX', Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14])), true);
  assert.equal(hasValidFileSignature('XLSX', Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14])), true);
  assert.equal(hasValidFileSignature('PDF', Buffer.from('%PDF-1.4\n...')), true);
  assert.equal(hasValidFileSignature('JPG', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), true);
});
