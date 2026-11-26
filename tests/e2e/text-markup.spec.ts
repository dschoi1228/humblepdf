// M16: underline and strikeout over page text (SPEC 6.5, D51). text_select.pdf has three
// 24 pt lines (Latin, Korean, Japanese) at baselines 760, 710 and 660 starting at x = 60;
// page 2 is the same page with /Rotate 90.
import { expect, test, type Page } from "@playwright/test";
import type { PageObject } from "../../src/bindings/PageObject";
import type { Point } from "../../src/bindings/Point";
import { fixtureUrl, waitForIdle, waitForRenders, watch } from "./helpers";

const BASELINES = [760, 710, 660];
const LEFT = 60;

type Markup = Extract<PageObject, { type: "underline" | "strikeout" }>;
type Quad = [Point, Point, Point, Point];

async function open(page: Page, files = ["text_select.pdf"]) {
  await page.goto(`/?open=${files.map(fixtureUrl).join(",")}`);
  await waitForRenders(page);
  await page.getByTestId("fit-page").click();
  await waitForIdle(page);
  await showFirst(page, 0);
}

/** Brings page `index` into view and waits for its text layer at the page's rotation. */
async function showFirst(page: Page, index: number) {
  await page.getByTestId("thumbnail").nth(index).click();
  await waitForIdle(page);
  await page.waitForFunction((i) => {
    const p = window.__viewer!.model().pages[i];
    const layer = document.querySelector(`[data-testid=page][data-page-index="${i}"] [data-testid=text-layer][data-ready='1']`);
    return !!layer?.querySelector("span") && Number(layer.getAttribute("data-main-rotation")) === (p.baseRotation + p.userRotation) % 360;
  }, index);
}

const at = (page: Page, index: number, x: number, y: number) =>
  page.evaluate(([i, px, py]) => window.__viewer!.clientPoint(i, px, py), [index, x, y] as const);

