import "server-only";
import type { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { carouselMedia, insertMedia } from "@/lib/db/posts";
import {
  SlidesError,
  StoredVideoError,
  VIDEOS_BUCKET,
  probeStoredVideo,
  readStoredSlides,
  slidePaths,
} from "@/lib/db/videos";
import { parseSlides } from "@/lib/domain/carousel";
import type { Mp4Info } from "@/lib/media/mp4";
import { Mp4Error } from "@/lib/media/mp4";
import { checkReel } from "@/lib/media/checks";
import { FACTORY_BUCKET, parseRef } from "@/lib/factory/assets";
import type { EngineContext } from "@/lib/factory/engine";
import { dataUriBytes, proxySizeIssue } from "@/lib/domain/factory/upload-limits";
import { apiError } from "./shared";

type Checked<T> = { ok: true; value: T } | { ok: false; response: NextResponse };

async function probe(
  ctx: EngineContext,
  path: string,
  what: string,
): Promise<Checked<{ bytes: number; info: Mp4Info }>> {
  try {
    return { ok: true, value: await probeStoredVideo(ctx.db, path) };
  } catch (err) {
    if (err instanceof StoredVideoError)
      return {
        ok: false,
        response: apiError(
          409,
          "upload_missing",
          `The ${what} hasn't arrived in storage yet. PUT it to the upload_url first.`,
        ),
      };
    if (err instanceof Mp4Error)
      return {
        ok: false,
        response: apiError(422, "invalid_video", `${err.message} The ${what} must be an MP4.`),
      };
    throw err;
  }
}

/**
 * The full render a session uploaded: checked like any Reel (9:16, MP4, ≤ 50 MB) and stored as a
 * media asset. Returns the media id and the facts read from the file.
 */
export async function storeRender(
  ctx: EngineContext,
  productionId: string,
  upload: unknown,
  field = "upload",
): Promise<Checked<{ mediaId: string; bytes: number; info: Mp4Info }>> {
  const ref = typeof upload === "string" ? parseRef(upload, ctx.workspaceId, productionId) : null;
  if (ref?.bucket !== VIDEOS_BUCKET) {
    return {
      ok: false,
      response: apiError(
        422,
        "bad_upload",
        `${field} must be the storage: path of an MP4 from /assets.`,
      ),
    };
  }
  const stored = await probe(ctx, ref.path, "render");
  if (!stored.ok) return stored;
  const { bytes, info } = stored.value;
  const issues = checkReel({ bytes, fileName: "render.mp4", mimeType: "video/mp4" }, info);
  if (issues.length)
    return {
      ok: false,
      response: apiError(422, "invalid_video", issues.map((i) => i.message).join(" ")),
    };
  const mediaId = await insertMedia(ctx.db, ctx.workspaceId, {
    storagePath: ref.path,
    thumbnailPath: null,
    durationS: Math.round(info.durationS * 1000) / 1000,
    width: info.width,
    height: info.height,
    bytes,
  });
  return { ok: true, value: { mediaId, bytes, info } };
}

/**
 * A carousel's slides: `[{url: "storage:factory/…", alt}]`, JPEGs from /assets, in order. They are
 * checked against Instagram's carousel limits, then copied to the videos bucket, where the
 * scheduler publishes from.
 */
export async function storeSlides(
  ctx: EngineContext,
  productionId: string,
  value: unknown,
  field = "slides",
): Promise<Checked<{ mediaId: string; bytes: number; width: number; height: number }>> {
  const refuse = (code: string, message: string) => ({
    ok: false as const,
    response: apiError(422, code, message),
  });
  if (!Array.isArray(value))
    return refuse("bad_slides", `${field} must list the carousel's images: [{url, alt}] in order.`);
  const items: { path: string; alt: string }[] = [];
  for (const [i, raw] of (value as unknown[]).entries()) {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const ref = typeof s.url === "string" ? parseRef(s.url, ctx.workspaceId, productionId) : null;
    if (ref?.bucket !== FACTORY_BUCKET)
      return refuse(
        "bad_slides",
        `${field}[${i}].url must be the storage: path of a JPEG from /assets.`,
      );
    items.push({ path: ref.path, alt: typeof s.alt === "string" ? s.alt : "" });
  }
  try {
    const checked = await readStoredSlides(ctx.db, items, FACTORY_BUCKET);
    const paths = slidePaths(ctx.workspaceId, randomUUID(), checked.length);
    const slides = checked.map((s, i) => ({ ...s, path: paths[i] ?? "" }));
    const undo = () => ctx.db.storage.from(VIDEOS_BUCKET).remove(paths);
    try {
      await Promise.all(
        checked.map(async (s, i) => {
          const { error } = await ctx.db.storage
            .from(FACTORY_BUCKET)
            .copy(s.path, paths[i] ?? "", { destinationBucket: VIDEOS_BUCKET });
          if (error) throw new Error(`Copying slide ${i + 1} failed: ${error.message}`);
        }),
      );
      const media = carouselMedia(slides);
      const mediaId = await insertMedia(ctx.db, ctx.workspaceId, media);
      return {
        ok: true,
        value: { mediaId, bytes: media.bytes, width: media.width, height: media.height },
      };
    } catch (err) {
      await undo();
      throw err;
    }
  } catch (err) {
    if (err instanceof SlidesError) return refuse("invalid_slides", err.message);
    throw err;
  }
}

/** Drops a stored render nothing points at: its row, and a carousel's copied slides. */
export async function discardMedia(ctx: EngineContext, mediaId: string): Promise<void> {
  const { data } = await ctx.db
    .from("media_assets")
    .delete()
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", mediaId)
    .select("slides")
    .maybeSingle();
  // A video's upload stays: the session can post it again.
  const slides = parseSlides(data?.slides);
  if (slides) await ctx.db.storage.from(VIDEOS_BUCKET).remove(slides.map((s) => s.path));
}

/** A proxy from /assets: an MP4 of at most 15 MB. Returns the refusal, or null when it's fine. */
export async function checkProxy(
  ctx: EngineContext,
  productionId: string,
  proxy: unknown,
): Promise<NextResponse | null> {
  const ref = typeof proxy === "string" ? parseRef(proxy, ctx.workspaceId, productionId) : null;
  if (ref?.bucket !== VIDEOS_BUCKET) {
    return apiError(422, "bad_proxy", "proxy must be the storage: path of an MP4 from /assets.");
  }
  const stored = await probe(ctx, ref.path, "proxy");
  if (!stored.ok) return stored.response;
  const tooLarge = proxySizeIssue(stored.value.bytes);
  return tooLarge ? apiError(422, "proxy_too_large", tooLarge) : null;
}

/**
 * The size of a face-proxy input as sent: a data URI measured from its text, a `storage:` path
 * of this workspace from Storage's metadata. Null when it can't be told (a URL elsewhere, or a
 * file Storage doesn't know: the provider then reports it).
 */
export async function inputBytes(ctx: EngineContext, value: string): Promise<number | null> {
  const inline = dataUriBytes(value);
  if (inline !== null) return inline;
  if (!value.startsWith("storage:")) return null;
  const ref = parseRef(value, ctx.workspaceId);
  if (!ref) return null;
  const { data, error } = await ctx.db.storage.from(ref.bucket).info(ref.path);
  if (error) return null;
  return typeof data.size === "number" ? data.size : null;
}
