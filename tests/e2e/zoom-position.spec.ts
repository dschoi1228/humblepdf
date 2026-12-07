// Zooming keeps the place in the document: the point at the top of the view stays there, also
// when zooming out shortens the document below the old scroll position (user report).
import { expect, test, type Page } from "@playwright/test";
import { fixtureUrl, waitForIdle, waitForRenders } from "./helpers";

const current = (page: Page) => page.evaluate(() => window.__viewer!.view().currentPage);

async function goTo(page: Page, n: number) {
  const input = page.getByTestId("page-input");
  await input.fill(String(n));
  await input.press("Enter");
  await input.evaluate((el) => (el as HTMLElement).blur());
  await waitForIdle(page);
}

for (const where of ["middle", "end"] as const) {
  test(`zooming in and out keeps the page in view (${where} of a long document)`, async ({ page }) => {
    await page.goto(`/?open=${fixtureUrl("pages_300.pdf")}`);
    await waitForRenders(page);
    await waitForIdle(page);
    const target = where === "middle" ? 150 : 290;
    await goTo(page, target);
    expect(await current(page)).toBe(target - 1);

    for (let i = 0; i < 4; i++) {
      await page.getByTestId("zoom-in").click();
      await waitForIdle(page);
      expect(await current(page), `zoom in ${i + 1}`).toBe(target - 1);
    }
    for (let i = 0; i < 6; i++) {
      await page.getByTestId("zoom-out").click();
      await waitForIdle(page);
      expect(await current(page), `zoom out ${i + 1}`).toBe(target - 1);
    }
  });
}

test("Ctrl+wheel zoom out keeps the point under the cursor", async ({ page }) => {
  await page.goto(`/?open=${fixtureUrl("pages_300.pdf")}`);
  await waitForRenders(page);
  await waitForIdle(page);
  await goTo(page, 150);
  for (let i = 0; i < 3; i++) await page.getByTestId("zoom-in").click();
  await waitForIdle(page);
  const view = (await page.getByTestId("page-view").boundingBox())!;
  const x = view.x + view.width / 2;
  const y = view.y + view.height / 2;
  const before = await page.evaluate(([cx, cy]) => window.__viewer!.userPoint(149, cx, cy), [x, y] as const);
  await page.mouse.move(x, y);
  await page.keyboard.down("Control");
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel(0, 100);
    await waitForIdle(page);
  }
  await page.keyboard.up("Control");
  const after = await page.evaluate(([cx, cy]) => window.__viewer!.userPoint(149, cx, cy), [x, y] as const);
  expect(Math.abs(after.x - before.x)).toBeLessThan(3);
  expect(Math.abs(after.y - before.y)).toBeLessThan(3);
});
