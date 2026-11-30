import { OfficialDocumentDraft } from '../types';

export interface DraftContextParams {
  academicYear: string;
  schoolName?: string;
  headmasterName?: string;
  headmasterNip?: string;
  teamChair?: string;
  date?: string;
}

interface DraftBlueprint {
  docTitle: string;
  docCode: string;
  signerTitle?: string;
  buildBody: (p: Required<DraftContextParams>) => string;
}

function normalizeParams(params: DraftContextParams): Required<DraftContextParams> {
  return {
    academicYear: params.academicYear || '2026/2027',
    schoolName: params.schoolName || 'MI Islamiyah Rowosari',
    headmasterName: params.headmasterName || 'H. Ahmad Muzakki, M.Pd.I',
    headmasterNip: params.headmasterNip || '19780512 200501 1 003',
    teamChair: params.teamChair || 'Ketua Tim Penjamin Mutu (TPM)',
    date: params.date || new Date().toISOString().split('T')[0],
  };
}

const EDM_DRAFT_BLUEPRINTS: Record<string, DraftBlueprint> = {
  'A.1': {
    docTitle: 'PEDOMAN KEDISIPLINAN KEHADIRAN & PEMBIASAAN PAGI SISWA',
    docCode: 'EDM-A1',
    buildBody: (p) => `BAB I PENDAHULUAN
Dalam rangka membentuk karakter peserta didik yang berakhlakul karimah, disiplin, dan taat beribadah pada Tahun Ajaran ${p.academicYear}, ${p.schoolName} menetapkan pedoman kedisiplinan kehadiran dan pembiasaan pagi siswa.

BAB II KETENTUAN KEHADIRAN & PRESENSI RFID
1. Seluruh peserta didik kelas I sampai VI wajib hadir di madrasah paling lambat pukul 07.00 WIB (gerbang dibuka mulai pukul 06.30 WIB).
2. Setiap peserta didik melakukan pemindaian (tap) Kartu Pelajar RFID pada mesin Kiosk Gerbang saat tiba di madrasah dan saat pulang sekolah.
3. Siswa yang hadir melebihi pukul 07.15 WIB tercatat berstatus TERLAMBAT dan diberikan pembinaan edukatif oleh guru piket.
4. Bagi siswa yang berhalangan hadir karena sakit atau keperluan keluarga wajib menyampaikan surat izin/keterangan resmi dari orang tua/wali kepada wali kelas untuk dicatat dalam sistem presensi.

BAB III PEMBIASAAN PAGI & RELIGIUS
1. Pukul 07.00 – 07.15 WIB: Pembacaan Asmaul Husna, doa sebelum belajar, dan hafalan surat pendek/juz amma secara bersama-sama.
2. Pelaksanaan Sholat Dhuha berjamaah terjadwal sesuai jenjang kelas dan Sholat Dhuhur berjamaah sebelum kepulangan kelas atas.
3. Evaluasi rekapitulasi kehadiran harian dan bulanan dilaporkan kepada Kepala Madrasah setiap akhir bulan sebagai bahan pembinaan wali kelas.`,
  },
  'A.2': {
    docTitle: 'PAKTA INTEGRITAS & KETENTUAN KEDISIPLINAN GURU DAN TENDIK',
    docCode: 'EDM-A2',
    buildBody: (p) => `KEPUTUSAN KEPALA ${p.schoolName.toUpperCase()}
TENTANG KEDISIPLINAN KEHADIRAN DAN PELAKSANAAN TUGAS PENDIDIK & TENAGA KEPENDIDIKAN TAHUN AJARAN ${p.academicYear}

MEMUTUSKAN:
1. Seluruh Dewan Guru (Wali Kelas I–VI serta Guru Mapel PAI, PJOK, dan TIK Komputer) dan Tenaga Kependidikan wajib hadir di madrasah selambat-lambatnya pukul 06.50 WIB sebelum bel masuk berbunyi.
2. Pendidik dan Tenaga Kependidikan wajib mengisi daftar hadir harian dan melaksanakan tugas piket menyambut kedatangan peserta didik di gerbang madrasah secara bergiliran.
3. Guru wajib berada di dalam ruang kelas sesuai jadwal pelajaran dan mengisi Jurnal Mengajar Harian serta memantau presensi siswa di kelas masing-masing.
4. Apabila berhalangan hadir karena dinas luar, sakit, atau izin mendesak, guru wajib mengajukan izin kepada Kepala Madrasah serta menyiapkan tugas pembelajaran pengganti agar kelas tetap kondusif.
5. Keteladanan sikap, tutur kata, dan kedisiplinan guru menjadi bagian utama dari penilaian budaya mutu madrasah.`,
  },
  'A.3': {
    docTitle: 'PROGRAM & CATATAN SUPERVISI KEDISIPLINAN WARGA MADRASAH',
    docCode: 'EDM-A3',
    buildBody: (p) => `PROGRAM PENYELIAAN KEDISIPLINAN KEPALA MADRASAH TAHUN AJARAN ${p.academicYear}

A. TUJUAN
Memastikan seluruh warga ${p.schoolName} menjalankan tata tertib kehadiran, jadwal KBM, dan budaya kerja madrasah secara konsisten dan berkelanjutan.

B. BENTUK KEGIATAN PENYELIAAN
1. Pemantauan Harian: Kepala Madrasah melakukan pemantauan langsung kedatangan siswa dan guru pada pukul 06.45 – 07.15 WIB serta meninjau dasbor statistik presensi RFID.
2. Monitoring Mingguan: Pemeriksaan jurnal piket harian, catatan keterlambatan siswa, dan ketertiban pelaksanaan KBM di tiap ruang kelas.
3. Evaluasi Bulanan: Rapat pembinaan dewan guru setiap akhir bulan guna membahas persentase kehadiran per kelas (Hadir, Terlambat, Sakit, Izin, Alpa) serta merumuskan tindak lanjut bagi siswa atau kelas yang membutuhkan perhatian khusus.

C. CATATAN TINDAK LANJUT
Hasil penyeliaan kedisiplinan didokumentasikan dalam Buku Pembinaan Kepala Madrasah dan menjadi dasar pemberian penghargaan bagi kelas paling disiplin setiap akhir semester.`,
  },
  'A.4': {
    docTitle: 'KETENTUAN PEMAKAIAN SERAGAM & KERAPIAN PESERTA DIDIK',
    docCode: 'EDM-A4',
    buildBody: (p) => `TATA TERTIB SERAGAM DAN ATRIBUT PESERTA DIDIK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. JADWAL SERAGAM HARIAN
   a. Senin & Selasa : Seragam Putih–Hijau khas LP Ma’arif NU lengkap dengan dasi, ikat pinggang, peci/jilbab identitas, serta sepatu hitam.
   b. Rabu & Kamis   : Seragam Batik Madrasah / Identitas Hijau lengkap dengan badge lokasi dan nama siswa.
   c. Jumat          : Busana Muslim / Seragam Pramuka (menyesuaikan jadwal kegiatan keagamaan/ekstrakurikuler).
   d. Sabtu          : Seragam Pramuka lengkap dengan hasduk/kacu dan topi/baret (serta pakaian olahraga saat jam pelajaran PJOK).

2. KERAPIAN DIRI & KARTU IDENTITAS
   a. Peserta didik wajib memakai Kartu Pelajar RFID yang dikalungkan/disimpan rapi selama berada di lingkungan madrasah.
   b. Rambut siswa putra dipotong rapi tidak menyentuh kerah dan telinga; siswi putri mengenakan jilbab rapi menutup dada.
   c. Pemeriksaan kerapian dilakukan secara rutin setiap selesai upacara bendera hari Senin oleh wali kelas dan guru piket.`,
  },
  'A.5': {
    docTitle: 'PROGRAM MADRASAH BERSIH, SEHAT, DAN BUDAYA 5R',
    docCode: 'EDM-A5',
    buildBody: (p) => `PROGRAM KERJA KEBERSIHAN, KESEHATAN (UKS), DAN BUDAYA 5R
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PENERAPAN BUDAYA 5R (Ringkas, Rapi, Resik, Rawat, Rajin)
   - Setiap kelas membentuk regu piket kebersihan harian untuk membersihkan ruang kelas, papan tulis, dan teras sebelum pulang serta merapikan bangku sebelum pelajaran dimulai.
   - Seluruh warga madrasah membiasakan membuang sampah pada tempat sampah terpilah (Organik & Anorganik).

2. GERAKAN JUMAT BERSIH & SEHAT
   - Dilaksanakan dua minggu sekali melibatkan seluruh siswa kelas I–VI, wali kelas, dan guru PJOK untuk membersihkan halaman, taman, mushola, dan kamar mandi madrasah.
   - Penyediaan sarana cuci tangan dengan sabun di depan ruang kelas dan pemantauan kebersihan jajanan kantin sehat.

3. PENILAIAN KEBERSIHAN ANTAR KELAS
   - Tim UKS dan guru piket menilai kebersihan dan kerapian kelas setiap minggu untuk memotivasi budaya hidup bersih.`,
  },
  'A.6': {
    docTitle: 'SURAT PERNYATAAN & TATA TERTIB KOLABORASI ORANG TUA',
    docCode: 'EDM-A6',
    buildBody: (p) => `SURAT EDARAN & KOMITMEN PENEGAKAN TATA TERTIB MADRASAH
TAHUN AJARAN ${p.academicYear}

Yth. Bapak/Ibu Orang Tua/Wali Murid ${p.schoolName}
Di Tempat

Assalamu’alaikum Warahmatullahi Wabarakatuh.
Dalam rangka menjaga ketertiban, keamanan, dan kedisiplinan belajar putra-putri kita selama Tahun Ajaran ${p.academicYear}, kami sampaikan hal-hal berikut:
1. Orang tua/wali murid diharapkan memastikan putra-putrinya berangkat tepat waktu sebelum pukul 07.00 WIB dan membawa Kartu Pelajar RFID setiap hari.
2. Apabila siswa sakit atau berhalangan hadir, orang tua wajib menginformasikan kepada wali kelas selambat-lambatnya pukul 08.00 WIB disertai keterangan tertulis atau pesan resmi agar tercatat sebagai Sakit/Izin (bukan Alpa).
3. Penjemputan siswa dilakukan sesuai jadwal pulang (Senin–Kamis & Sabtu pukul 13.30 WIB / menyesuaikan jenjang kelas; Jumat pukul 11.30 WIB).
4. Segala bentuk pelanggaran tata tertib ditangani secara persuasif bersama wali kelas dan orang tua untuk pembinaan karakter peserta didik.

Wassalamu’alaikum Warahmatullahi Wabarakatuh.`,
  },
  'A.7': {
    docTitle: 'SOP KETERTIBAN ADMINISTRASI, PERSURATAN, EMIS, RDM & ARSIP DIGITAL',
    docCode: 'EDM-A7',
    buildBody: (p) => `STANDAR OPERASIONAL PROSEDUR (SOP) KETATAUSAHAAN & ARSIP DIGITAL
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. ADMINISTRASI PERSURATAN
   - Setiap surat masuk dicatat dalam Buku Agenda Surat Masuk, didisposisikan oleh Kepala Madrasah, dan diarsipkan dalam map khusus.
   - Surat keluar diberi nomor registrasi resmi mengikuti tata naskah dinas Kemenag/LP Ma’arif NU dengan Kop Surat resmi madrasah.

2. PENGELOLAAN SISTEM DATA PENDIDIKAN (EMIS, RDM, SIMPATIKA, e-RKAM)
   - Operator madrasah melakukan pemutakhiran data siswa, rombel, PTK, serta sarana prasarana di portal EMIS setiap awal dan akhir semester.
   - Data siswa, guru, presensi RFID, dan nilai asesmen dicadangkan (backup) secara berkala melalui penyimpanan lokal maupun cloud agar aman dan mudah ditelusuri.`,
  },
  'B.1': {
    docTitle: 'SURAT TUGAS & PROGRAM KEIKUTSERTAAN GURU DALAM KKG',
    docCode: 'EDM-B1',
    buildBody: (p) => `SURAT TUGAS KEIKUTSERTAAN KELOMPOK KERJA GURU (KKG)
Nomor: .../ST-KKG/${p.academicYear}

Kepala ${p.schoolName} menugaskan kepada seluruh Dewan Guru (Guru Kelas I–VI, Guru PAI, Guru PJOK, dan Guru TIK Komputer) untuk mengikuti kegiatan Kelompok Kerja Guru (KKG) Madrasah Ibtidaiyah Tingkat Kecamatan dan Kabupaten selama Tahun Ajaran ${p.academicYear}.

AGENDA UTAMA KEGIATAN KKG:
1. Pendalaman implementasi Kurikulum Merdeka dan KMA terbaru pada mata pelajaran umum maupun PAI & Bahasa Arab.
2. Penyusunan bersama Alur Tujuan Pembelajaran (ATP), Modul Ajar, serta kisi-kisi soal ASAS dan ASAT.
3. Berbagi praktik baik (best practices) metode pembelajaran aktif dan asesmen sumatif.
4. Guru yang mengikuti forum KKG wajib menyampaikan hasil pertemuan pada rapat diseminasi internal madrasah dan menyerahkan daftar hadir serta sertifikat/surat keterangan ke tata usaha.`,
  },
  'B.2': {
    docTitle: 'PROGRAM PENGEMBANGAN KOMPETENSI & WORKSHOP GURU (IHT / MOOC)',
    docCode: 'EDM-B2',
    buildBody: (p) => `RENCANA & LAPORAN PENGEMBANGAN KOMPETENSI PENDIDIK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. LATAR BELAKANG
Peningkatan mutu pembelajaran sangat bergantung pada kompetensi pedagogik, profesional, sosial, dan kepribadian guru.

2. PROGRAM PELATIHAN YANG DILAKSANAKAN
   a. In House Training (IHT) Awal Tahun Ajaran: Penyusunan Modul Ajar berdiferensiasi, Asesmen Formatif/Sumatif, Pengolahan Nilai (Katrol Nilai), dan proyek P5RA.
   b. Pelatihan Mandiri Pintar Kemenag (MOOC): Seluruh guru didorong menyelesaikan minimal 2 topik pelatihan bersertifikat per semester melalui platform Pintar Kemenag RI.
   c. Bimtek Pemanfaatan Teknologi Pembelajaran: Pelatihan penggunaan media interaktif, LCD proyektor, dan Rapor Digital Madrasah (RDM).

3. DOKUMENTASI HASIL
Setiap sertifikat pelatihan/bimtek direkap dalam portofolio PTK dan dilaporkan pada evaluasi kinerja guru akhir tahun.`,
  },
  'B.3': {
    docTitle: 'PROGRAM PENGEMBANGAN KEPROFESIAN BERKELANJUTAN KEPALA MADRASAH',
    docCode: 'EDM-B3',
    buildBody: (p) => `JURNAL & RENCANA PENGEMBANGAN KOMPETENSI KEPALA MADRASAH
TAHUN AJARAN ${p.academicYear}

Nama Kepala Madrasah : ${p.headmasterName}
NIP                   : ${p.headmasterNip}
Unit Kerja            : ${p.schoolName}

KOMITMEN PENGEMBANGAN DIRI MANAJERIAL & KEWIRAUSAHAAN:
1. Aktif mengikuti rapat koordinasi Kelompok Kerja Kepala Madrasah Ibtidaiyah (KKMI) tingkat Kecamatan dan Kabupaten setiap bulan.
2. Mengikuti Diklat/Workshop Penguatan Kepala Madrasah, Manajemen Berbasis Madrasah, Supervisi Akademik, dan Tata Kelola e-RKAM.
3. Mengembangkan program inovasi digitalisasi madrasah (Presensi RFID Kiosk, Administrasi ASAS/ASAT terpadu, Katrol Nilai akuntabel, dan Arsip Prestasi Sekolah).
4. Menyusun refleksi diri pasca pelaksanaan PKKM tahunan untuk perbaikan tata kelola tahun berikutnya.`,
  },
  'B.4': {
    docTitle: 'PROGRAM BIMBINGAN TEKNIS TENAGA KEPENDIDIKAN & OPERATOR',
    docCode: 'EDM-B4',
    buildBody: (p) => `PROGRAM PENINGKATAN KAPASITAS TENAGA KEPENDIDIKAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. SASARAN PROGRAM
Tenaga Administrasi/Tata Usaha, Operator Madrasah (EMIS/RDM/e-RKAM), Bendahara BOS, dan Pengelola Perpustakaan.

2. KEGIATAN PENGEMBANGAN KOMPETENSI
   a. Bimtek Sinkronisasi EMIS, VervalPD, dan Manajemen Rapor Digital Madrasah (RDM) Kemenag.
   b. Sosialisasi dan Pendampingan Penyusunan EDM & RKAM Berbasis Kinerja pada aplikasi e-RKAM.
   c. Pelatihan pengelolaan perpustakaan madrasah, katalogisasi buku paket, dan perawatan perangkat TIK/RFID.

3. TARGET LUARAN
Seluruh pelaporan data madrasah dan SPJ keuangan terlaksana tepat waktu, akurat, dan bebas temuan administratif.`,
  },
  'C.1': {
    docTitle: 'BERITA ACARA PENYUSUNAN & PENGESAHAN PERANGKAT PEMBELAJARAN',
    docCode: 'EDM-C1',
    buildBody: (p) => `BERITA ACARA PEMERIKSAAN DAN PENGESAHAN PERANGKAT PEMBELAJARAN
TAHUN AJARAN ${p.academicYear}

Pada awal Tahun Ajaran ${p.academicYear}, Tim Pengembang Kurikulum bersama Kepala ${p.schoolName} telah melaksanakan telaah dan pengesahan perangkat pembelajaran milik seluruh Guru Kelas (Kelas I–VI) dan Guru Mata Pelajaran (PAI, PJOK, TIK Komputer).

KOMPONEN PERANGKAT PEMBELAJARAN YANG DIPERIKSA:
1. Kalender Pendidikan & Analisis Alokasi Waktu Efektif.
2. Program Tahunan (Prota) dan Program Semester (Promes).
3. Alur Tujuan Pembelajaran (ATP) / Silabus sesuai capaian pembelajaran.
4. Modul Ajar / Rencana Pelaksanaan Pembelajaran (RPP) yang memuat tujuan, langkah pembelajaran aktif, dan asesmen.
5. Kriteria Ketercapaian Tujuan Pembelajaran (KKTP / KKM).

Seluruh perangkat dinyatakan layak digunakan dalam proses belajar mengajar dan ditandatangani oleh Kepala Madrasah.`,
  },
  'C.2': {
    docTitle: 'PANDUAN PELAKSANAAN PEMBELAJARAN AKTIF, VARIATIF & P5RA',
    docCode: 'EDM-C2',
    buildBody: (p) => `PANDUAN IMPLEMENTASI PEMBELAJARAN AKTIF & PROYEK P5RA
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PENDEKATAN PEMBELAJARAN
   - Guru menerapkan metode pembelajaran variatif (diskusi kelompok, demonstrasi, tanya jawab, praktik ibadah, pembelajaran luar kelas untuk PJOK, serta praktik komputer langsung untuk mapel TIK).
   - Pembelajaran memperhatikan kebutuhan belajar siswa yang beragam (berdiferensiasi).

2. PENGUATAN PROFIL PELAJAR PANCASILA & RAHMATAN LIL ALAMIN (P5RA)
   - Setiap fase (Fase A kelas 1–2, Fase B kelas 3–4, Fase C kelas 5–6) melaksanakan proyek P5RA dengan tema kearifan lokal, kewirausahaan, atau gaya hidup berkelanjutan.
   - Setiap selesai KBM, guru mengisi Jurnal Pembelajaran sebagai bukti pelaksanaan materi di kelas.`,
  },
  'C.3': {
    docTitle: 'PEDOMAN PENILAIAN OTENTIK, SUMATIF HARIAN, ASAS & ASAT',
    docCode: 'EDM-C3',
    buildBody: (p) => `PEDOMAN PELAKSANAAN PENILAIAN HASIL BELAJAR PESERTA DIDIK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. JENIS ASESMEN
   a. Asesmen Formatif & Sumatif Harian (Lingkup Materi): Dilaksanakan oleh guru sepanjang semester melalui tes tertulis, lisan, praktik, maupun penugasan.
   b. Asesmen Sumatif Akhir Semester (ASAS) Ganjil dan Asesmen Sumatif Akhir Tahun (ASAT) Genap: Diselenggarakan serentak oleh Panitia Ujian Madrasah.

2. KELENGKAPAN ADMINISTRASI PENILAIAN (TERINTEGRASI PADA MENU ASAS & ASAT)
   - SK Panitia Penyelenggara, Jadwal Ujian Per Kelas, Tata Tertib Peserta & Pengawas, Kartu Peserta Ujian, Kisi-kisi Soal, Naskah Soal (bermuatan literasi, numerasi, dan HOTS), Daftar Hadir, dan Berita Acara Pelaksanaan.`,
  },
  'C.4': {
    docTitle: 'PROGRAM ANALISIS PENILAIAN, REMEDIAL, PENGAYAAN & KATROL NILAI',
    docCode: 'EDM-C4',
    buildBody: (p) => `PROGRAM TINDAK LANJUT PENILAIAN (REMEDIAL, PENGAYAAN & KATROL NILAI)
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. ANALISIS KETUNTASAN BELAJAR
   Setelah pelaksanaan Sumatif Harian maupun ASAS/ASAT, setiap guru kelas dan guru mapel wajib memeriksa hasil pekerjaan siswa dan membandingkannya dengan KKTP/KKM yang ditetapkan.

2. PROGRAM REMEDIAL & PENGAYAAN
   - Siswa yang nilainya belum mencapai KKM diberikan pembelajaran ulang/bimbingan khusus serta tes perbaikan (remedial).
   - Siswa yang telah melampaui KKM diberikan materi pengayaan untuk memperdalam pemahaman.

3. PENGOLAHAN NILAI AKUNTABEL (MODUL KATROL NILAI)
   - Pengolahan/konversi nilai akhir dilakukan secara objektif dan transparan melalui menu Katrol Nilai (Nilai SAS maupun Nilai Sumatif Harian) serta ditandatangani oleh guru pengampu dan Kepala Madrasah sebelum diinput ke RDM.`,
  },
  'C.5': {
    docTitle: 'PROGRAM KERJA & JADWAL SUPERVISI AKADEMIK KEPALA MADRASAH',
    docCode: 'EDM-C5',
    buildBody: (p) => `PROGRAM SUPERVISI AKADEMIK KEPALA MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. TUJUAN SUPERVISI
   Membantu guru meningkatkan kualitas perencanaan, pelaksanaan pembelajaran di kelas, dan evaluasi hasil belajar peserta didik.

2. JADWAL & TAHAPAN PELAKSANAAN
   - Tahap Pra-Observasi: Penelaahan perangkat pembelajaran (ATP, Modul Ajar/RPP, Prota, Promes) pada awal semester ganjil dan genap.
   - Tahap Observasi Kelas: Kunjungan kelas terhadap seluruh guru (Kelas 1–6, PAI, PJOK, TIK) menggunakan instrumen observasi KBM.
   - Tahap Pasca-Observasi & Tindak Lanjut: Diskusi umpan balik individual (coaching) dan rekomendasi pelatihan KKG/IHT.

3. REKAPITULASI
   Setiap guru disupervisi minimal 1 (satu) kali pada Semester Ganjil dan 1 (satu) kali pada Semester Genap.`,
  },
  'C.6': {
    docTitle: 'SK & PROGRAM PENGEMBANGAN BAKAT, EKSTRAKURIKULER & PRESTASI',
    docCode: 'EDM-C6',
    buildBody: (p) => `PROGRAM PENGEMBANGAN DIRI, LITERASI, DAN EKSTRAKURIKULER
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. KEGIATAN EKSTRAKURIKULER WAJIB & PILIHAN
   a. Pramuka (Siaga & Penggalang) setiap hari Jumat/Sabtu sore.
   b. Seni Rebana / Hadroh dan Kaligrafi Islami.
   c. Tahfidzul Qur’an & Pembinaan Tilawah/MTQ.
   d. Pembinaan Olahraga (Bola Voli, Futsal, Atletik, Catur) dan Klub Sains/Matematika (Persiapan KSM & OSN).

2. DOKUMENTASI PRESTASI MADRASAH
   Seluruh kejuaraan dan prestasi siswa tingkat Kecamatan, Kabupaten, Provinsi hingga Nasional dicatat secara berkala pada menu Prestasi Sekolah dan diterbitkan piagam penghargaan resmi madrasah sebagai bentuk apresiasi.`,
  },
  'D.1': {
    docTitle: 'BERITA ACARA INVENTARISASI & DISTRIBUSI BUKU TEKS PELAJARAN',
    docCode: 'EDM-D1',
    buildBody: (p) => `LAPORAN KETERSEDIAAN DAN DISTRIBUSI BUKU TEKS & BAHAN AJAR
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. KONDISI BUKU TEKS UTAMA
   - Buku Pendidikan Agama Islam (Al-Qur'an Hadits, Akidah Akhlak, Fikih, SKI) dan Bahasa Arab sesuai KMA 183/Kurikulum Merdeka tersedia di perpustakaan madrasah.
   - Buku mata pelajaran umum (Pendidikan Pancasila, Bahasa Indonesia, Matematika, IPAS, Seni Budaya, PJOK, Bahasa Inggris) tersedia dan dipinjamkan kepada peserta didik kelas I–VI secara gratis.

2. PENGELOLAAN PEMINJAMAN & PEREMAJAAN
   - Pengelola perpustakaan mencatat sirkulasi peminjaman buku paket di awal tahun ajaran dan pengembalian pada akhir tahun ajaran.
   - Pengadaan buku baru dan buku bacaan literasi pengayaan diusulkan melalui RKAM dana BOS.`,
  },
  'D.2': {
    docTitle: 'DAFTAR INVENTARIS & SOP PEMANFAATAN ALAT PERAGA EDUKATIF (APE)',
    docCode: 'EDM-D2',
    buildBody: (p) => `INVENTARISASI & PEMANFAATAN ALAT PERAGA DAN SARANA PJOK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. JENIS ALAT PERAGA YANG TERSEDIA
   - Alat Peraga Matematika (bangun ruang, jam peraga, kartu bilangan).
   - Alat Peraga IPA/IPAS (torso tubuh manusia, peta/globe, kit magnet dan kelistrikan sederhana).
   - Media Praktik Ibadah (tata cara wudhu, sholat, huruf hijaiyah).
   - Sarana Olahraga PJOK (bola sepak, bola voli, bola kasti, matras senam, kun latihan, dan peluit).

2. TATA CARA PEMANFAATAN
   - Guru meminjam alat peraga dari ruang inventaris/gudang sarpras, mencatat di buku peminjaman alat, dan mengembalikan dalam kondisi bersih dan baik setelah pembelajaran selesai.`,
  },
  'D.3': {
    docTitle: 'SOP PEMANFAATAN PERANGKAT TIK KOMPUTER, PROYEKTOR & INTERNET',
    docCode: 'EDM-D3',
    buildBody: (p) => `PEDOMAN PEMANFAATAN SARANA TIK, KOMPUTER & PROYEKTOR LCD
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. FASILITAS TIK MADRASAH
   - Perangkat laptop/komputer praktik untuk mendukung mata pelajaran TIK Komputer bagi peserta didik kelas IV, V, dan VI.
   - Proyektor LCD untuk menunjang pemutaran video edukasi dan presentasi pembelajaran di kelas.
   - Jaringan Internet Wi-Fi madrasah untuk menunjang KBM digital, sinkronisasi EMIS, RDM, dan pembaruan sistem presensi.

2. TATA TERTIB PENGGUNAAN
   - Guru TIK dan guru kelas memandu siswa dalam penggunaan komputer yang aman, menjaga kebersihan perangkat, dan mematikan unit listrik/proyektor setelah selesai digunakan.`,
  },
  'E.1': {
    docTitle: 'BERITA ACARA PENYUSUNAN RKAM BERBASIS EDM BERSAMA KOMITE',
    docCode: 'EDM-E1',
    buildBody: (p) => `BERITA ACARA PENYUSUNAN RENCANA KERJA DAN ANGGARAN MADRASAH (RKAM)
BERBASIS EVALUASI DIRI MADRASAH (EDM) TAHUN AJARAN ${p.academicYear}

Pada hari ini telah dilaksanakan Lokakarya Penyusunan EDM dan RKAM ${p.schoolName} yang dihadiri oleh Kepala Madrasah (${p.headmasterName}), Tim Penjamin Mutu (Ketua TPM: ${p.teamChair}), Dewan Guru, Bendahara BOS, Operator, dan Pengurus Komite Madrasah.

KEPUTUSAN RAPAT:
1. Menetapkan hasil skor Evaluasi Diri Madrasah (EDM) pada 5 Aspek Budaya Mutu sebagai dasar penentuan skala prioritas program madrasah.
2. Menyusun rencana kegiatan dan kebutuhan anggaran dalam RKAM / aplikasi e-RKAM Kemenag sesuai pos belanja yang mendukung peningkatan standar mutu pendidikan.
3. Rancangan RKAM disepakati bersama dan diserahkan kepada Kementerian Agama/Pengawas Pembina untuk diverifikasi dan disahkan.`,
  },
  'E.2': {
    docTitle: 'PEDOMAN PENGELOLAAN DANA BOS SESUAI JUKNIS & PRIORITAS MUTU',
    docCode: 'EDM-E2',
    buildBody: (p) => `PEDOMAN PENGELOLAAN KEUANGAN DAN REALISASI DANA BOS
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PRINSIP PENGELOLAAN
   Dana Bantuan Operasional Sekolah (BOS) Madrasah dikelola secara fleksibel, efektif, efisien, akuntabel, dan transparan mengacu pada Petunjuk Teknis BOS Kementerian Agama RI.

2. POS PENGGUNAAN PRIORITAS
   - Pengembangan perpustakaan dan pengadaan buku teks/pendamping.
   - Pelaksanaan kegiatan pembelajaran, ekstrakurikuler, PPDB, dan asesmen (ASAS/ASAT).
   - Pengembangan profesi guru dan tendik (KKG/IHT/KKMI).
   - Pemeliharaan sarana prasarana madrasah, langganan daya dan jasa (listrik/internet), serta pemenuhan kebutuhan administrasi dan honorarium sesuai ketentuan.`,
  },
  'E.3': {
    docTitle: 'BERITA ACARA PEMERIKSAAN KAS & PUBLIKASI TRANSPARANSI KEUANGAN',
    docCode: 'EDM-E3',
    buildBody: (p) => `BERITA ACARA PEMERIKSAAN KAS & PELAPORAN PERTANGGUNGJAWABAN (LPJ)
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PELAKSANAAN PEMBUKUAN & AUDIT INTERNAL
   - Bendahara BOS mencatat setiap transaksi penerimaan dan pengeluaran pada Buku Kas Umum (BKU), Buku Pembantu Kas, Buku Pembantu Bank, dan Buku Pajak dilengkapi bukti kuitansi/nota sah.
   - Kepala Madrasah melaksanakan pemeriksaan penutupan kas bulanan setiap akhir bulan.

2. TRANSPARANSI PUBLIK
   - Ringkasan Rencana Kerja & Anggaran (RKAM) serta Realisasi Penggunaan Dana BOS setiap tahap ditempel pada Papan Informasi Madrasah agar dapat diketahui oleh guru, komite, dan orang tua/wali murid.
   - Laporan Pertanggungjawaban (LPJ) diunggah tepat waktu pada portal BOS/e-RKAM Kemenag.`,
  },
  'E.4': {
    docTitle: 'PROGRAM KEMITRAAN KOMITE MADRASAH & DUKUNGAN MASYARAKAT',
    docCode: 'EDM-E4',
    buildBody: (p) => `PROGRAM KERJA KEMITRAAN KOMITE MADRASAH DAN DONATUR
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PERAN KOMITE MADRASAH
   Komite ${p.schoolName} berperan aktif sebagai mitra strategis dalam memberikan pertimbangan kebijakan, dukungan pengembangan sarana prasarana, serta pengawasan layanan pendidikan.

2. BENTUK DUKUNGAN NON-APBN / SWADAYA
   - Penggalangan dana infak sukarela dan donatur/alumni untuk kegiatan PHBI (Maulid Nabi, Isra Mi’raj, Pesantren Kilat Ramadhan), santunan anak yatim, serta perbaikan fasilitas ibadah/mushola madrasah.
   - Seluruh penerimaan sumbangan sukarela dicatat dalam buku kas komite tersendiri (terpisah dari rekening BOS) dan dipertanggungjawabkan dalam rapat pleno tahunan bersama wali murid.`,
  },
};

