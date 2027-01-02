import { expect, test, type Locator, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const item = (page: Page, id: number) => page.locator('[data-event="' + id + '"]')

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await expect(page.locator(".sheet canvas")).toHaveAttribute("width", "948")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("edit, undo, redo, switch calendars, reload and reset", async ({ page }) => {
  await item(page, 2).click()
  await page.getByLabel("Event title").fill("walk the dog")
  await page.getByLabel("Starts").selectOption("675")
  await expect(page.getByLabel("Ends")).toHaveValue("735")
  await page.getByRole("radio", { name: "Basil" }).click()
  await button(page, "Done").click()
  const changed = "walk the dog, 11:15am – 12:15pm"
  await expect(item(page, 2)).toHaveAccessibleName(changed)
  await button(page, "Undo").click()
  await expect(item(page, 2)).toHaveAccessibleName(/align on the definition/)
  await button(page, "Redo").click()
  await button(page, "Night shift").click()
  await page.reload()
  await expect(button(page, "Light mode")).toBeVisible()
  await button(page, "No meeting Monday").click()
  await expect(item(page, 2)).toHaveAccessibleName(changed)
  await button(page, "Reset No meeting Monday").click()
  await expect(item(page, 2)).toHaveAccessibleName(/align on the definition/)
})

test("start blank, add, duplicate, cancel and delete", async ({ page }) => {
  await button(page, "Blank calendar").click()
  await button(page, "Add event at 11am").click()
  await page.getByLabel("Event title").fill("coffee ☕")
  await page.getByRole("dialog").getByRole("button", { name: "Add event" }).click()
  await button(page, "coffee ☕, 11am – 12pm").click()
  await button(page, "Duplicate event").click()
  await page.getByRole("dialog").getByRole("button", { name: "Add event" }).click()
  await button(page, "coffee ☕, 12 – 1pm").click()
  await page.getByLabel("Event title").fill("cancel me")
  await page.keyboard.press("Escape")
  await button(page, "coffee ☕, 12 – 1pm").click()
  await button(page, "Delete event").click()
  await expect(page.locator("[data-event]")).toHaveCount(1)
})

test("dragging snaps to 15 minutes without opening an editor", async ({ page }) => {
  const box = (await item(page, 1).boundingBox())!
  const hour = ((await page.locator(".sheet").boundingBox())!.width * 100) / 948
  await page.mouse.move(box.x + 12, box.y + 6)
  await page.mouse.down()
  await page.mouse.move(box.x + 12, box.y + 6 - hour, { steps: 8 })
  await page.mouse.up()
  await expect(item(page, 1)).toHaveAccessibleName("quick sync on fewer syncs, 8:30 – 9am")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await button(page, "Undo").click()
  await expect(item(page, 1)).toHaveAccessibleName("quick sync on fewer syncs, 9:30 – 10am")
})

test("change the date, crop and clock, then download just the preview", async ({ page }) => {
  await button(page, "Calendar settings").click()
  await page.getByLabel("Date", { exact: true }).fill("2027-01-03")
  await page.getByLabel("Zone label").fill("CET")
  await page.getByLabel("First hour").selectOption("420")
  await page.getByRole("switch", { name: "24-hour clock" }).click()
  await button(page, "Done").click()
  await expect(item(page, 0)).toHaveAccessibleName("No meeting Monday kickoff, 08:00 – 09:00")
  const download = page.waitForEvent("download")
  await button(page, "Download PNG").click()
  const file = await download
  expect(file.suggestedFilename()).toBe("booked-2027-01-03.png")
  const png = await readFile(await file.path())
  expect(png.readUInt32BE(16)).toBe(948)
  expect(png.readUInt32BE(20)).toBe(1364)
  expect((await comparePreview(page, png)).changed).toBe(0)
})

async function comparePreview(page: Page, png: Buffer) {
  // Browsers need not use the same compression or metadata for toBlob and toDataURL.
  return page.locator(".sheet canvas").evaluate(async (el: HTMLCanvasElement, data) => {
    const image = new Image()
    image.src = "data:image/png;base64," + data
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext("2d")!
    ctx.drawImage(image, 0, 0)
    const actual = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const expected = el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data
    if (canvas.width !== el.width || canvas.height !== el.height) throw new Error("Calendar crop changed")
    let changed = 0,
      delta = 0
    for (let i = 0; i < actual.length; i++) {
      const a = actual[i]
      const b = expected[i]
      if (a === undefined || b === undefined) throw new Error(`Missing image channel at ${i}`)
      if (a !== b) changed++
      delta += Math.abs(a - b)
    }
    return { changed, mean: delta / (3 * canvas.width * canvas.height) }
  }, png.toString("base64"))
}

test("the opening calendar matches the saved example", async ({ page, browserName }) => {
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return Array.from(document.fonts)
      .filter(face => face.status === "loaded")
      .map(face => face.family.replace(/["']/g, ""))
  })
  expect(fonts).toEqual(expect.arrayContaining(["Calendar Text", "Google Sans Variable"]))
  const example = await readFile(new URL("../../docs/no-meeting-monday.png", import.meta.url))
  const { mean } = await comparePreview(page, example)
  // Linux Chromium renders the same fonts with different hinting than the
  // macOS reference (mean RGB difference 2.98 out of 255 on Ubuntu runners).
  const linuxChromium = process.platform === "linux" && browserName === "chromium"
  expect(mean).toBeLessThan(linuxChromium ? 3.1 : 1)
})

test("clipboard failure leaves the PNG option available", async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }))
  await button(page, "Copy").click()
  await expect(page.getByRole("status")).toContainText("Try downloading")
  await expect(button(page, "Download PNG")).toBeEnabled()
})

