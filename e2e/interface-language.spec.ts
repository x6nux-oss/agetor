import { test, expect } from "./fixtures";
import { gotoApp, openSettingsGeneral } from "./helpers";

test.use({ locale: "en-US" });

test("the language changes live, updates accessible labels, and survives reload", async ({ page, backend }) => {
  await gotoApp(page, backend.bootBase);
  const dialog = await openSettingsGeneral(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const language = dialog.locator("#ui-language");
  await expect(language).toHaveValue("system");
  await page.evaluate(() => { document.body.dataset.languageTestDocument = "same"; });

  await language.selectOption("zh-CN");
  await expect(dialog.getByRole("heading", { name: "设置", exact: true })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "界面语言", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.locator("body")).toHaveAttribute("data-language-test-document", "same");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await page.getByRole("banner").getByRole("button", { name: "设置", exact: true }).click();
  await expect(language).toHaveValue("zh-CN");

  await language.selectOption("en");
  await expect(dialog.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
