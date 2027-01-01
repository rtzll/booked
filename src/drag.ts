import { Effect, Queue, Stream } from "effect"
import { Mount } from "effect/ui"
import { type Adjustment, perHour, width } from "./calendar"
import { Msg } from "./state"

// Capture on the sheet after crossing the threshold. This keeps the pointer
// stable as overlapping events reorder, and prevents a click after a drag.
export const Drag = Mount.makeStream("Drag", {}, (sheet: HTMLDivElement) =>
  Stream.callback<typeof Msg.Type>(queue =>
    Effect.acquireRelease(
      Effect.sync(() => attach(sheet, message => Queue.offerUnsafe(queue, message))),
      detach => Effect.sync(detach),
    ),
  ),
)

type Origin = { pointerId: number; y: number } & ({ id: number; mode: Adjustment } | { anchor: number })

function attach(sheet: HTMLElement, send: (msg: typeof Msg.Type) => void) {
  const controller = new AbortController()
  const { signal } = controller
  let origin: Origin | null = null
  let lastStep: number | null = null
  let hold: number | undefined
  let pressed: HTMLElement | null = null
  let suppressTap = false

  function finish(commit: boolean) {
    if (lastStep !== null) send(commit ? Msg.Drop() : Msg.Cancel())
    window.clearTimeout(hold)
    hold = undefined
    pressed?.removeAttribute("data-held")
    pressed = null
    origin = null
    lastStep = null
  }

  sheet.addEventListener(
    "pointerdown",
    e => {
      if (!e.isPrimary || e.button !== 0 || !(e.target instanceof HTMLElement)) return
      suppressTap = false
      const target = e.target.closest("button")
      if (!target) return
      const { event, slot } = target.dataset
      if (event !== undefined) {
        const edge = e.target.dataset.edge
        const mode = edge === "start" || edge === "end" ? edge : e.altKey ? "copy" : "move"
        origin = { pointerId: e.pointerId, y: e.clientY, id: Number(event), mode }
      } else if (slot !== undefined) {
        const rect = target.getBoundingClientRect()
        const anchor = Number(slot) + ((e.clientY - rect.top) / rect.height) * 30
        origin = { pointerId: e.pointerId, y: e.clientY, anchor }
      }
      // Give native scrolling priority only when there's room to scroll.
      // On a single-screen day a finger can drag immediately, like a mouse.
      if (origin && e.pointerType === "touch" && document.documentElement.scrollHeight > innerHeight + 1) {
        hold = window.setTimeout(() => {
          hold = undefined
          pressed = target
          target.dataset.held = ""
        }, 300)
      }
    },
    { signal },
  )

  // Once a drag is intentional, keep the browser from taking over the
  // pointer. Register on the sheet so the rest of the page scrolls normally.
  sheet.addEventListener(
    "touchmove",
    e => {
      if (!origin) return
      if (e.touches.length > 1) finish(false)
      else if (hold === undefined && e.cancelable) e.preventDefault()
    },
    { passive: false, signal },
  )
  // A quarter-hour resize can be shorter than the browser's tap tolerance.
  sheet.addEventListener(
    "touchend",
    e => {
      if (suppressTap && e.cancelable) e.preventDefault()
      suppressTap = false
    },
    { passive: false, signal },
  )
  sheet.addEventListener(
    "contextmenu",
    e => {
      if (pressed) e.preventDefault()
    },
    { signal },
  )

  function move(e: PointerEvent) {
    if (!origin || e.pointerId !== origin.pointerId) return
    const dy = e.clientY - origin.y
    if (lastStep === null) {
      if (Math.abs(dy) < 5) return
      if (hold !== undefined) return finish(false)
      suppressTap = e.pointerType === "touch"
      sheet.setPointerCapture(e.pointerId)
    }
    const hour = (sheet.getBoundingClientRect().width / width) * perHour
    const minutes = (dy / hour) * 60
    const step = Math.round((("anchor" in origin ? origin.anchor : 0) + minutes) / 15) * 15
    if (lastStep === step) return
    lastStep = step
    send(
      "anchor" in origin
        ? Msg.SelectRange({ anchor: origin.anchor, cursor: step })
        : Msg.Drag({ id: origin.id, offset: step, mode: origin.mode }),
    )
  }

  window.addEventListener("pointermove", move, { signal })
  window.addEventListener(
    "pointerup",
    e => {
      if (e.pointerId !== origin?.pointerId) return
      if (lastStep !== null) move(e)
      finish(true)
    },
    { signal },
  )
  window.addEventListener(
    "pointercancel",
    e => {
      if (e.pointerId === origin?.pointerId) finish(false)
    },
    { signal },
  )
  window.addEventListener("blur", () => finish(false), { signal })
  window.addEventListener(
    "keydown",
    e => {
      if (e.key === "Escape") finish(false)
    },
    { signal },
  )
  return () => {
    window.clearTimeout(hold)
    controller.abort()
  }
}
