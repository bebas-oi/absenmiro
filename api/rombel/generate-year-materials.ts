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

interface CpInputItem {
  id?: string;
  subject?: string;
  code?: string;
  title?: string;
  elemen?: string;
  cpDescription?: string;
  tujuanPembelajaran?: string;
  semester?: string;
  alokasiWaktu?: string;
}

interface GenerateYearMaterialsBody {
  className?: string;
  fase?: string;
  academicYear?: string;
  schoolName?: string;
  unitsPerSemester?: 'compact' | 'standard';
  cps?: CpInputItem[];
}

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

    const body = (rawBody || {}) as GenerateYearMaterialsBody;
    const className = clipText(body.className, 64);
    const fase = clipText(body.fase, 32) || 'Fase A/B/C';
    const academicYear = clipText(body.academicYear, 32) || '2026/2027';
    const schoolName = clipText(body.schoolName, 120) || 'MI Islamiyah Rowosari';
    const unitsMode = body.unitsPerSemester === 'standard' ? 'standard' : 'compact';

    if (!className || !Array.isArray(body.cps) || body.cps.length === 0) {
      return res.status(400).json({
        error: 'Data rombel dan minimal satu Capaian Pembelajaran (CP) wajib dipilih.',
      });
    }

    const sanitizedCps = body.cps.slice(0, 25).map((cp, idx) => ({
      no: idx + 1,
      subject: clipText(cp?.subject, 120) || 'Umum',
      code: clipText(cp?.code, 64),
      title: clipText(cp?.title, 240) || `CP ${idx + 1}`,
      elemen: clipText(cp?.elemen, 200),
      semesterHint:
        cp?.semester === 'Genap'
          ? 'Genap'
          : cp?.semester === 'Ganjil'
            ? 'Ganjil'
            : '1 Tahun (Ganjil & Genap)',
      cpDescription: clipText(cp?.cpDescription, 2000),
      tujuanPembelajaran: clipText(cp?.tujuanPembelajaran, 2000),
      alokasiWaktu: clipText(cp?.alokasiWaktu, 64),
    }));

    const targetBabInstruction =
      unitsMode === 'standard'
        ? 'Untuk setiap mata pelajaran/CP yang masuk, buatlah 4 hingga 5 unit materi pada Semester Ganjil DAN 4 hingga 5 unit materi pada Semester Genap (total sekitar 8-10 unit per mata pelajaran dalam 1 tahun ajaran), urut dari konsep dasar menuju pendalaman.'
        : 'Untuk setiap mata pelajaran/CP yang masuk, buatlah 2 hingga 3 unit materi pokok pada Semester Ganjil DAN 2 hingga 3 unit materi pokok pada Semester Genap (total 4-6 unit per mata pelajaran dalam 1 tahun ajaran) agar padat dan efektif.';

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      `Susun Program Tahunan & Rangkaian Materi / Modul Ajar selama 1 Tahun Ajaran (${academicYear}) untuk:`,
      `- Madrasah: ${schoolName}`,
      `- Rombel / Kelas: ${className} (${fase})`,
      `- Jumlah CP yang menjadi acuan: ${sanitizedCps.length}`,
      '',
      'Daftar CP & TP yang sudah diunggah guru:',
      JSON.stringify(sanitizedCps, null, 2),
      '',
      'Instruksi Penting:',
      `1. ${targetBabInstruction}`,
      '2. Pastikan SEMUA materi diturunkan langsung dan relevan dengan isi Capaian Pembelajaran (cpDescription), elemen, dan tujuanPembelajaran di atas—jangan melenceng ke topik di luar CP.',
      '3. Pastikan setiap CP dibagi merata menjadi materi Semester "Ganjil" (awal-tengah tahun ajaran) dan Semester "Genap" (lanjutan hingga akhir tahun ajaran). Jika CP mencantumkan semesterHint khusus namun guru meminta materi 1 tahun, tetap kembangkan materi berkelanjutan atau fokus sesuai cakupan CP tersebut agar 1 tahun ajaran tercakup rapi.',
      '4. Gunakan bahasa Indonesia formal yang sesuai Kurikulum Merdeka Madrasah Ibtidaiyah (MI) / KMA Kemenag dan bernuansa pembiasaan akhlak mulia / P5RA.',
      '5. Isi kegiatanPendahuluan, kegiatanInti, kegiatanPenutup, asesmen, dan mediaSumber secara praktis agar guru dapat langsung mencetak atau memakainya di kelas.',
    ].join('\n');

    const response = await generateContentWithRetry(ai, {
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'Anda adalah pakar perancang kurikulum Madrasah Ibtidaiyah (Kurikulum Merdeka & Kemenag). Selalu keluarkan JSON valid sesuai skema yang diminta tanpa tambahan teks di luar JSON.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Ringkasan singkat rencana pembelajaran 1 tahun berdasarkan CP.',
            },
            materials: {
              type: Type.ARRAY,
              description: 'Daftar unit materi / modul ajar terstruktur untuk Semester Ganjil dan Genap.',
              items: {
                type: Type.OBJECT,
                properties: {
                  semester: {
                    type: Type.STRING,
                    enum: ['Ganjil', 'Genap'],
                  },
                  subject: {
                    type: Type.STRING,
                    description: 'Nama mata pelajaran persis mengikuti CP sumber.',
                  },
                  cpCode: {
                    type: Type.STRING,
                    description: 'Kode CP/TP terkait.',
                  },
                  pertemuanKe: {
                    type: Type.STRING,
                    description: 'Nomor unit atau pertemuan, misalnya Unit 1 / Pertemuan 1-2.',
                  },
                  title: {
                    type: Type.STRING,
                    description: 'Judul unit materi / modul ajar.',
                  },
                  materiPokok: {
                    type: Type.STRING,
                    description: 'Uraian singkat ruang lingkup materi pokok.',
                  },
                  alokasiWaktu: {
                    type: Type.STRING,
                    description: 'Alokasi waktu pembelajaran, misal 4 x 35 Menit.',
                  },
                  tujuanPembelajaran: {
                    type: Type.STRING,
                    description: 'Tujuan pembelajaran operasional dari CP.',
                  },
                  pemahamanBermakna: {
                    type: Type.STRING,
                    description: 'Manfaat dan pemahaman bermakna bagi siswa MI.',
                  },
                  profilP5: {
                    type: Type.STRING,
                    description: 'Dimensi P5RA yang relevan.',
                  },
                  kegiatanPendahuluan: {
                    type: Type.STRING,
                    description: 'Langkah kegiatan pendahuluan.',
                  },
                  kegiatanInti: {
                    type: Type.STRING,
                    description: 'Langkah kegiatan inti pembelajaran aktif.',
                  },
                  kegiatanPenutup: {
                    type: Type.STRING,
                    description: 'Langkah penutup, refleksi, dan tindak lanjut.',
                  },
                  asesmen: {
                    type: Type.STRING,
                    description: 'Bentuk asesmen formatif/sumatif.',
                  },
                  mediaSumber: {
                    type: Type.STRING,
                    description: 'Media pembelajaran dan sumber belajar.',
                  },
                },
                required: [
                  'semester',
                  'subject',
                  'pertemuanKe',
                  'title',
                  'materiPokok',
                  'alokasiWaktu',
                  'tujuanPembelajaran',
                  'kegiatanPendahuluan',
                  'kegiatanInti',
                  'kegiatanPenutup',
                  'asesmen',
                ],
              },
            },
          },
          required: ['summary', 'materials'],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return res.status(502).json({
        error: 'Model AI mengembalikan respons kosong. Silakan coba ulangi.',
      });
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      materials?: Array<Record<string, unknown>>;
    };

    const rawMaterials = Array.isArray(parsed.materials) ? parsed.materials : [];
    const materials = rawMaterials.slice(0, 60).map((m, idx) => ({
      semester: m.semester === 'Genap' ? 'Genap' : 'Ganjil',
      subject: clipText(m.subject, 120) || sanitizedCps[0].subject,
      cpCode: clipText(m.cpCode, 64),
      pertemuanKe: clipText(m.pertemuanKe, 32) || `Unit ${idx + 1}`,
      title: clipText(m.title, 240) || `Materi Pembelajaran ${idx + 1}`,
      materiPokok: clipText(m.materiPokok, 1000),
      alokasiWaktu: clipText(m.alokasiWaktu, 64) || '2 x 35 Menit',
      tujuanPembelajaran: clipText(m.tujuanPembelajaran, 4000),
      pemahamanBermakna: clipText(m.pemahamanBermakna, 2000),
      profilP5: clipText(m.profilP5, 1000),
      kegiatanPendahuluan: clipText(m.kegiatanPendahuluan, 4000),
      kegiatanInti: clipText(m.kegiatanInti, 8000),
      kegiatanPenutup: clipText(m.kegiatanPenutup, 4000),
      asesmen: clipText(m.asesmen, 4000),
      mediaSumber: clipText(m.mediaSumber, 2000),
    }));

    return res.json({
      summary: clipText(parsed.summary, 1000),
      materials,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Terjadi kesalahan pada layanan AI.';
    console.error('[Server] generate-year-materials error:', msg);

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
      error: `Gagal menghasilkan materi dari CP: ${msg}`,
    });
  }
}
