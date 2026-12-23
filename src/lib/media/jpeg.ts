/** Thrown when bytes aren't a readable JPEG. */
export class JpegError extends Error {
  constructor(message = "This isn't a JPEG image.") {
    super(message);
    this.name = "JpegError";
  }
}

/** A JPEG's pixel size from its frame header. Checks the bytes, not a file name or a MIME type. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new JpegError();
  let i = 2;
  const at = (n: number) => bytes[n] ?? 0;
  while (i + 9 < bytes.length) {
    if (at(i) !== 0xff) throw new JpegError("This JPEG is damaged.");
    const marker = at(i + 1);
    // Padding, and markers that carry no length.
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    // Every start-of-frame marker; C4, C8 and CC are tables, not frames.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = at(i + 5) * 256 + at(i + 6);
      const width = at(i + 7) * 256 + at(i + 8);
      if (!width || !height) throw new JpegError("This JPEG has no size.");
      return { width, height };
    }
    const length = at(i + 2) * 256 + at(i + 3);
    if (length < 2) break;
    i += 2 + length;
  }
  throw new JpegError("This JPEG is damaged.");
}
