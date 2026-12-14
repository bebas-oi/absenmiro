import * as XLSX from 'xlsx';
import { AttendanceRecord, SchoolSettings, Student } from '../types';
import { buildOfficialKopHtml, printHtmlDocument } from './printUtils';

export function formatDateDMY(value?: string | null): string {
  if (!value) return '-';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(value);
  if (!isNaN(d.getTime())) return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return String(value);
}

export function exportAttendanceToExcel(
  records: AttendanceRecord[],
  title: string,
  settings: SchoolSettings,
  students: Student[],
  filterInfo: {
    period: string;
    classFilter: string;    homeroomTeacherName?: string;
    startDate?: string;
    endDate?: string;
    studentName?: string;
  }
) {
  // 1. Prepare data rows
  const dataRows = records.map((rec, index) => ({
    No: index + 1,
    Tanggal: formatDateDMY(rec.date),
    NIS: rec.nis,
    'Nama Siswa': rec.studentName,
    Kelas: rec.className,
    'Jam Masuk': rec.timeIn || '-',
    'Jam Pulang': rec.timeOut || '-',
    Status: rec.status,
    Metode: rec.method,
    Keterangan: rec.notes || '-',
  }));

  // 2. Summary stats calculation
  const totalHadir = records.filter((r) => r.status === 'HADIR').length;
  const totalTerlambat = records.filter((r) => r.status === 'TERLAMBAT').length;
  const totalIzin = records.filter((r) => r.status === 'IZIN').length;
  const totalSakit = records.filter((r) => r.status === 'SAKIT').length;
  const totalAlpa = records.filter((r) => r.status === 'ALPA').length;

  const headerRows = [
    ['LEMBAGA PENDIDIKAN MA’ARIF NU'],
    ['“MI ISLAMIYAH ROWOSARI”'],
    ['BADAN HUKUM PERKUMPULAN NAHDLATUL ULAMA'],
    ['SK MENKUMHAM NO. AHU-119.AH.01.08 TAHUN 2013'],
    ['Status : Terakreditasi B, NSM : 111233250075, NPSN : 60713227'],
    ['e-mail : miirowosari@yahoo.co.id / miirowosari@gmail.com'],
    ['Alamat : Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang'],
    [],
    [`LAPORAN REKAPITULASI PRESENSI SISWA (${title.toUpperCase()})`],
    [`Periode: ${filterInfo.period.toUpperCase()}` + (filterInfo.startDate ? ` (${formatDateDMY(filterInfo.startDate)} s/d ${formatDateDMY(filterInfo.endDate)})` : '')],
    [`Filter Kelas: ${filterInfo.classFilter}` + (filterInfo.studentName ? ` | Siswa: ${filterInfo.studentName}` : '')],
    [],
    ['RINGKASAN KEHADIRAN:'],
    [`Hadir (Tepat Waktu): ${totalHadir}`, `Terlambat: ${totalTerlambat}`, `Izin: ${totalIzin}`, `Sakit: ${totalSakit}`, `Alpa: ${totalAlpa}`],
    [`Total Catatan: ${records.length}`],
    [],
  ];

  // Create worksheet
  const ws = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.sheet_add_json(ws, dataRows, { origin: 'A17' });

  // Set column widths
  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // Tanggal
    { wch: 14 }, // NIS
    { wch: 32 }, // Nama Siswa
    { wch: 12 }, // Kelas
    { wch: 12 }, // Jam Masuk
    { wch: 12 }, // Jam Pulang
    { wch: 14 }, // Status
    { wch: 10 }, // Metode
    { wch: 35 }, // Keterangan
  ];

  // Create workbook
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Presensi Siswa');

  // File name
  const cleanDate = new Date().toISOString().slice(0, 10);
  const fileName = `Laporan_Absensi_MI_Islamiyah_Rowosari_${filterInfo.period}_${cleanDate}.xlsx`;
  
  XLSX.writeFile(wb, fileName);
}

