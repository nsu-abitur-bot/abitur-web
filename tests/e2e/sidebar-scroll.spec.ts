import process from "node:process"

import { expect, test } from "@playwright/test"

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [1049, 390]) {
    test(`sidebar scroll and keyboard access: ${colorScheme}, ${width}px`, async ({ page, context }, testInfo) => {
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url())
        return url.hostname === "127.0.0.1" && ["9464", "9465"].includes(url.port)
          ? route.continue()
          : route.abort("blockedbyclient")
      })
      await context.addCookies([{ name: "abitur-token", value: "e2e-local-admin-token", domain: "127.0.0.1", path: "/" }])
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
      await page.setViewportSize({ width, height: 400 })
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "О чём спрашивают абитуриенты", exact: true })).toBeVisible()
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme))
      // Safari on macOS uses Option+Tab to include links with default keyboard settings.
      const tab = testInfo.project.name === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab"

      if (width === 390) {
        await page.getByRole("button", { name: "Меню", exact: true }).click()
        const drawer = page.locator("#journal-mobile-nav")
        const nav = drawer.getByRole("navigation", { name: "Мобильная навигация" })
        const links = nav.locator("a")
        const last = nav.getByRole("link", { name: "Системные логи", exact: true })
        await expect(last).toHaveCount(1)
        const geometry = () => drawer.evaluate(element => ({
          width: element.clientWidth,
          scroll: element.scrollTop,
          maxScroll: element.scrollHeight - element.clientHeight,
          horizontalOverflow: element.scrollWidth > element.clientWidth,
        }))
        expect((await geometry()).maxScroll).toBeGreaterThan(0)
        expect((await geometry()).horizontalOverflow).toBe(false)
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
        await testInfo.attach("sidebar-geometry", { body: JSON.stringify(await geometry()), contentType: "application/json" })
        expect((await geometry()).width).toBe(initialWidth)
        expect((await geometry()).horizontalOverflow).toBe(false)
        await page.keyboard.press(`Shift+${tab}`)
        await expect(links.nth(await links.count() - 2)).toBeFocused()
        // Tall viewport exercises the no-overflow drawer case.
        await page.setViewportSize({ width, height: 1280 })
        expect((await geometry()).maxScroll).toBe(0)
        expect((await geometry()).width).toBe(initialWidth)
        await last.click()
        await expect(page).toHaveURL(/\/system-logs$/)
        await expect(drawer).toBeHidden()
      } else {
        const groupsNav = page.getByRole("navigation", { name: "Разделы панели" })
        const subNav = page.getByRole("navigation", { name: "Основная навигация" })
        const groupLinks = groupsNav.locator("a")
        await groupLinks.first().focus()
        for (let index = 1; index < await groupLinks.count(); index++) {
          await page.keyboard.press(tab)
        }
        const settingsGroup = groupsNav.getByRole("link", { name: "Настройки", exact: true })
        await expect(settingsGroup).toBeFocused()
        expect(await settingsGroup.evaluate((element) => {
          const style = getComputedStyle(element)
          return element.matches(":focus-visible") && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2
        })).toBe(true)
        await page.keyboard.press(`Shift+${tab}`)
        await expect(groupLinks.nth(await groupLinks.count() - 2)).toBeFocused()
        await settingsGroup.click()
        await expect(page).toHaveURL(/\/settings$/)

        const subLinks = subNav.locator("a")
        const last = subNav.getByRole("link", { name: "Системные логи", exact: true })
        await expect(last).toHaveCount(1)
        await subLinks.first().focus()
        for (let index = 1; index < await subLinks.count(); index++) {
          await page.keyboard.press(tab)
        }
        await expect(last).toBeFocused()
        await expect(last).toBeInViewport({ ratio: 1 })
        expect(await last.evaluate((element) => {
          const style = getComputedStyle(element)
          return element.matches(":focus-visible") && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2
        })).toBe(true)
        await page.screenshot({ path: testInfo.outputPath("keyboard-last.png") })
        expect(await subNav.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        await page.keyboard.press(`Shift+${tab}`)
        await expect(subLinks.nth(await subLinks.count() - 2)).toBeFocused()
        await page.setViewportSize({ width, height: 1280 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        await last.click()
        await expect(page).toHaveURL(/\/system-logs$/)
        await expect(subNav.locator("[aria-current='page']")).toHaveText("Системные логи")
      }
    })
  }
}
