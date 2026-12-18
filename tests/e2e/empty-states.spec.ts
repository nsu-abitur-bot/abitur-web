import type { BrowserContext } from "@playwright/test"
import { expect, test } from "@playwright/test"

import { emptyFixture as baseFixture } from "./fixtures/empty-states"

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" }

async function fixture(context: BrowserContext, theme = "light") {
  const local = await baseFixture(context, theme)
  await context.route("**/api/v1/content-proposals", async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors })
    }
    local.requested.add("/api/v1/content-proposals")
    await local.holds.get("/api/v1/content-proposals")
    if (local.failures.has("/api/v1/content-proposals")) {
      return route.fulfill({ status: 503, headers: cors, json: { detail: "Local fixture unavailable" } })
    }
    return route.fulfill({ headers: cors, json: local.overrides["/api/v1/content-proposals"] ?? [] })
  })
  return local
}

const routes = [
  ["materials", "/materials", "Материалов пока нет"],
  ["faq", "/faq", "Вопросов пока нет"],
  ["abbrev", "/abbrev", "Аббревиатур пока нет"],
  ["faculties", "/faculties", "Факультетов пока нет"],
  ["messages", "/messages", "Сообщений пока нет"],
  ["feedback", "/feedback", "Обращений пока нет"],
  ["topics", "/settings?section=topics", "Тем пока нет"],
  ["team-settings", "/settings?section=team", "Участников пока нет"],
  ["team", "/team", "Участников пока нет"],
  ["connections", "/settings?section=connections", "Настроек пока нет"],
  ["logs", "/system-logs", "Файлов логов пока нет"],
  ["evals", "/evals", "Набор эталонных вопросов не найден"],
  ["stats", "/stats", "Нет данных по вопросам"],
  ["gaps", "/gaps", "Нет данных за период"],
  ["proposals", "/rag/proposals", "Новых предложений нет"],
  ["document", "/rag/document/empty", "Содержимого пока нет"],
  ["scores", "/admission-scores", "Баллы пока не добавлены"],
] as const

for (const width of [1399, 1049, 390]) {
  test(`empty admin routes remain usable at ${width}px`, async ({ page, context }, testInfo) => {
    const local = await fixture(context)
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const [name, url, title] of routes) {
      await page.goto(url)
      await expect(page.getByText(title, { exact: true })).toBeVisible()
      await expect(page.locator(".admin-empty[data-state=\"error\"]:visible")).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true })
    }
    expect(errors).toEqual([])
    expect(local.unexpected).toEqual([])
  })
}

for (const [url, endpoint, title, errorTitle, usesAdminEmpty] of [
  ["/materials", "/api/v1/rag/docs", "Материалов пока нет", "Не удалось загрузить материалы", false],
  ["/faq", "/api/v1/faq", "Вопросов пока нет", "Не удалось загрузить справочник", false],
  ["/abbrev", "/api/v1/abbrev", "Аббревиатур пока нет", "Не удалось загрузить словарь сокращений", false],
  ["/faculties", "/api/v1/faculties", "Факультетов пока нет", "Не удалось загрузить факультеты", false],
  ["/messages", "/api/v1/messages/page", "Сообщений пока нет", "Не удалось загрузить сообщения", true],
  ["/feedback", "/api/v1/feedback", "Обращений пока нет", "Не удалось загрузить обращения", true],
  ["/system-logs", "/api/v1/system-logs/files", "Файлов логов пока нет", "Не удалось получить список файлов", true],
  ["/settings?section=topics", "/api/v1/topics/", "Тем пока нет", "Не удалось загрузить темы", true],
  ["/settings?section=team", "/api/v1/auth/admins", "Участников пока нет", "Не удалось загрузить команду", true],
  ["/team", "/api/v1/auth/admins", "Участников пока нет", "Не удалось загрузить команду", true],
  ["/evals", "/api/v1/evals/accuracy", "Набор эталонных вопросов не найден", "Не удалось загрузить историю замеров", true],
  ["/gaps", "/api/v1/reports/gaps", "Нет данных за период", "Не удалось загрузить отчёт о пробелах", true],
  ["/rag/proposals", "/api/v1/content-proposals", "Новых предложений нет", "Не удалось загрузить очередь предложений. Повторите попытку.", false],
] as const) {
  test(`${url} API failure is recoverable and never shown as empty`, async ({ page, context }, testInfo) => {
    const local = await fixture(context)
    local.failures.add(endpoint)
    await page.goto(url)
    const error = usesAdminEmpty
      ? page.locator(".admin-empty[data-state=\"error\"]:visible")
      : page.getByText(errorTitle, { exact: true })
    await expect(error).toBeVisible()
    await expect(page.getByText(title, { exact: true })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath("error.png"), fullPage: true })
    local.failures.delete(endpoint)
    await page.getByRole("button", { name: "Повторить", exact: true }).click()
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    expect(local.unexpected).toEqual([])
  })
}

