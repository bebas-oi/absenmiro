import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const config = {
  maxDuration: 60,
};

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (statusCode: number) => VercelResponseLike;
  json: (body: unknown) => unknown;
  setHeader?: (name: string, value: string) => void;
}

interface ParseCpFileBody {
  className?: string;
  fase?: string;
  fileName?: string;
  defaultSubject?: string;
  extractedText?: string;
  inlineFileBase64?: string;
  inlineMimeType?: string;
}

const ALLOWED_INLINE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function clipText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isTransientHighDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('400') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated')
  ) {
    return false;
  }
  const errObj =
    typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const statusCode = errObj?.status ?? errObj?.code;
  if (statusCode === 503 || statusCode === '503' || statusCode === 'UNAVAILABLE') {
    return true;
  }
  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand')
  );
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const retryDelaysMs = [2000, 5000];
  const maxAttempts = 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientHighDemandError(err) || attempt >= maxAttempts - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
    }
  }
  throw lastError;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error:
          'Kunci Gemini API belum diatur di server. Silakan periksa Settings > Secrets (GEMINI_API_KEY).',
      });
    }

    let rawBody = req.body;
    if (typeof rawBody === 'string') {
      try {
        rawBody = JSON.parse(rawBody);
      } catch {
        rawBody = {};
      }
    }

    const body = (rawBody || {}) as ParseCpFileBody;
    const className = clipText(body.className, 64) || 'Kelas';
    const fase = clipText(body.fase, 32) || 'Fase A/B/C';
    const fileName = clipText(body.fileName, 160) || 'Dokumen CP';
    const defaultSubject = clipText(body.defaultSubject, 120);
    const extractedText = clipText(body.extractedText, 60000);
    const inlineMimeType = clipText(body.inlineMimeType, 64).toLowerCase();
    const inlineFileBase64 =
      typeof body.inlineFileBase64 === 'string'
        ? body.inlineFileBase64.trim().slice(0, 12_000_000)
        : '';

    const hasValidInline =
      Boolean(inlineFileBase64) && ALLOWED_INLINE_MIME_TYPES.has(inlineMimeType);

    if (extractedText.length < 10 && !hasValidInline) {
      return res.status(400).json({
        error:
          'Isi dokumen CP terlalu singkat atau format file tidak didukung. Gunakan file .docx, .pdf, .xlsx, .csv, .txt, atau gambar JPG/PNG.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const instructionPrompt = [
      `Ekstrak dan rapikan seluruh butir Capaian Pembelajaran (CP) dan Tujuan Pembelajaran (TP) dari dokumen berikut untuk:`,
      `- Rombel / Kelas: ${className} (${fase})`,
      `- Nama File: ${fileName}`,
      defaultSubject
        ? `- Mata Pelajaran Utama (bila tidak tertulis jelas di dokumen): ${defaultSubject}`
        : '',
      '',
      'Instruksi Penting:',
      '1. Pecah dokumen menjadi daftar entri CP/TP terstruktur (misal per Elemen, per Bab, atau per Tujuan Pembelajaran yang tertera di dokumen).',
      '2. Isi subject (Mata Pelajaran), code (Kode CP/TP jika ada), elemen (Elemen CP), title (Judul ringkas topik/TP), semester ("Ganjil" atau "Genap", perkirakan pembagian semester yang wajar jika belum tertulis), alokasiWaktu (misal "2 x 35 Menit" atau JP), cpDescription (kalimat CP dari dokumen), dan tujuanPembelajaran (rumusan TP dari dokumen atau diturunkan langsung dari CP jika hanya CP yang tertera).',
      '3. Jangan mengarang mata pelajaran yang tidak ada di dokumen. Pertahankan isi kurikulum secara akurat dalam bahasa Indonesia.',
      extractedText ? `\nIsi Teks Dokumen:\n${extractedText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const contents = hasValidInline
      ? {
          parts: [
            {
              inlineData: {
                mimeType: inlineMimeType,
                data: inlineFileBase64,
              },
            },
            {
              text: instructionPrompt,
            },
          ],
        }
      : instructionPrompt;

    const response = await generateContentWithRetry(ai, {
      model: 'gemini-2.5-flash',
      contents,
      config: {
        systemInstruction:
          'Anda adalah asisten kurikulum Madrasah Ibtidaiyah (MI) yang ahli membaca dokumen Word, PDF, Excel, dan foto tabel Capaian Pembelajaran (CP/TP) Kurikulum Merdeka serta mengonversinya menjadi JSON terstruktur yang akurat.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Ringkasan singkat isi dokumen CP yang ditemukan.',
            },
            cps: {
              type: Type.ARRAY,
              description: 'Daftar entri CP / TP hasil ekstraksi dari dokumen.',
              items: {
                type: Type.OBJECT,
                properties: {
                  subject: { type: Type.STRING },
                  code: { type: Type.STRING },
                  elemen: { type: Type.STRING },
                  title: { type: Type.STRING },
                  semester: { type: Type.STRING, enum: ['Ganjil', 'Genap'] },
                  alokasiWaktu: { type: Type.STRING },
                  cpDescription: { type: Type.STRING },
                  tujuanPembelajaran: { type: Type.STRING },
                },
                required: [
                  'subject',
                  'title',
                  'semester',
                  'cpDescription',
                  'tujuanPembelajaran',
                ],
              },
            },
          },
          required: ['summary', 'cps'],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return res.status(502).json({
        error:
          'Model AI gagal membaca isi dokumen CP. Coba periksa kejelasan file atau tempel teks CP secara langsung.',
      });
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      cps?: Array<Record<string, unknown>>;
    };

    const rawCps = Array.isArray(parsed.cps) ? parsed.cps : [];
    const cps = rawCps.slice(0, 40).map((cp, idx) => ({
      subject: clipText(cp.subject, 120) || defaultSubject || 'Umum',
      code: clipText(cp.code, 64),
      elemen: clipText(cp.elemen, 200),
      title: clipText(cp.title, 240) || `CP / TP ${idx + 1}`,
      semester: cp.semester === 'Genap' ? 'Genap' : 'Ganjil',
      alokasiWaktu: clipText(cp.alokasiWaktu, 64) || '2 x 35 Menit',
      cpDescription: clipText(cp.cpDescription, 4000),
      tujuanPembelajaran: clipText(cp.tujuanPembelajaran, 4000),
    }));

    return res.json({
      summary: clipText(parsed.summary, 1000),
      cps,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat membaca file CP.';
    console.error('[Server] parse-cp-file error:', msg);

    const lower = msg.toLowerCase();
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      return res.status(403).json({
        error:
          'Kunci Gemini API tidak valid atau tidak memiliki izin. Silakan periksa Settings > Secrets.',
      });
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
      return res.status(429).json({
        error:
          'Batas pemakaian Gemini API sementara tercapai. Silakan tunggu beberapa saat lalu coba lagi.',
      });
    }
    return res.status(500).json({
      error: `Gagal memproses file CP: ${msg}`,
    });
  }
}
