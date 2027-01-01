import { test } from "bun:test"
import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { App } from "../src/app"
import { defaults } from "../src/examples"
import { ExportFailed, Share } from "../src/share"

const host = Layer.mergeAll(
  TestHost.layer(),
  KeyValueStore.layerMemory,
  TestClock.layer(),
  Share.toLayer(({ copy }) =>
    copy
      ? Effect.fail(new ExportFailed({ reason: "Clipboard blocked" }))
      : Effect.sleep("1 second").pipe(Effect.as("PNG downloaded")),
  ),
)

test("a download after a failed copy locks both buttons and gets a fresh notice timer", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, defaults)
    const copy = HtmlLocator.role("button", { name: "Copy" })
    const download = HtmlLocator.role("button", { name: "Download PNG" })
    const status = HtmlLocator.role("status")
    yield* play.click(copy)
    yield* play.expect(status).toHaveText("Clipboard blocked")
    yield* TestClock.adjust("1 second")
    yield* play.click(download)
    // Busy export buttons stay focusable, so they're only marked disabled.
    yield* play.expect(copy).toHaveAttribute("aria-disabled", "true")
    yield* play.expect(download).toHaveAttribute("aria-disabled", "true")
    yield* TestClock.adjust("1 second")
    yield* play.expect(download).toHaveAttribute("aria-disabled", false)
    yield* play.expect(copy).toHaveAttribute("aria-disabled", false)
    yield* TestClock.adjust("2 seconds")
    yield* play.expect(status).toHaveText("PNG downloaded")
    yield* TestClock.adjust("500 millis")
    yield* play.expect(status).toHaveText("")
  }).pipe(Effect.scoped, Effect.provide(host), Effect.runPromise))
