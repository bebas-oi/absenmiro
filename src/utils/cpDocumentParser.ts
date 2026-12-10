import * as mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedCpFilePayload {
  extractedText?: string;
  inlineFileBase64?: string;
  inlineMimeType?: string;
  methodLabel: string;
}

const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_INLINE_BYTES = 8.5 * 1024 * 1024; // ~8.5 MB binary before base64

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function stripRtfFormatting(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, ' ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\*?\\[^{}]+}|[{}]|\\[A-Za-z]+-?\d*\s?/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBestEffortLegacyDocText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const asciiParts: string[] = [];
  let current = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13) {
      current += String.fromCharCode(b);
    } else {
      if (current.trim().length >= 25) {
        asciiParts.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 25) {
    asciiParts.push(current.trim());
  }
  return asciiParts
    .filter((line) => /[a-zA-Z]{3,}/.test(line) && !/Microsoft|Word\.Document|Root Entry/i.test(line))
    .join('\n')
    .slice(0, 50000)
    .trim();
}

export async function extractCpFilePayload(file: File): Promise<ExtractedCpFilePayload> {
  if (!file) {
    throw new Error('Tidak ada file yang dipilih.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Ukuran file melebihi batas 12 MB. Silakan perkecil atau pisah file terlebih dahulu.');
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();

  // 1. Word .docx
  if (ext === 'docx') {
    const buffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const text = (result.value || '').trim();
    if (text.length < 15) {
      throw new Error(
        'File Word (.docx) tampak kosong atau hanya berisi gambar. Coba ekspor ke PDF atau tempel teks CP secara manual.'
      );
    }
    return {
      extractedText: text.slice(0, 60000),
      methodLabel: 'Dokumen Word (.docx)',
    };
  }

  // 2. Legacy Word .doc
  if (ext === 'doc') {
    const buffer = await file.arrayBuffer();
    const text = extractBestEffortLegacyDocText(buffer);
    if (text.length < 40) {
      throw new Error(
        'Format Word lama (.doc) sulit dibaca langsung. Silakan buka di Word lalu "Save As" menjadi .docx atau .pdf terlebih dahulu.'
      );
    }
    return {
      extractedText: text,
      methodLabel: 'Dokumen Word (.doc)',
    };
  }

  // 3. PDF (.pdf) -> Try text extraction first, fallback to Gemini PDF inlineData OCR for scanned PDFs
  if (ext === 'pdf' || file.type === 'application/pdf') {
    const buffer = await file.arrayBuffer();
    try {
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
      const pdfDoc = await loadingTask.promise;
      try {
        const pageTexts: string[] = [];
        const maxPages = Math.min(pdfDoc.numPages, 40);
        for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
          const page = await pdfDoc.getPage(pageNum);
          const content = await page.getTextContent();
          const line = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (line) {
            pageTexts.push(`[Halaman ${pageNum}]\n${line}`);
          }
        }
        const combined = pageTexts.join('\n\n').trim();
        if (combined.length >= 40) {
          return {
            extractedText: combined.slice(0, 60000),
            methodLabel: `Teks PDF (${maxPages} halaman)`,
          };
        }
      } finally {
        await loadingTask.destroy();
      }
    } catch {
      // Fallback below to native Gemini PDF processing
    }

    if (file.size > MAX_INLINE_BYTES) {
      throw new Error(
        'PDF hasil scan berukuran lebih dari 8,5 MB. Silakan kompres atau unggah beberapa halaman saja.'
      );
    }

    return {
      inlineFileBase64: arrayBufferToBase64(buffer),
      inlineMimeType: 'application/pdf',
      methodLabel: 'PDF Scan (Pembacaan AI)',
    };
  }

  // 4. Spreadsheets (.xlsx, .xls, .csv, .ods)
  if (['xlsx', 'xls', 'csv', 'ods'].includes(ext)) {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const parts: string[] = [];
    wb.SheetNames.slice(0, 8).forEach((sheetName) => {
      const sheet = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet).trim();
      if (csv) {
        parts.push(`=== Sheet: ${sheetName} ===\n${csv}`);
      }
    });
    const text = parts.join('\n\n').trim();
    if (text.length < 15) {
      throw new Error('File Excel/CSV tidak berisi data teks CP yang dapat dibaca.');
    }
    return {
      extractedText: text.slice(0, 60000),
      methodLabel: `Spreadsheet (.${ext})`,
    };
  }

  // 5. Images (.png, .jpg, .jpeg, .webp)
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) || file.type.startsWith('image/')) {
    if (file.size > MAX_INLINE_BYTES) {
      throw new Error('Ukuran gambar melebihi 8,5 MB.');
    }
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    };
    const inlineMimeType = mimeMap[ext] || file.type || 'image/jpeg';
    const buffer = await file.arrayBuffer();
    return {
      inlineFileBase64: arrayBufferToBase64(buffer),
      inlineMimeType,
      methodLabel: 'Gambar Dokumen (OCR AI)',
    };
  }

  // 6. RTF
  if (ext === 'rtf') {
    const raw = await file.text();
    const cleaned = stripRtfFormatting(raw);
    if (cleaned.length < 15) {
      throw new Error('Dokumen RTF tampak kosong.');
    }
    return {
      extractedText: cleaned.slice(0, 60000),
      methodLabel: 'Dokumen RTF',
    };
  }

  // 7. Plain text / Markdown
  if (['txt', 'md'].includes(ext) || file.type.startsWith('text/')) {
    const text = (await file.text()).trim();
    if (text.length < 10) {
      throw new Error('File teks terlalu pendek atau kosong.');
    }
    return {
      extractedText: text.slice(0, 60000),
      methodLabel: 'Teks Polos',
    };
  }

  throw new Error(
    `Format file ".${ext || '?'}" belum didukung. Gunakan Word (.docx), PDF (.pdf), Excel (.xlsx/.csv), Teks (.txt), atau Foto/Gambar (.jpg/.png).`
  );
}