async function drag(page: Page, index: number, from: [number, number], to: [number, number]) {
  const a = await at(page, index, ...from);
  const b = await at(page, index, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}

const model = (page: Page) => page.evaluate(() => window.__viewer!.model());
const marks = async (page: Page, index: number) =>
  (await model(page)).pages[index].objects.filter((o): o is Markup => o.type === "underline" || o.type === "strikeout");
const selection = (page: Page) => page.evaluate(() => document.getSelection()?.toString() ?? "");
const tool = async (page: Page) => (await page.evaluate(() => window.__viewer!.editor())).tool;

const bounds = (q: readonly Point[]) => ({
  x0: Math.min(...q.map((p) => p.x)),
  x1: Math.max(...q.map((p) => p.x)),
  y0: Math.min(...q.map((p) => p.y)),
  y1: Math.max(...q.map((p) => p.y)),
});

/**
 * Where the drawn line sits on an upright line of text (user space, y up): an underline just
 * below the baseline, a strikeout through the middle of the glyphs.
 */
function expectLineOn(m: Markup, quad: Quad, baseline: number) {
  const b = bounds(quad);
  const h = b.y1 - b.y0;
  const center = m.type === "underline" ? b.y0 + 0.1 * h : b.y0 + 0.5 * h;
  if (m.type === "underline") {
    expect(center).toBeLessThan(baseline);
    expect(center).toBeGreaterThan(baseline - 6);
  } else {
    expect(center).toBeGreaterThan(baseline + 4);
    expect(center).toBeLessThan(baseline + 13);
  }
}

test("the underline and strikeout tools mark the dragged text, one quad per line", async ({ page }) => {
  const w = watch(page);
  await open(page);
  await page.keyboard.press("KeyU");
  await expect(page.getByTestId("tool-underline")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("markup-tip")).toBeVisible();

  // All three lines with the underline tool.
  await drag(page, 0, [LEFT + 1, BASELINES[0] + 8], [520, BASELINES[2] + 8]);
  let ms = await marks(page, 0);
  expect(ms).toHaveLength(1);
  expect(ms[0].type).toBe("underline");
  expect(ms[0].quads).toHaveLength(3);
  ms[0].quads.forEach((q, i) => expectLineOn(ms[0], q as Quad, BASELINES[i]));
  expect(ms[0].opacity).toBe(1);
  expect(await selection(page)).toBe("");
  expect(await tool(page)).toBe("underline");

  // The strikeout tool on the Korean line, in green.
  await page.getByTestId("tool-strikeout").click();
  await page.getByTestId("color-green").click();
  await drag(page, 0, [LEFT + 1, BASELINES[1] + 8], [520, BASELINES[1] + 8]);
  ms = await marks(page, 0);
  expect(ms.map((m) => m.type)).toEqual(["underline", "strikeout"]);
  expect(ms[1].quads).toHaveLength(1);
  expectLineOn(ms[1], ms[1].quads[0] as Quad, BASELINES[1]);
  expect(ms[1].color).toEqual([0.263, 0.627, 0.278]);

  // Away from the text nothing is made: no box, unlike the highlight.
  const depth = await page.evaluate(() => window.__viewer!.undoDepth());
  await drag(page, 0, [30, 400], [300, 300]);
  await page.mouse.click(...Object.values(await at(page, 0, 300, 200)) as [number, number]);
  expect(await marks(page, 0)).toHaveLength(2);
  expect(await page.evaluate(() => window.__viewer!.undoDepth())).toBe(depth);

  // One Undo step per drag.
  await page.keyboard.press("Control+z");
  expect((await marks(page, 0)).map((m) => m.type)).toEqual(["underline"]);
  expect(w.consoleProblems).toEqual([]);
  expect(w.external).toEqual([]);
});

test("U and X mark the selected text, also across pages; without a selection they pick the tool", async ({ page }) => {
  await open(page);
  // Select the second line with the select tool, then X.
  await drag(page, 0, [LEFT + 1, BASELINES[1] + 8], [520, BASELINES[1] + 8]);
  expect((await selection(page)).trim()).toBe("한글 본문을 복사합니다");
  await page.keyboard.press("KeyX");
  let ms = await marks(page, 0);
  expect(ms.map((m) => m.type)).toEqual(["strikeout"]);
  // The strikeout tool is now chosen and nothing is selected, as after a drag with it.
  const editor = await page.evaluate(() => window.__viewer!.editor());
  expect(editor.tool).toBe("strikeout");
  expect(editor.selected).toBeNull();
  expect(await selection(page)).toBe("");

  // The new object is edited like any other: select it, recolour and move.
  await page.keyboard.press("Escape");
  const mid = await at(page, 0, 150, BASELINES[1] + 8);
  await page.mouse.click(mid.x, mid.y);
  expect((await page.evaluate(() => window.__viewer!.editor())).selected?.objectId).toBe(ms[0].id);
  await page.getByTestId("color-black").click();
  await page.keyboard.press("ArrowRight");
  ms = await marks(page, 0);
  expect(ms[0].color).toEqual([0, 0, 0]);

  // Without a selection U picks the tool.
  await page.keyboard.press("Escape");
  await page.keyboard.press("KeyU");
  expect(await tool(page)).toBe("underline");
  await page.keyboard.press("Escape");

  // From the last line of page 1 to the first line of page 2: one underline per page, one
  // Undo step.
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=text-layer][data-ready='1']").length === 2);
  await page.evaluate(() => {
    const layers = document.querySelectorAll("[data-testid=text-layer]");
    const text = (layer: Element, last: boolean) => {
      const spans = [...layer.querySelectorAll("span:not(.markedContent)")].filter((s) => s.firstChild?.nodeType === Node.TEXT_NODE && s.textContent);
      return (last ? spans[spans.length - 1] : spans[0]).firstChild as Text;
    };
    const a = text(layers[0], true);
    const b = text(layers[1], false);
    document.getSelection()!.setBaseAndExtent(a, 0, b, b.data.length);
  });
  await page.keyboard.press("KeyU");
  const [p1, p2] = [await marks(page, 0), await marks(page, 1)];
  expect(p1.map((m) => m.type)).toEqual(["strikeout", "underline"]);
  expect(p2.map((m) => m.type)).toEqual(["underline"]);
  expectLineOn(p1[1], p1[1].quads[0] as Quad, BASELINES[2]);
  expectLineOn(p2[0], p2[0].quads[0] as Quad, BASELINES[0]);
  await page.keyboard.press("Control+z");
  expect(await marks(page, 0)).toHaveLength(1);
  expect(await marks(page, 1)).toHaveLength(0);
});

