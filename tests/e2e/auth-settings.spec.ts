import type { BrowserContext, Page } from "@playwright/test"
import { expect, test } from "@playwright/test"

const cookie = { name: "abitur-token", value: "e2e-session", domain: "127.0.0.1", path: "/" }

async function mockSettings(context: BrowserContext, role = "superadmin") {
  const previewPort = Number(new URL(test.info().project.use.baseURL!).port)
  let revision = 1
  let conflict = false
  let expired = false
  const puts: { revision: number, changes: Record<string, string | null> }[] = []
  const settings = [
    { key: "OPENAI_API_KEY", label: "API-ключ", group: "OpenAI", choices: [], kind: "text", secret: true, configured: true, value: null },
    { key: "OPENAI_BASE_URL", label: "Адрес API", group: "OpenAI", choices: [], kind: "url", secret: false, configured: true, value: "https://original.invalid/v1" },
  ]
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname !== "127.0.0.1" || ![previewPort, previewPort + 1].includes(Number(url.port))) {
      return route.abort("blockedbyclient")
    }
    if (!url.pathname.startsWith("/api/v1/")) {
      return route.continue()
    }
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" }
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers })
    }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (url.pathname === "/api/v1/auth/me") {
      return reply({ id: 1, username: "e2e-admin", role, is_active: true })
    }
    if (url.pathname === "/api/v1/settings/instance") {
      if (route.request().method() === "PUT") {
        if (expired) {
          return reply({ detail: "Expired session" }, 401)
        }
        const payload = route.request().postDataJSON()
        puts.push(payload)
        if (conflict) {
          conflict = false
          revision = 2
          settings[1]!.value = "https://remote.invalid/v1"
          return reply({ detail: "Version conflict" }, 409)
        }
        revision++
        for (const [key, value] of Object.entries(payload.changes)) {
          const setting = settings.find(item => item.key === key)!
          if (setting.secret) {
            setting.configured = value !== null
          } else {
            setting.value = value as string
          }
        }
      }
      return reply({ revision, encryption_ready: true, settings })
    }
    const fixtures: Record<string, unknown> = {
      "/api/v1/university": { profile: "custom", short_name: "Тестовый вуз", full_name: "Тестовый университет", assistant_name: "Помощник", logo_url: "", website: "", email: "", phone: "", address: "" },
      "/api/v1/settings/crag": { enabled: true, relevance_threshold: 0.5, min_chunks: 2, allow_refine: true, use_faculty_table: true, max_graded_chunks: 12 },
      "/api/v1/settings/faq": { similarity_threshold: 0.95 },
      "/api/v1/settings/rate-limit": { system_requests_per_day: 10000, user_requests_per_day: 100 },
      "/api/v1/topics/": { topics: [] },
      "/api/v1/logs/request-stats": { buckets: [{ period: "2026-10-30T09:00:00Z", count: 14 }] },
      "/api/v1/logs/token-stats": { total: 1000, buckets: [{ period: "2026-10-30T09:00:00Z", tokens: 1000 }] },
      "/api/v1/users/count-stats": { day: 5, week: 20, month: 100, year: 200, all_time: 300 },
      "/api/v1/logs/popular": { questions: [] },
      "/api/v1/stats/topics": [{ topic_id: 1, label: "Поступление", count: 8 }, { topic_id: 2, label: "Документы", count: 6 }],
      "/api/v1/stats/parsing": { last_parsed_at: "2026-10-30T08:30:00Z", total_lists: 12 },
      "/api/v1/feedback": { reports: [], total: 0 },
      "/api/v1/rag/docs": { documents: [] },
    }
    return Object.hasOwn(fixtures, url.pathname) ? reply(fixtures[url.pathname]) : route.continue()
  })
  await context.addCookies([cookie])
  return {
    puts,
    conflict: () => {
      conflict = true
    },
    expire: () => {
      expired = true
    },
  }
}

async function openDraft(page: Page) {
  await page.goto("/settings?section=connections")
  await page.locator("summary").filter({ hasText: "OpenAI" }).click()
  await page.locator("#instance-OPENAI_API_KEY").fill("local-secret-replacement")
}

