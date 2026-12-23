import type { SupabaseClient } from "@supabase/supabase-js";
import { CAROUSEL, checkSlides, parseSlides, type Slide } from "@/lib/domain/carousel";
import { JpegError, jpegSize } from "@/lib/media/jpeg";
import { probeMp4, type Mp4Info } from "@/lib/media/mp4";
import type { Database } from "./types";

type Db = SupabaseClient<Database>;

/** Bucket holding uploaded videos and their thumbnails (ADR 0005). */
export const VIDEOS_BUCKET = "videos";
/** How long Instagram may take to download a video for a container. */
export const VIDEO_URL_TTL_S = 3600;

/** A one-hour signed URL for a video, for the platform to download it. */
export async function signVideoUrl(db: Db, storagePath: string): Promise<string> {
  const { data, error } = await db.storage
    .from(VIDEOS_BUCKET)
    .createSignedUrl(storagePath, VIDEO_URL_TTL_S);
  if (error || !data.signedUrl) {
    throw new Error(`Signing the video URL failed: ${error?.message ?? "no URL"}`);
  }
  return data.signedUrl;
}

/** Every file of a media row: the video, or each of a carousel's slides. */
export function mediaFiles(storagePath: string, slides: unknown): string[] {
  return parseSlides(slides)?.map((s) => s.path) ?? [storagePath];
}

/** Statuses of posts that may still need their video. */
const NEEDS_VIDEO = ["queued", "publishing", "paused", "failed"] as const;

/**
 * After publishing (or removing a post from the queue, BC-18): deletes the video file from Storage
 * and marks the media `deleted_at`; the thumbnail stays. Skipped while another post of the same media still waits to go out. Best
 * effort: a Storage error leaves the file and the
 * row as they are, and says why.
 */
export async function deletePublishedVideo(
  db: Db,
  input: { workspaceId: string; mediaId: string; postId: string; storagePath: string },
): Promise<"deleted" | "in_use" | "skipped"> {
  const others = await db
    .from("posts")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", input.workspaceId)
    .eq("media_id", input.mediaId)
    .neq("id", input.postId)
    .in("status", [...NEEDS_VIDEO]);
  if (others.error) {
    console.error(`Checking the video's other posts failed: ${others.error.message}`);
    return "skipped";
  }
  if ((others.count ?? 0) > 0) return "in_use";

  // A carousel's slides all go, except the one the cards keep as its thumbnail.
  const media = await db
    .from("media_assets")
    .select("slides, thumbnail_path")
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.mediaId)
    .maybeSingle();
  if (media.error) {
    console.error(`Reading the published media failed: ${media.error.message}`);
    return "skipped";
  }
  const paths = mediaFiles(input.storagePath, media.data?.slides).filter(
    // Sample files ("/factory/fake/…", Sandbox) aren't in the bucket.
    (p) => p !== media.data?.thumbnail_path && !p.startsWith("/"),
  );
  try {
    const removed = await db.storage.from(VIDEOS_BUCKET).remove(paths);
    if (removed.error) {
      console.error(`Deleting the published video failed: ${removed.error.message}`);
      return "skipped";
    }
  } catch (err) {
    console.error("Deleting the published video failed:", err);
    return "skipped";
  }
  const marked = await db
    .from("media_assets")
    .update({ deleted_at: new Date().toISOString() })
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.mediaId);
  if (marked.error) console.error(`Marking the video deleted failed: ${marked.error.message}`);
  return "deleted";
}

/** Where an upload's files live in the bucket (ADR 0005): under the workspace id. */
export function uploadPaths(
  workspaceId: string,
  uploadId: string,
  contentType: "video/mp4" | "video/quicktime",
): { video: string; thumbnail: string } {
  const ext = contentType === "video/quicktime" ? "mov" : "mp4";
  return {
    video: `${workspaceId}/videos/${uploadId}.${ext}`,
    thumbnail: `${workspaceId}/thumbnails/${uploadId}.jpg`,
  };
}

/** Where a carousel upload's slides live: `<ws>/slides/<upload>-01.jpg`, … in order. */
export function slidePaths(workspaceId: string, uploadId: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, i) => `${workspaceId}/slides/${uploadId}-${String(i + 1).padStart(2, "0")}.jpg`,
  );
}

const SLIDE_PATH = /^([0-9a-f-]{36})\/slides\/([0-9a-f-]{36})-\d{2}\.jpg$/;

/** True when every path is a slide of one carousel upload in this workspace, each once. */
export function areSlidesOf(workspaceId: string, paths: readonly string[]): boolean {
  const ids = new Set<string>();
  for (const p of paths) {
    const m = SLIDE_PATH.exec(p);
    if (m?.[1] !== workspaceId || !m[2]) return false;
    ids.add(m[2]);
  }
  return ids.size === 1 && new Set(paths).size === paths.length;
}

/** Thrown when stored slides can't be posted as a carousel. */
export class SlidesError extends Error {
  constructor(
    message: string,
    /** A slide isn't in storage (yet): the same upload can be tried again once it is. */
    readonly missing = false,
  ) {
    super(message);
    this.name = "SlidesError";
  }
}

/**
 * The server's own check of a carousel's stored slides: each is read from Storage, must be a JPEG,
 * and the set must fit Instagram's limits. Throws SlidesError with what to fix.
 */