for (const [url, endpoint, searchLabel, item, visibleText] of [
  ["/faq", "/api/v1/faq", "Поиск по справочнику", { id: "q1", question: "Правила приёма", answer: "Локальный ответ" }, "Правила приёма"],
  ["/abbrev", "/api/v1/abbrev", "Поиск по словарю сокращений", { id: "a1", short: "НГУ", full: "Новосибирский университет" }, "НГУ"],
] as const) {
  test(`${url} no results resets to the loaded collection`, async ({ page, context }, testInfo) => {
    const local = await fixture(context)
    local.overrides[endpoint] = { items: [item], total: 1 }
    await page.goto(url)
    await page.getByRole("searchbox", { name: searchLabel }).fill("несуществующее")
    await expect(page.getByText("Ничего не найдено", { exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath("no-results.png"), fullPage: true })
    await page.getByRole("button", { name: "Сбросить поиск" }).click()
    await expect(page.getByText("Ничего не найдено", { exact: true })).toHaveCount(0)
    await expect(page.getByText(visibleText, { exact: true })).toBeVisible()
    expect(local.unexpected).toEqual([])
  })
}

const message = { id: 1, user_id: 42, user_text: "Правила приёма", bot_response: "Ответ", session_id: "local-session", created_at: "2026-10-01T10:00:00Z", messenger: "tg" }

test("connections empty snapshot hides during held refresh, failure and retry", async ({ page, context }, testInfo) => {
  const local = await fixture(context)
  await page.setViewportSize({ width: 1049, height: 900 })
  await page.goto("/settings?section=connections")
  const empty = page.getByText("Настроек пока нет", { exact: true })
  const loading = page.getByText("Загрузка настроек…", { exact: true })
  await expect(empty).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("connections-empty.png"), fullPage: true })

  let release = () => {}
  let pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let failed = true
  let requests = 0
  await page.route("**/api/v1/settings/instance", async (route) => {
    requests++
    await pending
    await route.fulfill({
      status: failed ? 503 : 200,
      headers: { "Access-Control-Allow-Origin": "*" },
      json: failed ? { detail: "Local fixture unavailable" } : { revision: 2, encryption_ready: true, settings: [] },
    })
  })
  await page.getByRole("button", { name: "Обновить", exact: true }).click()
  await expect.poll(() => requests).toBe(1)
  await expect(empty).toHaveCount(0)
  await expect(loading).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("connections-refresh-pending.png"), fullPage: true })
  release()
  await expect(page.getByRole("alert").locator(".admin-empty-title")).toHaveText("Local fixture unavailable")
  await expect(empty).toHaveCount(0)
  await expect(loading).toHaveCount(0)
  await expect(page.locator(".instance-workspace")).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath("connections-refresh-failed.png"), fullPage: true })

  failed = false
  const requestsBeforeRetry = requests
  pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.getByRole("button", { name: "Загрузить настройки", exact: true }).click()
  await expect.poll(() => requests).toBeGreaterThan(requestsBeforeRetry)
  await expect(empty).toHaveCount(0)
  await expect(page.getByRole("alert")).toHaveCount(0)
  await expect(loading).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("connections-retry-pending.png"), fullPage: true })
  release()
  await expect(empty).toBeVisible()
  await expect(loading).toHaveCount(0)
  await expect(page.getByRole("alert")).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath("connections-recovered.png"), fullPage: true })
  expect(local.unexpected).toEqual([])
})

