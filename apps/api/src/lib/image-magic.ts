// Magic-byte sniffing for the three image types we accept (jpeg, png, webp).
// Never trust file extension or Content-Type — both are client-controlled.
//
// Signature references:
//   - JPEG : FF D8 FF
//   - PNG  : 89 50 4E 47 0D 0A 1A 0A
//   - WebP : "RIFF" .... "WEBP"  →  bytes 0..3 = 52 49 46 46  AND  bytes 8..11 = 57 45 42 50

export type DetectedImage = "image/jpeg" | "image/png" | "image/webp";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIG = [0xff, 0xd8, 0xff];
const RIFF_SIG = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP_TAG = [0x57, 0x45, 0x42, 0x50]; // "WEBP" at offset 8

function startsWith(buf: Uint8Array, sig: number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

/**
 * Inspect the first ~12 bytes of a buffer and return the detected MIME type,
 * or null if it isn't one of the accepted image formats.
 */
export function detectImageMime(buf: Uint8Array): DetectedImage | null {
  if (startsWith(buf, PNG_SIG)) return "image/png";
  if (startsWith(buf, JPEG_SIG)) return "image/jpeg";
  if (startsWith(buf, RIFF_SIG) && startsWith(buf, WEBP_TAG, 8)) return "image/webp";
  return null;
}

export const ACCEPTED_IMAGE_MIMES: ReadonlyArray<DetectedImage> = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export const MIME_TO_EXT: Record<DetectedImage, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
