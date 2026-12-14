import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BrandRecord } from "@/lib/db/brands";
import { BrandView } from "./BrandView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const EMPTY: BrandRecord = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Tiny Engines",
  idea: "",
  promise: "",
  kit: {},
  kitVersion: 0,
  voiceKey: null,
};

const VOICES = [
  { key: "design-m2", label: "Warm narrator", description: "Calm, mid-low", sample_url: null },
];

const render = (brand: BrandRecord, hasLogo = false) =>
  renderToStaticMarkup(
    <BrandView
      brand={brand}
      voices={VOICES}
      accounts={[]}
      hasLogo={hasLogo}
      onSave={() => Promise.resolve({ ok: true, kitVersion: 1 })}
    />,
  );

describe("BrandView", () => {
  it("shows a new brand with every part to do", () => {
    const html = render(EMPTY);
    expect(html).toContain("<h1");
    expect(html).toContain("Tiny Engines");
    expect(html).toContain("0 of 7");
    expect(html.match(/data-done="false">To do/g)).toHaveLength(7);
  });

  it("marks parts done and shows the contrast on ink", () => {
    const html = render(
      {
        ...EMPTY,
        promise: "Engines, small",
        voiceKey: "design-m2",
        kit: { typefaces: { headline: "Inter", body: "Manrope" } },
      },
      true,
    );
    expect(html).toContain("4 of 7");
    expect(html).toContain('data-part="voice"');
    expect(html.match(/data-done="true">Done/g)).toHaveLength(4);
  });
});
