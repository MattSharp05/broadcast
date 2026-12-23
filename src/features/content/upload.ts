"use client";

import type { SlidesTicket, UploadTicket } from "./types";

/**
 * PUTs a file straight to a Storage signed upload URL (ADR 0005), reporting progress (0–1).
 * XMLHttpRequest because fetch has no upload progress.
 */
export function putFile(
  url: string,
  body: Blob,
  contentType: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status}).`));
      }
    });
    xhr.addEventListener("error", () => {
      reject(new Error("Upload failed: network error."));
    });
    xhr.addEventListener("abort", () => {
      reject(new DOMException("Upload cancelled.", "AbortError"));
    });
    signal?.addEventListener("abort", () => {
      xhr.abort();
    });
    xhr.send(body);
  });
}

async function ask<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Couldn't start the upload. Try again.");
  return json as T;
}

/** Asks POST /api/uploads for signed upload URLs for one video and its thumbnail (ADR 0005). */
export function requestUploadTicket(file: File): Promise<UploadTicket> {
  return ask({ fileName: file.name, contentType: file.type, bytes: file.size });
}

/** The same for an image carousel: one URL per slide. */
export function requestSlidesTicket(sizes: readonly number[]): Promise<SlidesTicket> {
  return ask({ slides: sizes });
}
