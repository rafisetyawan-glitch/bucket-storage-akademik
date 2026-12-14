import fs from 'node:fs';
import path from 'node:path';
import type { BucketItem, FileItem, FolderItem, StorageSnapshot } from '../src/utils/storageRules.ts';
import { buildDocxBuffer, buildXlsxBuffer } from './ooxmlBuilder.ts';

function buildMinimalPdfBuffer(title: string, subtitle: string): Buffer {
  const escapePdfText = (input: string) =>
    input.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const streamContent = [
    'BT',
    '/F1 16 Tf',
    '54 740 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 11 Tf',
    '0 -26 Td',
    `(${escapePdfText(subtitle)}) Tj`,
    '0 -22 Td',
    '(Dokumen akademik tersimpan di Bucket Storage Universitas Pamulang.) Tj',
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

// Valid minimal 1x1 JPEG image (rendered cleanly in browser <img> preview)
const MINIMAL_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

export async function buildSampleFileBuffer(
  extension: string,
  name: string,
  detail: string,
): Promise<Buffer> {
  if (extension === 'PDF') {
    return buildMinimalPdfBuffer(name, detail);
  }
  if (extension === 'JPG') {
    return Buffer.from(MINIMAL_JPEG_BASE64, 'base64');
  }
  if (extension === 'DOCX') {
    return buildDocxBuffer(name, detail);
  }
  if (extension === 'XLSX') {
    return buildXlsxBuffer(name, detail);
  }
  const payload = `Dokumen: ${name}\nKeterangan: ${detail}\nSistem: Bucket Storage Akademik`;
  return Buffer.from(payload, 'utf8');
}

export const SEED_FILE_DETAILS: Record<string, string> = {
  'file-seed-1': 'Rekapitulasi data mahasiswa aktif Program Studi Sistem Informasi Semester 5',
  'file-seed-2': 'Kartu Rencana Studi Semester Gasal Tahun Akademik 2026/2027',
  'file-seed-3': 'Transkrip nilai akademik sementara mahasiswa Sistem Informasi',
  'file-seed-4': 'Rekap nilai UTS dan UAS mata kuliah Cloud Computing',
  'file-seed-5': 'Daftar profil dan NIDN dosen pengampu Sistem Informasi',
  'file-seed-6': 'Rencana Pembelajaran Semester mata kuliah Cloud Computing (3 SKS)',
  'file-seed-7': 'Panduan praktikum infrastruktur penyimpanan awan',
  'file-seed-8': 'Slide perkuliahan pengantar arsitektur dan layanan cloud computing',
  'file-seed-9': 'Ilustrasi arsitektur penyimpanan objek berbasis bucket',
  'file-seed-10': 'Materi perkuliahan perancangan basis data relasional',
  'file-seed-11': 'Surat Keputusan Dekan Fakultas Ilmu Komputer Semester Gasal',
  'file-seed-12': 'Jadwal Ujian Akhir Semester Program Studi Sistem Informasi',
  'file-seed-13': 'Templat berita acara pelaksanaan ujian akhir semester',
  'file-seed-14': 'Arsip kelulusan sarjana Sistem Informasi tahun 2026',
  'file-seed-15': 'Dokumen evaluasi diri dan borang akreditasi program studi',
  'file-seed-16': 'Laporan evaluasi mutu akademik semester gasal',
};

export async function createInitialSeedStorage(objectsDir: string): Promise<StorageSnapshot> {
  const now = '2026-11-17T08:30:00.000Z';

  const buckets: BucketItem[] = [
    {
      id: 'bucket-akademik',
      name: 'bucket-akademik',
      description: 'Penyimpanan data mahasiswa',
      createdAt: now,
    },
    {
      id: 'bucket-dosen',
      name: 'bucket-dosen',
      description: 'Penyimpanan data dosen',
      createdAt: now,
    },
    {
      id: 'bucket-materi',
      name: 'bucket-materi',
      description: 'Penyimpanan materi perkuliahan',
      createdAt: now,
    },
    {
      id: 'bucket-administrasi',
      name: 'bucket-administrasi',
      description: 'Dokumen administrasi',
      createdAt: now,
    },
    {
      id: 'bucket-arsip',
      name: 'bucket-arsip',
      description: 'Penyimpanan arsip akademik',
      createdAt: now,
    },
  ];

  const folderSpecs: Array<{ bucketId: string; name: string }> = [
    // bucket-akademik (sesuai contoh di soal)
    { bucketId: 'bucket-akademik', name: 'Data_Mahasiswa' },
    { bucketId: 'bucket-akademik', name: 'Data_Nilai' },
    { bucketId: 'bucket-akademik', name: 'Kartu_Rencana_Studi' },
    { bucketId: 'bucket-akademik', name: 'Transkrip_Nilai' },
    // bucket-dosen (sesuai contoh di soal)
    { bucketId: 'bucket-dosen', name: 'Data_Dosen' },
    { bucketId: 'bucket-dosen', name: 'RPS' },
    { bucketId: 'bucket-dosen', name: 'Materi_Pengajaran' },
    // bucket-materi
    { bucketId: 'bucket-materi', name: 'Cloud_Computing' },
    { bucketId: 'bucket-materi', name: 'Basis_Data' },
    { bucketId: 'bucket-materi', name: 'Jaringan_Komputer' },
    // bucket-administrasi
    { bucketId: 'bucket-administrasi', name: 'Surat_Keputusan' },
    { bucketId: 'bucket-administrasi', name: 'Jadwal_Ujian' },
    { bucketId: 'bucket-administrasi', name: 'Berita_Acara' },
    // bucket-arsip
    { bucketId: 'bucket-arsip', name: 'Arsip_Wisuda' },
    { bucketId: 'bucket-arsip', name: 'Akreditasi_Prodi' },
    { bucketId: 'bucket-arsip', name: 'Laporan_Semester' },
  ];

  const folders: FolderItem[] = folderSpecs.map((spec, idx) => ({
    id: `fld-seed-${idx + 1}`,
    bucketId: spec.bucketId,
    name: spec.name,
    parentPath: '',
    path: spec.name,
    createdAt: now,
  }));

  const fileSpecs: Array<{
    bucketId: string;
    folderPath: string;
    name: string;
    extension: string;
    mimeType: string;
    detail: string;
  }> = [
    // bucket-akademik (minimal 3 file)
    {
      bucketId: 'bucket-akademik',
      folderPath: 'Data_Mahasiswa',
      name: 'Daftar_Mahasiswa_SI_Semester_5.xlsx',
      extension: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      detail: 'Rekapitulasi data mahasiswa aktif Program Studi Sistem Informasi Semester 5',
    },
    {
      bucketId: 'bucket-akademik',
      folderPath: 'Kartu_Rencana_Studi',
      name: 'KRS_Gasal_2026_2027.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Kartu Rencana Studi Semester Gasal Tahun Akademik 2026/2027',
    },
    {
      bucketId: 'bucket-akademik',
      folderPath: 'Transkrip_Nilai',
      name: 'Transkrip_Nilai_Sementara.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Transkrip nilai akademik sementara mahasiswa Sistem Informasi',
    },
    {
      bucketId: 'bucket-akademik',
      folderPath: 'Data_Nilai',
      name: 'Rekap_Nilai_Cloud_Computing.xlsx',
      extension: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      detail: 'Rekap nilai UTS dan UAS mata kuliah Cloud Computing',
    },
    // bucket-dosen (minimal 3 file)
    {
      bucketId: 'bucket-dosen',
      folderPath: 'Data_Dosen',
      name: 'Profil_Dosen_Pengampu_SI.docx',
      extension: 'DOCX',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      detail: 'Daftar profil dan NIDN dosen pengampu Sistem Informasi',
    },
    {
      bucketId: 'bucket-dosen',
      folderPath: 'RPS',
      name: 'RPS_Cloud_Computing_2026.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Rencana Pembelajaran Semester mata kuliah Cloud Computing (3 SKS)',
    },
    {
      bucketId: 'bucket-dosen',
      folderPath: 'Materi_Pengajaran',
      name: 'Modul_Praktikum_Bucket_Storage.docx',
      extension: 'DOCX',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      detail: 'Panduan praktikum infrastruktur penyimpanan awan',
    },
    // bucket-materi (minimal 3 file)
    {
      bucketId: 'bucket-materi',
      folderPath: 'Cloud_Computing',
      name: 'Pertemuan_01_Pengantar_Cloud.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Slide perkuliahan pengantar arsitektur dan layanan cloud computing',
    },
    {
      bucketId: 'bucket-materi',
      folderPath: 'Cloud_Computing',
      name: 'Diagram_Arsitektur_Bucket_Storage.jpg',
      extension: 'JPG',
      mimeType: 'image/jpeg',
      detail: 'Ilustrasi arsitektur penyimpanan objek berbasis bucket',
    },
    {
      bucketId: 'bucket-materi',
      folderPath: 'Basis_Data',
      name: 'Normalisasi_Skema_Relasional.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Materi perkuliahan perancangan basis data relasional',
    },
    // bucket-administrasi (minimal 3 file)
    {
      bucketId: 'bucket-administrasi',
      folderPath: 'Surat_Keputusan',
      name: 'SK_Pengampu_Mata_Kuliah_Gasal.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Surat Keputusan Dekan Fakultas Ilmu Komputer Semester Gasal',
    },
    {
      bucketId: 'bucket-administrasi',
      folderPath: 'Jadwal_Ujian',
      name: 'Jadwal_UAS_Reguler_CK_CS.xlsx',
      extension: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      detail: 'Jadwal Ujian Akhir Semester Program Studi Sistem Informasi',
    },
    {
      bucketId: 'bucket-administrasi',
      folderPath: 'Berita_Acara',
      name: 'Format_Berita_Acara_Ujian.docx',
      extension: 'DOCX',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      detail: 'Templat berita acara pelaksanaan ujian akhir semester',
    },
    // bucket-arsip (minimal 3 file)
    {
      bucketId: 'bucket-arsip',
      folderPath: 'Arsip_Wisuda',
      name: 'Buku_Wisuda_Periode_2026.pdf',
      extension: 'PDF',
      mimeType: 'application/pdf',
      detail: 'Arsip kelulusan sarjana Sistem Informasi tahun 2026',
    },
    {
      bucketId: 'bucket-arsip',
      folderPath: 'Akreditasi_Prodi',
      name: 'Borang_Akreditasi_Sistem_Informasi.docx',
      extension: 'DOCX',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      detail: 'Dokumen evaluasi diri dan borang akreditasi program studi',
    },
    {
      bucketId: 'bucket-arsip',
      folderPath: 'Laporan_Semester',
      name: 'Rekap_Evaluasi_Pembelajaran_2026.xlsx',
      extension: 'XLSX',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      detail: 'Laporan evaluasi mutu akademik semester gasal',
    },
  ];

  fs.mkdirSync(objectsDir, { recursive: true });

  const files: FileItem[] = await Promise.all(
    fileSpecs.map(async (spec, idx) => {
      const id = `file-seed-${idx + 1}`;
      const storageKey = `${id}_${spec.name}`;
      const buffer = await buildSampleFileBuffer(spec.extension, spec.name, spec.detail);
      fs.writeFileSync(path.join(objectsDir, storageKey), buffer);

      return {
        id,
        bucketId: spec.bucketId,
        folderPath: spec.folderPath,
        name: spec.name,
        extension: spec.extension,
        mimeType: spec.mimeType,
        sizeBytes: buffer.byteLength,
        storageKey,
        uploadedAt: now,
      };
    }),
  );

  return { buckets, folders, files };
}