const PKKM_DRAFT_BLUEPRINTS: Record<string, DraftBlueprint> = {
  '1.1': {
    docTitle: 'SK KEPALA MADRASAH TENTANG STRUKTUR ORGANISASI & PEMBAGIAN TUGAS',
    docCode: 'PKKM-1.1',
    buildBody: (p) => `KEPUTUSAN KEPALA ${p.schoolName.toUpperCase()}
Nomor: .../SK-TU/${p.academicYear}
TENTANG STRUKTUR ORGANISASI DAN PEMBAGIAN TUGAS PENDIDIK & TENAGA KEPENDIDIKAN TAHUN AJARAN ${p.academicYear}

MENIMBANG: Bahwa demi kelancaran proses belajar mengajar dan tata kelola organisasi ${p.schoolName} Tahun Ajaran ${p.academicYear}, perlu menetapkan struktur organisasi serta uraian tugas masing-masing personil.

MEMUTUSKAN:
1. Menetapkan Struktur Organisasi Madrasah yang terdiri dari Kepala Madrasah, Komite Madrasah, Tata Usaha/Operator, Bendahara, Wali Kelas I–VI, Guru Mapel (PAI, PJOK, TIK Komputer), Koordinator Perpustakaan, UKS, dan Pembina Ekstrakurikuler.
2. Setiap guru dan staf melaksanakan tugas pokok dan fungsi sesuai uraian tugas (job description) yang terlampir dalam surat keputusan ini.
3. Keputusan ini berlaku sejak awal Tahun Ajaran ${p.academicYear} dengan ketentuan apabila terdapat kekeliruan akan diperbaiki sebagaimana mestinya.`,
  },
  '1.2': {
    docTitle: 'DOKUMEN VISI, MISI & TRANSFORMASI ORGANISASI PEMBELAJAR',
    docCode: 'PKKM-1.2',
    buildBody: (p) => `DOKUMEN PENGEMBANGAN VISI, MISI & INOVASI MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

VISI MADRASAH:
"Terwujudnya Generasi Islami yang Berakhlakul Karimah, Cerdas, Disiplin, Terampil, dan Berprestasi"

STRATEGI ORGANISASI PEMBELAJAR EFEKTIF:
1. Membudayakan diskusi refleksi pembelajaran antar guru setiap bulan untuk perbaikan metode mengajar.
2. Mendorong transformasi layanan berbasis teknologi informasi: Sistem Presensi Kartu RFID siswa, Pengelolaan Jadwal & Administrasi ASAS/ASAT terpadu, serta Pengolahan Nilai (Katrol Nilai) yang akuntabel.
3. Menanamkan nilai moderasi beragama, pembiasaan Asmaul Husna, dan kepedulian sosial kepada seluruh warga madrasah.`,
  },
  '1.3': {
    docTitle: 'PIAGAM KERJA SAMA / KEMITRAAN MADRASAH, KOMITE & INSTANSI TERKAIT',
    docCode: 'PKKM-1.3',
    buildBody: (p) => `LAPORAN HUBUNGAN MADRASAH DENGAN MASYARAKAT & KOMITE
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. SINERGI DENGAN KOMITE MADRASAH & LP MA’ARIF NU
   - Pelaksanaan rapat pleno komite setiap awal tahun ajaran untuk menyepakati program kerja dan dukungan peningkatan mutu.
   - Pelibatan tokoh masyarakat dan wali murid dalam peringatan hari besar Islam (PHBI) serta lomba tingkat kecamatan.

2. KERJA SAMA LINTAS SEKTORAL
   - Kemitraan dengan Puskesmas setempat dalam kegiatan BIAS (Bulan Imunisasi Anak Sekolah), pemeriksaan kesehatan berkala, dan pembinaan UKS.
   - Kemitraan dengan Polsek/Koramil untuk pembinaan baris-berbaris, kedisiplinan lalu lintas, dan edukasi anti-perundungan (bullying).`,
  },
  '1.4': {
    docTitle: 'MATRIKS PROGRAM PENCAPAIAN 8 STANDAR NASIONAL PENDIDIKAN (SNP)',
    docCode: 'PKKM-1.4',
    buildBody: (p) => `RENCANA STRATEGIS PENCAPAIAN 8 STANDAR NASIONAL PENDIDIKAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. Standar Isi & Kurikulum: Peninjauan dan pengesahan Dokumen Kurikulum Operasional Madrasah (KOM/KOSP) setiap tahun ajaran.
2. Standar Proses: Pembelajaran aktif, berdiferensiasi, proyek P5RA, serta supervisi kelas rutin.
3. Standar Kompetensi Lulusan (SKL): Target hafalan juz amma, praktik ibadah fardhu, literasi-numerasi, dan kelulusan 100%.
4. Standar PTK: Peningkatan kualifikasi S1/sertifikasi serta pelatihan guru melalui KKG dan MOOC Kemenag.
5. Standar Sarpras: Perawatan ruang kelas, perpustakaan, UKS, komputer TIK, dan alat peraga.
6. Standar Pengelolaan & Pembiayaan: Tata kelola berbasis EDM dan e-RKAM.
7. Standar Penilaian: Pelaksanaan Sumatif Harian, ASAS, ASAT, dan RDM.`,
  },
  '1.5': {
    docTitle: 'PROGRAM KERJA UNIT LAYANAN KHUSUS (PERPUSTAKAAN, UKS & KANTIN)',
    docCode: 'PKKM-1.5',
    buildBody: (p) => `PROGRAM PENGELOLAAN UNIT LAYANAN KHUSUS MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PERPUSTAKAAN MADRASAH
   - Penataan koleksi buku pelajaran, buku cerita islami, dan ensiklopedia anak.
   - Program wajib kunjung perpustakaan terjadwal per kelas minimal 1 kali seminggu untuk menumbuhkan minat baca.

2. USAHA KESEHATAN SEKOLAH (UKS)
   - Penyediaan kotak P3K lengkap, tempat tidur UKS, alat ukur tinggi/berat badan, serta buku catatan siswa sakit.
   - Pembinaan Dokter Kecil / Kader Kesehatan Remaja tingkat MI.

3. KANTIN SEHAT MADRASAH
   - Pengawasan jajanan aman tanpa pengawet/pewarna berbahaya dan penyediaan tempat sampah tertutup.`,
  },
  '1.6': {
    docTitle: 'DOKUMEN PENGELOLAAN SISTEM INFORMASI MADRASAH (RFID, EMIS, RDM)',
    docCode: 'PKKM-1.6',
    buildBody: (p) => `LAPORAN PENGELOLAAN SISTEM INFORMASI MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

Kepala Madrasah memimpin pengelolaan sistem informasi madrasah terpadu untuk mendukung pengambilan keputusan berbasis data:
1. Aplikasi Presensi Digital & Manajemen Madrasah: Mengelola database siswa (NIS, NISN, foto, RFID), data guru, laporan kehadiran harian/bulanan, jadwal & instrumen ASAS/ASAT, katrol nilai, dan portofolio prestasi sekolah.
2. EMIS & VervalPD: Pemutakhiran data kelembagaan dan peserta didik 100% akurat tiap semester.
3. SIMPATIKA & e-RKAM: Pelaporan jadwal mengajar PTK serta penganggaran dana madrasah.
4. RDM (Rapor Digital Madrasah): Pencetakan rapor hasil belajar peserta didik secara digital.`,
  },
  '1.7': {
    docTitle: 'PROGRAM PEMANFAATAN TEKNOLOGI INFORMASI UNTUK PEMBELAJARAN & MANAJEMEN',
    docCode: 'PKKM-1.7',
    buildBody: (p) => `PROGRAM PEMANFAATAN KEMAJUAN TIK DALAM PEMBELAJARAN & MANAJEMEN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. INTEGRASI TIK DALAM KURIKULUM
   - Penyelenggaraan mata pelajaran muatan lokal/pilihan TIK Komputer bagi kelas IV, V, dan VI dengan guru pengampu khusus.
   - Pemanfaatan proyektor LCD, audio pembelajaran, dan video interaktif dalam mata pelajaran tematik, IPAS, dan PAI.

2. DIGITALISASI MANAJEMEN & PELAYANAN
   - Penggunaan QR Code / Barcode pada Kartu Pelajar & Kartu Peserta Ujian.
   - Publikasi kegiatan madrasah dan komunikasi cepat bersama wali murid melalui saluran informasi resmi madrasah.`,
  },
  '2.1': {
    docTitle: 'RINGKASAN EKSEKUTIF PERENCANAAN MADRASAH (RKJM, RKT & RKAM)',
    docCode: 'PKKM-2.1',
    buildBody: (p) => `DOKUMEN PERENCANAAN MADRASAH (RKJM, RKT, DAN RKAM)
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. RENCANA KERJA JANGKA MENENGAH (RKJM - 4 TAHUNAN)
   Memuat arah kebijakan strategis pengembangan mutu akademik, sarpras, SDM, dan pembiayaan madrasah selama periode 4 tahun.

2. RENCANA KERJA TAHUNAN (RKT) & RKAM TAHUN AJARAN ${p.academicYear}
   Disusun berdasarkan analisis Evaluasi Diri Madrasah (EDM) dan melibatkan Tim Penjamin Mutu, Dewan Guru, serta Komite Madrasah. RKT dijabarkan ke dalam rencana belanja e-RKAM untuk memastikan setiap program kerja memiliki dukungan anggaran yang jelas.`,
  },
  '2.2': {
    docTitle: 'NOTULEN RAPAT PEMBINAAN & PENDAYAGUNAAN SUMBER DAYA MADRASAH',
    docCode: 'PKKM-2.2',
    buildBody: (p) => `NOTULEN RAPAT KOORDINASI & PENDAYAGUNAAN SUMBER DAYA
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

Pemimpin Rapat : ${p.headmasterName} (Kepala Madrasah)
Peserta Rapat  : Seluruh Dewan Guru & Staf Tata Usaha

POKOK BAHASAN & KEPUTUSAN:
1. Optimalisasi pembagian tugas mengajar agar beban kerja guru proporsional dan merata di kelas I–VI serta mapel PJOK dan TIK.
2. Penataan ulang jadwal pemakaian ruang kelas, halaman olahraga, perangkat komputer, dan alat peraga agar tidak terjadi bentrok jadwal.
3. Evaluasi kendala harian KBM dan penegasan budaya koordinasi cepat antar wali kelas dengan kepala madrasah.`,
  },
  '2.3': {
    docTitle: 'PROGRAM PENCIPTAAN BUDAYA & IKLIM MADRASAH RELIGIUS & RAMAH ANAK',
    docCode: 'PKKM-2.3',
    buildBody: (p) => `PROGRAM PEMBENTUKAN BUDAYA KONDUSIF, RELIGIUS & MADRASAH RAMAH ANAK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. BUDAYA 5S & AKHLAKUL KARIMAH
   - Membiasakan Senyum, Salam, Sapa, Sopan, dan Santun setiap pagi saat guru piket menyambut kedatangan siswa di gerbang.
   - Pembiasaan sholat dhuha, doa harian, dan penghormatan kepada guru serta orang tua.

2. LINGKUNGAN MADRASAH RAMAH ANAK (ANTI-PERUNDUNGAN)
   - Penetapan deklarasi anti-bullying di lingkungan madrasah.
   - Pendampingan psikologis/edukatif oleh wali kelas bagi siswa yang mengalami kesulitan belajar atau sosial.`,
  },
  '2.4': {
    docTitle: 'REKAPITULASI PENGELOLAAN SDM & PENILAIAN KINERJA GURU (PKG)',
    docCode: 'PKKM-2.4',
    buildBody: (p) => `LAPORAN PENGELOLAAN GURU DAN TENAGA KEPENDIDIKAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PEMETAAN & PENUGASAN SDM
   - Database guru dan wali kelas terdokumentasi lengkap meliputi NUPTK/NIP, kualifikasi pendidikan, dan kelas/mapel binaan.
   - Penugasan wali kelas I–VI, guru PJOK (kelas 1–3 dan 4–6), guru TIK (kelas 4–6), dan guru PAI disesuaikan dengan kompetensi masing-masing.

2. PEMBINAAN & PENILAIAN KINERJA (PKG / SKP)
   - Kepala Madrasah melaksanakan penilaian kinerja guru setiap tahun secara objektif untuk mendukung pengembangan karir, sertifikasi, dan tunjangan profesi guru.`,
  },
  '2.5': {
    docTitle: 'PROGRAM PENGELOLAAN, INVENTARISASI & PEMELIHARAAN SARPRAS',
    docCode: 'PKKM-2.5',
    buildBody: (p) => `PROGRAM PENGELOLAAN SARANA DAN PRASARANA MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. INVENTARISASI BARANG & KARTU INVENTARIS RUANGAN (KIR)
   - Seluruh aset madrasah (meja kursi siswa, papan tulis, lemari kelas, perangkat komputer, printer, alat peraga, dan mesin RFID) didata dalam Buku Induk Inventaris Barang dan ditempel daftar KIR di setiap ruangan.

2. PEMELIHARAAN BERKALA
   - Perbaikan ringan pintu, jendela, instalasi listrik/lampu kelas, pengecatan berkala, dan servis perangkat TIK dilaksanakan terjadwal agar lingkungan belajar selalu aman dan nyaman.`,
  },
  '2.6': {
    docTitle: 'LAPORAN PENERIMAAN PESERTA DIDIK BARU (PPDB) & PENGELOLAAN SISWA',
    docCode: 'PKKM-2.6',
    buildBody: (p) => `LAPORAN PENGELOLAAN PESERTA DIDIK & PPDB
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PENERIMAAN PESERTA DIDIK BARU (PPDB)
   - Pembentukan Panitia PPDB dengan SK resmi Kepala Madrasah, sosialisasi kepada TK/RA sekitar, dan verifikasi berkas calon siswa baru (Akta Kelahiran, KK, Ijazah TK/RA).
   - Pelaksanaan MATSAMA (Masa Ta’aruf Siswa Madrasah) pada minggu pertama tahun ajaran baru.

2. PENEMPATAN & PEMBINAAN SISWA
   - Pengelompokan rombel kelas I–VI secara seimbang, penerbitan NIS & Kartu Pelajar RFID, serta pemantauan perkembangan bakat dan prestasi siswa.`,
  },
  '2.7': {
    docTitle: 'SK TIM PENGEMBANG KURIKULUM & KALENDER PENDIDIKAN MADRASAH',
    docCode: 'PKKM-2.7',
    buildBody: (p) => `KEPUTUSAN PENETAPAN TIM PENGEMBANG KURIKULUM & KALENDER PENDIDIKAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. TIM PENGEMBANG KURIKULUM
   Kepala Madrasah membentuk Tim Pengembang Kurikulum yang bertugas menyusun, mereview, dan menyelaraskan Kurikulum Operasional Madrasah (KOSP) dengan kalender pendidikan Kemenag Provinsi/Kabupaten.

2. PENGATURAN KEGIATAN PEMBELAJARAN & ASESMEN
   - Penetapan minggu efektif belajar, jadwal pelajaran mingguan, jadwal pembinaan ekstrakurikuler, serta jadwal pelaksanaan ASAS (Ganjil) dan ASAT (Genap) beserta instrumen kelengkapannya.`,
  },
  '2.8': {
    docTitle: 'SK BENDAHARA & PEDOMAN TATA KELOLA KEUANGAN AKUNTABEL',
    docCode: 'PKKM-2.8',
    buildBody: (p) => `KEPUTUSAN KEPALA MADRASAH TENTANG PENGELOLAAN KEUANGAN AKUNTABEL
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PENETAPAN PENGELOLA KEUANGAN
   Menunjuk Bendahara Dana BOS dan Operator e-RKAM yang kompeten dan jujur untuk mengelola anggaran madrasah.

2. MEKANISME PENGENDALIAN INTERN
   - Setiap pencairan dan pengeluaran anggaran wajib mendapat persetujuan tertulis Kepala Madrasah sesuai pagu RKAM.
   - Pembukuan dilakukan tertib harian/bulanan, dilengkapi faktur/kuitansi sah serta bukti setor pajak sesuai aturan perpajakan.`,
  },
  '2.9': {
    docTitle: 'PEDOMAN PENGELOLAAN KETATAUSAHAAN & KEARSIPAN MADRASAH',
    docCode: 'PKKM-2.9',
    buildBody: (p) => `PEDOMAN TATA KELOLA KETATAUSAHAAN MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. LAYANAN ADMINISTRASI UMUM
   - Pelayanan surat keterangan aktif siswa, surat pindah/mutasi, legalisir ijazah, serta pengarsipan buku induk siswa dan pegawai.
2. STANDAR DOKUMEN RESMI
   - Seluruh surat dinas dan piagam penghargaan menggunakan Kop Surat Resmi Lembaga Pendidikan Ma’arif NU MI Islamiyah Rowosari beserta stempel basah dan tanda tangan Kepala Madrasah.`,
  },
  '2.10': {
    docTitle: 'LAPORAN MONITORING, EVALUASI (MONEV) & TINDAK LANJUT PROGRAM KERJA',
    docCode: 'PKKM-2.10',
    buildBody: (p) => `LAPORAN MONITORING DAN EVALUASI PROGRAM KERJA MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. JADWAL MONEV
   Monitoring dilaksanakan setiap tengah semester dan evaluasi menyeluruh pada rapat akhir semester bersama seluruh dewan guru dan komite.

2. ASPEK YANG DIEVALUASI
   - Keterlaksanaan program kerja tiap bidang (kurikulum, kesiswaan, sarpras, humas, dan keuangan).
   - Tingkat kehadiran siswa dan guru, ketuntasan hasil belajar (nilai ASAS/ASAT), serta capaian prestasi lomba.

3. TINDAK LANJUT
   Program yang belum mencapai target dirumuskan strategi perbaikannya pada RKT/RKAM semester atau tahun ajaran berikutnya.`,
  },
  '3.1': {
    docTitle: 'PROPOSAL & DESKRIPSI PROGRAM INOVASI UNGGULAN MADRASAH',
    docCode: 'PKKM-3.1',
    buildBody: (p) => `DOKUMENTASI INOVASI PENGEMBANGAN MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

NAMA INOVASI: DIGITALISASI MADRASAH TERPADU (SMART MADRASAH MI ROWOSARI)

1. LATAR BELAKANG INOVASI
   Menjawab tuntutan era digital dan meningkatkan kepercayaan masyarakat terhadap mutu pengelolaan madrasah ibtidaiyah.

2. KOMPONEN INOVASI YANG DIJALANKAN
   a. Sistem Kiosk Presensi Kartu Pelajar RFID real-time di gerbang madrasah dengan rekap bulanan otomatis.
   b. Aplikasi Manajemen Ujian ASAS/ASAT terpadu (Kartu Ujian ber-QR, Jadwal, Berita Acara, dan Instrumen Supervisi).
   c. Modul Pengolahan Nilai (Katrol Nilai SAS & Sumatif) dan Portofolio Prestasi Sekolah tahunan.

3. DAMPAK INOVASI
   Meningkatkan kedisiplinan siswa, efisiensi kerja administrasi guru, dan akurasi laporan kepala madrasah.`,
  },
  '3.2': {
    docTitle: 'LAPORAN KINERJA KEPEMIMPINAN & PENINGKATAN DAYA SAING LULUSAN',
    docCode: 'PKKM-3.2',
    buildBody: (p) => `LAPORAN DEDIKASI KERJA & PROGRAM DAYA SAING LULUSAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. ETOS KERJA & KETELADANAN KEPALA MADRASAH
   Kepala madrasah hadir tepat waktu, memantau langsung kegiatan KBM dan pembiasaan pagi, serta mendampingi tim lomba dan kegiatan besar madrasah.

2. STRATEGI DAYA SAING LULUSAN
   - Program pendalaman materi kelas VI menjelang Ujian Madrasah/Asesmen Akhir.
   - Pembekalan keterampilan baca tulis Al-Qur’an, hafalan juz 30, dan pengenalan TIK komputer agar lulusan siap bersaing di MTs/SMP favorit.`,
  },
  '3.3': {
    docTitle: 'DOKUMEN TARGET CAPAIAN MUTU & APRESIASI PRESTASI WARGA MADRASAH',
    docCode: 'PKKM-3.3',
    buildBody: (p) => `DOKUMEN TARGET MUTU & PENGHARGAAN PRESTASI
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. TARGET CAPAIAN TAHUNAN
   - Kehadiran rata-rata peserta didik di atas 95%.
   - Keikutsertaan aktif pada ajang KSM, PORSENI, MTQ, dan Olimpiade tingkat Kecamatan hingga Kabupaten.

2. BENTUK APRESIASI KEPALA MADRASAH
   - Penerbitan Piagam Penghargaan Resmi Madrasah untuk setiap siswa berprestasi (menu Prestasi Sekolah) serta pengumuman pada upacara bendera agar memotivasi siswa lainnya.`,
  },
  '3.4': {
    docTitle: 'CATATAN PENANGANAN KENDALA & SOLUSI KREATIF MANAJEMEN',
    docCode: 'PKKM-3.4',
    buildBody: (p) => `CATATAN PEMECAHAN MASALAH & SOLUSI STRATEGIS MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. IDENTIFIKASI TANTANGAN UTAMA
   - Keterbatasan anggaran perawatan sarana fisik dan perlunya adaptasi kompetensi digital bagi guru senior.

2. SOLUSI YANG DITERAPKAN KEPALA MADRASAH
   - Menjalin komunikasi intensif dengan Komite, Pengurus LP Ma’arif NU, dan alumni untuk gotong-royong pemeliharaan fasilitas madrasah.
   - Mengadakan pendampingan sebaya (tutor sebaya antar guru/operator) sehingga seluruh wali kelas mahir mengoperasikan aplikasi manajemen nilai dan RDM.`,
  },
  '3.5': {
    docTitle: 'PROGRAM KEWIRAUSAHAAN SISWA (MARKET DAY P5RA) & UNIT USAHA',
    docCode: 'PKKM-3.5',
    buildBody: (p) => `PROGRAM PENGEMBANGAN JIWA KEWIRAUSAHAAN MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. KEGIATAN MARKET DAY / BAZAR P5RA
   - Peserta didik diajak berlatih memproduksi atau mengemas makanan sehat/kerajinan sederhana dan mempraktikkan transaksi jual beli jujur di halaman madrasah.
   - Melatih kemampuan berhitung uang, komunikasi santun, kerja sama tim, dan tanggung jawab.

2. PENGELOLAAN KOPERASI / UNIT LAYANAN MADRASAH
   - Penyediaan perlengkapan alat tulis dan atribut seragam melalui koperasi madrasah yang dikelola tertib untuk mendukung kegiatan siswa.`,
  },
  '4.1': {
    docTitle: 'PROGRAM & JADWAL SUPERVISI AKADEMIK KEPALA MADRASAH',
    docCode: 'PKKM-4.1',
    buildBody: (p) => `PROGRAM SUPERVISI AKADEMIK GURU DAN TENAGA KEPENDIDIKAN
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. DASAR PELAKSANAAN
   Tugas pokok Kepala Madrasah dalam melaksanakan supervisi manajerial dan akademik sesuai PMA No. 58 Tahun 2017.

2. JADWAL SUPERVISI TAHUN AJARAN ${p.academicYear}
   - Semester Ganjil: Bulan September – November (Supervisi Administrasi Pembelajaran & Kunjungan Kelas I–VI serta Guru Mapel).
   - Semester Genap: Bulan Februari – April (Supervisi Pelaksanaan Pembelajaran, Asesmen, dan Pengolahan Nilai).

3. INSTRUMEN YANG DIGUNAKAN
   Instrumen Telaah Modul Ajar/RPP, Lembar Observasi Proses Pembelajaran di Kelas, dan Instrumen Penilaian Hasil Belajar.`,
  },
  '4.2': {
    docTitle: 'BERITA ACARA & LEMBAR OBSERVASI PELAKSANAAN SUPERVISI KELAS',
    docCode: 'PKKM-4.2',
    buildBody: (p) => `BERITA ACARA PELAKSANAAN SUPERVISI AKADEMIK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

Pada Tahun Ajaran ${p.academicYear}, Kepala ${p.schoolName} (${p.headmasterName}) telah melaksanakan supervisi akademik kepada seluruh guru kelas dan guru mata pelajaran menggunakan teknik observasi kelas, wawancara pra-observasi, serta penelaahan perangkat pembelajaran.

ASPEK YANG DIOBSERVASI:
1. Kesiapan guru membuka pelajaran, apersepsi, dan penyampaian tujuan belajar.
2. Penguasaan materi, penerapan metode aktif, dan penggunaan media/alat peraga.
3. Interaksi edukatif dengan peserta didik, penguatan karakter, dan pelaksanaan penilaian formatif di kelas.

Seluruh lembar observasi telah diisi dan ditandatangani bersama antara Kepala Madrasah dan Guru yang disupervisi.`,
  },
  '4.3': {
    docTitle: 'LAPORAN ANALISIS HASIL SUPERVISI & PROGRAM TINDAK LANJUT',
    docCode: 'PKKM-4.3',
    buildBody: (p) => `LAPORAN ANALISIS DAN TINDAK LANJUT HASIL SUPERVISI AKADEMIK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. HASIL ANALISIS UMUM
   - Kekuatan: Guru sudah tertib menyusun perangkat ajar dan mengelola kelas dengan kondusif.
   - Aspek yang perlu ditingkatkan: Variasi media pembelajaran berbasis TIK dan penyusunan instrumen asesmen HOTS.

2. PROGRAM TINDAK LANJUT
   - Pemberian umpan balik konstruktif melalui diskusi individual (coaching) setelah kunjungan kelas.
   - Penugasan guru mengikuti topik pelatihan terkait di KKG kecamatan maupun MOOC Pintar Kemenag.
   - Pemantauan perbaikan pada kunjungan supervisi semester berikutnya.`,
  },
  '5.1': {
    docTitle: 'REKAPITULASI PORTOFOLIO PRESTASI PESERTA DIDIK & KELULUSAN',
    docCode: 'PKKM-5.1',
    buildBody: (p) => `LAPORAN CAPAIAN PRESTASI PESERTA DIDIK (4 TAHUNAN / TAHUNAN)
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. PRESTASI KEJUARAAN AKADEMIK & NON-AKADEMIK
   Peserta didik ${p.schoolName} aktif berpartisipasi dan meraih prestasi pada ajang Kompetisi Sains Madrasah (KSM), PORSENI, MTQ Pelajar, dan lomba pramuka/seni keagamaan tingkat Kecamatan maupun Kabupaten (data terperinci tersedia pada menu Prestasi Sekolah).

2. CAPAIAN KELULUSAN
   Tingkat kelulusan siswa kelas VI mencapai 100% dan seluruh lulusan melanjutkan pendidikan ke jenjang SMP/MTs maupun Pondok Pesantren.`,
  },
  '5.2': {
    docTitle: 'PORTOFOLIO PRESTASI & KUALIFIKASI PENDIDIK & TENAGA KEPENDIDIKAN',
    docCode: 'PKKM-5.2',
    buildBody: (p) => `PORTOFOLIO PRESTASI & PENGEMBANGAN KUALIFIKASI GTK
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. KUALIFIKASI & SERTIFIKASI GURU
   Mayoritas Dewan Guru telah memenuhi kualifikasi akademik Sarjana (S-1) Pendidikan/PGMI/PAI dan aktif dalam pengembangan kompetensi profesional berkelanjutan.

2. PRESTASI & KARYA INOVASI GURU
   Guru menyusun modul ajar kreatif, perangkat evaluasi digital, serta aktif menjadi pembina siswa berprestasi pada berbagai ajang lomba tingkat kecamatan dan kabupaten.`,
  },
  '5.3': {
    docTitle: 'DOKUMEN STATUS AKREDITASI & PRESTASI KELEMBAGAAN MADRASAH',
    docCode: 'PKKM-5.3',
    buildBody: (p) => `PROFIL PRESTASI KELEMBAGAAN & AKREDITASI MADRASAH
${p.schoolName.toUpperCase()} • TAHUN AJARAN ${p.academicYear}

1. STATUS AKREDITASI
   ${p.schoolName} terakreditasi oleh BAN-S/M (BAN-PDM) dan senantiasa menjaga pemenuhan 8 Standar Nasional Pendidikan melalui EDM dan RKAM.

2. KEPERCAYAAN MASYARAKAT
   Kepercayaan masyarakat terhadap madrasah terjaga dengan baik yang ditunjukkan oleh stabilitas/peningkatan jumlah peserta didik baru setiap tahun ajaran serta dukungan komite madrasah.`,
  },
  '5.4': {
    docTitle: 'PORTOFOLIO PRESTASI & KEPEMIMPINAN KEPALA MADRASAH',
    docCode: 'PKKM-5.4',
    buildBody: (p) => `PORTOFOLIO KEPEMIMPINAN & PRESTASI KEPALA MADRASAH
TAHUN AJARAN ${p.academicYear}

Nama Kepala Madrasah : ${p.headmasterName}
NIP                   : ${p.headmasterNip}
Unit Kerja            : ${p.schoolName}

1. PERAN AKTIF DALAM ORGANISASI PROFESI
   Aktif sebagai anggota/pengurus Kelompok Kerja Kepala Madrasah Ibtidaiyah (KKMI) serta turut menggerakkan inovasi tata kelola madrasah di lingkungan LP Ma’arif NU.

2. KARYA PRAKTIK BAIK (BEST PRACTICE)
   Menginisiasi penerapan sistem presensi RFID gerbang madrasah, manajemen administrasi ujian ASAS/ASAT digital, serta dokumentasi prestasi dan katrol nilai terintegrasi.`,
  },
};

