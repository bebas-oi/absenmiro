export type AttendanceStatus = 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'SAKIT' | 'ALPA';
export type AttendanceType = 'masuk' | 'pulang';
export type AttendanceMethod = 'RFID' | 'MANUAL';

export type AppViewMode = 'landing' | 'admin';
export type UserRole = 'ADMIN' | 'GURU';

export interface AppUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  assignedClass?: string; // e.g. 'Kelas 1A' or 'Kelas 1-6' for GURU
  assignedClasses?: string[]; // Multi-class access (e.g. Guru PJOK 1-6, TIK Komputer 4-6)
  assignedSubject?: string; // e.g. 'PJOK', 'TIK Komputer'
  email?: string;
  phone?: string;
  status: 'AKTIF' | 'NONAKTIF';
}

export interface ScanResultState {
  type: 'success' | 'unrecognized' | 'already_scanned' | 'too_early';
  student?: Student;
  teacher?: Teacher;
  timeString?: string;
  dateString?: string;
  status?: AttendanceStatus | string;
  attendanceType?: AttendanceType;
  rawUid?: string;
  message?: string;
  notes?: string;
  firstScannedTime?: string;
  earliestTime?: string;
}

export interface AdminUser {
  username: string;
  name: string;
  role: 'admin' | 'operator' | 'kepala_madrasah';
  email: string;
}

export interface Student {
  id: string;
  nis: string;
  nisn?: string;
  name: string;
  className: string;
  rfidUid: string;
  gender: 'L' | 'P';
  parentName?: string;
  parentPhone?: string;
  address?: string;
  photoUrl?: string;
  status: 'aktif' | 'nonaktif';
  createdAt: string;
}

export interface ClassRoom {
  id: string;
  name: string;
  grade: number | string; // 1 - 6 or custom level
  academicYear: string;
  homeroomTeacherId?: string;
}

export type LessonDay = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';

export interface LessonScheduleEntry {
  id: string;
  day: LessonDay;
  period: number;
  timeStart: string;
  timeEnd: string;
  subject: string;
  teacherName?: string;
  isBreak?: boolean;
}

export interface Teacher {
  id: string;
  name: string;
  nip: string;
  assignedClass: string;
  assignedClasses?: string[];
  assignedSubject?: string;
  phone: string;
  email: string;
  photoUrl?: string;
  gender: 'L' | 'P';
  rfidUid?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  nis: string;
  studentName: string;
  className: string;
  date: string; // YYYY-MM-DD
  timeIn?: string; // HH:mm:ss
  timeOut?: string; // HH:mm:ss
  type: AttendanceType;
  status: AttendanceStatus;
  method: AttendanceMethod;
  notes?: string;
  timestamp: number;
}

export interface SchoolSettings {
  schoolName: string;
  subTitle: string;
  nsm: string;
  npsn: string;
  address: string;
  village: string;
  district: string;
  regency: string;
  headmaster: string;
  headmasterNip: string;
  timeInStart: string; // e.g. "06:30"
  timeInStandard: string; // e.g. "07:00"
  timeInLate: string; // e.g. "07:15"
  timeOutStandard: string; // e.g. "13:30"
  timeOutFriday: string; // e.g. "11:30"
  activeAcademicYear: string;
  academicYears?: string[];
  activeSemester: string;
  autoMode: boolean; // Auto detect masuk vs pulang based on current time
  soundEnabled: boolean;
  kioskCooldownSeconds: number;
  kioskManualPin?: string; // PIN for manual attendance access on Kiosk (default: '123456')
  earlyScanDuration?: number; // Value before jam absen when scan is allowed (default: 0)
  earlyScanUnit?: 'minutes' | 'hours'; // Unit for earlyScanDuration (default: 'minutes')
  schoolProfile?: SchoolProfileData;
  customKatrolSubjects?: string[];
}

export interface CardPrintSettings {
  template: 'emerald' | 'navy' | 'gold' | 'modern';
  showBarcode: boolean;
  showQr: boolean;
  showChip: boolean;
  showStamp: boolean;
  showHeadmasterSign: boolean;
  cardSize: 'standard' | 'large';
  validUntil: string;
}