test("copy sends the original crop as a PNG to the clipboard", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async write(items: ClipboardItem[]) {
          const [item] = items
          if (!item) throw new Error("Missing clipboard item")
          const image = await item.getType("image/png")
          const bytes = new DataView(await image.arrayBuffer())
          document.body.dataset.copied = [image.type, bytes.getUint32(16), bytes.getUint32(20)].join(" ")
        },
      },
    })
  })
  await button(page, "Copy").click()
  await expect(page.getByRole("status")).toHaveText("Image copied")
  await expect(page.locator("body")).toHaveAttribute("data-copied", "image/png 948 1264")
})

test("keyboard users can navigate the toolbar and change colors with arrow keys", async ({ page }) => {
  const toolbar = page.getByRole("toolbar", { name: "Calendar tools" })
  const settings = toolbar.getByRole("button", { name: "Calendar settings" })
  await settings.focus()
  await page.keyboard.press("ArrowRight")
  await expect(button(page, "Dark mode")).toBeFocused()
  await page.keyboard.press("Home")
  await expect(settings).toBeFocused()
  await item(page, 5).focus()
  await page.keyboard.press("Enter")
  const popup = page.getByRole("dialog", { name: "Edit event" })
  await expect(popup).toBeVisible()
  const palette = popup.getByRole("radiogroup", { name: "Event color" })
  await palette.getByRole("radio", { name: "Pistachio" }).focus()
  await page.keyboard.press("ArrowRight")
  const next = palette.getByRole("radio", { name: "Basil" })
  await expect(next).toBeChecked()
  await expect(next).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(item(page, 5)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(palette.getByRole("radio", { name: "Pistachio" })).toBeChecked()
})

// WebKit only Tabs to buttons with a system setting, so these focus a starting
// control directly and then use the keyboard.
async function activate(page: Page, target: Locator, key = "Enter") {
  await target.focus()
  await page.keyboard.press(key)
}

// The dialog moves focus on the next frame. Wait for it before typing.
const titleFocused = (page: Page) => expect(page.getByLabel("Event title")).toBeFocused()

// A closing dialog hands focus back a frame after it leaves the page. Keys sent
// within that frame, faster than anyone types, race the handback.
async function closed(page: Page) {
  await expect(page.locator("[role=dialog]")).toHaveCount(0)
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
}

const ring = (target: Locator) => target.evaluate(el => getComputedStyle(el, "::after").outlineStyle)

test("half hours are one Tab stop that arrows walk, including occupied ones", async ({ page }) => {
  const slot = (time: string) => button(page, "Add event at " + time)
  await expect(page.locator('[data-slot][tabindex="0"]')).toHaveCount(1)
  await slot("8am").focus()
  await page.keyboard.press("ArrowDown")
  await expect(slot("8:30am")).toBeFocused()
  expect(await ring(slot("8:30am"))).toBe("dashed")
  await page.keyboard.press("End")
  await expect(slot("5:30pm")).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Enter")
  await titleFocused(page)
  await expect(page.getByLabel("Starts")).toHaveValue("1020")
  await page.keyboard.press("Escape")
  await expect(slot("5pm")).toBeFocused()
  await page.keyboard.press("Space")
  await titleFocused(page)
  await page.keyboard.press("Enter")
  await expect(button(page, "(No title), 5 – 6pm")).toBeFocused()
})

test("focus follows created, duplicated and deleted events", async ({ page }) => {
  await activate(page, button(page, "Blank calendar"))
  await activate(page, button(page, "Add event"))
  await titleFocused(page)
  await page.keyboard.type("first")
  await page.keyboard.press("Enter")
  const first = button(page, "first, 9 – 10am")
  await expect(first).toBeFocused()
  expect(await ring(first)).toBe("solid")
  await closed(page)
  await page.keyboard.press("Enter")
  await titleFocused(page)
  await activate(page, button(page, "Duplicate event"))
  await expect(page.getByLabel("Event title")).toBeFocused()
  await page.keyboard.press("Enter")
  const copy = button(page, "first, 10 – 11am")
  await expect(copy).toBeFocused()
  await closed(page)
  await page.keyboard.press("Enter")
  await titleFocused(page)
  await activate(page, button(page, "Delete event"))
  await expect(first).toBeFocused()
  await page.keyboard.press("Enter")
  await activate(page, button(page, "Delete event"), "Space")
  await expect(button(page, "Add event")).toBeFocused()
})

test("history and reset never drop focus", async ({ page }) => {
  await item(page, 1).focus()
  await page.keyboard.press("ArrowDown")
  await activate(page, button(page, "Reset No meeting Monday"))
  await expect(button(page, "No meeting Monday")).toBeFocused()

  await activate(page, button(page, "Add event"))
  await titleFocused(page)
  await page.keyboard.press("Enter")
  await expect(item(page, 9)).toBeFocused()
  await closed(page)
  await page.keyboard.press("Control+z")
  // The next key must reach the surviving event as soon as undo removes the new one.
  await page.keyboard.press("Enter")
  await titleFocused(page)
  await expect(page.getByLabel("Event title")).toHaveValue("No meeting Monday retro")
  await page.keyboard.press("Escape")
  await expect(item(page, 8)).toBeFocused()

  await button(page, "Undo").focus()
  while (await button(page, "Undo").isEnabled()) await page.keyboard.press("Enter")
  await expect(button(page, "Undo")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  while (await button(page, "Redo").isEnabled()) await page.keyboard.press("Enter")
  await expect(button(page, "Redo")).toBeFocused()
})

test("redo only moves focus if it removes the focused event", async ({ page }) => {
  await activate(page, item(page, 0))
  await titleFocused(page)
  await activate(page, button(page, "Delete event"))
  await expect(item(page, 1)).toBeFocused()
  await closed(page)

  await page.keyboard.press("Control+z")
  await expect(item(page, 0)).toBeVisible()
  await button(page, "Add event").focus()
  await page.keyboard.press("Control+y")
  await expect(item(page, 0)).toHaveCount(0)
  await expect(button(page, "Add event")).toBeFocused()

  await page.keyboard.press("Control+z")
  await item(page, 0).focus()
  await page.keyboard.press("Control+y")
  await page.keyboard.press("Enter")
  await titleFocused(page)
  await expect(page.getByLabel("Event title")).toHaveValue("quick sync on fewer syncs")
})

test("moving an event with the keyboard keeps it on screen", async ({ page }) => {
  await activate(page, button(page, "Calendar settings"))
  await page.getByLabel("Last hour").selectOption("1440")
  await activate(page, button(page, "Done"))
  await item(page, 8).focus()
  for (let i = 0; i < 24; i++) await page.keyboard.press("ArrowDown")
  await expect(item(page, 8)).toBeFocused()
  // Scrolling lands on whole pixels, so allow a clipped edge.
  await expect(item(page, 8)).toBeInViewport({ ratio: 0.95 })
})

async function drawTime(page: Page, start: number, end: number) {
  const box = (await page.locator('[data-slot="540"]').boundingBox())!
  const at = (minute: number) => box.y + ((minute - 540) * box.height) / 30 + 1
  const x = box.x + box.width / 2
  await page.mouse.move(x, at(start))
  await page.mouse.down()
  await page.mouse.move(x, at(end), { steps: 8 })
}

test("drag an empty time range, name it and undo as a single edit", async ({ page }) => {
  await button(page, "Blank calendar").click()
  await drawTime(page, 615, 705)
  await expect(page.locator(".selection")).toHaveText("10:15 – 11:45am")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.mouse.up()
  await expect(page.getByLabel("Starts")).toHaveValue("615")
  await expect(page.getByLabel("Ends")).toHaveValue("705")
  await page.getByLabel("Event title").fill("late breakfast")
  await page.getByLabel("Event title").press("Enter")
  await expect(button(page, "late breakfast, 10:15 – 11:45am")).toBeVisible()
  await button(page, "Undo").click()
  await expect(page.locator("[data-event]")).toHaveCount(0)
  await button(page, "Redo").click()
  await page.reload()
  await expect(button(page, "late breakfast, 10:15 – 11:45am")).toBeVisible()
})

test("upward selection, Escape and cancelling the editor leave the draft alone", async ({ page }) => {
  await button(page, "Blank calendar").click()
  await drawTime(page, 870, 750)
  await expect(page.locator(".selection")).toHaveText("12:30 – 2:30pm")
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expect(page.locator(".selection")).toHaveCount(0)
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await drawTime(page, 585, 570)
  await expect(page.locator(".selection")).toHaveText("9:30 – 9:45am")
  await page.mouse.up()
  await expect(page.getByLabel("Starts")).toHaveValue("570")
  await expect(page.getByLabel("Ends")).toHaveValue("585")
  await button(page, "Cancel").click()
  await expect(button(page, "Undo")).toBeDisabled()
  await expect(page.locator("[data-event]")).toHaveCount(0)
})

async function dragEvent(page: Page, id: number, part: "start" | "end" | "body", minutes: number) {
  const event = item(page, id)
  const target = part === "body" ? event : event.locator('[data-edge="' + part + '"]')
  const box = (await target.boundingBox())!
  const hour = ((await page.locator(".sheet").boundingBox())!.width * 100) / 948
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + (minutes * hour) / 60, { steps: 10 })
}

test("resize both edges of an inset event, undo and persist the result", async ({ page }) => {
  await dragEvent(page, 4, "start", 15)
  await expect(page.locator('[data-moving="yes"] .drag-time')).toHaveText("11:30am – 12pm")
  await page.mouse.up()
  await expect(item(page, 4)).toHaveAccessibleName("got a sec?, 11:30am – 12pm")
  await dragEvent(page, 4, "end", 45)
  await expect(page.locator('[data-moving="yes"] .drag-time')).toHaveText("11:30am – 12:45pm")
  await page.mouse.up()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(item(page, 4)).toHaveAccessibleName("got a sec?, 11:30am – 12:45pm")
  await button(page, "Undo").click()
  await expect(item(page, 4)).toHaveAccessibleName("got a sec?, 11:30am – 12pm")
  await button(page, "Redo").click()
  await page.reload()
  await expect(item(page, 4)).toHaveAccessibleName("got a sec?, 11:30am – 12:45pm")
})

test("resize a short event, cancel with Escape and keep the original", async ({ page }) => {
  await button(page, "Blank calendar").click()
  await drawTime(page, 1020, 1035)
  await page.mouse.up()
  await page.getByLabel("Event title").fill("walk")
  await page.getByLabel("Event title").press("Enter")
  await page.reload()
  await dragEvent(page, 1, "end", 60)
  await expect(page.locator('[data-moving="yes"] .drag-time')).toHaveText("5 – 6:15pm")
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expect(item(page, 1)).toHaveAccessibleName("walk, 5 – 5:15pm")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(button(page, "Undo")).toBeDisabled()
})

test("Alt-drag duplicates an event in one undoable step", async ({ page }) => {
  await page.keyboard.down("Alt")
  await dragEvent(page, 1, "body", 60)
  await page.mouse.up()
  await page.keyboard.up("Alt")
  await expect(item(page, 1)).toHaveAccessibleName("quick sync on fewer syncs, 9:30 – 10am")
  await expect(item(page, 9)).toHaveAccessibleName("quick sync on fewer syncs, 10:30 – 11am")
  await button(page, "Undo").click()
  await expect(item(page, 9)).toHaveCount(0)
})

test("keyboard adjustments move and resize the focused event in 15-minute steps", async ({ page }) => {
  const event = item(page, 1)
  await event.focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(event).toHaveAccessibleName("quick sync on fewer syncs, 9:15 – 10am")
  await page.keyboard.press("Shift+ArrowDown")
  await expect(event).toHaveAccessibleName("quick sync on fewer syncs, 9:15 – 10:15am")
  await page.keyboard.press("ArrowUp")
  await expect(event).toHaveAccessibleName("quick sync on fewer syncs, 9 – 10am")
  await expect(event).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog")).toBeVisible()
})

test("blocked local storage still allows editing and warns on the first change", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError")
      },
    }),
  )
  await page.reload()
  await expect(page.getByRole("main").getByRole("status", { includeHidden: true })).toHaveText("")
  await button(page, "Dark mode").click()
  await expect(button(page, "Light mode")).toBeVisible()
  await expect(page.getByRole("status")).toContainText("until you reload")
})

