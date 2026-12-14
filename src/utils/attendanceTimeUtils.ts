import { SchoolSettings } from '../types';

export function parseTimeToSeconds(timeStr?: string, fallbackSeconds = 7 * 3600): number {
  if (!timeStr) return fallbackSeconds;
  const parts = timeStr.trim().split(':').map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return fallbackSeconds;
  }
  const h = Math.max(0, Math.min(23, parts[0]));
  const m = Math.max(0, Math.min(59, parts[1]));
  const s = parts.length >= 3 && !Number.isNaN(parts[2]) ? Math.max(0, Math.min(59, parts[2])) : 0;
  return h * 3600 + m * 60 + s;
}

export function formatSecondsToTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.min(23 * 3600 + 59 * 60 + 59, Math.round(totalSeconds)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getScheduledTimeOutBase(
  dateStr: string,
  settings: Pick<SchoolSettings, 'timeOutStandard' | 'timeOutFriday'>
): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00`)
    : new Date();
  const isFriday = parsed.getDay() === 5;
  return isFriday
    ? settings.timeOutFriday || '11:30'
    : settings.timeOutStandard || '13:30';
}

function pickUniqueRandomSecond(minSec: number, maxSec: number, used: Set<number>): number {
  const lo = Math.min(minSec, maxSec);
  const hi = Math.max(minSec, maxSec);
  const span = Math.max(1, hi - lo + 1);

  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = lo + Math.floor(Math.random() * span);
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }

  for (let offset = 0; offset < span + 60; offset++) {
    const candidate = lo + ((offset * 17) % (span + 60));
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }

  const fallback = lo + Math.floor(Math.random() * span);
  used.add(fallback);
  return fallback;
}

export function randomManualAttendanceTimeIn(status?: string): string {
  const range: [number, number] =
    status === 'TERLAMBAT'
      ? [7 * 60 + 16, 7 * 60 + 30]
      : status === 'HADIR'
        ? [6 * 60 + 30, 7 * 60 + 14]
        : [6 * 60 + 30, 7 * 60 + 30];
  const minute = range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
  return formatSecondsToTime(minute * 60 + Math.floor(Math.random() * 60));
}

export function randomManualAttendanceTimeOut(): string {
  const minute = 12 * 60 + 45 + Math.floor(Math.random() * 46);
  return formatSecondsToTime(minute * 60 + Math.floor(Math.random() * 60));
}

export function generateDistinctRandomAttendanceTimes(
  count: number,
  opts: {
    date: string;
    status: 'HADIR' | 'TERLAMBAT';
    settings: Pick<
      SchoolSettings,
      'timeInStart' | 'timeInStandard' | 'timeInLate' | 'timeOutStandard' | 'timeOutFriday'
    >;
    customTimeInAnchor?: string;
    customTimeOutAnchor?: string;
  }
): Array<{ timeIn: string; timeOut: string }> {
  if (count <= 0) return [];

  const { date, status, settings, customTimeInAnchor, customTimeOutAnchor } = opts;

  const startSec = parseTimeToSeconds(settings.timeInStart || '06:30', 6 * 3600 + 30 * 60);
  const stdSec = parseTimeToSeconds(settings.timeInStandard || '07:00', 7 * 3600);
  const lateSec = parseTimeToSeconds(settings.timeInLate || '07:15', 7 * 3600 + 15 * 60);
  const defaultStdStr = `${settings.timeInStandard || '07:00'}:00`;

  let inMinSec: number;
  let inMaxSec: number;

  if (status === 'TERLAMBAT') {
    const hasCustomLate =
      Boolean(customTimeInAnchor?.trim()) &&
      customTimeInAnchor!.trim() !== `${settings.timeInLate || '07:15'}:00` &&
      customTimeInAnchor!.trim() !== defaultStdStr;
    if (hasCustomLate) {
      const anchorSec = parseTimeToSeconds(customTimeInAnchor, lateSec + 5 * 60);
      inMinSec = Math.max(lateSec + 60, anchorSec - 8 * 60);
      inMaxSec = anchorSec + 12 * 60;
    } else {
      inMinSec = lateSec + 60;
      inMaxSec = lateSec + 25 * 60;
    }
  } else {
    const hasCustomIn =
      Boolean(customTimeInAnchor?.trim()) &&
      customTimeInAnchor!.trim() !== defaultStdStr &&
      customTimeInAnchor!.trim() !== (settings.timeInStandard || '07:00');
    if (hasCustomIn) {
      const anchorSec = parseTimeToSeconds(customTimeInAnchor, stdSec);
      inMinSec = Math.max(5 * 3600 + 30 * 60, anchorSec - 15 * 60);
      inMaxSec =
        anchorSec < lateSec
          ? Math.min(lateSec - 60, anchorSec + 8 * 60)
          : anchorSec + 10 * 60;
    } else {
      inMinSec = Math.max(startSec, stdSec - 22 * 60);
      inMaxSec = Math.min(lateSec - 60, stdSec + 5 * 60);
      if (inMaxSec <= inMinSec) {
        inMinSec = Math.max(5 * 3600 + 30 * 60, stdSec - 15 * 60);
        inMaxSec = stdSec;
      }
    }
  }

  const scheduledOut = getScheduledTimeOutBase(date, settings);
  const outBaseSec = parseTimeToSeconds(
    customTimeOutAnchor?.trim() || scheduledOut,
    13 * 3600 + 30 * 60
  );
  const outMinSec = outBaseSec;
  const outMaxSec = outBaseSec + 18 * 60;

  const usedIn = new Set<number>();
  const usedOut = new Set<number>();

  return Array.from({ length: count }, () => {
    const inSec = pickUniqueRandomSecond(inMinSec, inMaxSec, usedIn);
    const outSec = pickUniqueRandomSecond(outMinSec, outMaxSec, usedOut);
    return {
      timeIn: formatSecondsToTime(inSec),
      timeOut: formatSecondsToTime(outSec),
    };
  });
}
