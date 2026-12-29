import {PaymentSubmission} from '../types';
import {getCookie, setCookie} from './cookies';

const DEVICE_STORAGE_KEY = 'ksl_device_id_v2';
const DEVICE_COOKIE_KEY = 'ksl_device_id_v2';

export interface DeviceProfile {
  deviceId: string;
  deviceLabel: string;
  summary: string;
}

function hashString(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined =
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0');
  return combined.toUpperCase();
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';

  let os = 'Device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

function generateRandomTag(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function getDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      deviceId: 'KSL-DEV-SERVER',
      deviceLabel: 'Server',
      summary: 'Server context',
    };
  }

  let storedId = '';
  try {
    storedId = window.localStorage.getItem(DEVICE_STORAGE_KEY) || '';
  } catch {
    storedId = '';
  }
  if (!storedId) {
    storedId = getCookie(DEVICE_COOKIE_KEY) || '';
  }

  if (!storedId) {
    const nav = window.navigator;
    const scr = window.screen;
    const tz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        : '';
    const traitSeed = [
      nav.platform || '',
      scr.width,
      scr.height,
      window.devicePixelRatio || 1,
      tz,
      generateRandomTag(),
    ].join('|');
    const hex = hashString(traitSeed).slice(0, 8);
    storedId = `KSL-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  }

  try {
    window.localStorage.setItem(DEVICE_STORAGE_KEY, storedId);
  } catch {
    // Ignore storage errors
  }
  setCookie(DEVICE_COOKIE_KEY, storedId, 60 * 60 * 24 * 365);

  const label = detectDeviceLabel();
  const dims =
    typeof window.screen !== 'undefined'
      ? `${window.screen.width}×${window.screen.height}`
      : '';
  return {
    deviceId: storedId,
    deviceLabel: label,
    summary: dims ? `${label} (${dims})` : label,
  };
}

export type DeviceCheckResult =
  | {allowed: true; needsBind?: boolean}
  | {
      allowed: false;
      reason: 'blocked' | 'rejected' | 'pending' | 'device-mismatch';
      message: string;
    };

export function checkSubmissionAccess(
  submission: PaymentSubmission | null | undefined,
  currentDeviceId: string,
  deviceLockEnabled: boolean
): DeviceCheckResult {
  if (!submission) {
    return {
      allowed: false,
      reason: 'pending',
      message: 'No submission found for this mobile number.',
    };
  }
  if (submission.blocked) {
    return {
      allowed: false,
      reason: 'blocked',
      message:
        'Aapka number Admin dwara block kar diya gaya hai. Kripya Telegram par support se sampark karein.',
    };
  }
  if (submission.status === 'rejected') {
    return {
      allowed: false,
      reason: 'rejected',
      message:
        'Aapka payment request reject hua tha. Kripya sahi screenshot dobara upload karein.',
    };
  }
  if (submission.status !== 'approved') {
    return {
      allowed: false,
      reason: 'pending',
      message: 'Aapka payment approval pending hai. Admin approve karte hi login ho jayega.',
    };
  }

  if (submission.expiresAt) {
    const expMs = Date.parse(submission.expiresAt);
    if (Number.isFinite(expMs) && expMs < Date.now()) {
      return {
        allowed: false,
        reason: 'blocked',
        message:
          'Aapka plan expire ho gaya hai. Renew karne ke liye Admin se Telegram par sampark karein.',
      };
    }
  }

  const boundId = (submission.deviceId || '').trim();
  const isLocked = submission.deviceLocked !== false && deviceLockEnabled;

  if (isLocked && boundId && boundId !== currentDeviceId) {
    return {
      allowed: false,
      reason: 'device-mismatch',
      message: `Ye number pehle se doosre device (${submission.deviceLabel || boundId}) se locked hai. Kripya usi device se login karein ya Admin se Device Reset karwayein.`,
    };
  }

  return {
    allowed: true,
    needsBind: !boundId,
  };
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return phone;
  return `${digits.slice(0, 2)}••••${digits.slice(-4)}`;
}
