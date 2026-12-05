import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Compass,
  Edit2,
  FileText,
  Landmark,
  MapPin,
  Network,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OrgChartNode, OrgChartTier, SchoolProfileData, SchoolSettings, Teacher } from '../types';
import { showConfirmDialog, showSuccessToast } from '../utils/alerts';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';

const PROFILE_STORAGE_KEY = 'mi_rowosari_school_profile_v1';

const TIER_LABELS: Record<OrgChartTier, string> = {
  pembina: 'Tingkat 1 · Pembina / Komite',
  kepala: 'Tingkat 2 · Kepala Madrasah',
  staf: 'Tingkat 3 · Tata Usaha & Bendahara',
  waka: 'Tingkat 4 · Waka / Koordinator Bidang',
  guru: 'Tingkat 5 · Dewan Guru & Wali Kelas',
  siswa: 'Tingkat 6 · Peserta Didik',
};

function createDefaultOrgNodes(): OrgChartNode[] {
  return [];
}

function createDefaultProfileData(
  settings: SchoolSettings,
  classCount: number
): SchoolProfileData {
  return {
    educationLevel: 'Madrasah Ibtidaiyah (MI)',
    schoolStatus: 'Swasta',
    foundingFoundation: "Lembaga Pendidikan Ma'arif NU (BHPNU)",
    skMenkumham: 'NO. AHU-119.AH.01.08 TAHUN 2013',
    foundingYear: '1968',
    skPendirianNo: 'Lk/3.c/348/Pgm/MI/1978',
    skPendirianDate: '01 Januari 1978',
    skOperasionalNo: 'Kd.11.25/4/PP.00.4/1520/2012',
    skOperasionalDate: '14 Juni 2012',
    accreditationStatus: 'Terakreditasi B',
    accreditationScore: '86',
    accreditationYear: '2022',
    accreditationSk: '1347/BAN-SM/SK/2022',
    npwp: '00.415.782.4-513.000',
    headmasterStartDate: '01 Juli 2021',
    operatorName: '',
    operatorPhone: '',
    committeeChairName: '',
    foundationChairName: '',
    landArea: '1.450 m²',
    buildingArea: '920 m²',
    yardArea: '530 m²',
    landOwnershipStatus: 'Milik Yayasan / Wakaf',
    landCertificateNo: 'AIW No. W.2/04/1982',
    classroomsCount: String(Math.max(6, classCount)),
    teacherRoomsCount: '2 Ruang (Kepala & Guru)',
    libraryCount: '1 Ruang Perpustakaan',
    mosqueCount: '1 Mushola Madrasah',
    toiletCount: '6 Unit (Guru & Siswa)',
    electricityPower: '2.200 Watt (PLN)',
    internetProvider: 'Fiber Optic 50 Mbps',
    rtRw: 'RT. 04 / RW. 04',
    province: 'Jawa Tengah',
    postalCode: '51254',
    phone: '(0285) 668412',
    email: 'miirowosari@yahoo.co.id / miirowosari@gmail.com',
    website: 'https://miislamiyahrowosari.sch.id',
    coordinates: '-7.0241, 109.9145',
    motto: 'Berilmu Amaliyah, Beramal Ilmiyah, Berakhlakul Karimah',
    vision:
      'Terwujudnya peserta didik yang beriman, bertakwa, berakhlak mulia Ahlussunnah wal Jamaah An-Nahdliyah, cerdas, terampil, dan unggul dalam prestasi.',
    visionIndicators: [
      'Terbiasa melaksanakan ibadah wajib dan sunnah serta berakhlakul karimah dalam kehidupan sehari-hari.',
      'Unggul dalam perolehan nilai akademik, literasi, numerasi, serta penguasaan baca tulis Al-Qur’an dan Tahfidz.',
      'Aktif berprestasi dalam kompetisi keagamaan, seni, olahraga, dan keterampilan teknologi informasi.',
      'Terciptanya lingkungan madrasah yang bersih, ramah anak, disiplin, dan berbudaya santun.',
    ],
    missions: [
      'Menanamkan nilai-nilai keislaman Ahlussunnah wal Jamaah An-Nahdliyah melalui pembiasaan sholat dhuha, tadarus, dan akhlakul karimah.',
      'Menyelenggarakan pembelajaran aktif, inovatif, kreatif, dan menyenangkan sesuai Kurikulum Merdeka dan kurikulum khas madrasah.',
      'Membimbing dan mengembangkan potensi siswa di bidang akademik, tahfidz Al-Qur’an, pramuka, seni islami, olahraga, dan TIK.',
      'Meningkatkan profesionalisme pendidik dan tenaga kependidikan melalui pelatihan berkelanjutan serta pemanfaatan teknologi digital.',
      'Membangun kemitraan harmonis antara madrasah, komite, wali murid, pengurus LP Ma’arif NU, dan masyarakat.',
    ],
    goals: [
      'Membentuk generasi muslim yang taat beribadah, hafal Juz ‘Amma, serta santun terhadap orang tua dan guru.',
      'Mencapai ketuntasan belajar di atas KKM pada seluruh mata pelajaran umum maupun PAI dan Bahasa Arab.',
      'Mewujudkan tata kelola administrasi madrasah yang tertib, transparan, dan berbasis sistem informasi digital.',
      'Meningkatkan daya saing lulusan untuk melanjutkan ke jenjang SMP/MTs unggulan dan pesantren.',
    ],
    shortHistory:
      'MI Islamiyah Rowosari didirikan oleh para tokoh masyarakat dan ulama Nahdlatul Ulama Desa Rowosari pada tahun 1968 di bawah naungan Lembaga Pendidikan Ma’arif NU sebagai wujud kepedulian terhadap pendidikan dasar Islam yang memadukan ilmu pengetahuan umum dan ajaran agama Islam.',
    orgNodes: createDefaultOrgNodes(),
    orgChartDecreeNo: 'SK/014/MI.075/LPMNU/VII/2026',
    orgChartAcademicYear: settings.activeAcademicYear || '2026/2027',
    updatedAt: 0,
  };
}

const LEGACY_DEFAULT_COMMITTEE_CHAIRS = new Set(['', 'H. Abdul Ghofur']);
const LEGACY_DEFAULT_FOUNDATION_CHAIRS = new Set(['', 'KH. Ahmad Mudzakir']);

function isKomiteNode(node: OrgChartNode): boolean {
  if (node.id === 'org-pembina-2') return true;
  return node.roleTitle.toLowerCase().includes('komite');
}

function isPengurusNode(node: OrgChartNode): boolean {
  if (node.id === 'org-pembina-1') return true;
  const lower = node.roleTitle.toLowerCase();
  return (
    node.tier === 'pembina' &&
    !lower.includes('komite') &&
    (lower.includes('pengurus') ||
      lower.includes('yayasan') ||
      lower.includes('ma’arif') ||
      lower.includes("ma'arif"))
  );
}

function resolveCommitteeSigner(profile: SchoolProfileData): {
  title: string;
  name: string;
  nip: string;
} {
  const komiteNode =
    profile.orgNodes.find((n) => n.tier === 'pembina' && isKomiteNode(n)) ||
    profile.orgNodes.find((n) => isKomiteNode(n));

  if (komiteNode && komiteNode.personName.trim()) {
    const nodeName = komiteNode.personName.trim();
    const fieldName = (profile.committeeChairName || '').trim();
    const resolvedName =
      fieldName &&
      !LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(fieldName) &&
      LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(nodeName)
        ? fieldName
        : nodeName;
    return {
      title: komiteNode.roleTitle.trim() || 'Ketua Komite Madrasah',
      name: resolvedName,
      nip: (komiteNode.nip || '').trim(),
    };
  }

  return {
    title: 'Ketua Komite Madrasah',
    name: (profile.committeeChairName || '').trim() || '-',
    nip: '',
  };
}

function resolveFoundationChairName(profile: SchoolProfileData): string {
  const pengurusNode =
    profile.orgNodes.find((n) => n.tier === 'pembina' && isPengurusNode(n)) ||
    profile.orgNodes.find((n) => isPengurusNode(n));
  if (pengurusNode && pengurusNode.personName.trim()) {
    const nodeName = pengurusNode.personName.trim();
    const fieldName = (profile.foundationChairName || '').trim();
    if (
      fieldName &&
      !LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(fieldName) &&
      LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(nodeName)
    ) {
      return fieldName;
    }
    return nodeName;
  }
  return (profile.foundationChairName || '').trim() || '-';
}