test("failed PNG encoding cleans up the canvas and re-enables export", async ({ page }) => {
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = callback => callback(null)
  })
  await button(page, "Download PNG").click()
  await expect(page.getByRole("status")).toHaveText("Couldn’t create the PNG.")
  await expect(page.locator("body > canvas")).toHaveCount(0)
  await expect(button(page, "Download PNG")).toBeEnabled()
})

test("a focused export button doesn’t delay PNG encoding", async ({ page }) => {
  await page.evaluate(() => {
    // Called with the original receiver below.
    // oxlint-disable-next-line typescript/unbound-method
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
      const start = performance.now()
      encode.call(
        this,
        blob => {
          document.body.dataset.encoded = String(Math.round(performance.now() - start))
          callback(blob)
        },
        ...rest,
      )
    }
  })
  const download = page.waitForEvent("download")
  await activate(page, button(page, "Download PNG"))
  await download
  // Unfed, Chromium waits out its one second idle deadline.
  expect(Number(await page.locator("body").getAttribute("data-encoded"))).toBeLessThan(800)
})

test("an obsolete font request cannot stall the latest preview", async ({ page }) => {
  await button(page, "Calendar settings").click()
  await page.evaluate(() => {
    // WebKit can collect the document.fonts wrapper, along with anything
    // assigned to it. Patch the prototype, which stays put.
    // Called with the original receiver below.
    // oxlint-disable-next-line typescript/unbound-method
    const load = FontFaceSet.prototype.load
    FontFaceSet.prototype.load = function (font, text) {
      if (!text?.includes("HOLD")) return load.call(this, font, text)
      document.body.dataset.waiting = "true"
      return new Promise(() => {})
    }
  })
  const zone = page.getByLabel("Zone label")
  await zone.fill("HOLD")
  await expect(page.locator("body")).toHaveAttribute("data-waiting", "true")
  await zone.fill("CET")
  await page.getByLabel("First hour").selectOption("420")
  await expect(page.locator(".sheet canvas")).toHaveAttribute("height", "1364")
})