test("on an image page the tools make nothing", async ({ page }) => {
  await page.goto(`/?open=${fixtureUrl("photo.jpg")}`);
  await waitForRenders(page);
  const box = (await model(page)).pages[0].box;
  for (const key of ["KeyU", "KeyX"]) {
    await page.keyboard.press(key);
    await drag(page, 0, [box.x0 + 40, box.y1 - 40], [box.x0 + 200, box.y1 - 80]);
  }
  expect((await model(page)).pages[0].objects).toHaveLength(0);
  expect(await page.evaluate(() => window.__viewer!.dirty())).toBe(false);
});

test("lines follow the glyphs when zoomed and on rotated pages", async ({ page }) => {
  await open(page);
  await page.keyboard.press("KeyX");
  await drag(page, 0, [LEFT + 1, BASELINES[1] + 8], [520, BASELINES[1] + 8]);
  const ref = bounds((await marks(page, 0))[0].quads[0]);

  await page.getByTestId("zoom-in").click();
  await page.getByTestId("zoom-in").click();
  await waitForIdle(page);
  await showFirst(page, 0);
  await drag(page, 0, [LEFT + 1, BASELINES[1] + 8], [520, BASELINES[1] + 8]);
  const z = bounds((await marks(page, 0))[1].quads[0]);
  for (const k of ["x0", "x1", "y0", "y1"] as const) expect(Math.abs(z[k] - ref[k])).toBeLessThan(1);

  // Page 2 (/Rotate 90): the same quad in user space, so the line runs along the text.
  await page.getByTestId("fit-page").click();
  await waitForIdle(page);
  await showFirst(page, 1);
  await drag(page, 1, [LEFT + 1, BASELINES[1] + 8], [520, BASELINES[1] + 8]);
  const [r] = await marks(page, 1);
  const q = bounds(r.quads[0]);
  for (const k of ["x0", "x1", "y0", "y1"] as const) expect(Math.abs(q[k] - ref[k])).toBeLessThan(1);
  expectLineOn(r, r.quads[0] as Quad, BASELINES[1]);
});

test("writes out/m16_sample.pdf: underlines and strikeouts on pages shown at 0, 90, 180 and 270 degrees", async ({ page }) => {
  // For people to open in other viewers (docs/M16_REPORT.md): pages at /Rotate 0, 90, 0, 90;
  // the user turns the last two by 180 (180 and 270 in all).
  await open(page, ["text_select.pdf", "text_select.pdf"]);
  await expect(page.getByTestId("thumbnail")).toHaveCount(4);
  await page.getByTestId("thumbnail").nth(2).click();
  await page.getByTestId("thumbnail").nth(3).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+BracketRight");
  await page.keyboard.press("Control+BracketRight");
  await waitForIdle(page);
  expect((await model(page)).pages.map((p) => (p.baseRotation + p.userRotation) % 360)).toEqual([0, 90, 180, 270]);
  await page.getByTestId("zoom-out").click();
  await page.getByTestId("zoom-out").click();
  await waitForIdle(page);

  const colors = ["blue", "red", "black", "green"];
  for (const [index, color] of colors.entries()) {
    await showFirst(page, index);
    await page.evaluate((i) => {
      const layer = document.querySelector(`[data-testid=page][data-page-index="${i}"] [data-testid=text-layer]`)!;
      const rects = [...layer.querySelectorAll("span:not(.markedContent)")].map((s) => s.getBoundingClientRect());
      const view = document.querySelector<HTMLElement>("[data-testid=page-view]")!;
      const v = view.getBoundingClientRect();
      const cy = (Math.min(...rects.map((r) => r.top)) + Math.max(...rects.map((r) => r.bottom))) / 2;
      const cx = (Math.min(...rects.map((r) => r.left)) + Math.max(...rects.map((r) => r.right))) / 2;
      view.scrollTop += cy - (v.top + v.height / 2);
      view.scrollLeft += cx - (v.left + v.width / 2);
    }, index);
    await waitForIdle(page);
    // The first line underlined, the other two struck out, in this page's colour.
    await page.getByTestId("tool-underline").click();
    await page.getByTestId(`color-${color}`).click();
    await drag(page, index, [LEFT + 1, BASELINES[0] + 8], [400, BASELINES[0] + 8]);
    await page.getByTestId("tool-strikeout").click();
    await page.getByTestId(`color-${color}`).click();
    await drag(page, index, [LEFT + 1, BASELINES[1] + 8], [400, BASELINES[2] + 8]);
    const ms = await marks(page, index);
    expect(ms.map((m) => [m.type, m.quads.length]), `page ${index + 1}`).toEqual([
      ["underline", 1],
      ["strikeout", 2],
    ]);
  }
  page.once("dialog", (d) => void d.accept("/__out/m16_sample.pdf"));
  await page.getByTestId("save-as").click();
  await expect(page.getByTestId("saving-dialog")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__viewer!.dirty())).toBe(false);
});