test("dirty settings cancel preserves session and draft; confirmed logout survives reload", async ({ page, context }) => {
  await mockSettings(context)
  await openDraft(page)
  await page.getByRole("button", { name: "Выйти", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText("Есть несохранённые изменения")).toBeVisible()
  await dialog.getByRole("button", { name: "Продолжить редактирование" }).click()
  await expect(page).toHaveURL(/\/settings\?section=connections$/)
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveValue("local-secret-replacement")
  expect((await context.cookies()).find(item => item.name === cookie.name)?.value).toBe(cookie.value)
  await page.getByRole("button", { name: "Выйти", exact: true }).click()
  await dialog.getByRole("button", { name: "Уйти без сохранения" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect.poll(async () => (await context.cookies()).some(item => item.name === cookie.name)).toBe(false)
  await page.reload()
  await page.goto("/settings")
  await expect(page).toHaveURL(/\/login$/)
})

test("401 while saving a dirty page reaches login without a leave prompt", async ({ page, context }) => {
  const fixture = await mockSettings(context)
  await openDraft(page)
  fixture.expire()
  await page.getByRole("button", { name: /Сохранить изменения/ }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(async () => (await context.cookies()).some(item => item.name === cookie.name)).toBe(false)
  await page.goto("/register")
  await expect(page).toHaveURL(/\/register$/)
  await page.goto("/login")
  await expect(page).toHaveURL(/\/login$/)
})

test("409 keeps the secret draft, rebases untouched fields, and clears secrets only explicitly", async ({ page, context }) => {
  const fixture = await mockSettings(context)
  await openDraft(page)
  fixture.conflict()
  await page.getByRole("button", { name: /Сохранить изменения/ }).click()
  await expect(page.getByText(/Черновик сохранён/)).toBeVisible()
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveValue("local-secret-replacement")
  await page.getByRole("button", { name: /Загрузить версию и сверить/ }).click()
  await page.locator("details[open]").getByText("Дополнительно", { exact: true }).click()
  await expect(page.locator("#instance-OPENAI_BASE_URL")).toHaveValue("https://remote.invalid/v1")
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveValue("local-secret-replacement")
  await page.getByRole("button", { name: /Сохранить изменения/ }).click()
  await expect(page.getByText("Настройки сохранены.", { exact: true })).toBeVisible()
  expect(fixture.puts[1]).toEqual({ revision: 2, changes: { OPENAI_API_KEY: "local-secret-replacement" } })
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveValue("")
  await page.getByRole("button", { name: "Удалить ключ", exact: true }).click()
  await page.getByRole("button", { name: /Сохранить изменения/ }).click()
  await expect(page.getByText("Секрет не задан.", { exact: true })).toBeVisible()
  expect(fixture.puts[2]?.changes).toEqual({ OPENAI_API_KEY: null })
})

test("viewer home redirects to feedback and cannot open privileged settings", async ({ page, context }) => {
  await mockSettings(context, "viewer")
  await page.goto("/")
  await expect(page).toHaveURL(/\/feedback$/)
  await expect(page.getByRole("heading", { name: "Обратная связь", exact: true })).toBeVisible()
  await expect(page.locator(".admin-masthead").getByRole("link", { name: "Подключения", exact: true })).toHaveCount(0)
  await expect(page.locator("#admin-navigation").getByRole("link", { name: "Подключения", exact: true })).toHaveCount(0)
  await expect(page.locator(".admin-masthead").getByRole("link", { name: "Пульс кампании", exact: true })).toHaveCount(0)
  await page.goto("/settings?section=connections")
  await expect(page.getByRole("heading", { name: "Недостаточно прав для этого раздела", exact: true })).toBeVisible()
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveCount(0)
})

test("admin can edit rules but cannot open superadmin team settings", async ({ page, context }) => {
  await mockSettings(context, "admin")
  await page.goto("/settings?section=rules")
  await expect(page.getByRole("heading", { name: "Правила и лимиты", exact: true })).toBeVisible()
  await expect(page.locator("#instance-OPENAI_API_KEY")).toHaveCount(0)
  await expect(page.getByRole("navigation", { name: "Основная навигация" }).getByRole("link", { name: "Команда", exact: true })).toHaveCount(0)
  await page.goto("/settings?section=team")
  await expect(page.getByRole("heading", { name: "Недостаточно прав для этого раздела", exact: true })).toBeVisible()
})

test("charts read semantic colors without pinning the global theme", async ({ page, context }, testInfo) => {
  await mockSettings(context)
  await page.setViewportSize({ width: 1049, height: 881 })
  await context.addInitScript(() => localStorage.setItem("nuxt-color-mode", "light"))
  await page.goto("/stats")
  await expect(page.locator("canvas")).toHaveCount(3)
  // A legend alone must not count as a rendered data chart.
  const dataPixels = () => page.locator("canvas").nth(2).evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data
    let brand = 0
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 1]! > 110 && pixels[index + 1]! > pixels[index]! && pixels[index + 1]! > pixels[index + 2]! && pixels[index + 3]! > 200) {
        brand++
      }
    }
    return brand
  })
  await expect.poll(dataPixels).toBeGreaterThan(1000)
  await page.screenshot({ path: testInfo.outputPath("stats-light.png"), fullPage: true })
  const ruleColor = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--admin-rule").trim())
  await expect.poll(ruleColor).toBe("#dfe5dc")
  await page.getByRole("button", { name: "Переключиться на тёмный режим" }).click()
  await expect.poll(ruleColor).toBe("#29332b")
  await expect.poll(dataPixels).toBeGreaterThan(1000)
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--admin-rule"))).toBe("")
  await page.getByRole("button", { name: "Переключиться на светлый режим" }).click()
  await expect.poll(ruleColor).toBe("#dfe5dc")
})