test("action labels fit on one line across the compact phone breakpoint", async ({ page }) => {
  for (const width of [320, 390, 391, 393, 400, 412]) {
    await page.setViewportSize({ width, height: 844 })
    const fits = await page.locator(".actions button").evaluateAll(buttons =>
      buttons.every(button => {
        const label = document.createRange()
        label.selectNodeContents(button.lastChild!)
        return label.getClientRects().length <= 1 && button.scrollWidth <= button.clientWidth
      }),
    )
    expect(fits, "Action labels at " + width + "px").toBe(true)
  }
})

test("a full day with a long Unicode title survives reload and exports as shown", async ({ page }) => {
  const title = "Offsite 👩🏽‍🚀｜東京・京都・大阪 — everyone from design, product and engineering"
  await button(page, "Blank calendar").click()
  await button(page, "Add event").click()
  await page.getByLabel("Starts").selectOption("0")
  await page.getByLabel("Ends").selectOption("1440")
  await page.getByLabel("Event title").fill(title)
  await page.getByLabel("Event title").press("Enter")
  await expect(button(page, title + ", All day")).toBeVisible()
  await page.reload()
  await expect(button(page, title + ", All day")).toBeVisible()
  await expect(page.locator(".sheet canvas")).toHaveAttribute("height", "2664")
  const download = page.waitForEvent("download")
  await button(page, "Download PNG").click()
  const png = await readFile(await (await download).path())
  expect((await comparePreview(page, png)).changed).toBe(0)
})

