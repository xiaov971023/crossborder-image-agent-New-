import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';

export const MAX_PRODUCT_IMAGE_COUNT = 30;
export const MAX_PRODUCT_IMAGE_SIZE = 10 * 1024 * 1024;
export const MAX_SKU_TOTAL_SIZE = 100 * 1024 * 1024;
export const MAX_AUXILIARY_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_AUXILIARY_TEXT_CHARS = 12000;
export const MAX_AUXILIARY_SCAN_DEPTH = 4;

const imageExtensions = new Set(['jpg', 'jpeg', 'png', 'webp']);
const auxiliaryExtensions = new Set(['txt', 'csv', 'html', 'htm', 'pdf', 'xls', 'xlsx', 'doc', 'docx']);
const excludedAuxiliaryExtensions = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'm4v']);

function normalizeExt(fileNameOrExt) {
  return String(fileNameOrExt || '').replace(/^\./, '').trim().toLowerCase();
}

export function extensionOf(fileName) {
  return normalizeExt(path.extname(fileName));
}

export function isProductImageFile(fileName) {
  return imageExtensions.has(extensionOf(fileName));
}

export function isAuxiliaryFile(fileName) {
  return auxiliaryExtensions.has(extensionOf(fileName));
}

export function isExcludedAuxiliaryFile(fileName) {
  return excludedAuxiliaryExtensions.has(extensionOf(fileName));
}

function decodeXmlText(value = '') {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function normalizeWhitespace(value = '') {
  return String(value).replace(/\s+/g, ' ').trim();
}

function stripHtml(value = '') {
  return normalizeWhitespace(String(value)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '));
}

function extractTextFromXml(xml = '') {
  return normalizeWhitespace([...String(xml).matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
    .map((match) => decodeXmlText(match[1]))
    .join(' '));
}

function extractDocxText(filePath) {
  const zip = new AdmZip(filePath);
  const entry = zip.getEntry('word/document.xml');
  return entry ? extractTextFromXml(entry.getData().toString('utf8')) : '';
}

function extractXlsxText(filePath) {
  const zip = new AdmZip(filePath);
  const sharedStringsEntry = zip.getEntry('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsEntry
    ? [...sharedStringsEntry.getData().toString('utf8').matchAll(/<si[\s\S]*?<\/si>/g)]
      .map((match) => extractTextFromXml(match[0]))
      .filter(Boolean)
    : [];
  const sheetEntries = zip.getEntries().filter((entry) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(entry.entryName));
  const values = [];
  for (const entry of sheetEntries) {
    const xml = entry.getData().toString('utf8');
    for (const cell of xml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cell[1] || '';
      const body = cell[2] || '';
      const value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      if (!value) continue;
      if (/\bt="s"/.test(attrs)) values.push(sharedStrings[Number(value)] || '');
      else values.push(decodeXmlText(value));
    }
  }
  return normalizeWhitespace([...sharedStrings, ...values].filter(Boolean).join(' '));
}

function trimAuxiliaryText(text = '') {
  const normalized = normalizeWhitespace(text);
  return normalized.length > MAX_AUXILIARY_TEXT_CHARS
    ? `${normalized.slice(0, MAX_AUXILIARY_TEXT_CHARS)}...`
    : normalized;
}

export async function extractAuxiliaryText(filePath) {
  const ext = extensionOf(filePath);
  const stat = await fs.stat(filePath);
  if (stat.size > MAX_AUXILIARY_FILE_SIZE) {
    return { text: '', extractionStatus: 'skipped', warnings: [{ code: 'AUXILIARY_TOO_LARGE', message: 'Auxiliary file exceeds 20MB and was not extracted.' }] };
  }

  try {
    if (['txt', 'csv'].includes(ext)) {
      return { text: trimAuxiliaryText(await fs.readFile(filePath, 'utf8')), extractionStatus: 'extracted', warnings: [] };
    }
    if (['html', 'htm'].includes(ext)) {
      return { text: trimAuxiliaryText(stripHtml(await fs.readFile(filePath, 'utf8'))), extractionStatus: 'extracted', warnings: [] };
    }
    if (ext === 'xlsx') {
      const text = trimAuxiliaryText(extractXlsxText(filePath));
      return {
        text,
        extractionStatus: text ? 'extracted' : 'metadata_only',
        warnings: text ? [] : [{ code: 'AUXILIARY_TEXT_EMPTY', message: 'No text could be extracted from xlsx file.' }]
      };
    }
    if (ext === 'docx') {
      const text = trimAuxiliaryText(extractDocxText(filePath));
      return {
        text,
        extractionStatus: text ? 'extracted' : 'metadata_only',
        warnings: text ? [] : [{ code: 'AUXILIARY_TEXT_EMPTY', message: 'No text could be extracted from docx file.' }]
      };
    }
    return {
      text: '',
      extractionStatus: 'metadata_only',
      warnings: [{ code: 'AUXILIARY_METADATA_ONLY', message: `${ext} file was recorded but text extraction is not available in the lightweight parser.` }]
    };
  } catch (error) {
    return {
      text: '',
      extractionStatus: 'failed',
      warnings: [{ code: 'AUXILIARY_EXTRACT_FAILED', message: error.message || 'Auxiliary file text extraction failed.' }]
    };
  }
}

export async function collectFilesRecursive(folderPath, { maxDepth = MAX_AUXILIARY_SCAN_DEPTH } = {}) {
  const files = [];
  async function walk(current, depth) {
    if (depth > maxDepth) return;
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const filePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(filePath, depth + 1);
      } else if (entry.isFile()) {
        files.push({ name: entry.name, filePath, relativePath: path.relative(folderPath, filePath).replaceAll('\\', '/') });
      }
    }
  }
  await walk(folderPath, 0);
  return files;
}

export async function collectAuxiliaryFilesFromFolder(folderPath) {
  const files = await collectFilesRecursive(folderPath);
  const accepted = [];
  const excluded = [];
  const text = [];
  const warnings = [];

  for (const file of files) {
    const stat = await fs.stat(file.filePath);
    const ext = extensionOf(file.name);
    if (isExcludedAuxiliaryFile(file.name)) {
      excluded.push({ originalName: file.name, relativePath: file.relativePath, ext, size: stat.size, reason: 'video_excluded' });
      continue;
    }
    if (!isAuxiliaryFile(file.name)) continue;

    const extracted = await extractAuxiliaryText(file.filePath);
    const record = {
      id: `aux-${accepted.length + 1}`,
      originalName: file.name,
      displayName: file.name,
      relativePath: file.relativePath,
      ext,
      size: stat.size,
      extractionStatus: extracted.extractionStatus,
      textLength: extracted.text.length,
      warnings: extracted.warnings
    };
    accepted.push(record);
    warnings.push(...extracted.warnings.map((warning) => ({ ...warning, fileName: file.name, relativePath: file.relativePath })));
    if (extracted.text) {
      text.push({
        fileName: file.name,
        relativePath: file.relativePath,
        ext,
        text: extracted.text
      });
    }
  }

  return { files: accepted, excluded, text, warnings };
}
