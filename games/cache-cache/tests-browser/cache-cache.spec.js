import { test, expect } from "@playwright/test";

test("interface mobile : réglages des deux modes et des équipes", async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto("./");
  await expect(page.getByRole("heading", { name:"Prêts à vous cacher ?" })).toBeVisible();
  await expect(page.locator("#cache-map")).toBeVisible();
  await page.locator("#game-mode").selectOption("infected");
  await expect(page.locator("#infected-count-wrap")).toBeVisible();
  await page.locator("#play-style").selectOption("teams");
  await expect(page.locator("#team-count-wrap")).toBeVisible();
  await expect(page.locator("#hunter-team-count-wrap")).toBeHidden();
  await page.locator("#game-mode").selectOption("classic");
  await expect(page.locator("#hunter-team-count-wrap")).toBeVisible();
  const map = await page.locator("#cache-map").boundingBox();
  expect(map.height).toBeGreaterThan(280);
});

test("partie multi-téléphones : création, GPS, rôles et lancement", async ({ browser, page }) => {
  const hostPage = page;
  await hostPage.setViewportSize({ width:1280, height:900 });
  await hostPage.goto("./");
  await hostPage.locator("#expected-players").fill("3");
  await hostPage.locator("#draw-zone").click();
  const map = await hostPage.locator("#cache-map").boundingBox();
  const centerX = map.x + map.width / 2;
  const centerY = map.y + map.height / 2;
  await hostPage.mouse.click(centerX - 120, centerY - 100);
  await hostPage.mouse.click(centerX + 120, centerY - 100);
  await hostPage.mouse.click(centerX + 120, centerY + 100);
  await hostPage.mouse.click(centerX - 120, centerY + 100);
  await hostPage.locator("#draw-zone").click();
  await hostPage.locator("#create-room").click();
  await expect(hostPage.locator("#room-panel")).toBeVisible();
  const code = await hostPage.locator("#room-code").textContent();
  expect(code.trim()).toHaveLength(8);

  const players = [];
  for (const name of ["Test mobile 1","Test mobile 2","Test mobile 3"]) {
    const context = await browser.newContext({ viewport:{ width:390, height:844 } });
    await context.grantPermissions(["geolocation"], { origin:"http://127.0.0.1:4173" });
    await context.setGeolocation({ latitude:46.036, longitude:4.066, accuracy:5 });
    const playerPage = await context.newPage();
    await playerPage.goto("./");
    await playerPage.locator("#join-code").fill(code.trim());
    await playerPage.locator("#join-name").fill(name);
    await playerPage.locator("#location-consent").check();
    await playerPage.locator("#join-room").click();
    await expect(playerPage.locator("#room-panel")).toBeVisible();
    await playerPage.locator("#enable-gps").click();
    await expect(playerPage.locator("#gps-warning")).toContainText("GPS actif", { timeout:20000 });
    players.push({ context, page:playerPage });
  }

  await expect(hostPage.locator("#room-players .cache-player")).toHaveCount(3);
  await hostPage.locator("#assign-online").click();
  for (const player of players) {
    await expect(player.page.locator("#ready-toggle")).toBeVisible({ timeout:15000 });
    await player.page.locator("#ready-toggle").click();
  }
  await expect(hostPage.locator("#start-game")).toBeVisible({ timeout:20000 });
  hostPage.on("dialog", dialog => dialog.accept());
  await hostPage.locator("#start-game").click();
  await expect(hostPage.locator("#room-status")).toContainText("Partie en cours");
  for (const player of players) {
    await expect(player.page.locator("#role-card")).toContainText(/Chasseur|Joueur caché/, { timeout:15000 });
  }
  await hostPage.locator("#finish-game").click();
  for (const player of players) await player.context.close();
});