test("text placed with a flipped CTM and text matrix (word-processor output) is marked too", async ({ page }) => {
  // text_tm.pdf: Korean at baseline 746 and Latin at 686, 24 pt, from x = 60, drawn through
  // `cm` and `Tm` matrices that pdf.js hands over as typed arrays. Glyph positions came out
  // as NaN there, so the lines were selected but nothing was made (user report, M16).
  await open(page, ["text_tm.pdf"]);
  const scales = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-testid=text-layer] span:not(.markedContent)")].map((s) => s.style.getPropertyValue("--scale-x")),
  );
  expect(scales.length).toBeGreaterThan(0);
  for (const v of scales) expect(Number.isFinite(Number(v)), `--scale-x ${v}`).toBe(true);

  await page.keyboard.press("KeyU");
  for (const [i, baseline] of [746, 686].entries()) {
    await drag(page, 0, [LEFT + 1, baseline + 8], [520, baseline + 8]);
    const ms = await marks(page, 0);
    expect(ms, `line ${i + 1}`).toHaveLength(i + 1);
    const b = bounds(ms[i].quads[0]);
    expect(Math.abs(b.x0 - LEFT)).toBeLessThan(1.5);
    expect(Math.abs(b.y1 - b.y0 - 24)).toBeLessThan(1.5);
    expectLineOn(ms[i], ms[i].quads[0] as Quad, baseline);
  }
});

test("the edit bar buttons mark the selected text like H, U and X", async ({ page }) => {
  await open(page);
  const pick = async (line: number) => {
    await drag(page, 0, [LEFT + 1, BASELINES[line] + 8], [520, BASELINES[line] + 8]);
    expect((await selection(page)).length, `line ${line + 1} selected`).toBeGreaterThan(0);
  };
  // One line per button; the button press keeps the selection and marks it, and its tool
  // stays chosen (Esc goes back to the select tool for the next selection).
  for (const [line, name] of (["underline", "strikeout", "highlight"] as const).entries()) {
    await pick(line);
    await page.getByTestId(`tool-${name}`).click();
    await expect(page.getByTestId(`tool-${name}`)).toHaveAttribute("aria-pressed", "true");
    expect(await tool(page)).toBe(name);
    expect(await selection(page)).toBe("");
    if (line < 2) await page.keyboard.press("Escape");
  }
  const objects = (await model(page)).pages[0].objects;
  expect(objects.map((o) => o.type)).toEqual(["underline", "strikeout", "highlight"]);
  objects.forEach((o, i) => {
    if (!("quads" in o)) throw new Error("no quads");
    expect(bounds(o.quads[0]).y0).toBeLessThan(BASELINES[i]);
    expect(bounds(o.quads[0]).y1).toBeGreaterThan(BASELINES[i]);
  });
  // The chosen tool goes on marking with a drag.
  await drag(page, 0, [LEFT + 1, BASELINES[0] + 8], [200, BASELINES[0] + 8]);
  expect((await model(page)).pages[0].objects.map((o) => o.type)).toEqual(["underline", "strikeout", "highlight", "highlight"]);

  // Without a text selection a button only picks its tool.
  await page.getByTestId("tool-underline").click();
  expect(await tool(page)).toBe("underline");
  expect((await model(page)).pages[0].objects).toHaveLength(4);
});