for (const mobile of [false, true]) {
  for (const theme of ["light", "dark"]) {
    test(`navigation groups stay visible across routes (${mobile ? "mobile" : "desktop"}, ${theme})`, async ({ page, context }, testInfo) => {
      await mockSettings(context)
      await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1049, height: 881 })
      await context.addInitScript(theme => localStorage.setItem("nuxt-color-mode", theme), theme)
      await page.goto("/")
      const navigation = page.getByRole("navigation", { name: "Основная навигация" })
      const menu = page.getByRole("button", { name: "Меню", exact: true })
      const topGroups = ["Обзор", "Знания", "Приём", "Качество", "Настройки"]
      const mobileLinks = [
        "Пульс кампании",
        "Статистика",
        "Сообщения",
        "Материалы",
        "Предложения",
        "Готовые ответы",
        "Сокращения",
        "Проходные баллы",
        "Факультеты",
        "Обратная связь",
        "Пробелы",
        "Проверка ответа",
        "Автооценка",
        "Подключения",
        "Правила и лимиты",
        "Темы",
        "Команда",
        "Системные логи",
      ]

      if (mobile) {
        await menu.click()
        for (const [label, url] of [["Материалы", "/"], ["Обратная связь", "/feedback"], ["Темы", "/settings?section=topics"], ["Правила и лимиты", "/settings?section=rules"]]) {
          if (label !== "Материалы") {
            await navigation.getByRole("link", { name: label, exact: true }).click()
            await expect(page).toHaveURL(url!)
            await expect(menu).toHaveAttribute("aria-expanded", "false")
            await expect(navigation).toBeHidden()
            await menu.click()
          }
          for (const name of mobileLinks) {
            await expect(navigation.getByRole("link", { name, exact: true })).toBeVisible()
          }
          await expect(navigation.locator("[aria-current='page']")).toHaveText(label!)
          await expect(navigation.locator("[aria-current='page']")).toHaveCount(1)
          await expect(navigation.locator("details, summary")).toHaveCount(0)
          if (label === "Темы") {
            await page.screenshot({ path: testInfo.outputPath("drawer.png"), fullPage: true })
          }
        }
        await page.setViewportSize({ width: 390, height: 420 })
        const drawer = page.locator("#admin-navigation")
        expect(await drawer.evaluate(element => element.scrollHeight > element.clientHeight && getComputedStyle(element).overflowY === "auto")).toBe(true)
        const lastLink = navigation.getByRole("link", { name: "Системные логи", exact: true })
        await lastLink.scrollIntoViewIfNeeded()
        await expect(lastLink).toBeInViewport()
        expect(await drawer.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
        await page.screenshot({ path: testInfo.outputPath("drawer-short.png"), fullPage: true })
      } else {
        const groupBar = page.getByRole("navigation", { name: "Разделы панели" })
        for (const [group, label, url] of [
          ["Знания", "Материалы", "/"],
          ["Качество", "Обратная связь", "/feedback"],
          ["Настройки", "Темы", "/settings?section=topics"],
          ["Настройки", "Правила и лимиты", "/settings?section=rules"],
        ] as const) {
          if (label === "Обратная связь") {
            await groupBar.getByRole("link", { name: group, exact: true }).click()
            await expect(page).toHaveURL(url)
          } else if (label === "Темы") {
            await groupBar.getByRole("link", { name: group, exact: true }).click()
            await navigation.getByRole("link", { name: label, exact: true }).click()
            await expect(page).toHaveURL(url)
          } else if (label === "Правила и лимиты") {
            await navigation.getByRole("link", { name: label, exact: true }).click()
            await expect(page).toHaveURL(url)
          }
          for (const groupName of topGroups) {
            await expect(groupBar.getByRole("link", { name: groupName, exact: true })).toBeVisible()
          }
          await expect(navigation.locator("[aria-current='page']")).toHaveText(label)
          await expect(navigation.locator("[aria-current='page']")).toHaveCount(1)
          await expect(navigation.locator("details, summary")).toHaveCount(0)
          if (label === "Темы") {
            await page.screenshot({ path: testInfo.outputPath("masthead.png"), fullPage: true })
          }
        }
      }
    })
  }
}

