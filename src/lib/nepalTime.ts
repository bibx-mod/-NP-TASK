// Nepal Standard Time is UTC+5:45 (+20,700,000 ms)
const NEPAL_OFFSET_MS = 20700000;
const MS_PER_DAY = 86400000;

let firestoreClockOffsetMs = 0;

export function setFirestoreServerNowMs(serverNowMs: number): void {
  if (Number.isFinite(serverNowMs) && serverNowMs > 0) {
    firestoreClockOffsetMs = Math.trunc(serverNowMs) - Date.now();
  }
}

export function getSyncedNowMs(): number {
  return Math.trunc(Date.now() + firestoreClockOffsetMs);
}

export function getNepalDayIndex(nowMs: number = getSyncedNowMs()): number {
  return Math.floor((nowMs + NEPAL_OFFSET_MS) / MS_PER_DAY);
}

export function getNepalDateFromIndex(dayIndex: number): string {
  const utcDate = new Date(dayIndex * MS_PER_DAY);
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNepalDateString(nowMs: number = getSyncedNowMs()): string {
  return getNepalDateFromIndex(getNepalDayIndex(nowMs));
}

export function msUntilNepalMidnight(nowMs: number = getSyncedNowMs()): number {
  const nepalMs = nowMs + NEPAL_OFFSET_MS;
  const nextMidnightNepalMs = (Math.floor(nepalMs / MS_PER_DAY) + 1) * MS_PER_DAY;
  return Math.max(0, nextMidnightNepalMs - nepalMs);
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}
