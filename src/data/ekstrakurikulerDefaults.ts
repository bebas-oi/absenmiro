import {
  EkstraPersonInCharge,
  EkstraScheduleEntry,
  EkstraSkAssignment,
  EkstrakurikulerWorkspace,
  SchoolSettings,
  Teacher,
} from '../types';

export const EKSTRA_DAYS: EkstraScheduleEntry['day'][] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const EKSTRA_CATEGORIES = [
  'Kepanduan',
  'Keagamaan & Tahfidz',
  'Seni & Budaya Islami',
  'Olahraga & Bela Diri',
  'Bahasa & Literasi',
  'Sains & Teknologi',
] as const;

export function createDefaultEkstrakurikulerWorkspace(
  academicYear: string,
  settings: SchoolSettings,
  teachers: Teacher[]
): EkstrakurikulerWorkspace {
  const yearLabel = academicYear || '2026/2027';
  const headName = settings?.headmaster || 'Muhamad Mansyur, S.Pd';
  const headNip = settings?.headmasterNip || '197605142005011003';
  const activeTeachers = teachers || [];

  const pickTeacher = (index: number, fallbackName: string) => {
    if (activeTeachers.length === 0) return { name: fallbackName, nip: '' };
    const t = activeTeachers[index % activeTeachers.length];
    return { name: t.name, nip: t.nip || '' };
  };

  const t0 = pickTeacher(0, 'Koordinator Pramuka');
  const t1 = pickTeacher(1, 'Pembina Tahfidz');
  const t2 = pickTeacher(2, 'Pembina Rebana & Hadroh');
  const t3 = pickTeacher(3, 'Pembina Kaligrafi');
  const t4 = pickTeacher(4, 'Pembina Olahraga & Silat');
  const t5 = pickTeacher(5, 'Pembina Drumband');
  const t6 = pickTeacher(6, 'Pembina Bahasa Arab & Inggris');

  const defaultPenanggungjawab: EkstraPersonInCharge[] = [
    {
      id: 'pj-pramuka',
      ekskulName: 'Pramuka (Siaga & Penggalang)',
      subjectCategory: 'Kepanduan',
      coordinatorName: t0.name,
      coordinatorNip: t0.nip,
      assistantNames: activeTeachers[7]?.name || '',
      targetClasses: 'Kelas 1 – 6',
      scheduleDay: 'Jumat',
      room: 'Halaman Madrasah',
      duties: 'Menyusun program latihan kepramukaan, membina karakter disiplin, dan mendampingi kegiatan persari/lomba.',
      status: 'Aktif',
    },
    {
      id: 'pj-tahfidz',
      ekskulName: 'Tahfidz & BTQ Al-Qur’an',
      subjectCategory: 'Keagamaan & Tahfidz',
      coordinatorName: t1.name,
      coordinatorNip: t1.nip,
      assistantNames: activeTeachers[8]?.name || '',
      targetClasses: 'Kelas 1 – 6',
      scheduleDay: 'Senin & Rabu',
      room: 'Mushola Madrasah',
      duties: 'Membimbing setoran hafalan Juz 30 & surat pilihan, memperbaiki tajwid, serta evaluasi munaqosyah.',
      status: 'Aktif',
    },
    {
      id: 'pj-rebana',
      ekskulName: 'Rebana & Hadroh',
      subjectCategory: 'Seni & Budaya Islami',
      coordinatorName: t2.name,
      coordinatorNip: t2.nip,
      assistantNames: '',
      targetClasses: 'Kelas 3 – 6',
      scheduleDay: 'Selasa',
      room: 'Aula Madrasah',
      duties: 'Melatih vokal shalawat dan tabuhan terbang hadroh untuk peringatan PHBI dan lomba seni Islami.',
      status: 'Aktif',
    },
    {
      id: 'pj-kaligrafi',
      ekskulName: 'Kaligrafi & Seni Lukis Islami',
      subjectCategory: 'Seni & Budaya Islami',
      coordinatorName: t3.name,
      coordinatorNip: t3.nip,
      assistantNames: '',
      targetClasses: 'Kelas 3 – 6',
      scheduleDay: 'Kamis',
      room: 'Ruang Kelas 4A',
      duties: 'Melatih kaidah khot Naskhi/Riq’ah dan pewarnaan hiasan mushaf untuk persiapan AKSIOMA / PORSENI.',
      status: 'Aktif',
    },
    {
      id: 'pj-olahraga',
      ekskulName: 'Olahraga & Pencak Silat',
      subjectCategory: 'Olahraga & Bela Diri',
      coordinatorName: t4.name,
      coordinatorNip: t4.nip,
      assistantNames: '',
      targetClasses: 'Kelas 4 – 6',
      scheduleDay: 'Sabtu',
      room: 'Lapangan Olahraga',
      duties: 'Membina kebugaran jasmani, atletik, futsal mini, dan pencak silat serta menyiapkan tim POPDA/PORSENI.',
      status: 'Aktif',
    },
    {
      id: 'pj-drumband',
      ekskulName: 'Drumband Gita Ma’arif',
      subjectCategory: 'Seni & Budaya Islami',
      coordinatorName: t5.name,
      coordinatorNip: t5.nip,
      assistantNames: '',
      targetClasses: 'Kelas 3 – 6',
      scheduleDay: 'Sabtu',
      room: 'Halaman Madrasah',
      duties: 'Melatih baris-berbaris, ritme perkusi, dan formasi kirab untuk kegiatan PHBN maupun pawai madrasah.',
      status: 'Aktif',
    },
    {
      id: 'pj-bahasa',
      ekskulName: 'English & Arabic Club',
      subjectCategory: 'Bahasa & Literasi',
      coordinatorName: t6.name,
      coordinatorNip: t6.nip,
      assistantNames: '',
      targetClasses: 'Kelas 3 – 6',
      scheduleDay: 'Rabu',
      room: 'Perpustakaan / Kelas 5A',
      duties: 'Membina kosakata harian, pidato dua bahasa (Muhadharah), dan persiapan lomba KSM/Pidato.',
      status: 'Aktif',
    },
  ];

  const defaultSchedules: EkstraScheduleEntry[] = [
    {
      id: 'sch-ekstra-1',
      day: 'Senin',
      timeStart: '13.30',
      timeEnd: '15.00',
      ekskulName: 'Tahfidz & BTQ Al-Qur’an',
      coordinatorName: t1.name,
      targetClasses: 'Kelas 1 – 6',
      location: 'Mushola Madrasah',
      notes: 'Kelompok Juz 30 & Surat Pilihan',
    },
    {
      id: 'sch-ekstra-2',
      day: 'Selasa',
      timeStart: '14.00',
      timeEnd: '15.30',
      ekskulName: 'Rebana & Hadroh',
      coordinatorName: t2.name,
      targetClasses: 'Kelas 3 – 6',
      location: 'Aula Madrasah',
      notes: 'Latihan vokal & musik hadroh',
    },
    {
      id: 'sch-ekstra-3',
      day: 'Rabu',
      timeStart: '13.30',
      timeEnd: '15.00',
      ekskulName: 'English & Arabic Club',
      coordinatorName: t6.name,
      targetClasses: 'Kelas 3 – 6',
      location: 'Perpustakaan / Kelas 5A',
      notes: 'Conversation & Muhadharah',
    },
    {
      id: 'sch-ekstra-4',
      day: 'Kamis',
      timeStart: '14.00',
      timeEnd: '15.30',
      ekskulName: 'Kaligrafi & Seni Lukis Islami',
      coordinatorName: t3.name,
      targetClasses: 'Kelas 3 – 6',
      location: 'Ruang Kelas 4A',
      notes: 'Membawa peralatan lukis / pena khot',
    },
    {
      id: 'sch-ekstra-5',
      day: 'Jumat',
      timeStart: '13.30',
      timeEnd: '15.30',
      ekskulName: 'Pramuka (Siaga & Penggalang)',
      coordinatorName: t0.name,
      targetClasses: 'Kelas 1 – 6',
      location: 'Halaman Madrasah',
      notes: 'Wajib seragam pramuka lengkap',
    },
    {
      id: 'sch-ekstra-6',
      day: 'Sabtu',
      timeStart: '12.30',
      timeEnd: '14.00',
      ekskulName: 'Olahraga & Pencak Silat',
      coordinatorName: t4.name,
      targetClasses: 'Kelas 4 – 6',
      location: 'Lapangan Olahraga',
      notes: 'Seragam olahraga madrasah',
    },
    {
      id: 'sch-ekstra-7',
      day: 'Sabtu',
      timeStart: '14.00',
      timeEnd: '15.30',
      ekskulName: 'Drumband Gita Ma’arif',
      coordinatorName: t5.name,
      targetClasses: 'Kelas 3 – 6',
      location: 'Halaman Madrasah',
      notes: 'Perawatan alat setelah latihan',
    },
  ];

  const defaultAssignments: EkstraSkAssignment[] = defaultPenanggungjawab.map((pj, idx) => ({
    id: `sk-assign-${idx + 1}`,
    teacherName: pj.coordinatorName,
    nip: pj.coordinatorNip || '',
    roleTitle: 'Pembina / Koordinator Ekstrakurikuler',
    activityOrSubject: pj.ekskulName,
    scheduleNote: `${pj.scheduleDay} (${pj.targetClasses})`,
    remarks: pj.room,
  }));

  const defaultAttendees = activeTeachers.slice(0, 15).map((teacher, idx) => ({
    id: `att-rapat-${teacher.id || idx}`,
    name: teacher.name,
    nip: teacher.nip || '',
    roleOrElement: teacher.assignedClass
      ? `Wali Kelas ${teacher.assignedClass}`
      : teacher.assignedSubject || 'Dewan Guru',
    status: 'Hadir' as const,
    notes: '',
  }));

  const fallbackAttendees =
    defaultAttendees.length > 0
      ? defaultAttendees
      : [
          {
            id: 'att-rapat-1',
            name: headName,
            nip: headNip,
            roleOrElement: 'Kepala Madrasah',
            status: 'Hadir' as const,
            notes: 'Pimpinan Rapat',
          },
        ];

  return {
    id: `ekstra_${yearLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    academicYear: yearLabel,
    penanggungjawab: defaultPenanggungjawab,
    schedules: defaultSchedules,
    teacherAttendance: [],
    rosters: {},
    studentAttendance: [],
    minutes: {
      id: 'minutes-default',
      title: `Notulen Rapat Pembentukan & Pembagian Tugas Kegiatan Ekstrakurikuler Tahun Pelajaran ${yearLabel}`,
      docNumber: `NOT/EKSTRA/MI-RWS/${yearLabel.replace('/', '-')}`,
      dayDate: 'Sabtu, 18 Juli 2026',
      timeRange: '09.00 WIB – 11.30 WIB',
      location: 'Ruang Guru MI Islamiyah Rowosari',
      leaderName: headName,
      notulisName: t0.name,
      meetingNature: 'Rapat Koordinasi Awal Tahun Pelajaran',
      agendas: [
        'Pembukaan dan sambutan Kepala Madrasah terkait penguatan bakat dan minat peserta didik.',
        'Evaluasi pelaksanaan kegiatan ekstrakurikuler tahun pelajaran sebelumnya.',
        'Penetapan jenis kegiatan ekstrakurikuler wajib (Pramuka) dan pilihan di MI Islamiyah Rowosari.',
        'Penunjukan penanggungjawab / pembina masing-masing cabang ekstrakurikuler serta penyusunan jadwal latihan.',
        'Penetapan tata tertib, administrasi daftar hadir guru pembina, dan daftar hadir siswa.',
      ],
      discussionNotes:
        'Rapat dibuka oleh Kepala Madrasah dengan penekanan bahwa kegiatan ekstrakurikuler harus berjalan terstruktur, terjadwal, dan memiliki dokumen administrasi yang tertib (jadwal, daftar hadir pembina dan siswa, serta pelaporan berkala). Dewan guru bermusyawarah memetakan minat peserta didik kelas 1–6 dan ketersediaan sarana prasarana madrasah sehingga disepakati pembagian pembina beserta jadwal hari Senin s.d. Sabtu agar tidak bertabrakan dengan jam KBM reguler.',
      decisions: [
        'Menetapkan 7 bidang kegiatan ekstrakurikuler aktif meliputi Pramuka (Wajib), Tahfidz & BTQ, Rebana & Hadroh, Kaligrafi, Olahraga & Pencak Silat, Drumband, dan English & Arabic Club.',
        'Menetapkan nama-nama koordinator dan pembina setiap bidang ekstrakurikuler sesuai Lampiran Pembagian Tugas.',
        'Pelaksanaan latihan dimulai pukul 13.30 WIB (Senin–Jumat) dan pukul 12.30 WIB (Sabtu) serta wajib mengisi daftar hadir guru pembina dan siswa setiap pertemuan.',
        'Menerbitkan Surat Keputusan Kepala Madrasah tentang Pembagian Tugas Pembina Ekstrakurikuler Tahun Pelajaran ' +
          yearLabel +
          '.',
      ],
      closingNote:
        'Rapat ditutup dengan pembacaan hamdalah bersama pada pukul 11.30 WIB dengan komitmen seluruh dewan guru untuk melaksanakan keputusan rapat sebaik-baiknya.',
      city: 'Rowosari',
      signDate: '18 Juli 2026',
    },
    meetingMeta: {
      meetingTitle: `Rapat Pembentukan & Pembagian Tugas Ekstrakurikuler Tahun Pelajaran ${yearLabel}`,
      meetingDate: 'Sabtu, 18 Juli 2026',
      meetingTime: '09.00 WIB – Selesai',
      meetingPlace: 'Ruang Guru MI Islamiyah Rowosari',
      leaderName: headName,
      notulisName: t0.name,
    },
    meetingAttendees: fallbackAttendees,
    skData: {
      skNumber: `024/MI.11.25.075/SK-EKSTRA/VII/${yearLabel.slice(0, 4) || '2026'}`,
      skTitle: `PEMBAGIAN TUGAS PEMBINA DAN PENANGGUNGJAWAB KEGIATAN EKSTRAKURIKULER TAHUN PELAJARAN ${yearLabel}`,
      academicYearLabel: yearLabel,
      city: 'Rowosari',
      skDate: '20 Juli 2026',
      menimbang: [
        `Bahwa dalam rangka mengembangkan potensi, bakat, minat, serta karakter peserta didik MI Islamiyah Rowosari pada Tahun Pelajaran ${yearLabel}, dipandang perlu menyelenggarakan kegiatan ekstrakurikuler secara terencana dan terpadu;`,
        'Bahwa untuk menjamin kelancaran, ketertiban, dan akuntabilitas pelaksanaan kegiatan ekstrakurikuler tersebut, perlu ditetapkan Pembina dan Penanggungjawab masing-masing bidang kegiatan dengan Surat Keputusan Kepala Madrasah.',
      ],
      mengingat: [
        'Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional;',
        'Peraturan Menteri Pendidikan dan Kebudayaan Nomor 62 Tahun 2014 tentang Kegiatan Ekstrakurikuler pada Pendidikan Dasar dan Pendidikan Menengah;',
        'Keputusan Menteri Agama Republik Indonesia tentang Pedoman Implementasi Kurikulum pada Madrasah;',
        'Program Kerja MI Islamiyah Rowosari Tahun Pelajaran ' + yearLabel + '.',
      ],
      memperhatikan: [
        `Hasil Keputusan Rapat Dewan Guru MI Islamiyah Rowosari tanggal 18 Juli 2026 tentang Pembentukan Kegiatan Ekstrakurikuler dan Pembagian Tugas Pembina Tahun Pelajaran ${yearLabel}.`,
      ],
      diktum: [
        {
          label: 'KESATU',
          text: `Menetapkan nama-nama Pendidik dan Tenaga Kependidikan sebagaimana tercantum pada Lampiran Surat Keputusan ini sebagai Penanggungjawab dan Pembina Kegiatan Ekstrakurikuler MI Islamiyah Rowosari Tahun Pelajaran ${yearLabel}.`,
        },
        {
          label: 'KEDUA',
          text: 'Pembina dan Penanggungjawab bertugas menyusun program kerja, melaksanakan pembinaan sesuai jadwal yang ditetapkan, mengisi daftar hadir pembina serta daftar hadir peserta didik, dan melaporkan perkembangan kegiatan kepada Kepala Madrasah.',
        },
        {
          label: 'KETIGA',
          text: 'Segala biaya yang timbul akibat pelaksanaan Surat Keputusan ini dibebankan pada anggaran madrasah yang relevan sesuai ketentuan yang berlaku.',
        },
        {
          label: 'KEEMPAT',
          text: 'Surat Keputusan ini berlaku sejak tanggal ditetapkan, dan apabila di kemudian hari terdapat kekeliruan dalam penetapan ini akan dilakukan perbaikan sebagaimana mestinya.',
        },
      ],
      attachmentTitle: `PEMBAGIAN TUGAS PEMBINA & PENANGGUNGJAWAB EKSTRAKURIKULER TAHUN PELAJARAN ${yearLabel}`,
      assignments: defaultAssignments,
      headmasterName: headName,
      headmasterNip: headNip,
    },
    updatedAt: Date.now(),
  };
}
