import { test, expect } from "@playwright/test";

test("préparer une partie et réaliser une interaction privée", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Le Loup-Garou" })).toBeVisible();
  await expect(page.locator("#player-count")).toHaveText("8");
  await expect(page.locator("#exchange-duration")).toHaveValue("60");

  await page.locator("#start").click();
  await expect(page.locator(".phase-chip")).toHaveText("PRÉPARATION");
  await page.locator("#begin-night").click();
  await expect(page.locator(".phase-chip")).toHaveText("LA NUIT");
  await expect(page.locator("#interact")).toBeVisible();

  await page.locator("#interact").click();
  await expect(page.locator(".lg-private-screen")).toBeVisible();
  await expect(page.locator("[data-choice]").first()).toBeVisible();
  await page.locator("[data-choice]").first().click();
  await page.locator("[data-next]").click();
  await expect(page.locator("[data-return]")).toBeVisible();
  await page.locator("[data-return]").click();

  await expect(page.locator(".phase-chip")).toHaveText("LA NUIT");
  await expect(page.locator("#werewolf-app")).toContainText("MAÎTRE DU JEU");
});

test("refuser une composition avec des prénoms en double", async ({ page }) => {
  await page.goto("/");
  await page.locator("#names").fill("Alex\nAlex\nCamille\nLéo\nManon\nSarah\nTom\nZoé");
  await page.locator("#start").click();
  await expect(page.locator("#status")).toContainText("Chaque joueur doit avoir un prénom différent");
  await expect(page.locator(".setup-shell")).toBeVisible();
});


test("sauvegarder puis reprendre une partie après actualisation", async ({ page }) => {
  await page.goto("/");
  await page.locator("#start").click();
  const saved = await page.evaluate(() => localStorage.getItem("tsnt-games-loup-garou-session"));
  expect(saved).toBeTruthy();
  await page.reload();
  await expect(page.locator("#resume-game")).toBeVisible();
  await page.locator("#resume-game").click();
  await expect(page.locator(".phase-chip")).toHaveText("PRÉPARATION");
  await expect(page.locator("#begin-night")).toBeVisible();
});