function resolveHeadmasterSigner(
  profile: SchoolProfileData,
  coreForm: { headmaster: string; headmasterNip: string }
): { title: string; name: string; nip: string } {
  const kepalaNode = profile.orgNodes.find((n) => n.tier === 'kepala');
  if (kepalaNode && kepalaNode.personName.trim()) {
    return {
      title: kepalaNode.roleTitle.trim() || 'Kepala Madrasah',
      name: kepalaNode.personName.trim(),
      nip: (kepalaNode.nip || coreForm.headmasterNip || '').trim(),
    };
  }
  return {
    title: 'Kepala Madrasah',
    name: (coreForm.headmaster || '').trim() || '-',
    nip: (coreForm.headmasterNip || '').trim(),
  };
}

function normalizeLoadedProfile(
  parsed: Partial<SchoolProfileData>,
  defaults: SchoolProfileData
): SchoolProfileData {
  // Keep user-saved orgNodes completely intact (even if empty []); NEVER inject dummy examples
  let orgNodes = Array.isArray(parsed.orgNodes) ? parsed.orgNodes : [];

  let committeeChairName =
    typeof parsed.committeeChairName === 'string'
      ? parsed.committeeChairName.trim()
      : defaults.committeeChairName;
  let foundationChairName =
    typeof parsed.foundationChairName === 'string'
      ? parsed.foundationChairName.trim()
      : defaults.foundationChairName;

  const komiteNode =
    orgNodes.find((n) => n.tier === 'pembina' && isKomiteNode(n)) ||
    orgNodes.find((n) => isKomiteNode(n));
  if (komiteNode && komiteNode.personName.trim()) {
    const nodeKomiteName = komiteNode.personName.trim();
    if (
      !LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(nodeKomiteName) &&
      LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(committeeChairName)
    ) {
      committeeChairName = nodeKomiteName;
    } else if (
      !LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(committeeChairName) &&
      LEGACY_DEFAULT_COMMITTEE_CHAIRS.has(nodeKomiteName)
    ) {
      orgNodes = orgNodes.map((n) =>
        n.id === komiteNode.id ? { ...n, personName: committeeChairName } : n
      );
    }
  }

  const pengurusNode =
    orgNodes.find((n) => n.tier === 'pembina' && isPengurusNode(n)) ||
    orgNodes.find((n) => isPengurusNode(n));
  if (pengurusNode && pengurusNode.personName.trim()) {
    const nodePengurusName = pengurusNode.personName.trim();
    if (
      !LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(nodePengurusName) &&
      LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(foundationChairName)
    ) {
      foundationChairName = nodePengurusName;
    } else if (
      !LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(foundationChairName) &&
      LEGACY_DEFAULT_FOUNDATION_CHAIRS.has(nodePengurusName)
    ) {
      orgNodes = orgNodes.map((n) =>
        n.id === pengurusNode.id ? { ...n, personName: foundationChairName } : n
      );
    }
  }

  return {
    ...defaults,
    ...parsed,
    committeeChairName,
    foundationChairName,
    visionIndicators:
      Array.isArray(parsed.visionIndicators) && parsed.visionIndicators.length > 0
        ? parsed.visionIndicators
        : defaults.visionIndicators,
    missions:
      Array.isArray(parsed.missions) && parsed.missions.length > 0
        ? parsed.missions
        : defaults.missions,
    goals: Array.isArray(parsed.goals) && parsed.goals.length > 0 ? parsed.goals : defaults.goals,
    orgNodes,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : defaults.updatedAt,
  };
}

function loadSavedProfile(
  settings: SchoolSettings,
  classCount: number
): SchoolProfileData {
  const defaults = createDefaultProfileData(settings, classCount);
  let localParsed: Partial<SchoolProfileData> | null = null;

  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const candidate = JSON.parse(raw) as Partial<SchoolProfileData>;
      if (candidate && typeof candidate === 'object') {
        localParsed = candidate;
      }
    }
  } catch {
    localParsed = null;
  }

  const cloudParsed =
    settings.schoolProfile && typeof settings.schoolProfile === 'object'
      ? settings.schoolProfile
      : null;

  if (localParsed && cloudParsed) {
    const localTime = typeof localParsed.updatedAt === 'number' ? localParsed.updatedAt : 0;
    const cloudTime = typeof cloudParsed.updatedAt === 'number' ? cloudParsed.updatedAt : 0;
    return normalizeLoadedProfile(
      cloudTime > localTime ? cloudParsed : localParsed,
      defaults
    );
  }

  if (localParsed) return normalizeLoadedProfile(localParsed, defaults);
  if (cloudParsed) return normalizeLoadedProfile(cloudParsed, defaults);
  return defaults;
}