export interface ImportValidationError {
  row: number;
  nis?: string;
  name?: string;
  rfidUid?: string;
  className?: string;
  gender?: string;
  message: string;
}

export interface ImportPreviewResult {
  totalRows: number;
  validRows: Omit<Student, 'id' | 'createdAt'>[];
  errorRows: ImportValidationError[];
  duplicateCount: number;
}

export type ExamType = 'ASAS' | 'ASAT';

export interface ExamScheduleItem {
  id: string;
  examType: ExamType;
  className: string;
  date: string; // YYYY-MM-DD
  dayName: string; // e.g. 'Senin'
  timeStart: string; // e.g. '07:30'
  timeEnd: string; // e.g. '09:00'
  subject: string;
  room?: string;
  supervisor?: string;
}

export interface ExamMetaConfig {
  examType: ExamType;
  academicYear: string;
  semester: string;
  periodLabel: string;
  committeeChair: string;
  committeeChairNip?: string;
  defaultRoom: string;
  participantPrefix: string;
  cardTheme: 'emerald' | 'navy' | 'gold' | 'modern';
  backMode: 'schedule' | 'rules';
  skNumber?: string;
  skDate?: string;
  printDate?: string;
}

export type ExamChecklistStatus = 'ada' | 'tidak_ada' | 'kosong';

export type ExamSubMenuKey =
  | 'sk_panitia'
  | 'kisi_kisi'
  | 'dokumen_soal'
  | 'jadwal'
  | 'tata_tertib'
  | 'daftar_hadir'
  | 'berita_acara'
  | 'daftar_nilai'
  | 'kartu_peserta'
  | 'rab'
  | 'tanda_waktu'
  | 'custom';

export interface ExamInstrumentChecklistItem {
  id: string;
  no: number;
  label: string;
  subMenuKey: ExamSubMenuKey;
  status: ExamChecklistStatus;
  evidenceNote: string;
  detailNotes?: string;
  detailLink?: string;
}

export interface ExamRabItem {
  id: string;
  uraian: string;
  volume: string;
  satuan: string;
  hargaSatuan: number;
}

export interface ExamBellItem {
  id: string;
  signal: string;
  timing: string;
  meaning: string;
}

export interface ExamSubjectInstrumentOverride {
  subject: string;
  dayDateLabel?: string;
  monitoringResult?: string;
  notes?: string;
  checklistOverrides?: Record<
    string,
    {
      status: ExamChecklistStatus;
      evidenceNote: string;
    }
  >;
}

export interface ExamInstrumentConfig {
  examType: ExamType;
  kopLine1: string;
  kopLine2: string;
  kopLine3: string;
  kopAddress: string;
  kopLogoType: 'kemenag' | 'mi' | 'custom' | 'none';
  kopCustomLogoUrl?: string;
  instrumentTitle: string;
  academicYearLabel: string;
  madrasahName: string;
  madrasahAddress: string;
  autoCountStudents: boolean;
  kls1Count: string;
  kls2Count: string;
  kls3Count: string;
  kls4Count: string;
  kls5Count: string;
  kls6Count: string;
  totalStudentsCount: string;
  defaultMonitoringResult: string;
  defaultNotes: string;
  supervisorTitle: string;
  supervisorName: string;
  supervisorNip: string;
  headmasterTitle: string;
  headmasterName: string;
  headmasterNip: string;
  paperSize: 'A4' | 'F4';
  checklist: ExamInstrumentChecklistItem[];
  subjectOverrides: Record<string, ExamSubjectInstrumentOverride>;
  skNumber: string;
  skDate: string;
  skCommitteeText: string;
  kisiKisiNotes: string;
  dokumenSoalNotes: string;
  tataTertibItems: string[];
  beritaAcaraNotes: string;
  beritaAcaraFillMode?: 'blanko' | 'auto';
  beritaAcaraHeading?: string;
  beritaAcaraSubtitle?: string;
  beritaAcaraExamLabel?: string;
  beritaAcaraDay?: string;
  beritaAcaraDateNum?: string;
  beritaAcaraMonth?: string;
  beritaAcaraYear?: string;
  beritaAcaraTimeStart?: string;
  beritaAcaraTimeEnd?: string;
  beritaAcaraRoom?: string;
  beritaAcaraClass?: string;
  beritaAcaraTotalStudents?: string;
  beritaAcaraAbsentStudents?: string;
  beritaAcaraPresentStudents?: string;
  beritaAcaraSubject?: string;
  beritaAcaraCopies?: string;
  beritaAcaraCondition?: string;
  beritaAcaraSupervisorName?: string;
  beritaAcaraSupervisorNip?: string;
  beritaAcaraFootnote1?: string;
  beritaAcaraFootnote2Title?: string;
  beritaAcaraFootnote2Item1?: string;
  beritaAcaraFootnote2Item2?: string;
  beritaAcaraFootnote2Item3?: string;
  rabItems: ExamRabItem[];
  bellSchedule: ExamBellItem[];
  periodLabel?: string;
  printDate?: string;
  committeeChair?: string;
  committeeChairNip?: string;
}