export function printFormalReport(records: AttendanceRecord[], title: string, settings: SchoolSettings, filterInfo: { period: string; classFilter: string; homeroomTeacherName?: string; roster?: string[]; roster?: string[]; startDate?: string; endDate?: string; studentName?: string; nis?: string }) {
  const ttd: any = (() => { try { return JSON.parse(localStorage.getItem('mi_matrix_ttd_v1') || '{}'); } catch { return {}; } })(); const ttdImg = (k: string) => (!ttd.blanko && ttd[k + 'On'] !== false && ttd[k + 'Img']) ? '<img src="' + ttd[k + 'Img'] + '" style="position:absolute;left:50%;top:50%;height:' + (ttd[k + 'Size'] || 64) + 'px;transform:translate(calc(-50% + ' + (ttd[k + 'X'] || 0) + 'px),calc(-50% + ' + (ttd[k + 'Y'] || 0) + 'px));object-fit:contain;pointer-events:none"/>' : ''; const codeOf = (s: string) => s === 'HADIR' ? 'H' : s === 'TERLAMBAT' ? 'T' : s === 'IZIN' ? 'I' : s === 'SAKIT' ? 'S' : 'A';
  const isGuru = filterInfo.classFilter === 'GURU'; const dates = records.map(r => r.date).filter(Boolean).sort();
  const start = filterInfo.startDate || dates[0] || new Date().toISOString().slice(0, 10);
  const end = filterInfo.endDate || dates[dates.length - 1] || start;
  const byKey = new Map<string, string>();
  const studentsMap = new Map<string, { name: string; nis: string }>();
  const datesWithData = new Set<string>();
  records.forEach(r => { byKey.set((r.studentId || r.studentName) + '|' + r.date, codeOf(r.status)); studentsMap.set(r.studentId || r.studentName, { name: r.studentName, nis: r.nis || '' }); datesWithData.add(r.date); });
  (filterInfo.roster || []).forEach(n => { if (!studentsMap.has(n)) studentsMap.set(n, { name: n, nis: '' }); }); const students = Array.from(studentsMap.entries()).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const dayNames = ['Mg','Sn','Sl','Rb','Km','Jm','Sb'];
  const pad = (n: number) => String(n).padStart(2, '0');
  let sheets = '';
  const cur = new Date(start.slice(0, 7) + '-01T00:00:00');
  const last = new Date(end.slice(0, 7) + '-01T00:00:00');
  while (cur <= last) {
    const y = cur.getFullYear(), m = cur.getMonth();
    const dim = new Date(y, m + 1, 0).getDate();
    const iso = (d: number) => y + '-' + pad(m + 1) + '-' + pad(d);
    const KALDIK_LIBUR = new Set(['2026-08-17','2026-08-25','2026-12-25']); const isOff = (d: number) => { const dt = new Date(y, m, d); const s = iso(d); return dt.getDay() === 0 || KALDIK_LIBUR.has(s) || s < '2026-07-13' || (s >= '2026-12-21' && s <= '2027-01-02') || (s >= start && s <= end && !datesWithData.has(s)); };
    const offList: string[] = [];
    for (let d = 1; d <= dim; d++) { const s = iso(d); if (s >= start && s <= end && isOff(d)) offList.push(pad(d) + '/' + pad(m + 1) + '/' + y + (new Date(y, m, d).getDay() === 0 ? ' (Minggu)' : ' (libur kaldik)')); }
    let head = '<th style="width:24px">No</th><th style="width:175px;text-align:left">' + (isGuru ? 'Nama Guru' : 'Nama Siswa') + '</th>';
    for (let d = 1; d <= dim; d++) { const s = iso(d); const off = isOff(d) || s < start || s > end; head += '<th class="' + (off ? 'off' : '') + '">' + d + '<br><span>' + dayNames[new Date(y, m, d).getDay()] + '</span></th>'; }
    head += '<th>H</th><th>T</th><th>I</th><th>S</th><th>A</th><th>Jml</th>';
    let rows = '';
    students.forEach(([key, st], idx) => {
      const tot: Record<string, number> = { H: 0, T: 0, I: 0, S: 0, A: 0 };
      let cells = '';
      for (let d = 1; d <= dim; d++) { const s = iso(d); const off = isOff(d) || s < start || s > end; const c = off ? '' : (byKey.get(key + '|' + s) || ''); if (c) tot[c]++; cells += '<td class="' + (off ? 'off' : '') + ' c' + c + '">' + c + '</td>'; }
      const jml = tot.H + tot.T + tot.I + tot.S + tot.A;
      rows += '<tr><td>' + (idx + 1) + '</td><td class="name">' + st.name + '</td>' + cells + '<td><b>' + tot.H + '</b></td><td><b>' + tot.T + '</b></td><td><b>' + tot.I + '</b></td><td><b>' + tot.S + '</b></td><td><b>' + tot.A + '</b></td><td><b>' + jml + '</b></td></tr>';
    });
    sheets += '<section class="sheet"><div class="kop"><div class="kop1">MADRASAH IBTIDAIYAH ISLAMIYAH ROWOSARI</div><div class="kop2">' + (isGuru ? 'Laporan Presensi Guru Per Bulan' : 'Laporan Presensi Siswa Per Bulan') + '</div></div>'
      + '<div class="meta"><span>' + (isGuru ? 'Guru: <b>10 Guru Resmi' : 'Kelas: <b>' + filterInfo.classFilter) + '</b></span>' + (!isGuru && filterInfo.homeroomTeacherName ? '<span>Wali Kelas: <b>' + filterInfo.homeroomTeacherName + '</b></span>' : '') + '<span>Bulan: <b>' + monthNames[m] + ' ' + y + '</b></span><span>Periode: <b>' + formatDateDMY(start) + ' s/d ' + formatDateDMY(end) + '</b></span></div>'
      + '<div class="legend">Keterangan: <b>H</b>=Hadir &nbsp;<b>T</b>=Terlambat &nbsp;<b>I</b>=Izin &nbsp;<b>S</b>=Sakit &nbsp;<b>A</b>=Alfa &nbsp;|&nbsp; Kolom arsir = Minggu/libur kaldik/di luar periode</div>'
      + '<table><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table>'
      + '<div class="kaldik">Keterangan kaldik ' + monthNames[m] + ' ' + y + ': ' + (offList.length ? offList.join(', ') : 'tidak ada hari libur dalam periode ini') + '. ' + (({'2026-7':'Tanggal sebelum 13/07/2026 belum awal tahun ajaran. 13/07/2026 Awal Masuk Tahun Ajaran 2026/2027. 13/07/2026-18/07/2026 Pengenalan Lingkungan Madrasah.','2026-8':'17/08/2026 Hari Kemerdekaan Indonesia (libur). 25/08/2026 Maulid Nabi Muhammad saw. (libur).','2026-11':'23/11/2026-05/12/2026 Rentang ASAS Gasal.','2026-12':'23/11/2026-05/12/2026 Rentang ASAS Gasal. 18 atau 19/12/2026 Penyerahan Laporan Hasil Belajar Semester Gasal. 21/12/2026-02/01/2027 Libur Semester Gasal. 25/12/2026 Hari Raya Natal.'} as Record<string,string>)[y + '-' + (m + 1)] || '') + ' Sumber: Kaldik Madrasah 2026/2027 Pendis (Kepdirjen Pendis No. 4860 Tahun 2026).</div>'
      + '<div class="signs"><div class="sign"><p>Mengetahui,</p><p><b>Kepala Madrasah</b></p><div class="space">' + ttdImg('head') + ttdImg('stamp') + '</div><p class="nm">' + 'Muhamad Mansyur, S.Pd' + '</p><p>NIP. ' + '197605142005011003' + '</p></div>'
      + '<div class="sign"><p>Rowosari, ' + formatDateDMY(new Date().toISOString()) + '</p>' + (isGuru ? '' : '<p><b>Wali Kelas</b></p>') + '<div class="space">' + (isGuru ? '' : (isGuru ? '' : ttdImg('wali'))) + '</div><p class="nm">' + (isGuru ? '' : (filterInfo.homeroomTeacherName || '—')) + '</p>' + (isGuru ? '' : '<p>NIP. ........................</p>') + '</div></div></section>';
    cur.setMonth(cur.getMonth() + 1);
  }
  const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + (isGuru ? 'Laporan Presensi Guru' : 'Laporan Presensi Siswa') + ' - MI Islamiyah Rowosari</title><style>'
    + '@page{size:A4 landscape;margin:7mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#0f172a;margin:0}'
    + '.sheet{page-break-after:always;padding:2mm;width:277mm;max-width:100%;margin:0 auto;background:#fff}.sheet:last-child{page-break-after:auto}'
    + '.kop{text-align:center;border-bottom:3px double #0f172a;padding-bottom:5px;margin-bottom:6px}.kop1{font-size:16px;font-weight:800;letter-spacing:.5px}.kop2{font-size:12px;font-weight:700;text-transform:uppercase}'
    + '.meta{display:flex;gap:18px;flex-wrap:wrap;font-size:10.5px;margin-bottom:3px}.legend{font-size:9.5px;margin-bottom:5px}'
    + 'table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #475569;text-align:center;font-size:8.5px;padding:2px 0;line-height:1.15;white-space:nowrap;overflow:hidden}'
    + 'th{background:#e2e8f0}th span{font-size:6.5px;font-weight:400}td.name{text-align:left;padding-left:4px;font-size:8.5px}'
    + '.off{background:#fee2e2!important;color:#dc2626!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}th.off{color:#dc2626!important;font-weight:800}.cT{color:#b45309;font-weight:700}.cI{color:#1d4ed8;font-weight:700}.cS{color:#7c3aed;font-weight:700}.cA{color:#dc2626;font-weight:800}'
    + '.kaldik{font-size:9px;margin-top:5px}.signs{display:flex;justify-content:space-between;gap:40px;margin-top:10px;padding:0 12mm;font-size:11px;clear:both;background:#fff}.sign{width:340px;max-width:45%;text-align:center;white-space:normal;overflow:visible}.sign p{margin:1px 0;white-space:normal;overflow:visible}.space{height:56px;position:relative}.nm{font-weight:800;text-decoration:underline;white-space:normal}'
    + '</style></head><body>' + sheets + '</body></html>';
  printHtmlDocument(html);
}
function printFormalReportOld(
  records: AttendanceRecord[],
  title: string,
  settings: SchoolSettings,
  filterInfo: {
    period: string;
    classFilter: string;    homeroomTeacherName?: string;
    startDate?: string;
    endDate?: string;
    studentName?: string;
    nis?: string;
  }
) {
  const totalHadir = records.filter((r) => r.status === 'HADIR').length;
  const totalTerlambat = records.filter((r) => r.status === 'TERLAMBAT').length;
  const totalIzin = records.filter((r) => r.status === 'IZIN').length;
  const totalSakit = records.filter((r) => r.status === 'SAKIT').length;
  const totalAlpa = records.filter((r) => r.status === 'ALPA').length;
  const totalAbsen = records.length;
  const persenKehadiran = totalAbsen > 0 ? (((totalHadir + totalTerlambat) / totalAbsen) * 100).toFixed(1) : '0';

  const tableRows = records
    .map(
      (r, idx) => `
      <tr style="border-bottom: 1px solid #cbd5e1; font-size: 11px;">
        <td style="text-align: center; padding: 6px 4px;">${idx + 1}</td>
        <td style="padding: 6px 6px; text-align: center;">${formatDateDMY(r.date)}</td>
        <td style="padding: 6px 6px; font-family: monospace; text-align: center;">${r.nis}</td>
        <td style="padding: 6px 6px; font-weight: 600;">${r.studentName}</td>
        <td style="padding: 6px 6px; text-align: center;">${r.className}</td>
        <td style="padding: 6px 6px; text-align: center; font-family: monospace;">${r.timeIn || '-'}</td>
        <td style="padding: 6px 6px; text-align: center; font-family: monospace;">${r.timeOut || '-'}</td>
        <td style="padding: 6px 6px; text-align: center; font-weight: 700; color: ${
          r.status === 'HADIR' ? '#047857' : r.status === 'TERLAMBAT' ? '#b45309' : r.status === 'IZIN' ? '#1d4ed8' : r.status === 'SAKIT' ? '#7e22ce' : '#b91c1c'
        };">
          ${r.status}
        </td>
        <td style="padding: 6px 6px; text-align: center;">${r.method}</td>
        <td style="padding: 6px 6px; font-size: 10px; color: #475569;">${r.notes || '-'}</td>
      </tr>
    `
    )
    .join('');

  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <base href="${origin}/" />
      <meta charset="UTF-8">
      <title>Laporan Presensi Siswa - MI Islamiyah Rowosari</title>
      <style>
        *, *::before, *::after {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        body {
          font-family: Arial, Helvetica, sans-serif;
          margin: 20px;
          color: #0f172a;
          background: #fff;
        }
        .kop-header {
          position: relative;
          width: 100%;
          min-height: 76px;
          display: flex;
          align-items: center;
          justify-content: center;
          padding-bottom: 6px;
        }
        .logo-box {
          position: absolute;
          left: 0;
          top: 50%;
          transform: translateY(-50%);
          width: 74px;
          height: 74px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .logo-box img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
        .kop-rule {
          border-top: 3px solid #000000;
          border-bottom: 1px solid #000000;
          height: 5px;
          margin: 4px 0 16px 0;
        }
        .header-text {
          width: 100%;
          text-align: center;
          padding: 0 82px;
          font-family: 'Century Gothic', 'Trebuchet MS', Arial, Helvetica, sans-serif;
          line-height: 1.24;
          color: #000000;
        }
        .kop-line-1 {
          font-size: 13.5px;
          font-weight: 700;
          letter-spacing: 0.3px;
          text-transform: uppercase;
        }
        .kop-line-2 {
          font-size: 19px;
          font-weight: 800;
          letter-spacing: 0.4px;
          text-transform: uppercase;
          margin: 1px 0;
        }
        .kop-line-3 {
          font-size: 13.5px;
          font-weight: 700;
          text-transform: uppercase;
        }
        .kop-line-4 {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          margin-top: 1px;
        }
        .kop-line-5 {
          font-size: 10.5px;
          font-weight: 700;
          margin-top: 1px;
        }
        .kop-line-6 {
          font-size: 10.5px;
          font-weight: 700;
          color: #2563eb;
          margin-top: 1px;
        }
        .kop-line-6 a {
          color: #2563eb;
          text-decoration: underline;
        }
        .kop-line-7 {
          font-size: 10.5px;
          font-weight: 700;
          font-style: italic;
          margin-top: 1px;
        }
        .title-section {
          text-align: center;
          margin: 14px 0 16px 0;
        }
        .title-section h3 {
          margin: 0;
          font-size: 14px;
          font-weight: 800;
          text-decoration: underline;
        }
        .meta-info {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          margin-bottom: 10px;
          font-weight: 500;
        }
        .stats-grid {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 6px;
          margin-bottom: 14px;
          background: #f1f5f9;
          padding: 8px;
          border-radius: 6px;
          border: 1px solid #cbd5e1;
        }
        .stat-item {
          text-align: center;
          font-size: 10px;
        }
        .stat-item strong {
          display: block;
          font-size: 13px;
          font-weight: 800;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 24px;
        }
        th {
          background-color: #047857;
          color: white;
          font-size: 11px;
          padding: 7px 4px;
          border: 1px solid #047857;
          text-align: center;
        }
        td {
          border: 1px solid #cbd5e1;
        }
        .signatures {
          display: flex;
          justify-content: space-between;
          margin-top: 30px;
          padding: 0 40px;
          font-size: 12px;
          page-break-inside: avoid;
        }
        .sign-box {
          text-align: center;
          width: 220px;
        }
        .sign-space {
          height: 65px;
        }
        @media print {
          body { margin: 10mm; }
          button { display: none; }
        }
      </style>
    </head>
    <body>
      ${buildOfficialKopHtml(origin)}

      <div class="title-section">
        <h3>LAPORAN REKAPITULASI PRESENSI SISWA</h3>
        <p style="font-size: 11px; margin: 3px 0 0 0; color: #475569;">
          Periode: <strong>${filterInfo.period.toUpperCase()}</strong> ${
            filterInfo.startDate ? `(${formatDateDMY(filterInfo.startDate)} s/d ${formatDateDMY(filterInfo.endDate)})` : ''
          } | Kelas: <strong>${filterInfo.classFilter}</strong>${filterInfo.homeroomTeacherName ? ` | Wali Kelas: <strong>${filterInfo.homeroomTeacherName}</strong>` : ''} ${
            filterInfo.studentName ? `| Siswa: <strong>${filterInfo.studentName} (${filterInfo.nis || ''})</strong>` : ''
          }
        </p>
      </div>

      <div class="stats-grid">
        <div class="stat-item">Hadir Tepat: <strong style="color: #047857;">${totalHadir}</strong></div>
        <div class="stat-item">Terlambat: <strong style="color: #b45309;">${totalTerlambat}</strong></div>
        <div class="stat-item">Izin: <strong style="color: #1d4ed8;">${totalIzin}</strong></div>
        <div class="stat-item">Sakit: <strong style="color: #7e22ce;">${totalSakit}</strong></div>
        <div class="stat-item">Alpa: <strong style="color: #b91c1c;">${totalAlpa}</strong></div>
        <div class="stat-item">Tingkat Kehadiran: <strong style="color: #0f172a;">${persenKehadiran}%</strong></div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 25px;">No</th>
            <th style="width: 75px;">Tanggal</th>
            <th style="width: 70px;">NIS</th>
            <th>' + (isGuru ? 'Nama Guru' : 'Nama Siswa') + '</th>
            <th style="width: 60px;">Kelas</th>
            <th style="width: 65px;">Masuk</th>
            <th style="width: 65px;">Pulang</th>
            <th style="width: 80px;">Status</th>
            <th style="width: 55px;">Metode</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows || '<tr><td colspan="10" style="text-align: center; padding: 16px; color: #64748b;">Tidak ada data presensi pada periode ini.</td></tr>'}
        </tbody>
      </table>

      <div class="signatures">
        <div class="sign-box">
          <p style="margin: 0;">Mengetahui,</p>
          <p style="margin: 2px 0 0 0; font-weight: 600;">Kepala Madrasah</p>
          <div class="sign-space"></div>
          <p style="font-weight: 800; text-decoration: underline; margin: 0;">${settings.headmaster}</p>
          <p style="margin: 2px 0 0 0; font-size: 10px; color: #475569;">NIP. ${settings.headmasterNip}</p>
        </div>

        <div class="sign-box">
          <p style="margin: 0;">Rowosari, ${formatDateDMY(new Date().toISOString())}</p>
          <p style="margin: 2px 0 0 0; font-weight: 600;">Petugas Operator Presensi</p>
          <div class="sign-space"></div>
          <p style="font-weight: 800; text-decoration: underline; margin: 0;">Staff Tata Usaha</p>
          <p style="margin: 2px 0 0 0; font-size: 10px; color: #475569;">MI Islamiyah Rowosari</p>
        </div>
      </div>
    </body>
    </html>
  `;

  printHtmlDocument(htmlContent);
}
