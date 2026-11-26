// Underline and strikeout (M16, SPEC 6.5, D51): geometry shared with the core, creation
// only over page text, editing like a highlight.
import { describe, expect, it } from "vitest";
import type { PageObject } from "../bindings/PageObject";
import { markupBand, markupPosition } from "../shapes/geometry";
import { MARKUP_MIN_THICKNESS, STRIKEOUT_POSITION, UNDERLINE_POSITION } from "../shapes/spec";
import { parsePreferences, serializePreferences, DEFAULT_PREFERENCES } from "../state/preferences";
import { highlightFromQuads, hitTest, newObject, objectBounds, resizeObject } from "./geometry";
import { DEFAULT_PROPS, isTextMarkupTool, PALETTE, propsOf, toolOf, withProps } from "./tools";

const box = { x0: 0, y0: 0, x1: 600, y1: 800 };
const p = (x: number, y: number) => ({ x, y });
const q = (x0: number, y0: number, x1: number, y1: number) => [p(x0, y1), p(x1, y1), p(x0, y0), p(x1, y0)] as const;

describe("markupBand", () => {
  it("matches the core: 6% of the quad height thick, 10% or 50% up from the lower edge", () => {
    // Text running up the page (shown at 90 degrees): "up" in the text is -x.
    const vertical = [p(100, 0), p(100, 50), p(120, 0), p(120, 50)];
    const u = markupBand(vertical, UNDERLINE_POSITION);
    expect(u[0].x).toBeCloseTo(118.6, 9);
    expect(u[3].x).toBeCloseTo(117.4, 9);
    expect([u[0].y, u[1].y]).toEqual([0, 50]);
    const s = markupBand(vertical, STRIKEOUT_POSITION);
    expect(s[0].x).toBeCloseTo(110.6, 9);
    expect(s[3].x).toBeCloseTo(109.4, 9);
  });
  it("keeps a minimum thickness on small text", () => {
    const b = markupBand(q(0, 0, 10, 4), markupPosition("strikeout"));
    expect(b[3].y - b[0].y).toBeCloseTo(MARKUP_MIN_THICKNESS, 9);
  });
});

describe("making and editing", () => {
  it("is made from page-text quads with the tool's colour", () => {
    const u = highlightFromQuads("u", [q(60, 755, 300, 779)], DEFAULT_PROPS.underline, box, "underline");
    expect(u).toEqual({ type: "underline", id: "u", quads: [q(60, 755, 300, 779)], color: PALETTE.blue, opacity: 1 });
    const s = highlightFromQuads("s", [q(60, 755, 300, 779)], DEFAULT_PROPS.strikeout, box, "strikeout");
    expect(s?.type).toBe("strikeout");
    expect(s?.type === "strikeout" && s.color).toEqual(PALETTE.red);
  });

  it("is never made by a drag or a click away from text", () => {
    const axes = { right: p(1, 0), down: p(0, -1) };
    for (const tool of ["underline", "strikeout"] as const) {
      expect(newObject({ tool, id: "x", start: p(10, 10), end: p(200, 100), props: DEFAULT_PROPS[tool], box, axes })).toBeNull();
      expect(newObject({ tool, id: "x", start: p(10, 10), end: null, props: DEFAULT_PROPS[tool], box, axes })).toBeNull();
    }
  });

  it("is picked anywhere on its line box, resized and recoloured like a highlight", () => {
    const u = highlightFromQuads("u", [q(60, 700, 300, 724)], DEFAULT_PROPS.underline, box, "underline")!;
    // The middle of the line box is far from the drawn line, and still picks it.
    expect(hitTest([u], p(180, 715), 0)).toBe("u");
    expect(hitTest([u], p(180, 740), 2)).toBeNull();
    expect(objectBounds(u)).toEqual({ x0: 60, y0: 700, x1: 300, y1: 724 });
    const r = resizeObject(u, { sx: 1, sy: 0 }, p(420, 712), box) as Extract<PageObject, { type: "underline" }>;
    expect(r.type).toBe("underline");
    expect(objectBounds(r)!.x1).toBeCloseTo(420, 9);
    expect(toolOf(u)).toBe("underline");
    expect(propsOf(u)).toEqual({ color: PALETTE.blue, opacity: 1 });
    expect(withProps(u, { color: PALETTE.green })).toMatchObject({ type: "underline", color: PALETTE.green, opacity: 1 });
  });

  it("text markup tools are highlight, underline and strikeout", () => {
    expect(["highlight", "underline", "strikeout", "rect", "select", "signature"].map((t) => isTextMarkupTool(t as never))).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe("remembered colours", () => {
  it("keep the colour and always 100% opacity", () => {
    const stored = JSON.parse(serializePreferences(DEFAULT_PREFERENCES));
    stored.toolProps.underline = { color: PALETTE.green, opacity: 0.3 };
    stored.toolProps.strikeout = { color: [2, 0, 0], opacity: 1 };
    const back = parsePreferences(JSON.stringify(stored));
    expect(back.toolProps.underline).toEqual({ color: PALETTE.green, opacity: 1 });
    expect(back.toolProps.strikeout).toEqual(DEFAULT_PROPS.strikeout);
  });
});
