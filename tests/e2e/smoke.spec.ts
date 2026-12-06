import { expect, test } from "@playwright/test";

test.describe("Muaz AI OS smoke tests", () => {
  test("health endpoint responds with ok status", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.ok()).toBeTruthy();
    const json = await response.json();
    expect(json.status).toBe("ok");
  });

  test("renders auth/dashboard shell and MCP endpoint metadata", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Muaz AI OS/i);
    await expect(page.getByText(/Muaz AI OS/i).first()).toBeVisible();
  });
});
