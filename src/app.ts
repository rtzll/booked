import { Effect } from "effect"
import { Command } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { adjust, type Day, nextEvent, sameDay, selectRange } from "./calendar"
import { exampleAt, Library } from "./examples"
import { AddEvent, EventTarget, EventTitle, focus, neighbor, recover, reveal, Thumbnail } from "./focus"
import { current, Editor, Gesture, Msg, preview, State } from "./state"
import { Share } from "./share"
import { view } from "./view"

// Shift can produce either "z" or "Z" depending on the keyboard layout.
const historyKeys = HtmlSubscription.shortcuts([
  { key: "z", mod: true, shift: false, message: Msg.Undo({ shortcut: true }) },
  { key: "z", mod: true, shift: true, message: Msg.Redo({ shortcut: true }) },
  { key: "Z", mod: true, shift: true, message: Msg.Redo({ shortcut: true }) },
  { key: "y", ctrl: true, shift: false, message: Msg.Redo({ shortcut: true }) },
])

const dismiss = Command.make("Dismiss", { mode: "switch" }, () =>
  Effect.sleep("2500 millis").pipe(Effect.as(Msg.Dismiss())),
)

function edit(s: State, day: Day, past = [...s.past.slice(-49), current(s)], future: readonly Day[] = []): State {
  const drafts = [...s.library.drafts]
  drafts[s.library.current] = day
  return { ...s, editor: null, drag: null, past, future, library: { ...s.library, drafts } }
}

// Undo and redo shortcuts can remove the focused event, time slot or reset button.
// Their toolbar buttons keep focus themselves.
function lost(s: State, before: Day, after: Day) {
  const removed = before.events.find(e => !after.events.some(next => next.id === e.id))
  if (removed) return neighbor(before, after, removed.id)
  if (before.from !== after.from || before.to !== after.to) return AddEvent
  const index = s.library.current
  return sameDay(after, exampleAt(index).day) ? Thumbnail.at(String(index)) : null
}

export const App = Html.component({
  name: "Booked",
  props: Library,
  model: State,
  message: Msg,
}).make({
  init: ({ props }) => ({ library: props, past: [], future: [], notice: "", editor: null, drag: null }),
  subscriptions: ({ model }) => [!model.editor && !model.drag && historyKeys],
  update: {
    Choose: ($, { index }) =>
      $.model.library.current === index
        ? $.model
        : $.evolve({
            library: { ...$.model.library, current: index },
            past: [],
            future: [],
          }),
    Event: ($, { event }) => $.evolve({ editor: Editor.Event({ event }) }),
    Settings: ($, { day }) => $.evolve({ editor: Editor.Settings({ day }) }),
    Drag: ($, { id, offset, mode }) => $.evolve({ drag: Gesture.Adjust({ id, offset, mode }) }),
    Nudge: ($, { id, offset, mode }) => {
      const day = adjust(current($.model), id, offset, mode)
      return day === current($.model) ? $.model : $.set(edit($.model, day)).run(reveal(id))
    },
    SelectRange: ($, { anchor, cursor }) =>
      $.evolve({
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
    Save: $ => {
      const { editor } = $.model
      const day = preview($.model)
      const before = current($.model)
      const next = sameDay(before, day) ? { ...$.model, editor: null, drag: null } : edit($.model, day)
      // A new event covers the slot it came from, and a copy isn't its original.
      // Follow what was made. Edits return to whatever opened the dialog.
      if (editor?._tag !== "Event" || before.events.some(e => e.id === editor.event.id)) return $.set(next)
      return $.set(next).run(focus(EventTarget.at(String(editor.event.id))))
    },
    Remove: ($, { id }) => {
      const day = current($.model)
      const next = { ...day, events: day.events.filter(e => e.id !== id) }
      return $.set(edit($.model, next)).run(focus(neighbor(day, next, id)))
    },
    Duplicate: ($, { event }) => {
      const duration = event.end - event.start
      const start = event.end + duration <= 1440 ? event.end : Math.max(0, event.start - duration)
      const { id } = nextEvent(current($.model))
      return $.evolve({ editor: Editor.Event({ event: { ...event, id, start, end: start + duration } }) }).run(
        focus(EventTitle),
      )
    },
    ToggleDark: ({ model }) => edit(model, { ...current(model), dark: !current(model).dark }),
    Reset: $ => {
      const index = $.model.library.current
      return $.set(edit($.model, exampleAt(index).day)).run(focus(Thumbnail.at(String(index))))
    },
    Undo: ($, { shortcut }) => {
      const s = $.model
      const day = s.past.at(-1)
      if (!day) return s
      const next = $.set(edit(s, day, s.past.slice(0, -1), [...s.future, current(s)]))
      const ref = shortcut ? lost(s, current(s), day) : null
      return ref ? next.run(recover.make({ ref })) : next
    },
    Redo: ($, { shortcut }) => {
      const s = $.model
      const day = s.future.at(-1)
      if (!day) return s
      const next = $.set(edit(s, day, [...s.past, current(s)], s.future.slice(0, -1)))
      const ref = shortcut ? lost(s, current(s), day) : null
      return ref ? next.run(recover.make({ ref })) : next
    },
    Export: ($, { copy }) =>
      $.evolve({ notice: "" }).run(
        Share.make({ day: current($.model), copy }).pipe(
          Command.match({
            onSuccess: text => Msg.Notice({ text }),
            onFailure: error => Msg.Notice({ text: error.reason }),
          }),
        ),
      ),
    Notice: ($, { text }) => $.evolve({ notice: text }).run(dismiss.make()),
    Dismiss: $ => $.evolve({ notice: "" }),
  },
  view,
})
