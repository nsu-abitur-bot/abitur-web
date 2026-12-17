import process from "node:process"

import { expect, test } from "@playwright/test"

for (const colorScheme of ["light", "dark"] as const) {
  test(`desktop masthead keyboard navigation and layout: ${colorScheme}, 1049px`, async ({ page, context }, testInfo) => {
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url())
      return url.hostname === "127.0.0.1" && ["9464", "9465"].includes(url.port)
        ? route.continue()
        : route.abort("blockedbyclient")
    })
    await context.addCookies([{ name: "abitur-token", value: "e2e-local-admin-token", domain: "127.0.0.1", path: "/" }])
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
    await page.setViewportSize({ width: 1049, height: 400 })
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Материалы", exact: true })).toBeVisible()
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme))

    const masthead = page.locator(".admin-masthead")
    const groups = masthead.locator(".admin-masthead-groups a")
    await expect(groups).toHaveCount(5)
    await expect(page.locator("#admin-navigation")).toBeHidden()
    expect(await masthead.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    const settingsGroup = masthead.getByRole("link", { name: "Настройки", exact: true })
    await settingsGroup.focus()
    expect(await settingsGroup.evaluate((element) => {
      const style = getComputedStyle(element)
      return element.matches(":focus-visible") && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2
    })).toBe(true)
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/settings\?section=connections$/)

    const subNav = page.getByRole("navigation", { name: "Основная навигация" })
    const logsLink = subNav.getByRole("link", { name: "Системные логи", exact: true })
    await expect(logsLink).toBeVisible()
    await logsLink.focus()
    await expect(logsLink).toBeInViewport({ ratio: 1 })
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/system-logs$/)
    await expect(logsLink).toHaveAttribute("aria-current", "page")
    await page.screenshot({ path: testInfo.outputPath("desktop-masthead.png") })
  })

  test(`mobile drawer scroll and keyboard access: ${colorScheme}, 390px`, async ({ page, context }, testInfo) => {
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url())
      return url.hostname === "127.0.0.1" && ["9464", "9465"].includes(url.port)
        ? route.continue()
        : route.abort("blockedbyclient")
    })
    await context.addCookies([{ name: "abitur-token", value: "e2e-local-admin-token", domain: "127.0.0.1", path: "/" }])
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
    await page.setViewportSize({ width: 390, height: 400 })
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Материалы", exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Меню", exact: true }).click()

    const drawer = page.locator("#admin-navigation")
    await expect(drawer).toBeVisible()
    const links = drawer.locator("a")
    const last = drawer.getByRole("link", { name: "Системные логи", exact: true })
    await expect(last).toHaveCount(1)
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme))
    const geometry = () => drawer.evaluate(element => ({
      width: element.clientWidth,
      scroll: element.scrollTop,
      maxScroll: element.scrollHeight - element.clientHeight,
      gutter: element.getBoundingClientRect().width - element.clientWidth - Number.parseFloat(getComputedStyle(element).borderRightWidth),
    }))
    expect((await geometry()).maxScroll).toBeGreaterThan(0)
    const initialWidth = (await geometry()).width
    await drawer.hover()
    // Large wheel delta models a mouse wheel; small deltas model a trackpad gesture.
    await page.mouse.wheel(0, 180)
    await expect.poll(async () => (await geometry()).scroll).toBeGreaterThan(0)
    const wheelScroll = (await geometry()).scroll
    for (let index = 0; index < 8; index++) {
      await page.mouse.wheel(0, 12)
    }
    await expect.poll(async () => (await geometry()).scroll).toBeGreaterThan(wheelScroll)
    await page.screenshot({ path: testInfo.outputPath("wheel.png") })

    await links.first().focus()
    await page.keyboard.press("End")
    await expect.poll(async () => {
      const { scroll, maxScroll } = await geometry()
      return Math.abs(scroll - maxScroll)
    }).toBeLessThanOrEqual(1)
    await last.focus()
    await links.first().focus()
    await expect.poll(async () => (await geometry()).scroll).toBe(0)
    // Safari on macOS uses Option+Tab to include links with default keyboard settings.
    const tab = testInfo.project.name === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab"
    for (let index = 1; index < await links.count(); index++) {
      await page.keyboard.press(tab)
    }
    await expect(last).toBeFocused()
    await expect(last).toBeInViewport({ ratio: 1 })
    expect(await last.evaluate((element) => {
      const style = getComputedStyle(element)
      return element.matches(":focus-visible") && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2
    })).toBe(true)
    await page.screenshot({ path: testInfo.outputPath("keyboard-last.png") })
    await testInfo.attach("drawer-geometry", { body: JSON.stringify(await geometry()), contentType: "application/json" })
    expect((await geometry()).width).toBe(initialWidth)
    expect((await geometry()).gutter).toBe(0)
    expect(await drawer.evaluate(element => getComputedStyle(element).scrollbarWidth)).toBe("none")
    await page.keyboard.press(`Shift+${tab}`)
    await expect(links.nth(await links.count() - 2)).toBeFocused()
    // Two 44px action rows need a taller viewport to exercise the no-overflow case.
    await page.setViewportSize({ width: 390, height: 1100 })
    expect((await geometry()).maxScroll).toBe(0)
    expect((await geometry()).width).toBe(initialWidth)
    await last.click()
    await expect(page).toHaveURL(/\/system-logs$/)
    await expect(drawer).toBeHidden()
  })
}
