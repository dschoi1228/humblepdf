// M18: moving between pages with the keyboard in the thumbnail panel (SPEC 6.2, D53).
import { expect, test, type Page } from "@playwright/test";
import { fixtureUrl, waitForIdle, waitForRenders, watch } from "./helpers";

async function open(page: Page, files: string[]) {
  await page.goto(`/?open=${files.map(fixtureUrl).join(",")}`);
  await waitForRenders(page);
  await waitForIdle(page);
}

const thumb = (page: Page, n: number) => page.getByTestId("thumbnail").filter({ hasText: new RegExp(`^${n}쪽$`) });
const selected = (page: Page) => page.evaluate(() => window.__viewer!.selected());
const current = (page: Page) => page.evaluate(() => window.__viewer!.view().currentPage);
/** 1-based number of the page whose thumbnail has the focus, or null. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const id = (document.activeElement as HTMLElement | null)?.dataset.pageId;
    const i = window.__viewer!.model().pages.findIndex((p) => p.id === id);
    return i < 0 ? null : i + 1;
  });
/** How far the top of page `index` is from the top of the view (px). */
async function pageOffset(page: Page, index: number) {
  const view = (await page.getByTestId("page-view").boundingBox())!;
  const p = (await page.locator(`[data-testid=page][data-page-index="${index}"]`).boundingBox())!;
  return p.y - view.y;
}

test("arrows and Home/End move between pages like a click; Shift selects a range", async ({ page }) => {
  const w = watch(page);
  await open(page, ["rotated.pdf"]);
  const depth = await page.evaluate(() => window.__viewer!.undoDepth());
  await thumb(page, 1).click();
  expect(await focused(page)).toBe(1);

  // Down twice: page 3 is the only one selected, at the top of the view, and focused.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(await selected(page)).toEqual(["3"]);
  expect(await focused(page)).toBe(3);
  await expect.poll(() => current(page)).toBe(2);
  await waitForIdle(page);
  expect(Math.abs((await pageOffset(page, 2)) - 12)).toBeLessThan(3);

  // Left and right do the same; the ends stop.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  expect(await selected(page)).toEqual(["1"]);
  await page.keyboard.press("ArrowUp");
  expect(await selected(page)).toEqual(["1"]);
  await page.keyboard.press("ArrowRight");
  expect(await selected(page)).toEqual(["2"]);
  await page.keyboard.press("End");
  expect(await selected(page)).toEqual(["5"]);
  expect(await focused(page)).toBe(5);
  await page.keyboard.press("ArrowDown");
  expect(await selected(page)).toEqual(["5"]);
  await page.keyboard.press("Home");
  expect(await selected(page)).toEqual(["1"]);
  await expect.poll(() => current(page)).toBe(0);

  // Shift grows the range from the anchor and shrinks it back.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  expect(await selected(page)).toEqual(["2", "3", "4"]);
  await page.keyboard.press("Shift+ArrowUp");
  expect(await selected(page)).toEqual(["2", "3"]);
  expect(await focused(page)).toBe(3);

  // Moving changes nothing in the document.
  expect(await page.evaluate(() => window.__viewer!.dirty())).toBe(false);
  expect(await page.evaluate(() => window.__viewer!.undoDepth())).toBe(depth);

  // The selected range is what Delete removes.
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("thumbnail")).toHaveCount(3);
  expect(w.external).toEqual([]);
  expect(w.consoleProblems).toEqual([]);
});

test("in a long document End reaches the last thumbnail", async ({ page }) => {
  await open(page, ["pages_300.pdf"]);
  await thumb(page, 1).click();
  await page.keyboard.press("End");
  expect(await selected(page)).toEqual(["300"]);
  expect(await focused(page)).toBe(300);
  await expect(thumb(page, 300)).toBeInViewport();
  await expect(page.locator('[data-testid=page][data-page-index="299"]')).toBeInViewport();
  await page.keyboard.press("ArrowUp");
  expect(await focused(page)).toBe(299);
  await page.keyboard.press("Home");
  expect(await focused(page)).toBe(1);
  await expect(thumb(page, 1)).toBeInViewport();
});

test("in the thumbnails the arrows move pages, not the selected object", async ({ page }) => {
  await open(page, ["rotated.pdf"]);
  // A rectangle on page 1, selected.
  await page.keyboard.press("KeyR");
  const a = await page.evaluate(() => window.__viewer!.clientPoint(0, 100, 600));
  const b = await page.evaluate(() => window.__viewer!.clientPoint(0, 200, 500));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  const rectOf = () => page.evaluate(() => JSON.stringify(window.__viewer!.model().pages[0].objects[0]));
  const before = await rectOf();
  expect((await page.evaluate(() => window.__viewer!.editor())).selected).not.toBeNull();

  await thumb(page, 1).click();
  await page.keyboard.press("ArrowDown");
  expect(await selected(page)).toEqual(["2"]);
  expect(await rectOf()).toBe(before);

  // Back in the page: the arrows nudge the selected object again.
  await page.keyboard.press("Home");
  await expect.poll(() => current(page)).toBe(0);
  await waitForIdle(page);
  const mid = await page.evaluate(() => window.__viewer!.clientPoint(0, 150, 550));
  await page.mouse.click(mid.x, mid.y);
  expect((await page.evaluate(() => window.__viewer!.editor())).selected).not.toBeNull();
  await page.keyboard.press("ArrowRight");
  expect(await rectOf()).not.toBe(before);
});
