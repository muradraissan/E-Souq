import { describe, expect, it } from "vitest";
import { detectImageMime } from "../lib/image-magic.js";

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // "RIFF"
  0x24, 0x00, 0x00, 0x00, // size
  0x57, 0x45, 0x42, 0x50, // "WEBP"
]);
const EXE_HEADER = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]); // "MZ" — Windows PE
const TXT_HEADER = new TextEncoder().encode("plain text payload");

describe("detectImageMime", () => {
  it("identifies a PNG by magic bytes regardless of declared extension", () => {
    expect(detectImageMime(PNG_HEADER)).toBe("image/png");
  });

  it("identifies a JPEG by FF D8 FF prefix", () => {
    expect(detectImageMime(JPEG_HEADER)).toBe("image/jpeg");
  });

  it("identifies a WebP via RIFF + WEBP marker at offset 8", () => {
    expect(detectImageMime(WEBP_HEADER)).toBe("image/webp");
  });

  it("rejects an EXE renamed to .jpg", () => {
    expect(detectImageMime(EXE_HEADER)).toBeNull();
  });

  it("rejects plain text", () => {
    expect(detectImageMime(TXT_HEADER)).toBeNull();
  });

  it("rejects RIFF header without WEBP marker (e.g. WAV file)", () => {
    const wav = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, // RIFF
      0x24, 0x00, 0x00, 0x00,
      0x57, 0x41, 0x56, 0x45, // "WAVE"
    ]);
    expect(detectImageMime(wav)).toBeNull();
  });

  it("rejects buffers shorter than the smallest signature", () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});
