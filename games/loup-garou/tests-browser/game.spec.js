import { test, expect } from "@playwright/test";

async function enterComposition(page, players = ["Alex", "Camille", "Léo", "Manon", "Noah", "Sarah", "Tom", "Zoé"]) {
  await page.goto("/games/loup-garou/");
  await expect(page.locator("#next-to-composition")).toBeVisible();
  for (let i = 0; i < players.length; i++) {
    if (i >= 5) await page.locator("#add-player").click();
    await page.locator('[data-player-name="' + i + '"]').fill(players[i]);
  }
  await page.locator("#next-to-composition").click();
}

test("installer les joueurs, distribuer les rôles en privé puis commencer une interaction", async ({ page }) => {
  await enterComposition(page);
  await expect(page.getByRole("heading", { name: "Composer la partie" })).toBeVisible();
  await expect(page.locator("#exchange-duration")).toHaveValue("60");
  await page.locator("#start").click();
  await expect(page.locator(".distribution-shell")).toBeVisible();
  await expect(page.locator(".distribution-player h2")).toHaveText("Alex");
  await expect(page.locator("#reveal-role")).toHaveText("Dévoiler mon rôle");
  await page.locator("#reveal-role").click();
  await expect(page.locator(".distribution-role h3")).toBeVisible();
  await expect(page.locator("#hide-and-next")).toBeVisible();
  await page.locator("#hide-and-next").click();
  await expect(page.locator(".distribution-player h2")).toHaveText("Camille");
  await expect(page.locator(".distribution-role")).toHaveCount(0);
  for (let i = 1; i < 8; i++) {
    await page.locator("#reveal-role").click();
    await page.locator("#hide-and-next").click();
  }
  await expect(page.locator("#finish-distribution")).toBeVisible();
  await page.locator("#finish-distribution").click();
  await expect(page.locator(".phase-chip")).toHaveText("PRÉPARATION");
  await page.locator("#begin-night").click();
  await expect(page.locator(".phase-chip")).toHaveText("LA NUIT");
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(horizontalOverflow).toBe(false);
  // Après la distribution, seul le narrateur utilise le téléphone.
  await expect(page.locator(".table-legend")).toContainText("Narrateur uniquement");
  if (await page.locator("#start-seer").count()) {
    await page.locator("#start-seer").click();
    const seerActorId = await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("tsnt-games-loup-garou-session"));
      const action = saved?.game?.nightQueue?.[saved.game.nightIndex];
      return action?.actorIds?.[0] || null;
    });
    const target = page.locator(".player-seat").filter({ has: page.locator(":not(:text-is(\"\") )") });
    await page.locator('.player-seat:not([data-player="' + seerActorId + '"])').first().click();
    await expect(page.locator(".info-modal")).toBeVisible();
    await expect(page.locator(".seer-private-note")).toContainText("uniquement à la Voyante");
    await page.locator(".close-modal").click();
  } else if (await page.locator("#witch-yes").count()) {
    await page.locator("#witch-yes").click();
    await expect(page.locator("#witch-save, #witch-kill, #witch-finish").first()).toBeVisible();
    await page.locator("#witch-finish").click();
  } else if (await page.locator("#interact").count()) {
    await page.locator("#interact").click();
    await expect(page.locator(".lg-private-screen")).toBeVisible();
    await expect(page.locator(".lg-private-intro")).toContainText("sélectionne son choix ici");
    for (let step = 0; step < 8 && !(await page.locator("[data-return]").count()); step++) {
      if (await page.locator("[data-choice]").count()) await page.locator("[data-choice]").first().click();
      if (await page.locator("[data-next]").count()) await page.locator("[data-next]").click();
      else break;
    }
    await expect(page.locator("[data-return]")).toBeVisible();
    await page.locator("[data-return]").click();
  } else {
    await expect(page.locator("#skip")).toBeVisible();
    await page.locator("#skip").click();
    await expect(page.locator(".phase-chip")).toHaveText("LA NUIT");
  }
});

test("refuser les prénoms en double et permettre de retirer une place", async ({ page }) => {
  await page.goto("/games/loup-garou/");
  await page.locator('[data-player-name="0"]').fill("Alex");
  await page.locator('[data-player-name="1"]').fill("Alex");
  await page.locator('[data-player-name="2"]').fill("Camille");
  await page.locator('[data-player-name="3"]').fill("Léo");
  await page.locator('[data-player-name="4"]').fill("Manon");
  await page.locator("#next-to-composition").click();
  await expect(page.locator("#roster-status")).toContainText("Chaque joueur doit avoir un prénom différent");
  await page.locator('[data-player-name="1"]').fill("Baptiste");
  await page.locator("#next-to-composition").click();
  await expect(page.locator("#start")).toBeEnabled();
});

test("sauvegarder puis reprendre une partie après actualisation pendant la distribution", async ({ page }) => {
  await enterComposition(page);
  await page.locator("#start").click();
  await page.locator("#reveal-role").click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tsnt-games-loup-garou-session")));
  expect(saved.distributionInProgress).toBe(true);
  expect(saved.distributionRevealed).toBe(true);
  await page.reload();
  await expect(page.locator("#resume-game")).toBeVisible();
  await page.locator("#resume-game").click();
  await expect(page.locator(".distribution-role h3")).toBeVisible();
});

test("la navigation TSNT-2.0 expose le lancement de TSNT Games", async ({ page }) => {
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator('button[data-page="games"]')).toHaveText("TSNT Games");
  await expect(page.locator("#page-games a[href='./games/loup-garou/']")).toContainText("Ouvrir le Loup-Garou");
});
