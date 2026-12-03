// Keyboard moves in the thumbnail panel (M18, D53).
import { describe, expect, it } from "vitest";
import { thumbMove, thumbTarget } from "./thumbKeys";

const key = (key: string, mods: { ctrl?: boolean; alt?: boolean; meta?: boolean } = {}) =>
  thumbMove({ key, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, metaKey: !!mods.meta });

describe("thumbMove", () => {
  it("maps the arrows and Home/End", () => {
    expect(key("ArrowDown")).toBe("next");
    expect(key("ArrowRight")).toBe("next");
    expect(key("ArrowUp")).toBe("prev");
    expect(key("ArrowLeft")).toBe("prev");
    expect(key("Home")).toBe("first");
    expect(key("End")).toBe("last");
  });
  it("leaves other keys and Ctrl, Alt or Meta combinations alone", () => {
    expect(key("Delete")).toBeNull();
    expect(key("PageDown")).toBeNull();
    expect(key("ArrowDown", { ctrl: true })).toBeNull();
    expect(key("ArrowLeft", { alt: true })).toBeNull();
    expect(key("Home", { meta: true })).toBeNull();
  });
});

describe("thumbTarget", () => {
  it("steps one page and stops at the ends", () => {
    expect(thumbTarget(0, "next", 3)).toBe(1);
    expect(thumbTarget(2, "next", 3)).toBe(2);
    expect(thumbTarget(1, "prev", 3)).toBe(0);
    expect(thumbTarget(0, "prev", 3)).toBe(0);
  });
  it("jumps to the first and last page", () => {
    expect(thumbTarget(150, "first", 300)).toBe(0);
    expect(thumbTarget(0, "last", 300)).toBe(299);
  });
  it("starts from a page in the document", () => {
    expect(thumbTarget(-1, "next", 3)).toBe(1);
    expect(thumbTarget(9, "prev", 3)).toBe(1);
    expect(thumbTarget(0, "next", 1)).toBe(0);
  });
});
