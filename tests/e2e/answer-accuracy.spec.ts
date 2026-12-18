import { expect, test } from "@playwright/test"

import { emptyFixture } from "./fixtures/empty-states"

const endpoint = "/api/v1/evals/accuracy"
const headers = { "Access-Control-Allow-Origin": "*" }
const dataset = { sha256: "93a5b220".repeat(8), total: 10 }
const september = {
  id: "f69b4158-ae09-4656-b4c8-2942175a9da8",
  dataset_sha256: dataset.sha256,
  started_at: "2026-09-21T09:00:00Z",
  finished_at: "2026-09-21T09:05:00Z",
  status: "completed",
  passed: 0,
  total: 10,
  pass_rate: 0,
}
const october = {
  ...september,
  id: "5909ddf3-09cc-4c42-9baf-04502c589223",
  started_at: "2026-10-20T10:00:00Z",
  finished_at: "2026-10-20T10:05:00Z",
  passed: 8,
  pass_rate: 0.8,
}
const november = {
  ...october,
  id: "f00e9ea7-a8b9-461f-a19e-716928f36646",
  started_at: "2026-11-20T12:00:00Z",
  finished_at: "2026-11-20T12:05:00Z",
  passed: 9,
  pass_rate: 0.9,
}
const completed = {
  dataset,
  active_id: null,
  monthly: [{ month: "2026-10", run: october }, { month: "2026-09", run: september }],
  runs: [october, september],
  has_more: false,
}

test("accuracy history shows monthly values, refreshes after a run and opens the evidence", async ({ page, context }, testInfo) => {
  const local = await emptyFixture(context)
  local.overrides[endpoint] = completed
  await page.route(`**${endpoint}/runs/${october.id}`, route =>
    route.request().method() === "OPTIONS"
      ? route.fallback()
      : route.fulfill({
          headers,
          json: {
            ...october,
            error: null,
            results: [{
              id: "question",
              question: "Конкурс на программы общий?",
              passed: true,
              answer: "Для этих профилей конкурсы отдельные.",
              reference_answer: "Конкурс на ПИиКН и КНиС отдельный.",
              source: "https://education.nsu.ru/information-technologies/",
              judge_score: 5,
              judge_reasoning: "Указан отдельный конкурс.",
            }],
          },
        }))
  await page.route(`**${endpoint}/run`, async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fallback()
    }
    expect(route.request().method()).toBe("POST")
    local.overrides[endpoint] = {
      ...completed,
      active_id: november.id,
      runs: [{ ...november, status: "running", finished_at: null, passed: null, total: null, pass_rate: null }, ...completed.runs],
    }
    await route.fulfill({ status: 202, headers, json: { id: november.id } })
  })

  await page.goto("/evals")
  const accuracy = page.locator("#main-content")
  const monthlyGrid = accuracy.locator(".grid").first()
  await expect(accuracy.getByRole("heading", { name: "Эталонный набор: 80% точности" })).toBeVisible()
  await expect(accuracy.locator("h1 + p")).toContainText("8 из 10 точных ответов")
  await expect(monthlyGrid.locator("> div").filter({ hasText: /сентябрь 2026/ })).toContainText("0%")
  await expect(monthlyGrid.locator("> div").filter({ hasText: /октябрь 2026/ })).toContainText("80%")

  await accuracy.getByRole("button", { name: /20.10.2026/ }).click()
  await accuracy.getByText("Конкурс на программы общий?").click()
  await expect(accuracy.getByText("Конкурс на ПИиКН и КНиС отдельный.")).toBeVisible()
  await expect(accuracy.getByRole("link", { name: "Источник эталона" })).toHaveAttribute("href", /education\.nsu\.ru/)
  await accuracy.getByRole("button", { name: "Закрыть подробности" }).click()

  await accuracy.getByRole("button", { name: "Запустить прогон" }).click()
  await expect(accuracy.getByText("Идёт замер точности.", { exact: false })).toBeVisible()
  await expect(accuracy.getByRole("button", { name: "Выполняется прогон…" })).toBeDisabled()
  await expect(accuracy.getByText("Выполняется", { exact: true })).toBeVisible()
  local.overrides[endpoint] = {
    ...completed,
    monthly: [{ month: "2026-11", run: november }, ...completed.monthly],
    runs: [november, ...completed.runs],
  }
  await expect(accuracy.getByRole("heading", { name: "Эталонный набор: 90% точности" })).toBeVisible()
  await expect(accuracy.locator("h1 + p")).toContainText("9 из 10 точных ответов")
  await expect(monthlyGrid.locator("> div").filter({ hasText: /ноябрь 2026/ })).toContainText("90%")
  const desktop = await page.screenshot({ path: testInfo.outputPath("accuracy-desktop.png"), fullPage: true })
  await testInfo.attach("История прогонов на компьютере", { body: desktop, contentType: "image/png" })

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(accuracy.getByRole("heading", { name: "Все запуски оценки" })).toBeVisible()
  await expect(accuracy.getByText("ИСТОРИЯ ПРОГОНОВ", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  const mobile = await page.screenshot({ path: testInfo.outputPath("accuracy-mobile.png"), fullPage: true })
  await testInfo.attach("История прогонов на телефоне", { body: mobile, contentType: "image/png" })
  expect(local.unexpected).toEqual([])
})
