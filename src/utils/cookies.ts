const DEFAULT_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getCookieAttributes(maxAgeSeconds: number): string {
  const isHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const sameSite = isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
  return `path=/; max-age=${maxAgeSeconds}; ${sameSite}`;
}

export function setCookie(
  name: string,
  value: string,
  maxAgeSeconds = DEFAULT_MAX_AGE_SECONDS
): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
      value
    )}; ${getCookieAttributes(maxAgeSeconds)}`;
  } catch {
    // Ignore cookie write errors in restricted browsing contexts
  }
}

export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const encodedName = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(encodedName)) {
      try {
        return decodeURIComponent(trimmed.slice(encodedName.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function deleteCookie(name: string): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${encodeURIComponent(name)}=; ${getCookieAttributes(0)}`;
  } catch {
    // Ignore cookie delete errors in restricted browsing contexts
  }
}
