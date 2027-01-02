import { Effect, Option, Scheduler } from "effect"
import { Command, Component, Renderer } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { type Day, layout } from "./calendar"

// Where to put focus when an update removes or covers what had it.
export const EventTarget = Html.ref("EventTarget", "button")
export const EventTitle = Html.ref("EventTitle", "input")
export const AddEvent = Html.ref("AddEvent", "button")
export const Thumbnail = Html.ref("Thumbnail", "button")

export const focus = <Node extends HTMLElement>(ref: Renderer.Ref<Node>) =>
  HtmlCommand.Focus.make({ ref }).pipe(Command.as(Component.noop))

export const reveal = (id: number) =>
  HtmlCommand.ScrollIntoView.make({ ref: EventTarget.at(String(id)), options: { block: "nearest" } }).pipe(
    Command.as(Component.noop),
  )

/** The nearest event in Tab order that is still there, or else "Add event". */
export function neighbor(before: Day, after: Day, id: number) {
  const rows = layout(before)
  const at = rows.findIndex(row => row.event.id === id)
  const next = [...rows.slice(at + 1), ...rows.slice(0, at).reverse()].find(row =>
    after.events.some(e => e.id === row.event.id),
  )
  return next ? EventTarget.at(String(next.event.id)) : AddEvent
}

/** Focus `ref` only if the last render dropped the focused element. */
export const recover = Command.make("RecoverFocus", { args: { ref: Renderer.Ref } }, ({ ref }) =>
  Effect.gen(function* () {
    const element = yield* Renderer.Refs.use(refs => refs.lookup(ref))
    if (Option.isNone(element)) return
    const target = element.value as HTMLElement
    const { activeElement, body } = target.ownerDocument
    if (activeElement === body) yield* Html.Host.useSync(host => host.focus(target, {}))
  }).pipe(
    // Lookup waits for the render. Finish moving focus before the next keydown.
    Effect.provideService(Scheduler.PreventSchedulerYield, true),
    Effect.as(Component.noop),
  ),
)
