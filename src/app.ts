import { Effect } from "effect"
import { Command } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { adjust, type Day, nextEvent, sameDay, selectRange } from "./calendar"
import { examples, Library } from "./examples"
import { current, Editor, Gesture, Msg, preview, State } from "./state"
import { Share } from "./share"
import { view } from "./view"

// Shift can produce either "z" or "Z" depending on the keyboard layout.
const historyKeys = HtmlSubscription.shortcuts([
  { key: "z", mod: true, shift: false, message: Msg.Undo() },
  { key: "z", mod: true, shift: true, message: Msg.Redo() },
  { key: "Z", mod: true, shift: true, message: Msg.Redo() },
  { key: "y", ctrl: true, shift: false, message: Msg.Redo() },
])

const dismiss = Command.make("Dismiss", { mode: "switch" }, () =>
  Effect.sleep("2500 millis").pipe(Effect.as(Msg.Dismiss())),
)

function edit(s: State, day: Day, past = [...s.past.slice(-49), current(s)], future: readonly Day[] = []): State {
  const drafts = [...s.library.drafts]
  drafts[s.library.current] = day
  return { ...s, editor: null, drag: null, past, future, library: { ...s.library, drafts } }
}

export const App = Html.component({
  name: "Booked", props: Library, model: State, message: Msg,
}).make({
  init: ({ props }) => ({ library: props, past: [], future: [], notice: "", editor: null, drag: null }),
  subscriptions: ({ model }) => [!model.editor && !model.drag && historyKeys],
  update: {
    Choose: ($, { index }) => $.model.library.current === index ? $.model : $.evolve({
      library: { ...$.model.library, current: index }, past: [], future: [],
    }),
    Event: ($, { event }) => $.evolve({ editor: Editor.Event({ event }) }),
    Settings: ($, { day }) => $.evolve({ editor: Editor.Settings({ day }) }),
    Drag: ($, { id, offset, mode }) => $.evolve({ drag: Gesture.Adjust({ id, offset, mode }) }),
    Nudge: ({ model }, { id, offset, mode }) => {
      const day = adjust(current(model), id, offset, mode)
      return day === current(model) ? model : edit(model, day)
    },
    SelectRange: ($, { anchor, cursor }) => $.evolve({
      drag: Gesture.Create({ event: selectRange(current($.model), anchor, cursor) }),
    }),
    Drop: ({ model }) => {
      if (model.drag?._tag === "Create") {
        return { ...model, drag: null, editor: Editor.Event({ event: model.drag.event }) }
      }
      const day = preview(model)
      return day === current(model) ? { ...model, drag: null } : edit(model, day)
    },
    Cancel: $ => $.evolve({ editor: null, drag: null }),
    Save: ({ model }) => {
      const day = preview(model)
      return sameDay(current(model), day) ? { ...model, editor: null, drag: null } : edit(model, day)
    },
    Remove: ({ model }, { id }) => {
      const day = current(model)
      return edit(model, { ...day, events: day.events.filter(e => e.id !== id) })
    },
    Duplicate: ($, { event }) => {
      const duration = event.end - event.start
      const start = event.end + duration <= 1440 ? event.end : Math.max(0, event.start - duration)
      const { id } = nextEvent(current($.model))
      return $.evolve({ editor: Editor.Event({ event: { ...event, id, start, end: start + duration } }) })
    },
    ToggleDark: ({ model }) => edit(model, { ...current(model), dark: !current(model).dark }),
    Reset: ({ model }) => edit(model, examples[model.library.current].day),
    Undo: ({ model: s }) => s.past.length
      ? edit(s, s.past.at(-1)!, s.past.slice(0, -1), [...s.future, current(s)]) : s,
    Redo: ({ model: s }) => s.future.length
      ? edit(s, s.future.at(-1)!, [...s.past, current(s)], s.future.slice(0, -1)) : s,
    Export: ($, { copy }) => $.evolve({ notice: "" }).run(
      Share.make({ day: current($.model), copy }).pipe(Command.match({
        onSuccess: text => Msg.Notice({ text }),
        onFailure: error => Msg.Notice({ text: error.reason }),
      })),
    ),
    Notice: ($, { text }) => $.evolve({ notice: text }).run(dismiss.make()),
    Dismiss: $ => $.evolve({ notice: "" }),
  },
  view,
})