test("the calendar is usable while fonts are in flight", async ({ page }) => {
  let resume!: () => void
  const pause = new Promise<void>(resolve => {
    resume = resolve
  })
  await page.route("**/*.woff2", async route => {
    await pause
    await route.continue()
  })
  try {
    await page.reload({ waitUntil: "domcontentloaded" })
    await expect(page.locator(".sheet canvas")).toHaveAttribute("width", "948")
    await expect(page.locator(".opening")).toBeHidden()
    await item(page, 0).click()
    await expect(page.getByLabel("Event title")).toHaveValue("No meeting Monday kickoff")
    await button(page, "Cancel").click()
  } finally {
    resume()
  }
  await page.evaluate(() => document.fonts.ready)
  await expect(item(page, 0)).toBeVisible()
})

test("the opening day, controls and examples stay in view when rotating a short screen", async ({ page }) => {
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [375, 667],
    [844, 390],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const selector of [".sheet", "header", ".actions", "nav"]) {
      await expect(page.locator(selector)).toBeInViewport({ ratio: 1 })
    }
    const lines = await page.locator(".actions .primary").evaluate(button => {
      const label = document.createRange()
      label.selectNodeContents(button.lastChild!)
      return label.getClientRects().length
    })
    expect(lines).toBe(1)
    if (height === 320) {
      await item(page, 0).click()
      const popup = page.getByRole("dialog")
      expect(await popup.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0)
      await button(page, "Cancel").click()
    }
  }
})

