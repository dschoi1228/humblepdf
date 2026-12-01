// Links of the source PDF (M17, D52): what a link does, where it is and where it goes.
import { describe, expect, it } from "vitest";
import { allowedUrl, destPoint, linkAreas, linkAt, linkTarget, namedTarget, pageLinks, placePoint } from "./links";

describe("allowedUrl (same cases as src-tauri/src/links.rs)", () => {
  it("allows web and mail addresses", () => {
    for (const url of [
      "https://example.com",
      "HTTPS://Example.com/a?b=1#c",
      "http://example.com:8080/path",
      "mailto:someone@example.com",
      "https://user@example.com/",
    ]) {
      expect(allowedUrl(url), url).toBe(true);
    }
  });
  it("refuses other schemes and odd addresses", () => {
    for (const url of [
      "",
      "file:///C:/Windows/System32/cmd.exe",
      "C:\\Windows\\notepad.exe",
      "javascript:alert(1)",
      "ms-settings:privacy",
      "https://",
      "https:///path",
      "http://:80",
      "https://exa mple.com",
      "https://example.com/\n",
      "mailto:",
      "ftp://example.com",
      "\\\\server\\share\\file.exe",
      `https://example.com/${"a".repeat(4096)}`,
    ]) {
      expect(allowedUrl(url), JSON.stringify(url)).toBe(false);
    }
  });
});

describe("linkTarget", () => {
  it("reads destinations, named actions and addresses", () => {
    expect(linkTarget({ subtype: "Link", dest: "chapter2" })).toEqual({ kind: "dest", dest: "chapter2" });
    const explicit = [{ num: 4, gen: 0 }, { name: "XYZ" }, 0, 300, null];
    expect(linkTarget({ subtype: "Link", dest: explicit })).toEqual({ kind: "dest", dest: explicit });
    expect(linkTarget({ subtype: "Link", action: "NextPage" })).toEqual({ kind: "named", action: "NextPage" });
    expect(linkTarget({ subtype: "Link", url: "https://example.com/", unsafeUrl: "https://example.com/" })).toEqual({
      kind: "url",
      url: "https://example.com/",
    });
  });
  it("blocks addresses that are not web or mail, and skips what it cannot follow", () => {
    expect(linkTarget({ subtype: "Link", unsafeUrl: "javascript:alert(1)" })).toEqual({ kind: "blocked", url: "javascript:alert(1)" });
    expect(linkTarget({ subtype: "Link", url: "ftp://example.com/x", unsafeUrl: "ftp://example.com/x" })?.kind).toBe("blocked");
    expect(linkTarget({ subtype: "Link", unsafeUrl: "setup.exe" })?.kind).toBe("blocked");
    expect(linkTarget({ subtype: "Link", action: "GoBack" })).toBeNull();
    expect(linkTarget({ subtype: "Link" })).toBeNull();
    expect(linkTarget({ subtype: "Highlight", url: "https://example.com/" })).toBeNull();
  });
});

describe("where links are", () => {
  it("uses the rect, normalized, or the quads when there are any", () => {
    expect(linkAreas({ rect: [300, 782, 55, 752] })).toEqual([
      [
        { x: 55, y: 782 },
        { x: 300, y: 782 },
        { x: 300, y: 752 },
        { x: 55, y: 752 },
      ],
    ]);
    // Two lines of one link: UL, UR, LL, LR each.
    const quads = linkAreas({ rect: [0, 0, 500, 500], quadPoints: new Float32Array([10, 40, 90, 40, 10, 30, 90, 30, 10, 20, 50, 20, 10, 10, 50, 10]) });
    expect(quads).toHaveLength(2);
    expect(quads[1]).toEqual([
      { x: 10, y: 20 },
      { x: 50, y: 20 },
      { x: 50, y: 10 },
      { x: 10, y: 10 },
    ]);
    expect(linkAreas({ rect: [5, 5, 5, 9] })).toEqual([]);
  });
  it("hits the topmost link inside its areas only", () => {
    const links = pageLinks([
      { subtype: "Link", rect: [0, 0, 100, 100], url: "https://a.example/" },
      { subtype: "Link", rect: [50, 50, 150, 150], action: "NextPage" },
      { subtype: "Link", rect: [200, 0, 300, 100], quadPoints: [200, 100, 300, 100, 200, 90, 300, 90] },
    ]);
    // The third link has no target it can follow and is left out.
    expect(links).toHaveLength(2);
    expect(linkAt(links, { x: 75, y: 75 })?.target.kind).toBe("named");
    expect(linkAt(links, { x: 25, y: 25 })?.target.kind).toBe("url");
    expect(linkAt(links, { x: 175, y: 175 })).toBeNull();
  });
});

describe("where links go", () => {
  it("reads the point of each destination kind", () => {
    const xyz = [{}, { name: "XYZ" }, 10, 300, 0];
    expect(destPoint(xyz)).toEqual({ x: 10, y: 300 });
    expect(destPoint([{}, { name: "XYZ" }, null, null, null])).toEqual({ x: null, y: null });
    expect(destPoint([{}, { name: "FitH" }, 500])).toEqual({ x: null, y: 500 });
    expect(destPoint([{}, { name: "FitBV" }, 40])).toEqual({ x: 40, y: null });
    expect(destPoint([{}, { name: "FitR" }, 10, 20, 110, 220])).toEqual({ x: 10, y: 220 });
    expect(destPoint([{}, { name: "Fit" }])).toEqual({ x: null, y: null });
  });
  it("fills a missing coordinate with the page's top-left and stays on the page", () => {
    const box = { x0: 0, y0: 0, x1: 600, y1: 800 };
    expect(placePoint({ x: null, y: null }, box)).toEqual({ x: 0, y: 800 });
    expect(placePoint({ x: 50, y: 300 }, box)).toEqual({ x: 50, y: 300 });
    expect(placePoint({ x: -20, y: 2000 }, box)).toEqual({ x: 0, y: 800 });
  });
  it("named actions move from the link's page and stop at the ends", () => {
    expect(namedTarget("NextPage", 0, 3)).toBe(1);
    expect(namedTarget("NextPage", 2, 3)).toBeNull();
    expect(namedTarget("PrevPage", 0, 3)).toBeNull();
    expect(namedTarget("FirstPage", 2, 3)).toBe(0);
    expect(namedTarget("LastPage", 0, 3)).toBe(2);
  });
});
