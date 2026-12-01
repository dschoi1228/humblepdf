// M17: following the links of a PDF (SPEC 6.2, D52). links.pdf page 1 has six 24 pt lines at
// x = 60, each under a link: web address (baseline 760), page 3 /XYZ top 300 (710), named
// destination "chapter2" = page 2 /FitH 500 (660), javascript: (610), NextPage (560) and
// mailto: (510). Page 2 (/Rotate 90) links back to page 1 (/Fit) from its line at 760;
// page 3 has a line at baseline 300.
import { expect, test, type Page } from "@playwright/test";
import { fixtureUrl, waitForIdle, waitForRenders, watch } from "./helpers";

const LINE = { web: 760, page3: 710, chapter2: 660, script: 610, next: 560, mail: 510 };

async function open(page: Page) {
  await page.goto(`/?open=${fixtureUrl("links.pdf")}`);
  await waitForRenders(page);
  await waitForIdle(page);
  await expect(page.locator('[data-testid=page][data-page-index="0"]')).toHaveAttribute("data-links", "6");
}

const at = (page: Page, index: number, x: number, y: number) =>
  page.evaluate(([i, px, py]) => window.__viewer!.clientPoint(i, px, py), [index, x, y] as const);

/** Brings page `index` into view and waits for its text layer and links. */
async function show(page: Page, index: number, links: number) {
  const input = page.getByTestId("page-input");
  await input.fill(String(index + 1));
  await input.press("Enter");
  await input.evaluate((el) => (el as HTMLElement).blur());
  await waitForIdle(page);
  const slot = page.locator(`[data-testid=page][data-page-index="${index}"]`);
  await expect(slot).toHaveAttribute("data-links", String(links));
  await expect(slot.locator("[data-testid=text-layer][data-ready='1']")).toHaveCount(1);
}

/** Clicks the line at `baseline` on page `index`, 60 pt into it. */
async function clickLine(page: Page, index: number, baseline: number) {
  const p = await at(page, index, 120, baseline + 8);
  await page.mouse.click(p.x, p.y);
}

const current = (page: Page) => page.evaluate(() => window.__viewer!.view().currentPage);
const opened = (page: Page) => page.evaluate(() => window.__openedLinks ?? []);
/** How far below the top of the view a point of page `index` is (px). */
async function belowTop(page: Page, index: number, x: number, y: number) {
  const view = (await page.getByTestId("page-view").boundingBox())!;
  return (await at(page, index, x, y)).y - view.y;
}

test("a web or mail link opens only after the address is confirmed; other addresses never", async ({ page }) => {
  const w = watch(page);
  await open(page);
  await show(page, 0, 6);
  const dialog = page.getByTestId("link-dialog");

  // The pointer shows a hand and the address over the link.
  const over = await at(page, 0, 120, LINE.web + 8);
  await page.mouse.move(over.x, over.y);
  const layer = page.locator('[data-testid=page][data-page-index="0"] [data-testid=text-layer]');
  await expect(layer).toHaveAttribute("data-over-link", "1");
  await expect(layer).toHaveAttribute("title", "https://example.com/humblepdf");

  // Cancel: nothing is opened.
  await clickLine(page, 0, LINE.web);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("link-url")).toHaveText("https://example.com/humblepdf");
  await dialog.getByTestId("link-cancel").click();
  await expect(dialog).toHaveCount(0);
  expect(await opened(page)).toEqual([]);

  // Open: handed to the system once.
  await clickLine(page, 0, LINE.web);
  await dialog.getByTestId("link-open").click();
  await expect(dialog).toHaveCount(0);
  expect(await opened(page)).toEqual(["https://example.com/humblepdf"]);

  await clickLine(page, 0, LINE.mail);
  await expect(dialog.getByTestId("link-url")).toHaveText("mailto:someone@example.com");
  await dialog.getByTestId("link-open").click();
  await expect(dialog).toHaveCount(0);
  expect(await opened(page)).toEqual(["https://example.com/humblepdf", "mailto:someone@example.com"]);

  // A script address: refused with a message, no dialog.
  await clickLine(page, 0, LINE.script);
  await expect(page.getByText("이 링크는 열 수 없습니다.", { exact: false })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await opened(page)).toHaveLength(2);
  // Following links changes nothing in the document.
  expect(await page.evaluate(() => window.__viewer!.dirty())).toBe(false);
  expect(w.external).toEqual([]);
  expect(w.consoleProblems).toEqual([]);
});

