import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { adjust, Adjustment, Appointment, Day, put } from "./calendar"
import { draftAt, Library } from "./examples"

const editors = { Event: { event: Appointment }, Settings: { day: Day } }
export const Editor = UiSchema.TaggedEnum(editors)

const change = { id: Schema.Int, offset: Schema.Int, mode: Adjustment }
export const Gesture = UiSchema.TaggedEnum({
  Adjust: change,
  Create: { event: Appointment },
})

export const State = Schema.Struct({
  library: Library,
  past: Schema.Array(Day),
  future: Schema.Array(Day),
  notice: Schema.String,
  editor: Schema.NullOr(Editor),
  drag: Schema.NullOr(Gesture),
})
export type State = typeof State.Type

export const Msg = UiSchema.TaggedEnum({
  Choose: { index: Schema.Int },
  ToggleDark: {},
  Reset: {},
  Undo: { shortcut: Schema.Boolean },
  Redo: { shortcut: Schema.Boolean },
  ...editors,
  Save: {},
  Cancel: {},
  Drag: change,
  Nudge: change,
  SelectRange: { anchor: Schema.Finite, cursor: Schema.Finite },
  Drop: {},
  Remove: { id: Schema.Int },
  Duplicate: { event: Appointment },
  Export: { copy: Schema.Boolean },
  Notice: { text: Schema.String },
  Dismiss: {},
})
export type H = Html.H<typeof Msg.Type>

export const current = (s: State) => draftAt(s.library, s.library.current)

export function preview(s: State) {
  const day = current(s)
  if (s.drag?._tag === "Adjust") return adjust(day, s.drag.id, s.drag.offset, s.drag.mode)
  switch (s.editor?._tag) {
    case "Event":
      return put(day, s.editor.event)
    case "Settings":
      return { ...s.editor.day, date: s.editor.day.date || day.date }
    default:
      return day
  }
}
