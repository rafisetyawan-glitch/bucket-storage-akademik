import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import ExcelJS from 'exceljs';

export async function buildDocxBuffer(title: string, detail: string): Promise<Buffer> {
  const doc = new Document({
    creator: 'Bucket Storage Akademik',
    title,
    description: detail,
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [
              new TextRun({
                text: title,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 160 },
            children: [
              new TextRun({
                text: detail,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'Institusi: ',
                bold: true,
              }),
              new TextRun({
                text: 'Universitas Pamulang — Fakultas Ilmu Komputer (Program Studi Sistem Informasi S-1)',
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Dokumen ini tersimpan dan dikelola melalui sistem Bucket Storage Akademik.',
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export async function buildXlsxBuffer(title: string, detail: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Bucket Storage Akademik';
  workbook.created = new Date('2026-11-17T08:30:00.000Z');
  workbook.modified = new Date('2026-11-17T08:30:00.000Z');

  const sheet = workbook.addWorksheet('Data_Akademik');
  sheet.columns = [
    { key: 'col1', width: 16 },
    { key: 'col2', width: 24 },
    { key: 'col3', width: 48 },
    { key: 'col4', width: 16 },
  ];

  const row1 = sheet.addRow(['Dokumen', title]);
  row1.font = { bold: true };
  sheet.addRow(['Keterangan', detail]);
  sheet.addRow(['Institusi', 'Universitas Pamulang — Program Studi Sistem Informasi S-1']);
  sheet.addRow([]);

  const headerRow = sheet.addRow(['No', 'Kode', 'Keterangan Data', 'Status']);
  headerRow.font = { bold: true };
  sheet.addRow([1, 'SI-001', 'Contoh entri dokumen akademik terverifikasi', 'Aktif']);
  sheet.addRow([2, 'SI-002', 'Arsip semester gasal 2026/2027', 'Aktif']);

  const output = await workbook.xlsx.writeBuffer();
  return Buffer.from(output);
}
