import type { Page } from "@playwright/test"
import { expect, test } from "@playwright/test"

import { emptyFixture } from "./fixtures/empty-states"
import rateLimits from "./fixtures/rate-limits.json" with { type: "json" }

const settings = "/api/v1/settings/rate-limit"
const usage = `${settings}/usage`
const rules = "/settings?section=rules"

const panel = (page: Page) => page.getByRole("region", { name: "Лимиты вопросов и токенов" })

test("admin saves validated limits and refreshes usage without discarding edits", async ({ context, page }) => {
  const local = await emptyFixture(context)
  local.overrides["/api/v1/auth/me"] = { id: "admin", username: "admin", role: "admin", is_active: true }
  const writes: unknown[] = []
  let fail = true
  await page.route(`**${settings}`, async (route) => {
    if (route.request().method() !== "PUT") {
      return route.fallback()
    }
    const body = route.request().postDataJSON()
    writes.push(body)
    const headers = { "Access-Control-Allow-Origin": "*" }
    if (fail) {
      return route.fulfill({ status: 503, headers, json: { detail: "Database unavailable" } })
    }
    local.overrides[settings] = body
    local.overrides[usage] = {
      ...rateLimits[usage],
      requests: { limit: 75, used: 79, reserved: 0, remaining: 0 },
    }
    return route.fulfill({ headers, json: body })
  })
  await page.goto(rules)
  const form = panel(page)
  const field = form.locator("input[name=system_requests_per_day]")
  const save = form.getByRole("button", { name: "Сохранить лимиты" })
  await expect(field).toHaveValue("100")
  await expect(form.locator("input[name=user_requests_per_minute]")).toHaveValue("3")
  await field.fill("2.7")
  await expect(form.getByText(/Введите целое число/)).toBeVisible()
  await expect(save).toBeDisabled()
  await field.fill("75")
  local.failures.add(usage)
  await form.getByRole("button", { name: "Обновить" }).click()
  await expect(form.getByText(/Статистика недоступна/)).toBeVisible()
  await expect(form.getByText("Входные токены", { exact: true })).toHaveCount(0)
  await expect(field).toHaveValue("75")
  local.failures.clear()
  expect(writes).toEqual([])
  await save.click()
  await expect(form.getByText(/Не удалось сохранить/)).toBeVisible()
  await expect(field).toHaveValue("75")
  fail = false
  await save.click()
  await expect(form.getByText(/105%.*Лимит исчерпан/)).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[1]).toEqual({ ...rateLimits[settings], system_requests_per_day: 75 })
  await page.reload()
  await expect(field).toHaveValue("75")
  expect(local.unexpected).toEqual([])
})

test("viewer cannot load limits through a direct link", async ({ page, context }) => {
  const local = await emptyFixture(context)
  local.overrides["/api/v1/auth/me"] = { id: "viewer", username: "viewer", role: "viewer", is_active: true }
  await page.goto(rules)
  await expect(page.getByRole("heading", { name: "Недостаточно прав для этого раздела" })).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
  expect(local.requested.has(settings)).toBe(false)
  expect(local.requested.has(usage)).toBe(false)
})

test("settings failure keeps the snapshot visible and supports retry", async ({ page, context }) => {
  const local = await emptyFixture(context)
  local.failures.add(settings)
  await page.goto(rules)
  const form = panel(page)
  await expect(form.getByText("Не удалось загрузить настройки.")).toBeVisible()
  await expect(form.getByRole("button", { name: "Сохранить лимиты" })).toHaveCount(0)
  await expect(form.getByText(/79%/)).toBeVisible()
  local.failures.clear()
  await form.getByRole("button", { name: "Повторить" }).click()
  await expect(form.locator("input")).toHaveCount(6)
})

for (const width of [1399, 1049, 390]) {
  for (const theme of ["light", "dark"]) {
    test(`superadmin usage ${width}px ${theme}`, async ({ page, context }, testInfo) => {
      const local = await emptyFixture(context, theme)
      await page.setViewportSize({ width, height: 900 })
      await page.goto(rules)
      const form = panel(page)
      await expect(form.locator("input")).toHaveCount(6)
      await expect(form.getByRole("article")).toHaveCount(4)
      await expect(form.getByText(/79%.*В пределах лимита/)).toBeVisible()
      await expect(form.getByText(/80%.*Почти исчерпан/)).toBeVisible()
      await expect(form.getByText(/100%.*Лимит исчерпан/)).toBeVisible()
      await expect(form.getByText(/Сброс.*07:00/)).toBeVisible()
      await expect(form.getByRole("article", { name: "Входные токены" })).toContainText(/20\s000/)
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const box = await form.boundingBox()
      if (!box) {
        throw new Error("Limits form is hidden")
      }
      await page.screenshot({
        path: testInfo.outputPath(`limits-${width}-${theme}.png`),
        animations: "disabled",
        fullPage: true,
        clip: { x: 0, y: 0, width, height: Math.ceil(box.y + box.height + 28) },
      })
      const minute = form.locator("input[name=user_requests_per_minute]")
      await minute.fill("4")
      await page.keyboard.press("Tab")
      await expect(form.locator("input[name=user_requests_per_day]")).toBeFocused()
      await page.getByRole("navigation", { name: "Разделы настроек" }).getByText("Темы сообщений").click()
      await expect(form).toBeHidden()
      local.failures.add(usage)
      await page.getByRole("navigation", { name: "Разделы настроек" }).getByText("Правила и лимиты").click()
      await expect(form.getByText(/Статистика недоступна/)).toBeVisible()
      await expect(minute).toHaveValue("4")
      expect(local.unexpected).toEqual([])
    })
  }
}
