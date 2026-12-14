import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDocxBuffer, buildXlsxBuffer } from './ooxmlBuilder';

test('buildDocxBuffer produces a standard Microsoft Word OOXML archive', async () => {
  const buf = await buildDocxBuffer('Profil_Dosen.docx', 'Daftar profil dosen pengampu');
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.equal(buf.includes('docProps/core.xml'), true);

  const tmpFile = path.join(os.tmpdir(), `test_docx_${process.pid}.docx`);
  fs.writeFileSync(tmpFile, buf);
  try {
    const out = execFileSync('python3', [
      '-c',
      `import zipfile, xml.etree.ElementTree as ET, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
  assert z.testzip() is None
  names = set(z.namelist())
  assert {'[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/document.xml', 'word/styles.xml'}.issubset(names)
  for name in names:
    if name.endswith('.xml') or name.endswith('.rels'):
      ET.fromstring(z.read(name))
  doc_xml = z.read('word/document.xml').decode('utf-8')
  assert 'Profil_Dosen.docx' in doc_xml
print('DOCX_OK')`,
      tmpFile,
    ]);
    assert.equal(out.toString('utf8').trim(), 'DOCX_OK');
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

test('buildXlsxBuffer produces a standard Microsoft Excel OOXML archive', async () => {
  const buf = await buildXlsxBuffer('Rekap_Nilai.xlsx', 'Rekap nilai mata kuliah');
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.equal(buf.includes('docProps/core.xml'), true);

  const tmpFile = path.join(os.tmpdir(), `test_xlsx_${process.pid}.xlsx`);
  fs.writeFileSync(tmpFile, buf);
  try {
    const out = execFileSync('python3', [
      '-c',
      `import zipfile, xml.etree.ElementTree as ET, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
  assert z.testzip() is None
  names = set(z.namelist())
  assert {'[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml'}.issubset(names)
  for name in names:
    if name.endswith('.xml') or name.endswith('.rels'):
      ET.fromstring(z.read(name))
print('XLSX_OK')`,
      tmpFile,
    ]);
    assert.equal(out.toString('utf8').trim(), 'XLSX_OK');
  } finally {
    fs.unlinkSync(tmpFile);
  }
});