test("DeepSeek exposes only chat and graph checks without saving the secret draft", async ({ page, context }, testInfo) => {
  const fixture = await mockSettings(context)
  const checks: { revision: number, changes: Record<string, string | null>, target: string }[] = []
  await context.route("**/api/v1/settings/instance", route => route.fulfill({ json: {
    revision: 7,
    encryption_ready: true,
    settings: [
      { key: "DEEPSEEK_API_KEY", label: "API-ключ", group: "DeepSeek", choices: [], kind: "text", secret: true, configured: true, value: null },
      { key: "DEEPSEEK_BASE_URL", label: "Адрес API", group: "DeepSeek", choices: [], kind: "url", secret: false, configured: false, value: "" },
      { key: "DEEPSEEK_MODEL", label: "Ответы и обработка текста", group: "DeepSeek", choices: [], kind: "text", secret: false, configured: true, value: "deepseek-flash" },
      { key: "DEEPSEEK_GRAPH_MODEL", label: "Построение графа", group: "DeepSeek", choices: [], kind: "text", secret: false, configured: true, value: "deepseek-flash" },
    ],
  } }))
  await context.route("**/api/v1/settings/instance/check", (route) => {
    checks.push(route.request().postDataJSON())
    return route.fulfill({ json: { message: "Подключение и доступ к модели проверены" } })
  })
  await page.goto("/settings?section=connections")
  await page.locator("summary").filter({ hasText: "DeepSeek" }).click()
  await expect(page.locator("#instance-DEEPSEEK_API_KEY")).toHaveValue("")
  await expect(page.locator("#instance-DEEPSEEK_API_KEY")).toHaveAttribute("type", "password")
  await page.locator("#instance-DEEPSEEK_API_KEY").fill("local-test-deepseek-draft")
  const chat = page.getByRole("button", { name: "Проверить: ответы", exact: true })
  const graph = page.getByRole("button", { name: "Проверить: граф", exact: true })
  await expect(chat).toBeVisible()
  await expect(graph).toBeVisible()
  await expect(page.getByRole("button", { name: /Проверить: (документы|эмбеддинги)/ })).toHaveCount(0)
  await chat.click()
  await expect(page.getByText(/Изменения пока не сохранены/)).toBeVisible()
  await graph.click()
  await expect.poll(() => checks.length).toBe(2)
  expect(checks).toEqual(["deepseek:chat", "deepseek:graph"].map(target => ({
    revision: 7,
    changes: { DEEPSEEK_API_KEY: "local-test-deepseek-draft" },
    target,
  })))
  expect(fixture.puts).toEqual([])
  await expect(page.locator("#instance-DEEPSEEK_API_KEY")).toHaveValue("local-test-deepseek-draft")
  await page.screenshot({ path: testInfo.outputPath("deepseek-settings.png"), fullPage: true })
})
