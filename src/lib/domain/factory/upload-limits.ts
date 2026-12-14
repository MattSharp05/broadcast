/**
 * Size limits on what a session uploads (BC-61, video-editor rule audit → "Broadcast ready-to-post
 * and plan checks"). Pure: the routes measure the file and ask here.
 */

const MB = 1024 * 1024;

/** A 720p draft proxy (render checkpoint and POST /versions): at most 15 MB. */
export const PROXY_MAX_BYTES = 15 * MB;

/** The avatar's master reference image sent to the face proxy (`image`): at most 2 MB. */
export const FACE_REFERENCE_MAX_BYTES = 2 * MB;

/** "14.2 MB" (one decimal, MiB as the limits are). */
export function mbLabel(bytes: number): string {
  return `${(Math.round((bytes / MB) * 10) / 10).toFixed(1)} MB`;
}

/** Why the proxy is refused, or null when it fits. */
export function proxySizeIssue(bytes: number): string | null {
  if (bytes <= PROXY_MAX_BYTES) return null;
  return `The proxy is ${mbLabel(bytes)}; it must be 15 MB or less. Make it with ffmpeg -vf scale=720:-2 -b:v 1.5M.`;
}

/** Why the master reference is refused, or null when it fits. */
export function referenceSizeIssue(bytes: number): string | null {
  if (bytes <= FACE_REFERENCE_MAX_BYTES) return null;
  return `The master reference image is ${mbLabel(bytes)}; it must be 2 MB or less. Send a JPEG of about 1024 px on the long side (quality 85).`;
}

/**
 * The decoded size of a `data:` URI (base64 or percent-encoded), or null when the value isn't
 * one. Measured from the text, without decoding it.
 */
export function dataUriBytes(value: string): number | null {
  const m = /^data:([^,]*),/i.exec(value);
  if (!m) return null;
  const meta = m[1] ?? "";
  const payload = value.slice(m[0].length);
  if (/;base64$/i.test(meta)) {
    const clean = payload.replace(/\s+/g, "");
    const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }
  // Percent-encoded: each %XX is one byte.
  const escapes = (payload.match(/%[0-9a-f]{2}/gi) ?? []).length;
  return payload.length - escapes * 2;
}