export type KatrolMethod = 'linear' | 'kkm_floor' | 'add_points' | 'percentage' | 'sqrt';

export interface GradeKatrolEntry {
  studentId: string;
  nis: string;
  nisn?: string;
  studentName: string;
  gender: 'L' | 'P';
  rawScore: number | null;
  manualOverride?: number | null;
  finalScore: number | null;
  note?: string;
}

export interface GradeKatrolSheet {
  id: string;
  className: string;
  subject: string;
  assessmentType: string;
  topicLabel?: string;
  semester: string;
  academicYear: string;
  kkm: number;
  method: KatrolMethod;
  targetMin: number;
  targetMax: number;
  addPoints: number;
  boostPercent: number;
  roundDigits: 0 | 1 | 2;
  neverLowerThanRaw: boolean;
  teacherName: string;
  teacherNip?: string;
  printDate?: string;
  entries: GradeKatrolEntry[];
  updatedAt: number;
}

export interface SchoolAchievement {
  id: string;
  title: string; // e.g. "Juara 1 Lomba MTK Tingkat Kabupaten"
  category: 'Akademik' | 'Non-Akademik' | 'Keagamaan' | 'Seni & Olahraga' | 'Lainnya';
  level: 'Madrasah' | 'Kecamatan' | 'Kabupaten' | 'Provinsi' | 'Nasional' | 'Internasional';
  year: string; // e.g. '2026'
  studentName: string; // Nama Siswa / Tim
  className?: string; // e.g. 'Kelas 6A'
  rank: string; // e.g. 'Juara 1', 'Medali Emas'
  organizer?: string; // Penyelenggara
  description?: string;
  photoUrl?: string;
  date?: string;
}

export interface OfficialDocumentDraft {
  docTitle: string;
  docNumber: string;
  docDate: string;
  signerTitle: string;
  signerName: string;
  signerNip: string;
  content: string;
}

export type EdmAspectKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface EdmIndicatorItem {
  id: string;
  code: string;
  aspect: EdmAspectKey;
  aspectTitle: string;
  indicator: string;
  score: 1 | 2 | 3 | 4;
  conditionDesc: string;
  evidenceList: string[];
  selectedEvidences: string[];
  evidenceNote: string;
  recommendation: string;
  rkamNeed: string;
  estimatedBudget?: number;
  documentDraft?: OfficialDocumentDraft;
}

export interface EdmDocument {
  id: string;
  academicYear: string;
  teamChair: string;
  teamSecretary: string;
  assessmentDate: string;
  notes: string;
  items: EdmIndicatorItem[];
  updatedAt: number;
}

export type PkkmComponentKey = '1' | '2' | '3' | '4' | '5';

export type PkkmPeriodType =
  | 'Tahunan (Tahun ke-1)'
  | 'Tahunan (Tahun ke-2)'
  | 'Tahunan (Tahun ke-3)'
  | 'Empat Tahunan (Tahun ke-4)';

export interface PkkmIndicatorItem {
  id: string;
  code: string;
  component: PkkmComponentKey;
  componentTitle: string;
  criteria: string;
  expectedEvidence: string[];
  checkedEvidences: string[];
  score: 1 | 2 | 3 | 4;
  assessorNote: string;
  evidenceLink?: string;
  documentDraft?: OfficialDocumentDraft;
}

