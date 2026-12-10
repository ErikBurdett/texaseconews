import { expect, test } from "@playwright/test";

test("internal navigation updates search metadata and clears error-page directives", async ({ page }) => {
  await page.goto("/missing-business-page");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await page.locator('.footer-links a[href="/places"]').click();
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://texasbusiness.news/places");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Texas cities/);
  await page.getByLabel("Search a place or county").fill("Wildorado");
  await page.locator('a[href="/county/oldham/city/wildorado"]').click();
  await expect(page).toHaveTitle("Wildorado, Oldham County Business News | TexasBusiness.News");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://texasbusiness.news/county/oldham/city/wildorado");
});