test("links inside the document go to their page and place, also zoomed, rotated and after edits", async ({ page }) => {
  await open(page);
  await page.getByTestId("zoom-in").click();
  await waitForIdle(page);
  await show(page, 0, 6);

  // Page 3, the last one: the view ends at its bottom, so its point y = 300 is in view
  // (it cannot reach the top).
  await clickLine(page, 0, LINE.page3);
  await expect.poll(() => current(page)).toBe(2);
  await waitForIdle(page);
  const viewH = (await page.getByTestId("page-view").boundingBox())!.height;
  const y300 = await belowTop(page, 2, 60, 300);
  expect(y300).toBeGreaterThan(0);
  expect(y300).toBeLessThan(viewH);

  // A named destination: page 2 (shown at 90 degrees), y = 500 at the top.
  await show(page, 0, 6);
  await clickLine(page, 0, LINE.chapter2);
  await expect.poll(() => current(page)).toBe(1);
  await waitForIdle(page);
  expect(Math.abs((await belowTop(page, 1, 0, 500)) - 12)).toBeLessThan(3);

  // From the sideways page back to the top of page 1.
  await show(page, 1, 1);
  await clickLine(page, 1, 760);
  await expect.poll(() => current(page)).toBe(0);
  await waitForIdle(page);
  const top = (await page.locator('[data-testid=page][data-page-index="0"]').boundingBox())!;
  expect(Math.abs(top.y - (await page.getByTestId("page-view").boundingBox())!.y - 12)).toBeLessThan(3);

  // NextPage.
  await show(page, 0, 6);
  await clickLine(page, 0, LINE.next);
  await expect.poll(() => current(page)).toBe(1);

  // Page 2 deleted: page 3 is now the second page and the named destination is gone.
  await page.getByTestId("thumbnail").nth(1).click();
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("thumbnail")).toHaveCount(2);
  await show(page, 0, 6);
  await clickLine(page, 0, LINE.chapter2);
  await expect(page.getByText("링크가 가리키는 쪽이 지금 문서에 없습니다.")).toBeVisible();
  await clickLine(page, 0, LINE.page3);
  await expect.poll(() => current(page)).toBe(1);
});

test("a drag over a link selects text; tools and objects come before links", async ({ page }) => {
  await open(page);
  await show(page, 0, 6);
  const dialog = page.getByTestId("link-dialog");

  // Dragging along the linked line selects its text and follows nothing.
  const a = await at(page, 0, 61, LINE.web + 8);
  const b = await at(page, 0, 250, LINE.web + 8);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  expect((await page.evaluate(() => document.getSelection()?.toString() ?? "")).length).toBeGreaterThan(5);
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The rectangle tool draws over the link instead of following it.
  await page.keyboard.press("KeyR");
  await clickLine(page, 0, LINE.web);
  await expect(dialog).toHaveCount(0);
  const [rect] = (await page.evaluate(() => window.__viewer!.model())).pages[0].objects;
  expect(rect.type).toBe("rect");

  // With the select tool, a click on that rectangle selects it; the link under it waits.
  await page.keyboard.press("Escape");
  await clickLine(page, 0, LINE.web);
  await expect(dialog).toHaveCount(0);
  expect((await page.evaluate(() => window.__viewer!.editor())).selected?.objectId).toBe(rect.id);
  expect(await opened(page)).toEqual([]);
});