test("message filtering resets and empty session logs stay inside the detail panel", async ({ page, context }, testInfo) => {
  const local = await fixture(context)
  local.overrides["/api/v1/messages/page"] = { items: [message], total: 1, limit: 25, offset: 0 }
  await page.goto("/messages")
  await page.getByRole("searchbox", { name: "Поиск сообщений" }).fill("несуществующее")
  await expect(page.getByText("Ничего не найдено", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Сбросить фильтры" }).click()
  await expect(page.getByText("Правила приёма", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Логи", exact: true }).click()
  await expect(page.getByRole("dialog").getByText("Логов сессии пока нет")).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("session-logs.png"), fullPage: true })
  expect(local.unexpected).toEqual([])
})

test("feedback applied filters reset without losing the filter controls", async ({ page, context }, testInfo) => {
  const local = await fixture(context)
  await page.goto("/feedback")
  await page.getByPlaceholder("Введите идентификатор сессии").fill("missing")
  await page.getByRole("button", { name: "Применить", exact: true }).click()
  await expect(page.getByText("Ничего не найдено", { exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("feedback-filtered.png"), fullPage: true })
  await page.getByRole("button", { name: "Сбросить фильтры" }).click()
  await expect(page.getByText("Обращений пока нет", { exact: true })).toBeVisible()
  await expect(page.getByPlaceholder("Введите идентификатор сессии")).toHaveValue("")
  expect(local.unexpected).toEqual([])
})

test("nested collections, empty log file, evaluation summary and inspector results", async ({ page, context }, testInfo) => {
  const local = await fixture(context)
  local.overrides["/api/v1/faculties"] = [{ id: "f1", name: "Тестовый факультет", is_active: true, programs: [], aliases: [] }]
  local.overrides["/api/v1/system-logs/files"] = ["empty.log"]
  local.overrides["/api/v1/evals/accuracy"] = { dataset: { total: 4, version: "v1" }, monthly: [], runs: [], has_more: false }
  local.overrides["/api/v1/topics/"] = { topics: [{ id: 1, label: "Архивная тема", is_active: false }] }
  for (const [url, title, name] of [
    ["/faculties", "Направлений пока нет", "programs"],
    ["/system-logs", "Файл пуст", "empty-file"],
    ["/evals", "Для этой версии набора ещё нет завершённых замеров", "evaluation-summary"],
    ["/settings?section=topics", "Активных тем пока нет", "inactive-topics"],
  ]) {
    await page.goto(url!)
    await expect(page.getByText(title!, { exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
  }
  await page.goto("/rag/inspector")
  await expect(page.locator(".admin-empty")).toHaveCount(0)
  await page.getByRole("textbox", { name: "Вопрос для инспектора RAG", exact: true }).fill("Локальный вопрос")
  await page.getByRole("button", { name: "Выполнить", exact: true }).click()
  for (const title of ["Чанки не найдены", "Сущности не найдены", "Источники не найдены"]) {
    await expect(page.getByText(title, { exact: true })).toBeVisible()
  }
  await page.screenshot({ path: testInfo.outputPath("inspector-results.png"), fullPage: true })
  expect(local.unexpected).toEqual([])
})

for (const width of [1399, 1049, 390]) {
  test(`refresh loading never flashes empty at ${width}px`, async ({ page, context }, testInfo) => {
    await fixture(context)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto("/faq")
    await expect(page.getByText("Вопросов пока нет", { exact: true })).toBeVisible()
    let release = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route("**/api/v1/faq", async (route) => {
      await pending
      await route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: { items: [], total: 0 } })
    })
    await page.getByRole("button", { name: "Обновить", exact: true }).click()
    await expect(page.getByText("Загрузка справочника…", { exact: true })).toBeVisible()
    await expect(page.getByText("Вопросов пока нет", { exact: true })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`loading-${width}.png`), fullPage: true })
    release()
    await expect(page.getByText("Вопросов пока нет", { exact: true })).toBeVisible()
  })
}

test("zero users is a measured value, while failed statistics stay errors", async ({ page, context }) => {
  const local = await fixture(context)
  local.overrides["/api/v1/users/count-stats"] = { day: 0 }
  local.failures.add("/api/v1/logs/popular")
  await page.goto("/stats")
  await expect(page.getByText("Количество новых пользователей", { exact: true })).toBeVisible()
  await expect(page.locator(".j-card", { hasText: "Количество новых пользователей" }).getByText("0", { exact: true })).toBeVisible()
  await expect(page.locator(".admin-empty[data-state=\"error\"]")).toHaveCount(1)
  expect(local.unexpected).toEqual([])
})

for (const width of [1399, 1049, 390]) {
  test(`search and error recovery at ${width}px`, async ({ page, context }, testInfo) => {
    const local = await fixture(context)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    local.overrides["/api/v1/faq"] = { items: [{ id: "q1", question: "Правила приёма", answer: "Ответ" }], total: 1 }
    await page.goto("/faq")
    await page.getByRole("searchbox", { name: "Поиск по справочнику" }).fill("несуществующее")
    await expect(page.getByText("Ничего не найдено", { exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`search-${width}.png`), fullPage: true })
    local.failures.add("/api/v1/faq")
    await page.getByRole("button", { name: "Обновить", exact: true }).click()
    await expect(page.getByText("Не удалось загрузить справочник", { exact: true })).toBeVisible()
    await expect(page.getByText("Ничего не найдено", { exact: true })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`error-${width}.png`), fullPage: true })
    local.failures.clear()
    await page.getByRole("button", { name: "Повторить", exact: true }).click()
    await expect(page.getByText("Ничего не найдено", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Сбросить поиск" }).click()
    await expect(page.getByText("Правила приёма", { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(local.unexpected).toEqual([])
  })
}

test("neutral empty states follow the existing dark theme", async ({ page, context }, testInfo) => {
  await fixture(context)
  await page.setViewportSize({ width: 1049, height: 900 })
  await page.goto("/faq")
  await expect(page.getByText("Вопросов пока нет", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Переключиться на тёмный режим" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.screenshot({ path: testInfo.outputPath("empty-dark-1049.png"), fullPage: true })
})

for (const width of [1399, 390]) {
  for (const theme of ["light", "dark"]) {
    test(`materials and faculties share empty presentation at ${width}px in ${theme}`, async ({ page, context }, testInfo) => {
      const local = await fixture(context, theme)
      await page.setViewportSize({ width, height: 900 })
      const emptyMetrics = []
      for (const [name, url, title, actionName] of [
        ["materials", "/materials", "Материалов пока нет", "+ Загрузить PDF / URL"],
        ["faculties", "/faculties", "Факультетов пока нет", "+ Добавить факультет"],
      ] as const) {
        await page.goto(url)
        await expect(page.locator("html")).toHaveClass(new RegExp(theme))
        const emptyText = page.getByText(title, { exact: true })
        await expect(emptyText).toBeVisible()
        emptyMetrics.push(await emptyText.evaluate((el) => {
          const box = el.closest(".text-center") ?? el
          const css = getComputedStyle(box)
          return { textAlign: css.textAlign, padding: css.padding, borderTopWidth: css.borderTopWidth }
        }))
        await expect(page.getByRole("button", { name: actionName, exact: true })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        await page.screenshot({ path: testInfo.outputPath(`${name}-${theme}-${width}.png`), fullPage: true })
      }
      expect(emptyMetrics[0]).toEqual(emptyMetrics[1])

      const sharedAdminEmpty = []
      for (const [url, title] of [["/feedback", "Обращений пока нет"], ["/team", "Участников пока нет"]] as const) {
        await page.goto(url)
        const empty = page.locator(".admin-empty")
        await expect(empty).toHaveText(title)
        await expect(empty.locator(".admin-empty-icon")).toBeVisible()
        sharedAdminEmpty.push(await empty.evaluate((element) => {
          const style = getComputedStyle(element)
          return {
            height: element.getBoundingClientRect().height,
            padding: style.padding,
            gap: style.gap,
            color: style.color,
            icon: element.querySelector(".admin-empty-icon")?.className,
            actions: element.querySelector(".admin-empty-actions")?.getBoundingClientRect().height ?? 0,
          }
        }))
      }
      expect(sharedAdminEmpty[0]).toEqual(sharedAdminEmpty[1])
      expect(local.unexpected).toEqual([])
    })
  }
}

for (const width of [1399, 390]) {
  test(`analogous empty routes in dark theme at ${width}px`, async ({ page, context }, testInfo) => {
    const local = await fixture(context, "dark")
    await page.setViewportSize({ width, height: 900 })
    for (const [name, url, title] of routes) {
      await page.goto(url)
      await expect(page.locator("html")).toHaveClass(/dark/)
      await expect(page.getByText(title, { exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: testInfo.outputPath(`${name}-dark-${width}.png`), fullPage: true })
    }
    expect(local.unexpected).toEqual([])
  })
}

test("admission scores reuse the error action and recover to empty", async ({ page, context }) => {
  const local = await fixture(context)
  local.failures.add("/api/v1/admission-scores")
  await page.goto("/admission-scores")
  await expect(page.getByText("Не удалось загрузить баллы", { exact: true })).toBeVisible()
  const retry = page.getByRole("button", { name: "Повторить", exact: true })
  await expect(retry).toBeVisible()
  local.failures.clear()
  await retry.click()
  await expect(page.getByText("Баллы пока не добавлены", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "+ Добавить", exact: true }).click()
  await expect(page.getByRole("button", { name: "Сохранить балл", exact: true })).toBeVisible()
  expect(local.unexpected).toEqual([])
})
