import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
import { HtmlFiles } from "effect/ui/html"
import { Day } from "./calendar"
import { loadFonts, paint } from "./render"

async function png(day: Day) {
  await loadFonts(day)
  const canvas = document.createElement("canvas")
  // An attached canvas inherits the same font smoothing as the preview.
  // Some browsers rasterize detached text with a heavier weight.
  canvas.hidden = true
  document.body.append(canvas)
  try {
    paint(canvas, day)
  } finally {
    canvas.remove()
  }
  const blob = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Cannot encode PNG"))))
  })
  // Chromium encodes in idle time. While the export button keeps focus it can
  // wait a full second for some, unless frames keep coming.
  let encoding = true
  const frame = () => {
    if (encoding) requestAnimationFrame(frame)
  }
  frame()
  return blob.finally(() => (encoding = false))
}

export class ExportFailed extends Schema.TaggedError<ExportFailed, { readonly brand: unique symbol }>()(
  "ExportFailed",
  { reason: Schema.String },
) {}

const pngFailed = () => new ExportFailed({ reason: "Couldn’t create the PNG." })

const download = Effect.fn("Booked.download")(function* (day: Day) {
  const blob = yield* Effect.tryPromise({ try: () => png(day), catch: pngFailed })
  const file = yield* Effect.try({
    try: () => new File([blob], "booked-" + day.date + ".png", { type: blob.type }),
    catch: pngFailed,
  })
  yield* HtmlFiles.download(file).pipe(
    Effect.catchDefect(() => Effect.fail(new ExportFailed({ reason: "Couldn’t download the PNG." }))),
  )
  return "PNG downloaded"
})

export class Share extends Command.Service<Share>()("Booked/Share", {
  args: { day: Day, copy: Schema.Boolean },
  success: Schema.String,
  error: ExportFailed,
}) {
  static readonly layer = this.toLayer(({ day, copy }) => {
    if (!copy) return download(day)
    // Begin writing during the click. ClipboardItem accepts a pending Blob.
    return Effect.tryPromise({
      try: () => navigator.clipboard.write([new ClipboardItem({ "image/png": png(day) })]),
      catch: () => new ExportFailed({ reason: "Couldn’t copy. Try downloading the PNG." }),
    }).pipe(Effect.as("Image copied"))
  })
}