export function buildEdmDraftForCode(code: string, params: DraftContextParams): OfficialDocumentDraft {
  const p = normalizeParams(params);
  const bp = EDM_DRAFT_BLUEPRINTS[code];
  if (!bp) {
    return {
      docTitle: `DOKUMEN BUKTI FISIK EDM INDIKATOR ${code}`,
      docNumber: `.../EDM-${code}/MI-RWS/${p.academicYear}`,
      docDate: p.date,
      signerTitle: 'Ketua Tim Penjamin Mutu (TPM)',
      signerName: p.teamChair,
      signerNip: '-',
      content: `Draf dokumen pendukung Evaluasi Diri Madrasah (EDM) indikator ${code} Tahun Ajaran ${p.academicYear} di ${p.schoolName}.\n\nSilakan edit draf dokumen ini sesuai kondisi dan bukti fisik madrasah.`,
    };
  }
  return {
    docTitle: bp.docTitle,
    docNumber: `.../${bp.docCode}/MI-RWS/${p.academicYear}`,
    docDate: p.date,
    signerTitle: bp.signerTitle || 'Kepala Madrasah',
    signerName: p.headmasterName,
    signerNip: p.headmasterNip,
    content: bp.buildBody(p),
  };
}

export function buildPkkmDraftForCode(code: string, params: DraftContextParams): OfficialDocumentDraft {
  const p = normalizeParams(params);
  const bp = PKKM_DRAFT_BLUEPRINTS[code];
  if (!bp) {
    return {
      docTitle: `DOKUMEN BUKTI KINERJA PKKM BUTIR ${code}`,
      docNumber: `.../PKKM-${code}/MI-RWS/${p.academicYear}`,
      docDate: p.date,
      signerTitle: 'Kepala Madrasah',
      signerName: p.headmasterName,
      signerNip: p.headmasterNip,
      content: `Draf dokumen bukti fisik Penilaian Kinerja Kepala Madrasah (PKKM) butir ${code} Tahun Ajaran ${p.academicYear} di ${p.schoolName}.\n\nSilakan sesuaikan narasi dan rincian dokumen di sini.`,
    };
  }
  return {
    docTitle: bp.docTitle,
    docNumber: `.../${bp.docCode}/MI-RWS/${p.academicYear}`,
    docDate: p.date,
    signerTitle: bp.signerTitle || 'Kepala Madrasah',
    signerName: p.headmasterName,
    signerNip: p.headmasterNip,
    content: bp.buildBody(p),
  };
}
