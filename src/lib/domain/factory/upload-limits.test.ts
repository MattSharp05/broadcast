import { describe, expect, it } from "vitest";
import {
  FACE_REFERENCE_MAX_BYTES,
  PROXY_MAX_BYTES,
  dataUriBytes,
  proxySizeIssue,
  referenceSizeIssue,
} from "./upload-limits";

describe("upload limits (BC-61)", () => {
  it("allows a proxy up to 15 MB", () => {
    expect(PROXY_MAX_BYTES).toBe(15 * 1024 * 1024);
    expect(proxySizeIssue(PROXY_MAX_BYTES)).toBeNull();
    expect(proxySizeIssue(PROXY_MAX_BYTES + 1)).toMatch(/^The proxy is 15\.0 MB; it must be 15 MB/);
    expect(proxySizeIssue(20 * 1024 * 1024)).toMatch(/20\.0 MB.*scale=720/);
  });

  it("allows a master reference up to 2 MB", () => {
    expect(referenceSizeIssue(FACE_REFERENCE_MAX_BYTES)).toBeNull();
    expect(referenceSizeIssue(3.4 * 1024 * 1024)).toMatch(
      /^The master reference image is 3\.4 MB; it must be 2 MB or less/,
    );
  });

  it("measures a data URI without decoding it", () => {
    const bytes = Buffer.alloc(1000, 7);
    expect(dataUriBytes(`data:image/jpeg;base64,${bytes.toString("base64")}`)).toBe(1000);
    expect(dataUriBytes(`data:image/png;base64,${Buffer.alloc(1001).toString("base64")}`)).toBe(
      1001,
    );
    expect(dataUriBytes("data:text/plain,a%20b")).toBe(3);
    expect(dataUriBytes("https://example.com/a.jpg")).toBeNull();
    expect(dataUriBytes("storage:factory/x.jpg")).toBeNull();
  });
});