test.describe("touch gestures", () => {
  test.use({ hasTouch: true })

  test("touch taps edit events and Chromium swipes scroll tall days unless held", async ({ page, browserName }) => {
    if (browserName !== "chromium") {
      // WebKit exposes taps but no touch movement through Playwright.
      await item(page, 0).tap()
      await expect(page.getByLabel("Event title")).toHaveValue("No meeting Monday kickoff")
      await button(page, "Cancel").tap()
      await expect(page.getByRole("dialog")).toHaveCount(0)
      return
    }
    await page.setViewportSize({ width: 375, height: 667 })
    const client = await page.context().newCDPSession(page)
    async function swipe(selector: string, minutes: number, hold = false, cancel = false) {
      const target = page.locator(selector).first()
      const box = (await target.boundingBox())!
      const hour = ((await page.locator(".sheet").boundingBox())!.width * 100) / 948
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
      if (hold) await expect(page.locator("[data-held]")).toHaveCount(1)
      for (let step = 1; step <= 6; step++) {
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + (((hour * minutes) / 60) * step) / 6 }],
        })
      }
      await client.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] })
    }

    await swipe('[data-event="0"] [data-edge="start"]', 15)
    await expect(item(page, 0)).toHaveAccessibleName(/8:15 – 9am/)
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await button(page, "Calendar settings").tap()
    await page.getByLabel("Last hour").selectOption("1440")
    await button(page, "Done").tap()
    await swipe('[data-event="0"]', 60, true, true)
    await expect(item(page, 0)).toHaveAccessibleName(/8:15 – 9am/)
    await swipe('[data-event="0"]', 60, true)
    await expect(item(page, 0)).toHaveAccessibleName(/9:15 – 10am/)
    await swipe('[data-event="0"]', -180)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
    await expect(item(page, 0)).toHaveAccessibleName(/9:15 – 10am/)
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
})