export async function readStoredSlides(
  db: Db,
  items: readonly { path: string; alt?: string }[],
  bucket = VIDEOS_BUCKET,
): Promise<Slide[]> {
  if (items.length < CAROUSEL.minSlides || items.length > CAROUSEL.maxSlides)
    throw new SlidesError(
      `A carousel needs ${CAROUSEL.minSlides} to ${CAROUSEL.maxSlides} images; this has ${items.length}.`,
    );
  const slides = await Promise.all(
    items.map(async ({ path, alt }, i): Promise<Slide> => {
      const file = await db.storage.from(bucket).download(path);
      if (file.error) throw new SlidesError(`Image ${i + 1} wasn't found. Upload it again.`, true);
      const bytes = new Uint8Array(await file.data.arrayBuffer());
      try {
        return {
          path,
          ...jpegSize(bytes),
          bytes: bytes.length,
          alt: (alt ?? "").trim().slice(0, CAROUSEL.altMax),
        };
      } catch (err) {
        if (err instanceof JpegError) throw new SlidesError(`Image ${i + 1}: ${err.message}`);
        throw err;
      }
    }),
  );
  const issues = checkSlides(slides);
  if (issues.length) throw new SlidesError(issues.map((i) => i.message).join(" "));
  return slides;
}

const UPLOAD_PATH =
  /^([0-9a-f-]{36})\/(videos\/([0-9a-f-]{36})\.(mp4|mov)|thumbnails\/([0-9a-f-]{36})\.jpg)$/;

/**
 * True when `video` (and `thumbnail`, if given) are the paths `uploadPaths` made for one upload in
 * this workspace. Guards what the browser sends back before the server reads or deletes it.
 */
export function isUploadOf(workspaceId: string, video: string, thumbnail: string | null): boolean {
  const v = UPLOAD_PATH.exec(video);
  if (v?.[1] !== workspaceId || !v[3]) return false;
  if (thumbnail === null) return true;
  const t = UPLOAD_PATH.exec(thumbnail);
  return t?.[1] === workspaceId && t[5] === v[3];
}

/** A signed URL the browser can PUT one file to (valid for 2 hours, Storage's fixed lifetime). */
export async function signUploadUrl(db: Db, storagePath: string): Promise<string> {
  const { data, error } = await db.storage.from(VIDEOS_BUCKET).createSignedUploadUrl(storagePath);
  if (error || !data.signedUrl) {
    throw new Error(`Signing the upload URL failed: ${error?.message ?? "no URL"}`);
  }
  return data.signedUrl;
}

/** Thrown when an uploaded video can't be found or read in Storage. */
export class StoredVideoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoredVideoError";
  }
}

/**
 * Reads an uploaded video's size, duration, display size and codec straight from Storage with
 * HTTP Range requests (headers and the `moov` box only; never the whole file). The server's own
 * check of what was uploaded: it doesn't take the browser's word for it.
 */
export async function probeStoredVideo(
  db: Db,
  storagePath: string,
): Promise<{ bytes: number; info: Mp4Info }> {
  let url: string;
  try {
    url = await signVideoUrl(db, storagePath);
  } catch {
    throw new StoredVideoError("The uploaded video wasn't found. Upload it again.");
  }
  const seen: { size: number | null } = { size: null };
  let whole: Uint8Array | null = null;
  const read = async (offset: number, length: number): Promise<Uint8Array> => {
    if (whole) return whole.subarray(offset, offset + length);
    const res = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (res.status === 200) {
      // Range not honoured: keep the body and serve every later read from it.
      whole = new Uint8Array(await res.arrayBuffer());
      seen.size ??= whole.length;
      return whole.subarray(offset, offset + length);
    }
    if (res.status === 416) return new Uint8Array(0);
    if (res.status !== 206) {
      throw new StoredVideoError("The uploaded video wasn't found. Upload it again.");
    }
    const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
    if (total) seen.size ??= Number(total);
    return new Uint8Array(await res.arrayBuffer());
  };
  await read(0, 16);
  const bytes = seen.size;
  if (bytes === null) throw new StoredVideoError("The uploaded video couldn't be read.");
  const info = await probeMp4(read, bytes);
  return { bytes, info };
}

/**
 * Removes the files of an upload that didn't become a post (a rejected video, a failed add), so
 * they don't linger in the bucket. Files any media row still points at are kept. Best effort.
 */
export async function removeUnusedUpload(
  db: Db,
  workspaceId: string,
  paths: readonly string[],
): Promise<void> {
  try {
    const list = paths.map((p) => `"${p}"`).join(",");
    const used = await db
      .from("media_assets")
      .select("storage_path, thumbnail_path, slides")
      .eq("workspace_id", workspaceId)
      .or(`storage_path.in.(${list}),thumbnail_path.in.(${list})`);
    if (used.error) throw new Error(used.error.message);
    const keep = new Set(
      used.data.flatMap((m) => [...mediaFiles(m.storage_path, m.slides), m.thumbnail_path]),
    );
    const unused = paths.filter((p) => !keep.has(p));
    if (unused.length === 0) return;
    const { error } = await db.storage.from(VIDEOS_BUCKET).remove(unused);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("Removing an unused upload failed:", err);
  }
}

/**
 * Deletes every uploaded video and thumbnail of a workspace (the Sandbox, when a scenario resets
 * it). Storage can't be emptied with SQL, so this lists each folder and removes what it finds.
 * Best effort: a Storage error leaves the files.
 */
export async function clearWorkspaceUploads(db: Db, workspaceId: string): Promise<void> {
  const bucket = db.storage.from(VIDEOS_BUCKET);
  for (const folder of ["videos", "thumbnails", "slides"]) {
    const prefix = `${workspaceId}/${folder}`;
    try {
      for (let round = 0; round < 20; round++) {
        const { data, error } = await bucket.list(prefix, { limit: 1000 });
        if (error) throw new Error(error.message);
        if (data.length === 0) break;
        const removed = await bucket.remove(data.map((f) => `${prefix}/${f.name}`));
        if (removed.error) throw new Error(removed.error.message);
      }
    } catch (err) {
      console.error(`Clearing ${prefix} failed:`, err);
    }
  }
}
