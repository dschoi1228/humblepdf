// Links of the source PDF (M17, SPEC 6.2, D52): read from pdf.js link annotations, hit-tested
// in user space, and resolved to a web address, a page of the source or a named action.
// The app never creates or changes links; saving keeps them as they are (SPEC 7.1).
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Point } from "../bindings/Point";
import type { Rect } from "../bindings/Rect";

/** Named actions followed inside the document. */
export type NamedAction = "NextPage" | "PrevPage" | "FirstPage" | "LastPage";
const NAMED: readonly string[] = ["NextPage", "PrevPage", "FirstPage", "LastPage"];

export type LinkTarget =
  /** An http, https or mailto address, opened after the user confirms it. */
  | { kind: "url"; url: string }
  /** Any other address (file, program, script): never opened. */
  | { kind: "blocked"; url: string }
  /** A place in the same PDF: a named destination or an explicit one. */
  | { kind: "dest"; dest: string | unknown[] }
  | { kind: "named"; action: NamedAction };

export type PageLink = {
  /** Areas in the page's user space: the quads when the link has them, else its /Rect. */
  areas: Point[][];
  target: LinkTarget;
};

/** A place in a source: page index (0-based) and the point to bring into view, if any. */
export type DestPlace = { pageIndex: number; at: { x: number | null; y: number | null } };

/** Longest address handed over; the shell checks the same (src-tauri/src/links.rs). */
const MAX_URL = 4096;

/** Mirrors `allowed_link` in src-tauri/src/links.rs. */
export function allowedUrl(url: string): boolean {
  if (!url || url.length > MAX_URL || /[\s\p{Cc}]/u.test(url)) return false;
  const lower = url.toLowerCase();
  const web = lower.startsWith("https://") ? lower.slice(8) : lower.startsWith("http://") ? lower.slice(7) : null;
  if (web !== null) {
    const host = web.split(/[/?#]/)[0];
    return host.length > 0 && !host.startsWith(":") && !host.startsWith("@");
  }
  return lower.startsWith("mailto:") && lower.length > 7;
}

/** The fields of a pdf.js link annotation this module reads. */
export type LinkAnnotation = {
  subtype?: string;
  rect?: ArrayLike<number> | null;
  quadPoints?: ArrayLike<number> | null;
  url?: string;
  unsafeUrl?: string;
  dest?: string | unknown[] | null;
  action?: string;
};

/** What a link annotation does, or null for one this app does not follow. */
export function linkTarget(a: LinkAnnotation): LinkTarget | null {
  if (a.subtype !== "Link") return null;
  if (a.dest !== undefined && a.dest !== null && (typeof a.dest === "string" || Array.isArray(a.dest))) {
    return { kind: "dest", dest: a.dest };
  }
  if (a.action && NAMED.includes(a.action)) return { kind: "named", action: a.action as NamedAction };
  // pdf.js checks `url` (and adds http:// to "www." addresses); `unsafeUrl` is the raw text.
  if (a.url && allowedUrl(a.url)) return { kind: "url", url: a.url };
  const raw = a.url ?? a.unsafeUrl;
  if (raw) return { kind: "blocked", url: raw };
  return null;
}

/** Areas of a link annotation in user space. */
export function linkAreas(a: LinkAnnotation): Point[][] {
  const q = a.quadPoints;
  if (q && q.length >= 8 && q.length % 8 === 0) {
    const out: Point[][] = [];
    for (let i = 0; i < q.length; i += 8) {
      // pdf.js order per quad: UL, UR, LL, LR. As a polygon: UL, UR, LR, LL.
      out.push([
        { x: q[i], y: q[i + 1] },
        { x: q[i + 2], y: q[i + 3] },
        { x: q[i + 6], y: q[i + 7] },
        { x: q[i + 4], y: q[i + 5] },
      ]);
    }
    return out;
  }
  const r = a.rect;
  if (!r || r.length < 4) return [];
  const [x0, x1] = [Math.min(r[0], r[2]), Math.max(r[0], r[2])];
  const [y0, y1] = [Math.min(r[1], r[3]), Math.max(r[1], r[3])];
  if (x1 - x0 <= 0 || y1 - y0 <= 0) return [];
  return [
    [
      { x: x0, y: y1 },
      { x: x1, y: y1 },
      { x: x1, y: y0 },
      { x: x0, y: y0 },
    ],
  ];
}

/** The page's links from its pdf.js annotations, in annotation order. */
export function pageLinks(annotations: readonly LinkAnnotation[]): PageLink[] {
  return annotations.flatMap((a) => {
    const target = linkTarget(a);
    const areas = target ? linkAreas(a) : [];
    return target && areas.length ? [{ areas, target }] : [];
  });
}

function inPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The topmost link at `p` (user space): later annotations are drawn on top. */
export function linkAt(links: readonly PageLink[], p: Point): PageLink | null {
  for (let i = links.length - 1; i >= 0; i--) {
    if (links[i].areas.some((poly) => inPolygon(p, poly))) return links[i];
  }
  return null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameOf = (v: unknown): string | null =>
  typeof v === "object" && v !== null && "name" in v && typeof (v as { name: unknown }).name === "string" ? (v as { name: string }).name : null;

/**
 * The point an explicit destination brings into view, in the target page's user space
 * (PDF 32000 12.3.2.2). A missing coordinate is null: the page's top or left edge then.
 */
export function destPoint(dest: readonly unknown[]): { x: number | null; y: number | null } {
  switch (nameOf(dest[1])) {
    case "XYZ":
      return { x: num(dest[2]), y: num(dest[3]) };
    case "FitH":
    case "FitBH":
      return { x: null, y: num(dest[2]) };
    case "FitV":
    case "FitBV":
      return { x: num(dest[2]), y: null };
    case "FitR":
      // left, bottom, right, top
      return { x: num(dest[2]), y: num(dest[5]) };
    default:
      return { x: null, y: null };
  }
}

/** Where a destination of `doc` points, or null when it cannot be found. */
export async function resolveDest(doc: PDFDocumentProxy, dest: string | readonly unknown[]): Promise<DestPlace | null> {
  try {
    const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
    if (!explicit || !Array.isArray(explicit) || explicit.length < 1) return null;
    const ref = explicit[0];
    let pageIndex: number;
    if (typeof ref === "number") pageIndex = ref;
    else if (typeof ref === "object" && ref !== null && "num" in ref && "gen" in ref) {
      pageIndex = await doc.getPageIndex(ref as { num: number; gen: number });
    } else return null;
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= doc.numPages) return null;
    return { pageIndex, at: destPoint(explicit) };
  } catch {
    return null;
  }
}

/** The point to scroll to on a page with box `box`: missing coordinates are its top-left. */
export function placePoint(at: DestPlace["at"], box: Rect): Point {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return { x: clamp(at.x ?? box.x0, box.x0, box.x1), y: clamp(at.y ?? box.y1, box.y0, box.y1) };
}

/** The page reached by a named action from document page `from` of `count`; null if none. */
export function namedTarget(action: NamedAction, from: number, count: number): number | null {
  const to = action === "NextPage" ? from + 1 : action === "PrevPage" ? from - 1 : action === "FirstPage" ? 0 : count - 1;
  return to >= 0 && to < count && to !== from ? to : null;
}