test("switching templates in another tab cannot erase a saved edit", async ({ page, context }) => {
  const other = await context.newPage()
  await other.goto("/")
  await expect(button(other, "Night shift")).toBeVisible()
  await item(page, 0).click()
  await page.getByLabel("Event title").fill("Keep this meeting")
  await button(page, "Done").click()
  await expect(item(page, 0)).toHaveAccessibleName(/Keep this meeting/)
  await button(other, "Night shift").click()
  await item(other, 0).click()
  await other.getByLabel("Event title").fill("Keep this too")
  await button(other, "Done").click()
  await expect(item(other, 0)).toHaveAccessibleName(/Keep this too/)
  await page.reload()
  await expect(item(page, 0)).toHaveAccessibleName(/Keep this too/)
  await button(page, "No meeting Monday").click()
  await expect(item(page, 0)).toHaveAccessibleName(/Keep this meeting/)
})

test("a missing web font still allows downloading the visible calendar", async ({ page }) => {
  await page.route("**/*.woff2", route => route.abort())
  await page.reload()
  await expect(page.locator(".sheet canvas")).toHaveAttribute("width", "948")
  await page.evaluate(() => document.fonts.ready)
  const download = page.waitForEvent("download", { timeout: 3500 })
  await button(page, "Download PNG").click()
  const file = await download
  expect((await comparePreview(page, await readFile(await file.path()))).changed).toBe(0)
})

test("history shortcuts respect open editors and discard redo after a new edit", async ({ page }) => {
  await item(page, 1).focus()
  await page.keyboard.press("ArrowDown")
  const moved = "quick sync on fewer syncs, 9:45 – 10:15am"
  const original = "quick sync on fewer syncs, 9:30 – 10am"
  await expect(item(page, 1)).toHaveAccessibleName(moved)
  await page.keyboard.press("Control+z")
  await expect(item(page, 1)).toHaveAccessibleName(original)
  await page.keyboard.press("Control+y")
  await expect(item(page, 1)).toHaveAccessibleName(moved)
  await page.keyboard.press("Meta+z")
  await expect(item(page, 1)).toHaveAccessibleName(original)
  await page.keyboard.press("Meta+Shift+z")
  await expect(item(page, 1)).toHaveAccessibleName(moved)
  await item(page, 1).press("Enter")
  await page.getByLabel("Event title").pressSequentially(" today")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(page.getByRole("dialog")).toBeVisible()
  await button(page, "Cancel").click()
  await expect(item(page, 1)).toHaveAccessibleName(moved)
  await page.keyboard.press("Control+z")
  await button(page, "Dark mode").click()
  await page.keyboard.press("Control+Shift+z")
  await expect(button(page, "Redo")).toBeDisabled()
  await expect(item(page, 1)).toHaveAccessibleName(original)
})
