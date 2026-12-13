import { SUPER_ADMIN_EMAILS } from '../config/constants';

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export function sanitizeText(value: string, maxLength = 500): string {
  return value.replace(/[<>]/g, '').trim().slice(0, maxLength);
}

export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeAssetUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/assets/') ||
    trimmed === '/np-task-logo.png' ||
    trimmed.startsWith('/np-task-logo.png?') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return !trimmed.includes('..');
  }
  return isSafeHttpUrl(trimmed);
}

export function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return isSafeHttpUrl(trimmed) ? trimmed : '';
}

export function sanitizeAssetUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return isSafeAssetUrl(trimmed) ? trimmed : '';
}

export function formatRemainingTime(expiresAtMs?: number | null, lang: 'en' | 'ne' = 'en'): string {
  if (!expiresAtMs || expiresAtMs <= 0) return '';
  const diff = expiresAtMs - Date.now();
  if (diff <= 0) return lang === 'ne' ? 'म्याद सकियो' : 'Expired';
  const totalMins = Math.floor(diff / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return lang === 'ne'
      ? `${days} दिन ${remHours} घण्टा बाँकी`
      : `${days}d ${remHours}h left`;
  }
  if (hours > 0) {
    return lang === 'ne' ? `${hours} घण्टा ${mins} मि. बाँकी` : `${hours}h ${mins}m left`;
  }
  return lang === 'ne' ? `${Math.max(1, mins)} मि. बाँकी` : `${Math.max(1, mins)}m left`;
}

export function maskDisplayName(name: string): string {
  const clean = (name || 'Member').trim();
  const parts = clean.split(/\s+/);
  if (parts.length === 1) {
    if (clean.length <= 2) return clean;
    return `${clean.slice(0, 2)}${'*'.repeat(Math.min(4, clean.length - 2))}`;
  }
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0] || '';
  return `${first} ${lastInitial}.`;
}

export function coinsToRs(coins: number, coinsPerRupee = 100): number {
  const rate = coinsPerRupee > 0 ? coinsPerRupee : 100;
  return Math.floor((coins / rate) * 100) / 100;
}

export function rsToCoins(rs: number, coinsPerRupee = 100): number {
  const rate = coinsPerRupee > 0 ? coinsPerRupee : 100;
  return Math.round(rs * rate);
}

export function formatRs(rs: number): string {
  return `Rs ${Number(rs || 0).toLocaleString('en-NP', {
    minimumFractionDigits: rs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCoins(coins: number): string {
  return Number(coins || 0).toLocaleString('en-US');
}

export function generateReferralCode(seedName?: string): string {
  const prefix = (seedName || 'NP')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 5; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}${rand}`;
}

export function getDeviceFingerprint(): string {
  try {
    const key = 'nptask_device_id';
    let existing = localStorage.getItem(key) || localStorage.getItem('bibxop_device_id');
    if (!existing) {
      const raw = `${navigator.userAgent}|${screen.width}x${screen.height}|${Intl.DateTimeFormat().resolvedOptions().timeZone}|${Math.random().toString(36).slice(2, 8)}`;
      let hash = 0;
      for (let i = 0; i < raw.length; i++) {
        hash = (hash << 5) - hash + raw.charCodeAt(i);
        hash |= 0;
      }
      existing = `dev_${Math.abs(hash).toString(36)}_${Date.now().toString(36)}`;
    }
    localStorage.setItem(key, existing);
    return existing.slice(0, 64);
  } catch {
    return 'unknown';
  }
}

export function formatTimestamp(ts: any): string {
  if (!ts) return '—';
  let date: Date;
  if (typeof ts?.toDate === 'function') {
    date = ts.toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  } else {
    return '—';
  }
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getAutoHostedBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  const rawBase = (import.meta.env?.BASE_URL || '/').trim();
  if (!rawBase || rawBase === '/' || rawBase === './' || rawBase === '.') {
    return origin;
  }
  const normalized = `/${rawBase.replace(/^\/+|\/+$/g, '')}`;
  return `${origin}${normalized}`;
}

export function buildReferralInviteLink(
  referralCode: string,
  customReferralUrl?: string,
  customReferralMode: 'append_code' | 'exact' = 'append_code'
): string {
  const cleanCode = (referralCode || '').trim().toUpperCase();
  const base = getAutoHostedBaseUrl();
  const encodedCode = encodeURIComponent(cleanCode);
  const originFallback = base ? `${base}/?ref=${encodedCode}` : `/?ref=${encodedCode}`;

  const rawCustom = (customReferralUrl || '').trim();
  if (!rawCustom || !isSafeHttpUrl(rawCustom)) {
    return originFallback;
  }

  if (/\{code\}/i.test(rawCustom)) {
    return rawCustom.replace(/\{code\}/gi, encodedCode);
  }

  if (customReferralMode === 'exact') {
    return rawCustom;
  }

  const separator = rawCustom.includes('?') ? '&' : '?';
  return `${rawCustom}${separator}ref=${encodedCode}`;
}

export function formatUserFacingError(
  err: unknown,
  fallback: string,
  lang: 'en' | 'ne' = 'en'
): string {
  let raw = '';
  if (typeof err === 'string') {
    raw = err;
  } else if (err && typeof err === 'object' && 'message' in err) {
    raw = String((err as { message?: unknown }).message || '');
  }

  raw = raw.trim();
  if (!raw) return fallback;

  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        raw = parsed.error.trim();
      }
    } catch {
      // fall through
    }
  }

  const lower = raw.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return lang === 'ne'
      ? 'अनुमति त्रुटि भयो। कृपया पेज रिफ्रेस गरी पुनः प्रयास गर्नुहोस्।'
      : 'Permission check failed. Please refresh and try again.';
  }
  if (lower.includes('quota exceeded')) {
    return lang === 'ne'
      ? 'सर्भर दैनिक सीमा पूरा भयो। कृपया केही समयपछि प्रयास गर्नुहोस्।'
      : 'Service daily quota reached. Please try again later.';
  }
  if (
    lower.includes('client is offline') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to get document because the client is offline')
  ) {
    return lang === 'ne'
      ? 'इन्टरनेट जडान कमजोर छ। नेटवर्क जाँच गरी पुनः प्रयास गर्नुहोस्।'
      : 'Network connection issue. Check your internet and try again.';
  }
  if (lower.includes('aborted') || lower.includes('failed-precondition')) {
    return lang === 'ne'
      ? 'अनुरोध दोहोरियो, कृपया पुनः प्रयास गर्नुहोस्।'
      : 'Please try claiming again in a moment.';
  }

  return raw.replace(/^FirebaseError:\s*/i, '').slice(0, 220) || fallback;
}

export function scrollPageToTop(): void {
  if (typeof window === 'undefined') return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }
  if (document.documentElement) document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
