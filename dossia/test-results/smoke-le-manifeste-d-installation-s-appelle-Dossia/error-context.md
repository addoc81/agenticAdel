# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: smoke.spec.ts >> le manifeste d'installation s'appelle Dossia
- Location: e2e/smoke.spec.ts:15:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("la page de connexion affiche Dossia et un champ e-mail", async ({ page }) => {
  4  |   await page.goto("/connexion");
  5  |   await expect(page.getByRole("heading", { name: "Dossia" })).toBeVisible();
  6  |   await expect(page.getByLabel("E-mail")).toBeVisible();
  7  |   await expect(page.getByText("Accès sur invitation uniquement.")).toBeVisible();
  8  | });
  9  | 
  10 | test("sans connexion, l'accueil renvoie vers /connexion", async ({ page }) => {
  11 |   await page.goto("/");
  12 |   await expect(page).toHaveURL(/\/connexion$/);
  13 | });
  14 | 
  15 | test("le manifeste d'installation s'appelle Dossia", async ({ request }) => {
> 16 |   const m = await (await request.get("/manifest.webmanifest")).json();
     |             ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  17 |   expect(m.name).toBe("Dossia");
  18 | });
  19 | 
```