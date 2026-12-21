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
