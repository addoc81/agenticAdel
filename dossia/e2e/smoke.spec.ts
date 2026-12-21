import { expect, test } from "@playwright/test";

test("la page de connexion affiche Dossia et un champ e-mail", async ({ page }) => {
  await page.goto("/connexion");
  await expect(page.getByRole("heading", { name: "Dossia" })).toBeVisible();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(page.getByText("Accès sur invitation uniquement.")).toBeVisible();
});

test("sans connexion, l'accueil renvoie vers /connexion", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/connexion$/);
});

test("le manifeste d'installation s'appelle Dossia", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.name).toBe("Dossia");
});

test("le manifeste déclare la cible de partage Android", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.share_target.action).toBe("/api/share");
  expect(m.share_target.method).toBe("POST");
  expect(m.display).toBe("standalone");
});

test("le service worker est servi en JavaScript", async ({ request }) => {
  const r = await request.get("/sw.js");
  expect(r.ok()).toBe(true);
  expect(r.headers()["content-type"]).toContain("javascript");
  expect(await r.text()).toContain("notificationclick");
});

test("les icônes d'installation existent", async ({ request }) => {
  expect((await request.get("/icons/icon-192.png")).ok()).toBe(true);
  expect((await request.get("/icons/icon-512.png")).ok()).toBe(true);
});
