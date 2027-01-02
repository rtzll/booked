import "./style.css"
import { Effect, Fiber, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { App } from "./app"
import { browserStorage, load } from "./drafts"
import { Share } from "./share"

const app = BrowserHost.mount(App, load, document.getElementById("app")!, { head: false }).pipe(
  Layer.provide([browserStorage, Share.layer]),
)
const fiber = Effect.runFork(Layer.launch(app))
if (import.meta.hot) {
  // Vite awaits the disposer before reloading, though its declaration says void.
  const hot: { dispose(cleanup: () => Promise<void>): void } = import.meta.hot
  hot.dispose(() => Effect.runPromise(Fiber.interrupt(fiber)))
}