export interface PkkmDocument {
  id: string;
  academicYear: string;
  periodType: PkkmPeriodType;
  assessmentDate: string;
  headmasterName: string;
  headmasterNip: string;
  assessor1Name: string;
  assessor1Nip: string;
  assessor1Role: string;
  assessor2Name: string;
  assessor2Nip: string;
  assessor2Role: string;
  includeComponent5: boolean;
  generalNotes: string;
  items: PkkmIndicatorItem[];
  updatedAt: number;
}

export type StrukType = 'pulsa' | 'internet' | 'listrik' | 'custom';

export interface StrukReceipt {
  id: string;
  academicYear: string;
  type: StrukType;
  providerTitle: string;
  providerSubtitle: string;
  providerAddress: string;
  transactionTitle: string;
  receiptNumber: string;
  transactionDate: string;
  transactionTime: string;
  customerIdLabel: string;
  customerIdValue: string;
  customerName: string;
  productLabel: string;
  periodOrSnLabel: string;
  periodOrSnValue: string;
  baseAmount: number;
  adminFee: number;
  discount: number;
  paymentMethod: string;
  cashierName: string;
  statusLabel: string;
  footerNote: string;
  paperSize: '58mm' | '80mm' | 'A4' | '11x20cm';
  updatedAt: number;
}