function escapeHtml(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const SchoolProfileView: React.FC = () => {
  const { settings, updateSettings, isGuru, classes, students, teachers } = useApp();

  const [subTab, setSubTab] = useState<'identity' | 'visimisi' | 'orgchart'>('identity');

  const [profile, setProfile] = useState<SchoolProfileData>(() =>
    loadSavedProfile(settings, classes.length)
  );

  // Syncable core identity fields linked to AppContext SchoolSettings
  const [coreForm, setCoreForm] = useState({
    schoolName: settings.schoolName || 'MI Islamiyah Rowosari',
    subTitle: settings.subTitle || "LEMBAGA PENDIDIKAN MA'ARIF NU",
    npsn: settings.npsn || '60713227',
    nsm: settings.nsm || '111233250075',
    headmaster: settings.headmaster || "H. Muhammad Syafi'i, M.Pd.I",
    headmasterNip: settings.headmasterNip || '197605142005011003',
    address:
      settings.address ||
      'Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang',
    village: settings.village || 'Rowosari',
    district: settings.district || 'Limpung',
    regency: settings.regency || 'Kabupaten Batang',
  });
  const hasEditedCoreRef = useRef(false);
  const hasMountedProfileRef = useRef(false);

  // Sync coreForm and cloud schoolProfile from settings updates ONLY if cloud is newer;
  // never overwrite locally saved pengurus/orgNodes data with empty/stale data
  useEffect(() => {
    if (!hasEditedCoreRef.current) {
      setCoreForm({
        schoolName: settings.schoolName || 'MI Islamiyah Rowosari',
        subTitle: settings.subTitle || "LEMBAGA PENDIDIKAN MA'ARIF NU",
        npsn: settings.npsn || '60713227',
        nsm: settings.nsm || '111233250075',
        headmaster: settings.headmaster || "H. Muhammad Syafi'i, M.Pd.I",
        headmasterNip: settings.headmasterNip || '197605142005011003',
        address:
          settings.address ||
          'Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang',
        village: settings.village || 'Rowosari',
        district: settings.district || 'Limpung',
        regency: settings.regency || 'Kabupaten Batang',
      });
    }

    const cloudProfile = settings.schoolProfile;
    if (cloudProfile && typeof cloudProfile === 'object') {
      setProfile((prev) => {
        const cloudTime = typeof cloudProfile.updatedAt === 'number' ? cloudProfile.updatedAt : 0;
        const prevTime = typeof prev.updatedAt === 'number' ? prev.updatedAt : 0;
        let hasLocalSaved = false;
        try {
          hasLocalSaved = Boolean(localStorage.getItem(PROFILE_STORAGE_KEY));
        } catch {
          hasLocalSaved = false;
        }
        if (!hasLocalSaved || cloudTime > prevTime) {
          const merged = normalizeLoadedProfile(
            cloudProfile,
            createDefaultProfileData(settings, classes.length)
          );
          try {
            localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        }
        return prev;
      });
    }
  }, [settings, classes.length]);

  // Auto-persist profile changes (including Tab 1/2/3 edits & Pengurus nodes) so switching tabs never loses data
  useEffect(() => {
    if (!hasMountedProfileRef.current) {
      hasMountedProfileRef.current = true;
      return;
    }
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }, [profile]);

  // Org Chart Print & Node Modal State
  const [orgPaperSize, setOrgPaperSize] = useState<'A4' | 'F4'>('A4');
  const [showOrgNip, setShowOrgNip] = useState(true);
  const [editingNode, setEditingNode] = useState<OrgChartNode | null>(null);
  const [isNewNode, setIsNewNode] = useState(false);

  const groupedNodes = useMemo(() => {
    const byTier: Record<OrgChartTier, OrgChartNode[]> = {
      pembina: [],
      kepala: [],
      staf: [],
      waka: [],
      guru: [],
      siswa: [],
    };
    profile.orgNodes.forEach((n) => {
      if (byTier[n.tier]) byTier[n.tier].push(n);
    });
    return byTier;
  }, [profile.orgNodes]);

  const committeeSigner = useMemo(() => resolveCommitteeSigner(profile), [profile]);
  const headmasterSigner = useMemo(
    () => resolveHeadmasterSigner(profile, coreForm),
    [profile, coreForm]
  );

  const persistProfile = (
    nextProfile: SchoolProfileData,
    options?: { syncCloud?: boolean; nextSettingsBase?: SchoolSettings }
  ) => {
    const stamped: SchoolProfileData = { ...nextProfile, updatedAt: Date.now() };
    setProfile(stamped);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(stamped));
    } catch {
      // ignore storage quota errors
    }
    if (options?.syncCloud !== false && !isGuru) {
      const base = options?.nextSettingsBase || settings;
      updateSettings({
        ...base,
        schoolProfile: stamped,
      });
    }
  };

  const handleSaveAll = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isGuru) return;

    const updatedSettings: SchoolSettings = {
      ...settings,
      schoolName: coreForm.schoolName.trim() || settings.schoolName,
      subTitle: coreForm.subTitle.trim() || settings.subTitle,
      npsn: coreForm.npsn.trim(),
      nsm: coreForm.nsm.trim(),
      headmaster: coreForm.headmaster.trim() || settings.headmaster,
      headmasterNip: coreForm.headmasterNip.trim(),
      address: coreForm.address.trim(),
      village: coreForm.village.trim(),
      district: coreForm.district.trim(),
      regency: coreForm.regency.trim(),
    };

    // Keep Kepala Madrasah node synced ONLY if user edited coreForm headmaster fields;
    // never overwrite saved pengurus/komite/staf/waka/guru nodes
    const syncedNodes = hasEditedCoreRef.current
      ? profile.orgNodes.map((node) =>
          node.id === 'org-kepala-1'
            ? {
                ...node,
                personName: updatedSettings.headmaster,
                nip: updatedSettings.headmasterNip,
              }
            : node
        )
      : profile.orgNodes;

    const resolvedCommitteeName = resolveCommitteeSigner(profile).name;
    const resolvedFoundationName = resolveFoundationChairName(profile);

    persistProfile(
      {
        ...profile,
        committeeChairName:
          resolvedCommitteeName === '-' ? profile.committeeChairName : resolvedCommitteeName,
        foundationChairName:
          resolvedFoundationName === '-' ? profile.foundationChairName : resolvedFoundationName,
        orgNodes: syncedNodes,
      },
      { syncCloud: true, nextSettingsBase: updatedSettings }
    );
    showSuccessToast('Profil Madrasah & Struktur Organisasi berhasil disimpan.');
  };

  const handleResetDefault = async () => {
    if (isGuru) return;
    const confirmed = await showConfirmDialog(
      'Reset Profil Madrasah?',
      'Data Visi, Misi, dan Data Lahan/Bangunan akan dikembalikan ke standar (tanpa menambahkan contoh pengurus). Lanjutkan?'
    );
    if (!confirmed) return;

    const fresh = createDefaultProfileData(settings, classes.length);
    persistProfile(fresh, { syncCloud: true });
    showSuccessToast('Profil Madrasah dikembalikan ke data standar.');
  };

  const handleSyncTeachersToOrg = () => {
    if (isGuru) return;
    const existingGuruNodes = profile.orgNodes.filter((n) => n.tier === 'guru');
    const existingIds = new Set(existingGuruNodes.map((n) => n.id));
    const existingNames = new Set(
      existingGuruNodes.map((n) => n.personName.trim().toLowerCase()).filter(Boolean)
    );

    const addedGuruNodes: OrgChartNode[] = [];
    teachers.forEach((t, idx) => {
      const targetId = `org-guru-${t.id || idx}`;
      const normalizedName = t.name.trim().toLowerCase();
      if (existingIds.has(targetId) || (normalizedName && existingNames.has(normalizedName))) {
        return;
      }
      addedGuruNodes.push({
        id: targetId,
        tier: 'guru',
        roleTitle: t.assignedSubject
          ? `Guru ${t.assignedSubject}`
          : t.assignedClass
          ? `Wali ${t.assignedClass}`
          : 'Guru Madrasah',
        personName: t.name,
        nip: t.nip && t.nip !== '-' ? t.nip : '',
        unitDetail: t.assignedClass || '',
      });
    });

    // Preserve all existing saved pengurus/komite/staf/waka/kepala/guru nodes intact
    const finalNodes = [
      ...profile.orgNodes
        .filter((n) => n.tier !== 'guru')
        .map((n) => {
          if (n.tier === 'kepala' && !n.personName.trim()) {
            return {
              ...n,
              personName: coreForm.headmaster || n.personName,
              nip: coreForm.headmasterNip || n.nip,
            };
          }
          if (n.tier === 'siswa') {
            return {
              ...n,
              personName: `Seluruh Siswa (${students.length} Peserta Didik Aktif)`,
              unitDetail: `${classes.length} Rombongan Belajar`,
            };
          }
          return n;
        }),
      ...existingGuruNodes,
      ...addedGuruNodes,
    ];

    persistProfile({ ...profile, orgNodes: finalNodes });
    showSuccessToast(
      addedGuruNodes.length > 0
        ? `Menambahkan ${addedGuruNodes.length} guru baru ke Bagan Struktur (data pengurus tersimpan tetap dipertahankan).`
        : 'Data guru sudah lengkap. Data pengurus dan jabatan yang tersimpan tetap dipertahankan.'
    );
  };

  // List editors (Missions, Vision Indicators, Goals)
  const updateListField = (
    field: 'missions' | 'visionIndicators' | 'goals',
    idx: number,
    value: string
  ) => {
    const arr = [...profile[field]];
    arr[idx] = value;
    setProfile((prev) => ({ ...prev, [field]: arr }));
  };

  const addListItem = (field: 'missions' | 'visionIndicators' | 'goals') => {
    setProfile((prev) => ({
      ...prev,
      [field]: [...prev[field], ''],
    }));
  };

  const removeListItem = (field: 'missions' | 'visionIndicators' | 'goals', idx: number) => {
    setProfile((prev) => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== idx),
    }));
  };

  const moveListItem = (
    field: 'missions' | 'visionIndicators' | 'goals',
    idx: number,
    dir: -1 | 1
  ) => {
    const target = idx + dir;
    if (target < 0 || target >= profile[field].length) return;
    const arr = [...profile[field]];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    setProfile((prev) => ({ ...prev, [field]: arr }));
  };

  // Org Node Modal Handlers
  const openAddNode = (defaultTier: OrgChartTier = 'waka') => {
    if (isGuru) return;
    setIsNewNode(true);
    setEditingNode({
      id: `org-custom-${Date.now()}`,
      tier: defaultTier,
      roleTitle: '',
      personName: '',
      nip: '',
      unitDetail: '',
    });
  };

  const openEditNode = (node: OrgChartNode) => {
    if (isGuru) return;
    setIsNewNode(false);
    setEditingNode({ ...node });
  };

  const saveNodeModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode || !editingNode.roleTitle.trim() || !editingNode.personName.trim()) return;
    const trimmedNode: OrgChartNode = {
      ...editingNode,
      roleTitle: editingNode.roleTitle.trim(),
      personName: editingNode.personName.trim(),
      nip: (editingNode.nip || '').trim(),
      unitDetail: (editingNode.unitDetail || '').trim(),
    };
    const nextNodes = isNewNode
      ? [...profile.orgNodes, trimmedNode]
      : profile.orgNodes.map((n) => (n.id === trimmedNode.id ? trimmedNode : n));

    let nextCommitteeChairName = profile.committeeChairName;
    let nextFoundationChairName = profile.foundationChairName;

    if (isKomiteNode(trimmedNode)) {
      nextCommitteeChairName = trimmedNode.personName;
    } else if (isPengurusNode(trimmedNode)) {
      nextFoundationChairName = trimmedNode.personName;
    }

    let nextSettingsBase = settings;
    if (trimmedNode.id === 'org-kepala-1' || trimmedNode.tier === 'kepala') {
      hasEditedCoreRef.current = true;
      setCoreForm((prev) => ({
        ...prev,
        headmaster: trimmedNode.personName,
        headmasterNip: trimmedNode.nip || prev.headmasterNip,
      }));
      nextSettingsBase = {
        ...settings,
        headmaster: trimmedNode.personName,
        headmasterNip: trimmedNode.nip || settings.headmasterNip,
      };
    }

    persistProfile(
      {
        ...profile,
        committeeChairName: nextCommitteeChairName,
        foundationChairName: nextFoundationChairName,
        orgNodes: nextNodes,
      },
      { syncCloud: true, nextSettingsBase }
    );
    setEditingNode(null);
    showSuccessToast(isNewNode ? 'Jabatan ditambahkan ke struktur.' : 'Jabatan diperbarui.');
  };

  const deleteNode = (nodeId: string) => {
    if (isGuru) return;
    const nextNodes = profile.orgNodes.filter((n) => n.id !== nodeId);
    persistProfile({ ...profile, orgNodes: nextNodes });
    if (editingNode?.id === nodeId) setEditingNode(null);
    showSuccessToast('Jabatan dihapus dari bagan struktur.');
  };

  // =========================================================================
  // PRINT 1: BAGAN STRUKTUR ORGANISASI (LANDSCAPE A4 / F4 1 HALAMAN PRESISI)
  // =========================================================================
  const handlePrintOrgChart = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const todayFormatted = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    const pageSizeCss = orgPaperSize === 'F4' ? '330mm 215mm' : 'A4 landscape';

    const renderPrintBox = (node: OrgChartNode, variant: string) => `
      <div class="org-box org-${variant}">
        <div class="org-role">${escapeHtml(node.roleTitle)}</div>
        <div class="org-name">${escapeHtml(node.personName)}</div>
        ${
          showOrgNip && node.nip
            ? `<div class="org-nip">NIP. ${escapeHtml(node.nip)}</div>`
            : node.unitDetail
            ? `<div class="org-unit">${escapeHtml(node.unitDetail)}</div>`
            : ''
        }
      </div>
    `;

    const pembinaBoxes = groupedNodes.pembina
      .map((n) => renderPrintBox(n, 'pembina'))
      .join('');
    const kepalaBox = groupedNodes.kepala
      .map((n) => renderPrintBox(n, 'kepala'))
      .join('');
    const stafBoxes = groupedNodes.staf
      .map((n) => renderPrintBox(n, 'staf'))
      .join('');
    const wakaBoxes = groupedNodes.waka
      .map((n) => renderPrintBox(n, 'waka'))
      .join('');
    const guruBoxes = groupedNodes.guru
      .map((n) => renderPrintBox(n, 'guru'))
      .join('');
    const siswaBoxes = groupedNodes.siswa
      .map((n) => renderPrintBox(n, 'siswa'))
      .join('');

    const html = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <base href="${origin}/" />
          <meta charset="UTF-8" />
          <title>Bagan Struktur Organisasi - ${escapeHtml(coreForm.schoolName)}</title>
          <style>
            @page {
              size: ${pageSizeCss};
              margin: 9mm 11mm;
            }
            *, *::before, *::after {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              margin: 0;
              padding: 0;
              font-family: Arial, Helvetica, sans-serif;
              color: #0f172a;
              background: #ffffff;
            }
            .sheet {
              width: 100%;
            }
            .chart-header {
              text-align: center;
              margin: 4px 0 8px 0;
            }
            .chart-header h2 {
              margin: 0;
              font-size: 14px;
              font-weight: 800;
              letter-spacing: 0.5px;
              text-transform: uppercase;
            }
            .chart-header p {
              margin: 2px 0 0 0;
              font-size: 10px;
              font-weight: 700;
              color: #334155;
            }
            .org-canvas {
              display: flex;
              flex-direction: column;
              align-items: center;
              width: 100%;
            }
            .tier-row {
              display: flex;
              justify-content: center;
              align-items: stretch;
              gap: 10px;
              width: 100%;
              position: relative;
            }
            .org-box {
              border: 1.4px solid #1e293b;
              border-radius: 6px;
              padding: 5px 8px;
              text-align: center;
              background: #ffffff;
              min-width: 138px;
              max-width: 215px;
            }
            .org-pembina {
              background: #f8fafc;
              border-style: dashed;
              border-color: #475569;
              min-width: 185px;
            }
            .org-kepala {
              background: #065f46;
              color: #ffffff;
              border-color: #064e3b;
              min-width: 240px;
              max-width: 280px;
              padding: 7px 12px;
            }
            .org-kepala .org-role { color: #a7f3d0; }
            .org-kepala .org-name { color: #ffffff; font-size: 11px; }
            .org-kepala .org-nip, .org-kepala .org-unit { color: #ecfdf5; }

            .org-staf {
              background: #fffbeb;
              border-color: #b45309;
              min-width: 175px;
            }
            .org-staf .org-role { color: #92400e; }

            .org-waka {
              background: #ecfdf5;
              border-color: #047857;
              flex: 1;
              max-width: 220px;
            }
            .org-waka .org-role { color: #065f46; }

            .org-guru-grid {
              display: grid;
              grid-template-columns: repeat(5, minmax(0, 1fr));
              gap: 6px;
              width: 100%;
              padding: 6px;
              border: 1.2px solid #94a3b8;
              border-radius: 6px;
              background: #f8fafc;
            }
            .org-guru {
              min-width: 0;
              max-width: none;
              padding: 4px 6px;
              border-color: #64748b;
            }
            .org-siswa {
              background: #eff6ff;
              border-color: #1d4ed8;
              min-width: 280px;
              max-width: 420px;
            }
            .org-siswa .org-role { color: #1e40af; }

            .org-role {
              font-size: 8px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.3px;
              margin-bottom: 2px;
              line-height: 1.2;
            }
            .org-name {
              font-size: 9.5px;
              font-weight: 800;
              line-height: 1.25;
            }
            .org-nip, .org-unit {
              font-size: 7.8px;
              font-family: monospace;
              color: #475569;
              margin-top: 1px;
              line-height: 1.2;
            }

            /* Connectors */
            .v-line {
              width: 1.5px;
              height: 11px;
              background: #1e293b;
              margin: 0 auto;
            }
            .v-dashed {
              width: 0;
              height: 12px;
              border-left: 1.5px dashed #475569;
              margin: 0 auto;
            }
            .h-branch {
              width: 78%;
              height: 1.5px;
              background: #1e293b;
              margin: 0 auto;
            }
            .staf-row-wrap {
              display: flex;
              align-items: center;
              justify-content: center;
              gap: 14px;
              width: 100%;
              position: relative;
            }
            .staf-connector {
              width: 24px;
              height: 0;
              border-top: 1.5px dashed #475569;
            }
            .spine-dot {
              width: 8px;
              height: 8px;
              border-radius: 9999px;
              background: #1e293b;
            }
            .tier-caption {
              font-size: 8px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.6px;
              color: #475569;
              margin-bottom: 3px;
              text-align: center;
            }

            .bottom-footer {
              display: flex;
              justify-content: space-between;
              align-items: flex-end;
              margin-top: 10px;
              padding: 0 18px;
              page-break-inside: avoid;
            }
            .legend-box {
              font-size: 8.5px;
              color: #334155;
              border: 1px solid #cbd5e1;
              border-radius: 5px;
              padding: 5px 10px;
              background: #f8fafc;
            }
            .legend-item {
              display: flex;
              align-items: center;
              gap: 6px;
              margin: 2px 0;
            }
            .line-solid { width: 24px; height: 0; border-top: 1.8px solid #1e293b; }
            .line-dash { width: 24px; height: 0; border-top: 1.8px dashed #475569; }
            .signs-wrap {
              display: flex;
              gap: 48px;
              font-size: 9.5px;
            }
            .sign-col {
              text-align: center;
              width: 210px;
            }
            .sign-space { height: 38px; }
          </style>
        </head>
        <body>
          <div class="sheet">
            ${buildOfficialKopHtml(origin, { compact: true })}

            <div class="chart-header">
              <h2>BAGAN STRUKTUR ORGANISASI ${escapeHtml(coreForm.schoolName.toUpperCase())}</h2>
              <p>TAHUN AJARAN ${escapeHtml(profile.orgChartAcademicYear || settings.activeAcademicYear)} &bull; NOMOR SK: ${escapeHtml(profile.orgChartDecreeNo || '-')}</p>
            </div>

            <div class="org-canvas">
              ${
                groupedNodes.pembina.length > 0
                  ? `
                <div class="tier-row">${pembinaBoxes}</div>
                <div class="v-dashed"></div>
              `
                  : ''
              }

              ${
                groupedNodes.kepala.length > 0
                  ? `
                <div class="tier-row">${kepalaBox}</div>
                <div class="v-line"></div>
              `
                  : ''
              }

              ${
                groupedNodes.staf.length > 0
                  ? `
                <div class="staf-row-wrap">
                  ${stafBoxes}
                </div>
                <div class="v-line"></div>
              `
                  : ''
              }

              ${
                groupedNodes.waka.length > 0
                  ? `
                <div class="h-branch"></div>
                <div class="v-line" style="height:7px;"></div>
                <div class="tier-row">${wakaBoxes}</div>
                <div class="v-line"></div>
              `
                  : ''
              }

              ${
                groupedNodes.guru.length > 0
                  ? `
                <div class="tier-caption">DEWAN GURU &amp; WALI KELAS</div>
                <div class="org-guru-grid">${guruBoxes}</div>
                <div class="v-line"></div>
              `
                  : ''
              }

              ${
                groupedNodes.siswa.length > 0
                  ? `<div class="tier-row">${siswaBoxes}</div>`
                  : ''
              }
            </div>

            <div class="bottom-footer">
              <div class="legend-box">
                <div style="font-weight:800;margin-bottom:3px;text-transform:uppercase;">Keterangan Garis:</div>
                <div class="legend-item"><span class="line-solid"></span><span>Garis Komando / Instruksi Langsung</span></div>
                <div class="legend-item"><span class="line-dash"></span><span>Garis Koordinasi &amp; Pembinaan</span></div>
              </div>

              <div class="signs-wrap">
                <div class="sign-col">
                  <p style="margin:0;">Mengetahui,</p>
                  <p style="margin:2px 0 0 0;font-weight:700;">${escapeHtml(committeeSigner.title)}</p>
                  <div class="sign-space"></div>
                  <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(committeeSigner.name || '-')}</p>
                  ${
                    showOrgNip && committeeSigner.nip
                      ? `<p style="margin:2px 0 0 0;font-size:8.8px;color:#334155;">NIP. ${escapeHtml(committeeSigner.nip)}</p>`
                      : ''
                  }
                </div>

                <div class="sign-col">
                  <p style="margin:0;">${escapeHtml(coreForm.village || 'Rowosari')}, ${escapeHtml(todayFormatted)}</p>
                  <p style="margin:2px 0 0 0;font-weight:700;">Kepala Madrasah</p>
                  <div class="sign-space"></div>
                  <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(headmasterSigner.name)}</p>
                  <p style="margin:2px 0 0 0;font-size:8.8px;color:#334155;">NIP. ${escapeHtml(headmasterSigner.nip || '-')}</p>
                </div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;

    printHtmlDocument(html);
  };

  // =========================================================================
  // PRINT 2: PROFIL LENGKAP MADRASAH (A4 PORTRAIT)
  // =========================================================================
  const handlePrintFullProfile = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const todayFormatted = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    const maleStudents = students.filter((s) => s.gender === 'L').length;
    const femaleStudents = students.filter((s) => s.gender === 'P').length;

    const infoRows: Array<[string, string]> = [
      ['Nama Madrasah', coreForm.schoolName],
      ['NPSN / NSM', `${coreForm.npsn || '-'} / ${coreForm.nsm || '-'}`],
      ['Jenjang / Status', `${profile.educationLevel} (${profile.schoolStatus})`],
      ['Penyelenggara / Yayasan', `${profile.foundingFoundation} (${profile.skMenkumham})`],
      ['Tahun Berdiri', profile.foundingYear || '-'],
      ['No. SK Pendirian', `${profile.skPendirianNo || '-'} (${profile.skPendirianDate || '-'})`],
      ['No. SK Izin Operasional', `${profile.skOperasionalNo || '-'} (${profile.skOperasionalDate || '-'})`],
      [
        'Akreditasi',
        `${profile.accreditationStatus} (Nilai: ${profile.accreditationScore || '-'}, Tahun ${profile.accreditationYear || '-'}, SK: ${profile.accreditationSk || '-'})`,
      ],
      ['NPWP Madrasah', profile.npwp || '-'],
      ['Kepala Madrasah', `${headmasterSigner.name} (NIP. ${headmasterSigner.nip || '-'})`],
      ['Ketua Yayasan / Komite', `${resolveFoundationChairName(profile)} / ${committeeSigner.name}`],
      ['Operator Madrasah', `${profile.operatorName || '-'} (${profile.operatorPhone || '-'})`],
      ['Alamat Lengkap', `${coreForm.address} (${profile.rtRw}), Kec. ${coreForm.district}, ${coreForm.regency}, ${profile.province} ${profile.postalCode}`],
      ['Email / Telepon / Website', `${profile.email} | Telp. ${profile.phone} | ${profile.website}`],
      ['Luas Tanah / Luas Bangunan', `${profile.landArea} / ${profile.buildingArea} (Halaman: ${profile.yardArea})`],
      ['Status Kepemilikan Tanah', `${profile.landOwnershipStatus} (${profile.landCertificateNo})`],
      [
        'Sarana & Utilitas',
        `${profile.classroomsCount} Ruang Kelas, ${profile.teacherRoomsCount}, ${profile.libraryCount}, ${profile.mosqueCount}, ${profile.toiletCount} | Listrik ${profile.electricityPower}`,
      ],
      [
        'Data Rombel & Siswa Aktif',
        `${classes.length} Rombel | ${students.length} Siswa (L: ${maleStudents}, P: ${femaleStudents}) | ${teachers.length} Guru & Tenaga Kependidikan`,
      ],
    ];

    const tableRowsHtml = infoRows
      .map(
        ([label, val], idx) => `
          <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="width:210px;font-weight:700;color:#1e293b;">${escapeHtml(label)}</td>
            <td style="width:14px;text-align:center;">:</td>
            <td style="color:#0f172a;">${escapeHtml(val)}</td>
          </tr>
        `
      )
      .join('');

    const missionsHtml = profile.missions
      .filter((m) => m.trim())
      .map((m) => `<li>${escapeHtml(m)}</li>`)
      .join('');

    const goalsHtml = profile.goals
      .filter((g) => g.trim())
      .map((g) => `<li>${escapeHtml(g)}</li>`)
      .join('');

    const orgRowsHtml = profile.orgNodes
      .filter((n) => n.tier !== 'siswa')
      .map(
        (n, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td style="font-weight:700;">${escapeHtml(n.roleTitle)}</td>
            <td>${escapeHtml(n.personName)}</td>
            <td style="font-family:monospace;">${escapeHtml(n.nip || n.unitDetail || '-')}</td>
          </tr>
        `
      )
      .join('');

    const html = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <base href="${origin}/" />
          <meta charset="UTF-8" />
          <title>Profil Madrasah - ${escapeHtml(coreForm.schoolName)}</title>
          <style>
            @page { size: A4 portrait; margin: 14mm 15mm; }
            * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; }
            .doc-title { text-align: center; margin: 8px 0 12px 0; }
            .doc-title h2 { margin: 0; font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
            .doc-title p { margin: 2px 0 0 0; font-size: 10.5px; color: #475569; font-weight: 700; }
            .sec-title {
              font-size: 11.5px;
              font-weight: 800;
              text-transform: uppercase;
              background: #065f46;
              color: #ffffff;
              padding: 5px 10px;
              margin: 12px 0 6px 0;
              border-radius: 4px;
            }
            table { width: 100%; border-collapse: collapse; }
            .info-table td { border: 1px solid #cbd5e1; padding: 4.5px 8px; vertical-align: top; font-size: 10.5px; }
            .vision-box {
              border: 1.2px solid #047857;
              background: #ecfdf5;
              padding: 8px 12px;
              border-radius: 5px;
              font-weight: 700;
              font-size: 11px;
              color: #064e3b;
            }
            ol { margin: 4px 0 6px 0; padding-left: 18px; }
            li { margin-bottom: 3px; }
            .org-table th, .org-table td { border: 1px solid #94a3b8; padding: 4px 7px; font-size: 10px; }
            .org-table th { background: #e2e8f0; text-align: left; text-transform: uppercase; font-size: 9.5px; }
            .sign-block {
              display: flex;
              justify-content: flex-end;
              margin-top: 18px;
              page-break-inside: avoid;
            }
            .sign-inner { width: 230px; text-align: center; font-size: 11px; }
          </style>
        </head>
        <body>
          ${buildOfficialKopHtml(origin, { compact: false })}

          <div class="doc-title">
            <h2>PROFIL LENGKAP MADRASAH</h2>
            <p>${escapeHtml(coreForm.schoolName.toUpperCase())} &bull; TAHUN AJARAN ${escapeHtml(settings.activeAcademicYear)}</p>
          </div>

          <div class="sec-title">A. Identitas, Legalitas, Lahan &amp; Bangunan Madrasah</div>
          <table class="info-table">${tableRowsHtml}</table>

          <div class="sec-title">B. Visi, Misi &amp; Tujuan Madrasah</div>
          <p style="margin:4px 0;"><strong>Motto:</strong> <em>“${escapeHtml(profile.motto)}”</em></p>
          <p style="margin:4px 0 3px 0;font-weight:800;">Visi Madrasah:</p>
          <div class="vision-box">“${escapeHtml(profile.vision)}”</div>
          <p style="margin:8px 0 2px 0;font-weight:800;">Misi Madrasah:</p>
          <ol>${missionsHtml}</ol>
          <p style="margin:8px 0 2px 0;font-weight:800;">Tujuan Madrasah:</p>
          <ol>${goalsHtml}</ol>

          <div class="sec-title">C. Susunan Pengurus &amp; Struktur Organisasi</div>
          <table class="org-table">
            <thead>
              <tr>
                <th style="width:30px;text-align:center;">No</th>
                <th style="width:190px;">Jabatan / Tugas</th>
                <th>Nama Personil</th>
                <th style="width:140px;">NIP / Keterangan</th>
              </tr>
            </thead>
            <tbody>${orgRowsHtml}</tbody>
          </table>

          <div class="sign-block">
            <div class="sign-inner">
              <p style="margin:0;">${escapeHtml(coreForm.village || 'Rowosari')}, ${escapeHtml(todayFormatted)}</p>
              <p style="margin:2px 0 0 0;font-weight:700;">Kepala Madrasah,</p>
              <div style="height:52px;"></div>
              <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(coreForm.headmaster)}</p>
              <p style="margin:2px 0 0 0;font-size:10px;color:#334155;">NIP. ${escapeHtml(coreForm.headmasterNip || '-')}</p>
            </div>
          </div>
        </body>
      </html>
    `;

    printHtmlDocument(html);
  };

  const renderOrgNodeCard = (node: OrgChartNode, tone: 'pembina' | 'kepala' | 'staf' | 'waka' | 'guru' | 'siswa') => {
    const toneClasses: Record<typeof tone, string> = {
      pembina: 'bg-slate-50 border-dashed border-slate-400 text-slate-900',
      kepala: 'bg-emerald-800 border-emerald-900 text-white',
      staf: 'bg-amber-50 border-amber-300 text-slate-900',
      waka: 'bg-emerald-50 border-emerald-300 text-slate-900',
      guru: 'bg-white border-slate-200 text-slate-900',
      siswa: 'bg-blue-50 border-blue-300 text-slate-900',
    };

    const roleClasses: Record<typeof tone, string> = {
      pembina: 'text-slate-600',
      kepala: 'text-emerald-200',
      staf: 'text-amber-800',
      waka: 'text-emerald-800',
      guru: 'text-slate-500',
      siswa: 'text-blue-800',
    };

    return (
      <div
        key={node.id}
        onClick={() => !isGuru && openEditNode(node)}
        className={`relative group rounded-xl border p-3 text-center transition-colors ${
          !isGuru ? 'cursor-pointer hover:ring-2 hover:ring-emerald-500/40' : ''
        } ${toneClasses[tone]}`}
      >
        <div className={`text-[11px] font-bold tracking-wide leading-tight ${roleClasses[tone]}`}>
          {node.roleTitle}
        </div>
        <div className="text-xs sm:text-sm font-extrabold mt-1 leading-snug">
          {node.personName}
        </div>
        {(showOrgNip && node.nip) ? (
          <div
            className={`text-[11px] font-mono tabular-nums mt-0.5 ${
              tone === 'kepala' ? 'text-emerald-100/90' : 'text-slate-500'
            }`}
          >
            NIP. {node.nip}
          </div>
        ) : node.unitDetail ? (
          <div
            className={`text-[11px] mt-0.5 ${
              tone === 'kepala' ? 'text-emerald-100/90' : 'text-slate-500'
            }`}
          >
            {node.unitDetail}
          </div>
        ) : null}

        {!isGuru && (
          <div className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEditNode(node);
              }}
              className="p-1 rounded-md bg-white/90 text-slate-700 hover:text-emerald-700 border border-slate-200 cursor-pointer"
              title="Edit Jabatan"
            >
              <Edit2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                deleteNode(node.id);
              }}
              className="p-1 rounded-md bg-white/90 text-rose-600 hover:bg-rose-50 border border-slate-200 cursor-pointer"
              title="Hapus Jabatan"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <Landmark className="w-4 h-4 text-emerald-700" />
            <span>{coreForm.subTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">NPSN {coreForm.npsn || '-'}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.accreditationStatus}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Profil {coreForm.schoolName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Kelola identitas resmi madrasah, data lahan dan bangunan, visi misi, serta bagan struktur organisasi siap cetak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrintFullProfile}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4 text-slate-600" />
            <span>Cetak Profil Lengkap</span>
          </button>

          <button
            type="button"
            onClick={handlePrintOrgChart}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4 text-emerald-400" />
            <span>Cetak Bagan Struktur</span>
          </button>

          {!isGuru && (
            <button
              type="button"
              onClick={() => handleSaveAll()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Profil</span>
            </button>
          )}
        </div>
      </div>

      {/* Key Metrics Strip (Tabular Numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">NPSN / NSM</div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono tabular-nums mt-1">
            {coreForm.npsn || '-'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            NSM {coreForm.nsm || '-'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Tahun Berdiri</div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono tabular-nums mt-1">
            {profile.foundingYear || '-'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {profile.accreditationStatus} · Nilai {profile.accreditationScore || '-'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Luas Tanah</div>
          <div className="text-base sm:text-lg font-extrabold text-emerald-800 font-mono tabular-nums mt-1">
            {profile.landArea || '-'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">{profile.landOwnershipStatus}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Luas Bangunan</div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono tabular-nums mt-1">
            {profile.buildingArea || '-'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            {profile.classroomsCount} Ruang Kelas
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Warga Madrasah</div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono tabular-nums mt-1">
            {students.length} Siswa
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            {classes.length} Rombel · {teachers.length} Guru
          </div>
        </div>
      </div>

      {/* Sub-navigation Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('identity')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subTab === 'identity'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Data Sekolah &amp; Lahan</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('visimisi')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subTab === 'visimisi'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>Visi, Misi &amp; Tujuan</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('orgchart')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subTab === 'orgchart'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Network className="w-4 h-4" />
            <span>Struktur Organisasi</span>
          </button>
        </div>

        {!isGuru && (
          <button
            type="button"
            onClick={handleResetDefault}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Template Profil</span>
          </button>
        )}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: DATA SEKOLAH, LEGALITAS, LAHAN & BANGUNAN                    */}
      {/* =================================================================== */}
      {subTab === 'identity' && (
        <form onSubmit={handleSaveAll} className="space-y-5">
          {/* Group 1: Identitas & Legalitas */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  01. Identitas Resmi &amp; Legalitas Madrasah
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perubahan pada nama sekolah, NPSN, NSM, dan kepala madrasah otomatis tersinkron ke seluruh sistem cetak.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Nama Sekolah / Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.schoolName}
                  onChange={(e) => setCoreForm({ ...coreForm, schoolName: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tahun Berdiri</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.foundingYear}
                  onChange={(e) => setProfile({ ...profile, foundingYear: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">NPSN</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.npsn}
                  onChange={(e) => setCoreForm({ ...coreForm, npsn: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">NSM (Nomor Statistik Madrasah)</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.nsm}
                  onChange={(e) => setCoreForm({ ...coreForm, nsm: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Jenjang Pendidikan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.educationLevel}
                  onChange={(e) => setProfile({ ...profile, educationLevel: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Status Sekolah</label>
                <select
                  disabled={isGuru}
                  value={profile.schoolStatus}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      schoolStatus: e.target.value as 'Swasta' | 'Negeri',
                    })
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                >
                  <option value="Swasta">Swasta</option>
                  <option value="Negeri">Negeri</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Instansi / Naungan Yayasan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.foundingFoundation}
                  onChange={(e) => setProfile({ ...profile, foundingFoundation: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">SK Menkumham Badan Hukum</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.skMenkumham}
                  onChange={(e) => setProfile({ ...profile, skMenkumham: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">No. SK Pendirian</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.skPendirianNo}
                  onChange={(e) => setProfile({ ...profile, skPendirianNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tanggal SK Pendirian</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.skPendirianDate}
                  onChange={(e) => setProfile({ ...profile, skPendirianDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">No. SK Izin Operasional</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.skOperasionalNo}
                  onChange={(e) => setProfile({ ...profile, skOperasionalNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Status Akreditasi</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.accreditationStatus}
                  onChange={(e) => setProfile({ ...profile, accreditationStatus: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-emerald-800 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nilai &amp; Tahun Akreditasi</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="Nilai"
                    value={profile.accreditationScore}
                    onChange={(e) => setProfile({ ...profile, accreditationScore: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                  />
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="Tahun"
                    value={profile.accreditationYear}
                    onChange={(e) => setProfile({ ...profile, accreditationYear: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">No. SK Akreditasi / NPWP</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="SK Akreditasi"
                    value={profile.accreditationSk}
                    onChange={(e) => setProfile({ ...profile, accreditationSk: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                  />
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="NPWP"
                    value={profile.npwp}
                    onChange={(e) => setProfile({ ...profile, npwp: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Group 2: Pimpinan, Komite & Operator */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-extrabold text-slate-900">
                02. Pimpinan Madrasah, Komite &amp; Operator
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Kepala Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.headmaster}
                  onChange={(e) => {
                    const val = e.target.value;
                    hasEditedCoreRef.current = true;
                    setCoreForm({ ...coreForm, headmaster: val });
                    setProfile((prev) => ({
                      ...prev,
                      orgNodes: prev.orgNodes.map((n) =>
                        n.id === 'org-kepala-1' || n.tier === 'kepala'
                          ? { ...n, personName: val }
                          : n
                      ),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">NIP Kepala Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.headmasterNip}
                  onChange={(e) => {
                    const val = e.target.value;
                    hasEditedCoreRef.current = true;
                    setCoreForm({ ...coreForm, headmasterNip: val });
                    setProfile((prev) => ({
                      ...prev,
                      orgNodes: prev.orgNodes.map((n) =>
                        n.id === 'org-kepala-1' || n.tier === 'kepala'
                          ? { ...n, nip: val }
                          : n
                      ),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">TMT Menjabat Kepala</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.headmasterStartDate}
                  onChange={(e) => setProfile({ ...profile, headmasterStartDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ketua Yayasan / Pengurus</label>
                <input
                  type="text"
                  disabled={isGuru}
                  placeholder="Nama Ketua Yayasan / Pengurus"
                  value={profile.foundationChairName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProfile((prev) => ({
                      ...prev,
                      foundationChairName: val,
                      orgNodes: prev.orgNodes.map((n) =>
                        isPengurusNode(n) ? { ...n, personName: val } : n
                      ),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ketua Komite Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  placeholder="Nama Ketua Komite Madrasah"
                  value={profile.committeeChairName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProfile((prev) => ({
                      ...prev,
                      committeeChairName: val,
                      orgNodes: prev.orgNodes.map((n) =>
                        isKomiteNode(n) ? { ...n, personName: val } : n
                      ),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Operator EMIS &amp; No. HP</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="Nama Operator"
                    value={profile.operatorName}
                    onChange={(e) => setProfile({ ...profile, operatorName: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                  />
                  <input
                    type="text"
                    disabled={isGuru}
                    placeholder="No. HP"
                    value={profile.operatorPhone}
                    onChange={(e) => setProfile({ ...profile, operatorPhone: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Group 3: Data Tanah, Bangunan & Sarana */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-extrabold text-slate-900">
                03. Data Tanah, Bangunan &amp; Sarana Prasarana
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Luas Tanah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  placeholder="Contoh: 1.450 m²"
                  value={profile.landArea}
                  onChange={(e) => setProfile({ ...profile, landArea: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Luas Bangunan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  placeholder="Contoh: 920 m²"
                  value={profile.buildingArea}
                  onChange={(e) => setProfile({ ...profile, buildingArea: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Luas Halaman / Lapangan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  placeholder="Contoh: 530 m²"
                  value={profile.yardArea}
                  onChange={(e) => setProfile({ ...profile, yardArea: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Status Kepemilikan Tanah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.landOwnershipStatus}
                  onChange={(e) => setProfile({ ...profile, landOwnershipStatus: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">No. Sertifikat / Akta Wakaf</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.landCertificateNo}
                  onChange={(e) => setProfile({ ...profile, landCertificateNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Jumlah Ruang Kelas</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.classroomsCount}
                  onChange={(e) => setProfile({ ...profile, classroomsCount: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ruang Kepala &amp; Guru</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.teacherRoomsCount}
                  onChange={(e) => setProfile({ ...profile, teacherRoomsCount: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Perpustakaan &amp; Mushola</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isGuru}
                    value={profile.libraryCount}
                    onChange={(e) => setProfile({ ...profile, libraryCount: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                  />
                  <input
                    type="text"
                    disabled={isGuru}
                    value={profile.mosqueCount}
                    onChange={(e) => setProfile({ ...profile, mosqueCount: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Sanitasi / Toilet</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.toiletCount}
                  onChange={(e) => setProfile({ ...profile, toiletCount: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Daya Listrik</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.electricityPower}
                  onChange={(e) => setProfile({ ...profile, electricityPower: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Akses Internet</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.internetProvider}
                  onChange={(e) => setProfile({ ...profile, internetProvider: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>
            </div>
          </section>

          {/* Group 4: Alamat & Kontak */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-extrabold text-slate-900">
                04. Alamat Lengkap &amp; Kontak Resmi
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Alamat Jalan / Dukuh</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.address}
                  onChange={(e) => setCoreForm({ ...coreForm, address: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">RT / RW</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.rtRw}
                  onChange={(e) => setProfile({ ...profile, rtRw: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Desa / Kelurahan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.village}
                  onChange={(e) => setCoreForm({ ...coreForm, village: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Kecamatan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.district}
                  onChange={(e) => setCoreForm({ ...coreForm, district: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Kabupaten / Kota</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={coreForm.regency}
                  onChange={(e) => setCoreForm({ ...coreForm, regency: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Provinsi &amp; Kode Pos</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isGuru}
                    value={profile.province}
                    onChange={(e) => setProfile({ ...profile, province: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                  />
                  <input
                    type="text"
                    disabled={isGuru}
                    value={profile.postalCode}
                    onChange={(e) => setProfile({ ...profile, postalCode: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-75"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Telepon / WhatsApp</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Koordinat Lintang, Bujur</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.coordinates}
                  onChange={(e) => setProfile({ ...profile, coordinates: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-75"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Email Resmi Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Website Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.website}
                  onChange={(e) => setProfile({ ...profile, website: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 disabled:opacity-75"
                />
              </div>
            </div>

            {!isGuru && (
              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Simpan Data Madrasah</span>
                </button>
              </div>
            )}
          </section>
        </form>
      )}

      {/* =================================================================== */}
      {/* TAB 2: VISI, MISI, TUJUAN & SEJARAH SINGKAT                         */}
      {/* =================================================================== */}
      {subTab === 'visimisi' && (
        <div className="space-y-5">
          {/* Motto & Visi */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900">
                01. Motto &amp; Visi Madrasah
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rumusan visi dan indikator ketercapaian yang menjadi arah pendidikan {coreForm.schoolName}.
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Motto / Slogan Madrasah</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.motto}
                  onChange={(e) => setProfile({ ...profile, motto: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-emerald-900 italic focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Visi Madrasah</label>
                <textarea
                  rows={3}
                  disabled={isGuru}
                  value={profile.vision}
                  onChange={(e) => setProfile({ ...profile, vision: e.target.value })}
                  className="w-full px-4 py-3 bg-emerald-50/40 border border-emerald-200 rounded-xl text-sm font-bold text-slate-900 leading-relaxed focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                />
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Indikator Ketercapaian Visi</label>
                  {!isGuru && (
                    <button
                      type="button"
                      onClick={() => addListItem('visionIndicators')}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Indikator</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {profile.visionIndicators.map((ind, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <span className="w-7 h-9 rounded-lg bg-slate-100 text-slate-700 font-mono tabular-nums font-bold flex items-center justify-center shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        disabled={isGuru}
                        value={ind}
                        onChange={(e) => updateListField('visionIndicators', idx, e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                      />
                      {!isGuru && (
                        <button
                          type="button"
                          onClick={() => removeListItem('visionIndicators', idx)}
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Misi & Tujuan Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Misi */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">02. Misi Madrasah</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Langkah strategis untuk mewujudkan visi madrasah.
                  </p>
                </div>
                {!isGuru && (
                  <button
                    type="button"
                    onClick={() => addListItem('missions')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Misi</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5 text-xs">
                {profile.missions.map((mission, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="w-7 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono tabular-nums font-bold flex items-center justify-center shrink-0">
                      {idx + 1}.
                    </span>
                    <textarea
                      rows={2}
                      disabled={isGuru}
                      value={mission}
                      onChange={(e) => updateListField('missions', idx, e.target.value)}
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                    />
                    {!isGuru && (
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveListItem('missions', idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                          title="Naikkan urutan"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveListItem('missions', idx, 1)}
                          disabled={idx === profile.missions.length - 1}
                          className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                          title="Turunkan urutan"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeListItem('missions', idx)}
                          className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Hapus misi"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Tujuan & Sejarah */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">03. Tujuan &amp; Sejarah Singkat</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Target capaian peserta didik dan latar belakang pendirian.
                  </p>
                </div>
                {!isGuru && (
                  <button
                    type="button"
                    onClick={() => addListItem('goals')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Tujuan</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5 text-xs">
                {profile.goals.map((goal, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="w-7 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono tabular-nums font-bold flex items-center justify-center shrink-0">
                      {idx + 1}.
                    </span>
                    <textarea
                      rows={2}
                      disabled={isGuru}
                      value={goal}
                      onChange={(e) => updateListField('goals', idx, e.target.value)}
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                    />
                    {!isGuru && (
                      <button
                        type="button"
                        onClick={() => removeListItem('goals', idx)}
                        className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        title="Hapus tujuan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}

                <div className="pt-3 border-t border-slate-200">
                  <label className="block font-bold text-slate-700 mb-1">
                    Sejarah Singkat Berdirinya Madrasah
                  </label>
                  <textarea
                    rows={4}
                    disabled={isGuru}
                    value={profile.shortHistory}
                    onChange={(e) => setProfile({ ...profile, shortHistory: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 leading-relaxed focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-80"
                  />
                </div>
              </div>
            </section>
          </div>

          {!isGuru && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleSaveAll()}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Visi, Misi &amp; Tujuan</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: BAGAN STRUKTUR ORGANISASI & CETAK BAGAN                      */}
      {/* =================================================================== */}
      {subTab === 'orgchart' && (
        <div className="space-y-5">
          {/* Toolbar Bagan Struktur */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">No. SK Struktur Organisasi</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.orgChartDecreeNo}
                  onChange={(e) => setProfile({ ...profile, orgChartDecreeNo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900 disabled:opacity-80"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Tahun Ajaran Bagan</label>
                <input
                  type="text"
                  disabled={isGuru}
                  value={profile.orgChartAcademicYear}
                  onChange={(e) =>
                    setProfile({ ...profile, orgChartAcademicYear: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 disabled:opacity-80"
                />
              </div>

              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="block font-bold text-slate-600 mb-1">Kertas Cetak</label>
                  <select
                    value={orgPaperSize}
                    onChange={(e) => setOrgPaperSize(e.target.value as 'A4' | 'F4')}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                  >
                    <option value="A4">A4 Landscape</option>
                    <option value="F4">F4 Landscape</option>
                  </select>
                </div>

                <label className="flex items-center gap-1.5 pb-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showOrgNip}
                    onChange={(e) => setShowOrgNip(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                  />
                  <span className="font-bold text-slate-700 whitespace-nowrap">Tampil NIP</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isGuru && (
                <>
                  <button
                    type="button"
                    onClick={handleSyncTeachersToOrg}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    title="Ambil data Kepala Madrasah, Dewan Guru, dan jumlah siswa terbaru"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sinkron Data Guru</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openAddNode('waka')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Jabatan</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handlePrintOrgChart}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Bagan Struktur</span>
              </button>
            </div>
          </div>

          {/* Interactive Hierarchical Bagan View */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 overflow-x-auto">
            <div className="min-w-[780px] flex flex-col items-center">
              <div className="text-center mb-6">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 uppercase tracking-tight">
                  Bagan Struktur Organisasi {coreForm.schoolName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Tahun Ajaran {profile.orgChartAcademicYear || settings.activeAcademicYear} · SK:{' '}
                  {profile.orgChartDecreeNo || '-'}
                </p>
              </div>

              {profile.orgNodes.length === 0 && (
                <div className="w-full max-w-xl rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3 my-4">
                  <p className="text-xs sm:text-sm font-bold text-slate-700">
                    Belum ada data pengurus atau jabatan pada Bagan Struktur Organisasi.
                  </p>
                  <p className="text-xs text-slate-500">
                    Silakan tambahkan pengurus, komite, kepala, staf, atau guru secara langsung tanpa data contoh bawaan.
                  </p>
                  {!isGuru && (
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openAddNode('pembina')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Pengurus / Komite</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Tier 1: Pembina & Komite */}
              {groupedNodes.pembina.length > 0 && (
                <>
                  <div className="flex flex-wrap justify-center gap-4 w-full max-w-3xl">
                    {groupedNodes.pembina.map((n) => renderOrgNodeCard(n, 'pembina'))}
                  </div>
                  <div className="h-6 border-l-2 border-dashed border-slate-400" />
                </>
              )}

              {/* Tier 2: Kepala Madrasah */}
              {groupedNodes.kepala.length > 0 && (
                <>
                  <div className="flex justify-center gap-4 w-full max-w-md">
                    {groupedNodes.kepala.map((n) => renderOrgNodeCard(n, 'kepala'))}
                  </div>
                  <div className="w-0.5 h-6 bg-slate-700" />
                </>
              )}

              {/* Tier 3: Staf TU & Bendahara */}
              {groupedNodes.staf.length > 0 && (
                <>
                  <div className="relative flex flex-wrap justify-center gap-4 w-full max-w-3xl">
                    {groupedNodes.staf.map((n) => renderOrgNodeCard(n, 'staf'))}
                  </div>
                  <div className="w-0.5 h-6 bg-slate-700" />
                </>
              )}

              {/* Tier 4: Waka / Koordinator Bidang */}
              {groupedNodes.waka.length > 0 && (
                <>
                  <div className="w-4/5 h-0.5 bg-slate-700" />
                  <div className="w-0.5 h-4 bg-slate-700" />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-5xl">
                    {groupedNodes.waka.map((n) => renderOrgNodeCard(n, 'waka'))}
                  </div>
                  <div className="w-0.5 h-6 bg-slate-700" />
                </>
              )}

              {/* Tier 5: Dewan Guru & Wali Kelas */}
              {groupedNodes.guru.length > 0 && (
                <>
                  <div className="w-full max-w-6xl rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <span className="text-xs font-extrabold text-slate-700">
                        Dewan Guru, Wali Kelas &amp; Guru Mata Pelajaran ({groupedNodes.guru.length} Personil)
                      </span>
                      {!isGuru && (
                        <button
                          type="button"
                          onClick={() => openAddNode('guru')}
                          className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Guru</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                      {groupedNodes.guru.map((n) => renderOrgNodeCard(n, 'guru'))}
                    </div>
                  </div>
                  <div className="w-0.5 h-6 bg-slate-700" />
                </>
              )}

              {/* Tier 6: Peserta Didik */}
              {groupedNodes.siswa.length > 0 && (
                <div className="w-full max-w-md">
                  {groupedNodes.siswa.map((n) => renderOrgNodeCard(n, 'siswa'))}
                </div>
              )}

              {/* Preview Tanda Tangan Bawah Bagan (Sesuai Hasil Cetak) */}
              <div className="mt-8 pt-6 border-t border-dashed border-slate-300 w-full flex flex-wrap items-start justify-between gap-8 px-4 sm:px-10">
                <div className="text-center min-w-[210px]">
                  <p className="text-xs text-slate-600">Mengetahui,</p>
                  <p className="text-xs font-bold text-slate-900 mt-0.5">
                    {committeeSigner.title}
                  </p>
                  <div className="h-12" />
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 underline underline-offset-2">
                    {committeeSigner.name || '-'}
                  </p>
                  {showOrgNip && committeeSigner.nip && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                      NIP. {committeeSigner.nip}
                    </p>
                  )}
                </div>

                <div className="text-center min-w-[210px]">
                  <p className="text-xs text-slate-600">
                    {coreForm.village || 'Rowosari'},{' '}
                    {new Intl.DateTimeFormat('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    }).format(new Date())}
                  </p>
                  <p className="text-xs font-bold text-slate-900 mt-0.5">Kepala Madrasah</p>
                  <div className="h-12" />
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 underline underline-offset-2">
                    {headmasterSigner.name}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    NIP. {headmasterSigner.nip || '-'}
                  </p>
                </div>
              </div>

              {/* Legend */}
              <div className="mt-6 pt-4 border-t border-slate-200 w-full flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-5">
                  <div className="flex items-center gap-2">
                    <span className="w-7 border-t-2 border-slate-700 inline-block" />
                    <span>Garis Komando Langsung</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-7 border-t-2 border-dashed border-slate-500 inline-block" />
                    <span>Garis Pembinaan / Koordinasi</span>
                  </div>
                </div>
                {!isGuru && (
                  <span>Klik kotak jabatan manapun di bagan untuk mengedit atau menghapus.</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: EDIT / TAMBAH NODE STRUKTUR ORGANISASI                       */}
      {/* =================================================================== */}
      {editingNode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingNode(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="bg-slate-900 p-4 text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                {isNewNode ? 'Tambah Jabatan di Bagan Struktur' : 'Edit Jabatan Struktur Organisasi'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingNode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveNodeModal} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Posisi Tingkatan Bagan</label>
                <select
                  value={editingNode.tier}
                  onChange={(e) =>
                    setEditingNode({ ...editingNode, tier: e.target.value as OrgChartTier })
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  {(Object.keys(TIER_LABELS) as OrgChartTier[]).map((t) => (
                    <option key={t} value={t}>
                      {TIER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Jabatan *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Waka Kurikulum / Wali Kelas 1A"
                  value={editingNode.roleTitle}
                  onChange={(e) => setEditingNode({ ...editingNode, roleTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Personil / Pemegang Jabatan *</label>
                <input
                  type="text"
                  required
                  placeholder="Nama lengkap beserta gelar"
                  value={editingNode.personName}
                  onChange={(e) => setEditingNode({ ...editingNode, personName: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">NIP / NUPTK (Opsional)</label>
                  <input
                    type="text"
                    placeholder="-"
                    value={editingNode.nip || ''}
                    onChange={(e) => setEditingNode({ ...editingNode, nip: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unit / Bidang (Opsional)</label>
                  <input
                    type="text"
                    placeholder="Contoh: Kelas 4A"
                    value={editingNode.unitDetail || ''}
                    onChange={(e) => setEditingNode({ ...editingNode, unitDetail: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                {!isNewNode && (
                  <button
                    type="button"
                    onClick={() => deleteNode(editingNode.id)}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingNode(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                  >
                    Simpan Jabatan
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
