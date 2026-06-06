import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import AdmZip from 'adm-zip';
import {
  collectAuxiliaryFilesFromFolder,
  extractAuxiliaryText,
  isAuxiliaryFile,
  isExcludedAuxiliaryFile
} from '../src/services/auxiliaryFileService.js';

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'aux-files-'));
}

test('auxiliary file classifier accepts documents and excludes videos', () => {
  assert.equal(isAuxiliaryFile('description.html'), true);
  assert.equal(isAuxiliaryFile('product.xlsx'), true);
  assert.equal(isAuxiliaryFile('manual.pdf'), true);
  assert.equal(isAuxiliaryFile('details.csv'), true);
  assert.equal(isAuxiliaryFile('demo.mp4'), false);
  assert.equal(isExcludedAuxiliaryFile('demo.mp4'), true);
  assert.equal(isExcludedAuxiliaryFile('clip.webm'), true);
});

test('extractAuxiliaryText reads text, html, csv, and simple xlsx files', async () => {
  const root = await tempDir();
  const textPath = path.join(root, 'details.txt');
  const htmlPath = path.join(root, 'description.html');
  const csvPath = path.join(root, 'specs.csv');
  const xlsxPath = path.join(root, 'product.xlsx');
  await fs.writeFile(textPath, 'Sofa color: light gray\nSeat depth: 62 cm', 'utf8');
  await fs.writeFile(htmlPath, '<html><body><h1>Modular Sofa</h1><p>Chenille fabric</p></body></html>', 'utf8');
  await fs.writeFile(csvPath, 'field,value\nmaterial,solid wood frame\nstyle,L-shaped sofa', 'utf8');
  const zip = new AdmZip();
  zip.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?>', 'utf8'));
  zip.addFile('xl/sharedStrings.xml', Buffer.from('<sst><si><t>3-seat sofa</t></si><si><t>Removable cushion cover</t></si></sst>', 'utf8'));
  zip.addFile('xl/worksheets/sheet1.xml', Buffer.from('<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row></sheetData></worksheet>', 'utf8'));
  zip.writeZip(xlsxPath);

  assert.match((await extractAuxiliaryText(textPath)).text, /Seat depth/);
  assert.match((await extractAuxiliaryText(htmlPath)).text, /Modular Sofa Chenille fabric/);
  assert.match((await extractAuxiliaryText(csvPath)).text, /solid wood frame/);
  assert.match((await extractAuxiliaryText(xlsxPath)).text, /3-seat sofa/);
});

test('collectAuxiliaryFilesFromFolder finds nested auxiliary files and reports excluded videos', async () => {
  const root = await tempDir();
  await fs.mkdir(path.join(root, 'file'), { recursive: true });
  await fs.mkdir(path.join(root, 'video'), { recursive: true });
  await fs.writeFile(path.join(root, 'file', 'manual.pdf'), 'fake pdf content', 'utf8');
  await fs.writeFile(path.join(root, 'description.html'), '<p>Sofa bed</p>', 'utf8');
  await fs.writeFile(path.join(root, 'video', 'demo.mp4'), 'video', 'utf8');

  const result = await collectAuxiliaryFilesFromFolder(root);

  assert.deepEqual(result.files.map((file) => file.originalName).sort(), ['description.html', 'manual.pdf']);
  assert.equal(result.excluded.some((file) => file.originalName === 'demo.mp4'), true);
  assert.equal(result.text.some((item) => /Sofa bed/.test(item.text)), true);
});