export interface NotaLineItem {
  id: string;
  itemName: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

export interface NotaDocument {
  id: string;
  academicYear: string;
  notaNumber: string;
  notaDate: string;
  storeName: string;
  storeTagline: string;
  storeAddress: string;
  storePhone: string;
  buyerName: string;
  buyerAddress: string;
  paymentStatus: 'LUNAS' | 'TUNAI' | 'BELUM LUNAS';
  items: NotaLineItem[];
  discount: number;
  notes: string;
  sellerName: string;
  receiverName: string;
  accentColor: 'slate' | 'emerald' | 'blue' | 'rose';
  paperSize: 'A5' | 'F4' | 'A4';
  updatedAt: number;
}

export type LetterCategory =
  | 'pemberitahuan'
  | 'undangan'
  | 'surat_tugas'
  | 'keterangan'
  | 'edaran'
  | 'lainnya';

export interface LetterDetailRow {
  id: string;
  label: string;
  value: string;
}

export interface SchoolLetter {
  id: string;
  academicYear: string;
  category: LetterCategory;
  showTopMaarifLine: boolean;
  kopLine1: string;
  kopTitle: string;
  kopSubTitle: string;
  kopSkLine: string;
  kopEmailLine: string;
  kopAddressLine: string;
  letterNumber: string;
  attachment: string;
  subject: string;
  recipientLine1: string;
  recipientLine2: string;
  recipientLine3: string;
  openingGreeting: string;
  bodyContent: string;
  detailRows: LetterDetailRow[];
  closingParagraph: string;
  closingMotto: string;
  closingGreeting: string;
  city: string;
  letterDate: string;
  signerTitle: string;
  signerName: string;
  signerNip: string;
  showStamp: boolean;
  showSignature: boolean;
  stampOffsetX?: number;
  stampOffsetY?: number;
  stampSize?: number;
  signatureOffsetX?: number;
  signatureOffsetY?: number;
  signatureScale?: number;
  customStampUrl?: string;
  customSignatureUrl?: string;
  paperSize: 'A4' | 'F4';
  updatedAt: number;
}

export type LetterAgendaDirection = 'masuk' | 'keluar';

export interface LetterAgendaEntry {
  id: string;
  direction: LetterAgendaDirection;
  academicYear: string;
  agendaNumber: string;
  agendaDate: string; // Tgl. Diterima (masuk) or Tgl. Surat/Kirim (keluar) YYYY-MM-DD
  senderOrRecipient: string; // Asal Surat / Pengirim (masuk) or Tujuan / Penerima (keluar)
  letterNumber: string;
  letterDate?: string; // YYYY-MM-DD
  subject: string; // Perihal / Ringkasan Isi
  disposition?: string; // Disposisi / Tujuan (masuk) or Kategori / Pengolah (keluar)
  notesParaf?: string; // Ket. / Paraf
  sourceLetterId?: string; // Linked SchoolLetter.id for auto-synced Surat Keluar
  updatedAt: number;
}

export interface LetterAgendaConfig {
  id: string; // 'default'
  pengelolaArsip: string;
  tuTitleLine1: string;
  tuTitleLine2: string;
  tuName: string;
  headDateText: string;
  headTitleLine1: string;
  headTitleLine2: string;
  headName: string;
  headNip: string;
  showStamp: boolean;
  showHeadSignature: boolean;
  showTuSignature: boolean;
  stampOffsetX: number;
  stampOffsetY: number;
  stampSize: number;
  headSignOffsetX: number;
  headSignOffsetY: number;
  headSignScale: number;
  tuSignOffsetX: number;
  tuSignOffsetY: number;
  tuSignScale: number;
  updatedAt: number;
}

export type OrgChartTier = 'pembina' | 'kepala' | 'staf' | 'waka' | 'guru' | 'siswa';

export interface OrgChartNode {
  id: string;
  tier: OrgChartTier;
  roleTitle: string;
  personName: string;
  nip?: string;
  unitDetail?: string;
}

export interface SchoolProfileData {
  // Identitas & Legalitas
  educationLevel: string;
  schoolStatus: 'Swasta' | 'Negeri';
  foundingFoundation: string;
  skMenkumham: string;
  foundingYear: string;
  skPendirianNo: string;
  skPendirianDate: string;
  skOperasionalNo: string;
  skOperasionalDate: string;
  accreditationStatus: string;
  accreditationScore: string;
  accreditationYear: string;
  accreditationSk: string;
  npwp: string;
  // Kepala & Operator
  headmasterStartDate: string;
  operatorName: string;
  operatorPhone: string;
  committeeChairName: string;
  foundationChairName: string;
  // Tanah, Bangunan & Sarana
  landArea: string;
  buildingArea: string;
  yardArea: string;
  landOwnershipStatus: string;
  landCertificateNo: string;
  classroomsCount: string;
  teacherRoomsCount: string;
  libraryCount: string;
  mosqueCount: string;
  toiletCount: string;
  electricityPower: string;
  internetProvider: string;
  // Alamat & Kontak
  rtRw: string;
  province: string;
  postalCode: string;
  phone: string;
  email: string;
  website: string;
  coordinates: string;
  // Visi, Misi & Tujuan
  motto: string;
  vision: string;
  visionIndicators: string[];
  missions: string[];
  goals: string[];
  shortHistory: string;
  // Struktur Organisasi
  orgNodes: OrgChartNode[];
  orgChartDecreeNo: string;
  orgChartAcademicYear: string;
  updatedAt: number;
}

export type BerkasCategory =
  | 'sk_legalitas'
  | 'akreditasi'
  | 'keuangan_bos'
  | 'kurikulum_jadwal'
  | 'kesiswaan'
  | 'sarpras_foto'
  | 'surat_arsip'
  | 'lainnya';

export type BerkasFileKind = 'image' | 'pdf' | 'document';

export type BerkasFolderColor = 'emerald' | 'blue' | 'amber' | 'rose' | 'violet' | 'slate';

export interface BerkasFolder {
  id: string;
  name: string;
  parentId?: string;
  color: BerkasFolderColor;
  description?: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface MadrasahBerkas {
  id: string;
  title: string;
  category: BerkasCategory;
  folderId?: string;
  academicYear: string;
  fileName: string;
  mimeType: string;
  fileKind: BerkasFileKind;
  fileSize: number;
  notes?: string;
  uploadedBy: string;
  uploadedAt: number;
  updatedAt: number;
  hasCloudBlob?: boolean;
  cloudChunkCount?: number;
}

export type TahfidzGrade = '' | 'SB' | 'B' | 'C' | 'K';

export interface TahfidzSurahEntry {
  no: number;
  surahName: string;
  keterangan: string;
  grade: TahfidzGrade;
  isCustom?: boolean;
  rowId?: string;
}

export interface TahfidzStudentRecord {
  id: string; // `${academicYearSlug}_${semesterKey}_${studentId}`
  studentId: string;
  className: string;
  academicYear: string;
  semesterKey: 'GANJIL' | 'GENAP';
  absentNumber?: string;
  hasCustomSurahList?: boolean;
  items: TahfidzSurahEntry[];
  updatedAt: number;
}

export interface TahfidzConfig {
  id: string; // 'default'
  academicYear: string;
  semesterKey: 'GANJIL' | 'GENAP';
  defaultTeacherName: string;
  classTeachers: Record<string, string>;
  printCity: string;
  printDate: string;
  paperSize: 'F4' | 'A4';
  classFormat: 'roman' | 'rombel';
  showStampAndSign: boolean;
  showStamp?: boolean;
  showSignature?: boolean;
  showGuruSignature?: boolean;
  customStampUrl?: string;
  customSignatureUrl?: string;
  customGuruSignatureUrl?: string;
  stampOffsetX?: number;
  stampOffsetY?: number;
  stampSize?: number;
  signatureOffsetX?: number;
  signatureOffsetY?: number;
  signatureScale?: number;
  guruSignatureOffsetX?: number;
  guruSignatureOffsetY?: number;
  guruSignatureScale?: number;
  showWatermark: boolean;
  surahList: string[];
  updatedAt: number;
}

export interface SharedSchoolAssets {
  id: string; // 'default'
  customStampUrl?: string;
  customSignatureUrl?: string;
  customGuruSignatureUrl?: string;
  customTuSignatureUrl?: string;
  updatedAt: number;
}

export interface RombelScheduleRecord {
  id: string; // sanitized classId
  classId: string;
  className: string;
  entries: LessonScheduleEntry[];
  updatedAt: number;
}

export type RombelWorkspaceItemType =
  | 'cp'
  | 'modul_ajar'
  | 'jurnal'
  | 'bimbingan'
  | 'inventaris'
  | 'tautan';

export interface RombelWorkspaceItem {
  id: string;
  classId: string;
  className: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  itemType: RombelWorkspaceItemType;
  title: string;
  subject?: string;
  fase?: string;
  code?: string;
  elemen?: string;
  cpDescription?: string;
  tujuanPembelajaran?: string;
  materiPokok?: string;
  alokasiWaktu?: string;
  pertemuanKe?: string;
  profilP5?: string;
  pemahamanBermakna?: string;
  kegiatanPendahuluan?: string;
  kegiatanInti?: string;
  kegiatanPenutup?: string;
  asesmen?: string;
  mediaSumber?: string;
  date?: string;
  jamKe?: string;
  hadirCount?: number;
  tidakHadirCount?: number;
  refleksi?: string;
  statusPelaksanaan?: string;
  studentName?: string;
  category?: string;
  description?: string;
  followUp?: string;
  quantity?: number;
  condition?: string;
  resourceUrl?: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface PiketDayAssignment {
  day: LessonDay;
  students: string[];
  tasks: string;
}

export interface ClassOrgSection {
  id: string;
  role: string;
  members: string[];
}

export interface ClassOrganizationStructure {
  waliKelas: string;
  ketua: string;
  wakilKetua: string;
  sekretaris1: string;
  sekretaris2: string;
  bendahara1: string;
  bendahara2: string;
  motto?: string;
  sections: ClassOrgSection[];
}

export interface RombelBoardRecord {
  id: string; // sanitized classId
  classId: string;
  className: string;
  academicYear: string;
  piketDays: PiketDayAssignment[];
  structure: ClassOrganizationStructure;
  updatedAt: number;
}

export type TeacherAttendanceStatus =
  | 'HADIR'
  | 'TERLAMBAT'
  | 'IZIN'
  | 'SAKIT'
  | 'ALPA'
  | 'DINAS';

export interface TeacherAttendanceRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherNip?: string;
  teacherRole?: string;
  date: string; // YYYY-MM-DD
  timeIn?: string;
  timeOut?: string;
  status: TeacherAttendanceStatus;
  notes?: string;
  updatedBy?: string;
  updatedAt: number;
}

export interface TeacherHolidayEntry {
  date: string; // YYYY-MM-DD
  label: string;
  category?: 'hari_besar' | 'cuti_bersama' | 'libur_madrasah' | 'agenda_khusus';
}

export interface EkstraPersonInCharge {
  id: string;
  ekskulName: string;
  subjectCategory: string;
  coordinatorName: string;
  coordinatorNip?: string;
  assistantNames?: string;
  targetClasses: string;
  scheduleDay: string;
  room: string;
  duties: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface EkstraScheduleEntry {
  id: string;
  day: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
  timeStart: string;
  timeEnd: string;
  ekskulName: string;
  coordinatorName: string;
  targetClasses: string;
  location: string;
  notes?: string;
}

export type EkstraTeacherAttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA' | 'TUGAS';

export interface EkstraTeacherAttendanceEntry {
  id: string;
  date: string; // YYYY-MM-DD
  ekskulName: string;
  className?: string;
  teachingClass?: string;
  scheduleInfo?: string;
  teacherId: string;
  teacherName: string;
  teacherNip?: string;
  roleLabel: string;
  status: EkstraTeacherAttendanceStatus;
  timeIn?: string;
  timeOut?: string;
  topic?: string;
  notes?: string;
}

export type EkstraStudentAttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA';

export interface EkstraStudentAttendanceEntry {
  id: string;
  date: string; // YYYY-MM-DD
  ekskulName: string;
  studentId: string;
  studentName: string;
  nis?: string;
  className: string;
  status: EkstraStudentAttendanceStatus;
  notes?: string;
}

export interface EkstraMeetingMinutes {
  id: string;
  title: string;
  docNumber: string;
  dayDate: string;
  timeRange: string;
  location: string;
  leaderName: string;
  notulisName: string;
  meetingNature: string;
  agendas: string[];
  discussionNotes: string;
  decisions: string[];
  closingNote: string;
  city: string;
  signDate: string;
}

export interface EkstraMeetingAttendee {
  id: string;
  name: string;
  nip?: string;
  roleOrElement: string;
  status: 'Hadir' | 'Izin' | 'Sakit';
  notes?: string;
}

export interface EkstraMeetingAttendanceMeta {
  meetingTitle: string;
  meetingDate: string;
  meetingTime: string;
  meetingPlace: string;
  leaderName: string;
  notulisName: string;
}

export interface EkstraSkDiktum {
  label: string;
  text: string;
}

export interface EkstraSkAssignment {
  id: string;
  teacherName: string;
  nip?: string;
  roleTitle: string;
  activityOrSubject: string;
  scheduleNote: string;
  remarks?: string;
}

export interface EkstraSkData {
  skNumber: string;
  skTitle: string;
  academicYearLabel: string;
  city: string;
  skDate: string;
  menimbang: string[];
  mengingat: string[];
  memperhatikan: string[];
  diktum: EkstraSkDiktum[];
  attachmentTitle: string;
  assignments: EkstraSkAssignment[];
  headmasterName: string;
  headmasterNip: string;
}

export interface EkstrakurikulerWorkspace {
  id: string;
  academicYear: string;
  penanggungjawab: EkstraPersonInCharge[];
  schedules: EkstraScheduleEntry[];
  teacherAttendance: EkstraTeacherAttendanceEntry[];
  rosters: Record<string, string[]>;
  studentAttendance: EkstraStudentAttendanceEntry[];
  minutes: EkstraMeetingMinutes;
  meetingMeta: EkstraMeetingAttendanceMeta;
  meetingAttendees: EkstraMeetingAttendee[];
  skData: EkstraSkData;
  updatedAt: number;
}

export type ActiveTab =
  | 'kiosk'
  | 'dashboard'
  | 'profile'
  | 'students'
  | 'rombel'
  | 'schedules'
  | 'ekstrakurikuler'
  | 'teachers'
  | 'users'
  | 'reports'
  | 'cards'
  | 'exam'
  | 'katrol'
  | 'tahfidz'
  | 'achievements'
  | 'edm'
  | 'pkkm'
  | 'receipts'
  | 'letters'
  | 'files'
  | 'settings';



