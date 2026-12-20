/**
 * Compress an uploaded image file into a compact base64 Data URL so payment
 * screenshots (including large Android PNGs!), QR codes, logos, and banners
 * always fit reliably inside localStorage and cloud KV payloads.
 */
export function readAndCompressImage(
  file: File,
  maxDimension = 680,
  quality = 0.62,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Invalid image format.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        let {width, height} = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }

        // Fill white backdrop before JPEG export so transparent PNGs never turn black
        if (!preserveTransparency) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);

        const mime =
          preserveTransparency && file.type === 'image/png'
            ? 'image/png'
            : 'image/jpeg';
        const compressed = canvas.toDataURL(mime, quality);
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

const UNSAFE_SCHEME = /^(javascript|data|vbscript|file):/i;

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_SCHEME.test(trimmed)) return '#';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function normalizeTelegramUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_SCHEME.test(trimmed)) return '#';
  if (trimmed.startsWith('@')) {
    return `https://t.me/${trimmed.slice(1).replace(/^\/+/, '')}`;
  }
  if (/^tg:\/\//i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(t\.me|telegram\.me|telegram\.dog)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `https://t.me/${trimmed.replace(/^\/+/, '')}`;
}

export function buildTelegramPrefillUrl(baseLink: string, text: string): string {
  const url = normalizeTelegramUrl(baseLink);
  if (url === '#') return '#';
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}text=${encodeURIComponent(text)}`;
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(-10);
}
