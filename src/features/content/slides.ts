"use client";

import { CAROUSEL, checkSlides } from "@/lib/domain/carousel";
import type { MediaIssue } from "@/lib/media/checks";

/** One image of a carousel, made ready to upload in the browser. */
export interface ReadSlide {
  name: string;
  blob: Blob;
  width: number;
  height: number;
  url: string;
}

export interface ReadSlides {
  slides: ReadSlide[];
  issues: MediaIssue[];
}

/** True for a file the carousel picker takes (anything the browser can decode as an image). */
export function isImage(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|avif)$/i.test(file.name);
}

/**
 * The size every slide is drawn at: the first image's shape, kept within what Instagram allows
 * (4:5 to 1.91:1), 1080 wide. Instagram would crop the rest to the first one's shape anyway.
 */
export function slideSize(first: { width: number; height: number }): {
  width: number;
  height: number;
} {
  const aspect = Math.min(
    CAROUSEL.maxAspect,
    Math.max(CAROUSEL.minAspect, first.width / first.height),
  );
  return { width: CAROUSEL.width, height: Math.round(CAROUSEL.width / aspect) };
}

/**
 * Reads the chosen images in order and draws each as a JPEG of one shape (cropped from the
 * centre). Nothing leaves the browser. An image it can't read becomes an issue.
 */
export async function readSlides(files: readonly File[]): Promise<ReadSlides> {
  const slides: ReadSlide[] = [];
  const issues: MediaIssue[] = [];
  let size: { width: number; height: number } | null = null;
  // One at a time: twenty phone photos decoded at once can run a browser out of memory.
  for (const file of files.slice(0, CAROUSEL.maxSlides + 1)) {
    try {
      const image = await createImageBitmap(file);
      size ??= slideSize(image);
      const blob = await draw(image, size);
      image.close();
      slides.push({ name: file.name, blob, ...size, url: URL.createObjectURL(blob) });
    } catch {
      issues.push({ code: "type", message: `${file.name} couldn't be read as an image.` });
    }
  }
  return { slides, issues };
}

/** What stops these slides from being posted, for the dialog. */
export function slideIssues(read: ReadSlides): MediaIssue[] {
  return [...read.issues, ...checkSlides(read.slides.map((s) => ({ ...s, bytes: s.blob.size })))];
}

function draw(image: ImageBitmap, size: { width: number; height: number }): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("No canvas."));
  // JPEG has no transparency: a see-through PNG gets a white background, not black.
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, size.width, size.height);
  const scale = Math.max(size.width / image.width, size.height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, (size.width - w) / 2, (size.height - h) / 2, w, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("The image couldn't be saved."));
      },
      "image/jpeg",
      0.92,
    );
  });
}
