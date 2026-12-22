import {EduNovaSettings, KeyScope} from '../types';
import {deleteCookie, getCookie, setCookie} from './cookies';

const UNLOCK_STORAGE_KEY = 'ksl_key_unlocks_v1';
const UNLOCK_COOKIE_GLOBAL = 'ksl_unlock_global';
const PENDING_APP_KEY = 'ksl_pending_app_id';

interface UnlockMap {
  global?: number;
  apps?: Record<string, number>;
}

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomSegment(len: number): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CHARSET[bytes[i] % CHARSET.length];
  }
  return out;
}

export function cleanPrefix(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  return cleaned || 'KSL';
}

export function generateKeyCode(prefix = 'KSL'): string {
  const p = cleanPrefix(prefix);
  return `${p}-${randomSegment(4)}-${randomSegment(4)}`;
}

export function normalizeKeyInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function parseValidKeys(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((k) => normalizeKeyInput(k))
        .filter(Boolean)
    )
  );
}

export function isValidVipKey(
  input: string,
  settings: EduNovaSettings
): boolean {
  const candidate = normalizeKeyInput(input);
  const configuredVip = normalizeKeyInput(settings.vipKey || '');
  if (!candidate || !configuredVip) return false;
  return candidate === configuredVip;
}

export function isValidKey(input: string, settings: EduNovaSettings): boolean {
  const candidate = normalizeKeyInput(input);
  if (!candidate) return false;
  if (isValidVipKey(candidate, settings)) return true;
  const validList = parseValidKeys(settings.keyValidCodes || '');
  if (validList.includes(candidate)) return true;
  // Also allow legacy student accessCode as a fallback master key if set
  const legacy = normalizeKeyInput(settings.accessCode || '');
  if (legacy && candidate === legacy) return true;
  return false;
}

function readUnlockMap(): UnlockMap {
  let map: UnlockMap = {apps: {}};
  try {
    const raw = window.localStorage.getItem(UNLOCK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UnlockMap;
      if (parsed && typeof parsed === 'object') {
        map = {
          global: typeof parsed.global === 'number' ? parsed.global : undefined,
          apps:
            parsed.apps && typeof parsed.apps === 'object' ? parsed.apps : {},
        };
      }
    }
  } catch {
    map = {apps: {}};
  }

  // Fallback to cookie if localStorage was cleared
  if (!map.global) {
    const cookieVal = Number(getCookie(UNLOCK_COOKIE_GLOBAL) || '0');
    if (cookieVal > Date.now()) {
      map.global = cookieVal;
    }
  }
  return map;
}

function writeUnlockMap(map: UnlockMap): void {
  try {
    window.localStorage.setItem(UNLOCK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  if (map.global && map.global > Date.now()) {
    const remainingSec = Math.max(
      60,
      Math.floor((map.global - Date.now()) / 1000)
    );
    setCookie(UNLOCK_COOKIE_GLOBAL, String(map.global), remainingSec);
  } else {
    deleteCookie(UNLOCK_COOKIE_GLOBAL);
  }
}

export function getUnlockExpiry(scope: KeyScope, appId?: string): number {
  const map = readUnlockMap();
  const now = Date.now();
  if (scope === 'global') {
    return map.global && map.global > now ? map.global : 0;
  }
  if (appId && map.apps?.[appId] && map.apps[appId] > now) {
    return map.apps[appId];
  }
  return 0;
}

export function isUnlocked(
  settings: EduNovaSettings,
  appId?: string
): boolean {
  if (!settings.keySystemEnabled) return true;
  return getUnlockExpiry(settings.keyScope || 'global', appId) > Date.now();
}

export function saveUnlock(
  scope: KeyScope,
  durationHours: number,
  appId?: string
): number {
  const hours = Math.max(1, Number(durationHours) || 48);
  const expiresAt = Date.now() + hours * 60 * 60 * 1000;
  const map = readUnlockMap();
  if (scope === 'global') {
    map.global = expiresAt;
  } else if (appId) {
    map.apps = {...(map.apps ?? {}), [appId]: expiresAt};
  } else {
    map.global = expiresAt;
  }
  writeUnlockMap(map);
  return expiresAt;
}

export function clearAllUnlocks(): void {
  try {
    window.localStorage.removeItem(UNLOCK_STORAGE_KEY);
  } catch {
    // Ignore
  }
  deleteCookie(UNLOCK_COOKIE_GLOBAL);
}

export function formatRemainingTime(expiresAt: number): string {
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return 'Expired';
  const totalMin = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    return `${days}d ${remH}h left`;
  }
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function buildAutoUnlockUrl(keyCode: string, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanKey = normalizeKeyInput(keyCode);
  return `${base.replace(/\/+$/, '')}/?unlock=${encodeURIComponent(cleanKey)}`;
}

export function savePendingAppId(appId: string): void {
  try {
    window.sessionStorage.setItem(PENDING_APP_KEY, appId);
    setCookie(PENDING_APP_KEY, appId, 3600);
  } catch {
    // Ignore
  }
}

export function consumePendingAppId(): string | null {
  let id: string | null = null;
  try {
    id = window.sessionStorage.getItem(PENDING_APP_KEY);
    if (id) window.sessionStorage.removeItem(PENDING_APP_KEY);
  } catch {
    id = null;
  }
  if (!id) {
    const fromCookie = getCookie(PENDING_APP_KEY);
    if (fromCookie) {
      id = fromCookie;
      deleteCookie(PENDING_APP_KEY);
    }
  }
  return id;
}
