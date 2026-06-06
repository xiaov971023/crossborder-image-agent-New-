import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { scanSkuFolder } from '../src/services/importScanService.js';

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'scan-sku-'));
}

test('scanSkuFolder allows 30 nested product images and detects auxiliary files', async () => {
  const root = await tempDir();
  const imageDir = path.join(root, 'Main Images');
  const fileDir = path.join(root, 'file');
  await fs.mkdir(imageDir, { recursive: true });
  await fs.mkdir(fileDir, { recursive: true });
  for (let index = 1; index <= 30; index += 1) {
    await fs.writeFile(path.join(imageDir, `${index}.jpg`), 'fake image bytes');
  }
  await fs.writeFile(path.join(fileDir, 'description.html'), '<p>Modern sofa with storage chaise</p>', 'utf8');
  await fs.writeFile(path.join(root, 'demo.mp4'), 'video bytes');

  const result = await scanSkuFolder(root, { importedIndex: new Map() });

  assert.equal(result.status, 'new');
  assert.equal(result.imageCount, 30);
  assert.equal(result.auxiliaryFileCount, 1);
  assert.equal(result.excludedAuxiliaryFileCount, 1);
  assert.equal(result.auxiliaryFiles[0].originalName, 'description.html');
});

test('scanSkuFolder blocks more than 30 product images', async () => {
  const root = await tempDir();
  await fs.mkdir(path.join(root, 'images'), { recursive: true });
  for (let index = 1; index <= 31; index += 1) {
    await fs.writeFile(path.join(root, 'images', `${index}.jpg`), 'fake image bytes');
  }

  const result = await scanSkuFolder(root, { importedIndex: new Map() });

  assert.equal(result.status, 'too_many_images');
  assert.equal(result.imageCount, 31);
  assert.match(result.errors[0].message, /30/);
});
