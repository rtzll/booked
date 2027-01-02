import { assert, choice, expect, host, test } from "@anomaly/tear/mbt"
import { Effect, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Story } from "effect/ui/testing"
import { App } from "../src/app"
import { type Day, nextEvent, sameDay } from "../src/calendar"
import { load, saveChanges } from "../src/drafts"
import { defaults, type Library } from "../src/examples"
import { current, Msg, preview, type State } from "../src/state"
import { requiredAt } from "./requiredAt"

// Two tabs share one store, which can fill up at any moment. Each tab drives the
// real reducer and persists through the real merge and load code.
type Action = { op: "send"; tab: number; msg: typeof Msg.Type } | { op: "reload"; tab: number } | { op: "storage" }

function open() {
  let value: string | undefined
  // `save` reports what the last action did to storage.
  const store: { full: boolean; save: "none" | "saved" | "failed" } = { full: false, save: "none" }
  const storage = KeyValueStore.layerStorage(() => ({
    length: value === undefined ? 0 : 1,
    key: () => null,
    removeItem: () => {},
    clear: () => {},
    getItem: () => value ?? null,
    setItem: (_, next) => {
      if (store.full) throw new Error("Full")
      value = next
    },
  }))
  const read = () => Effect.runSync(load.pipe(Effect.provide(storage)))
  const tab = () => {
    const library = read()
    // `base` is what this tab last wrote successfully, as the mounted stream tracks it.
    return { story: Story.start(App, library), base: library }
  }
  const save = (base: Library, library: Library) =>
    Effect.runSync(Stream.runCollect(saveChanges(base, Stream.make(library))).pipe(Effect.provide(storage)))
  return { store, read, tab, save, tabs: [tab(), tab()] }
}

type App_ = ReturnType<typeof open>
const observe = (app: App_) => ({
  full: app.store.full,
  save: app.store.save,
  stored: app.read(),
  tabs: app.tabs.map(({ story, base }) => ({ model: story.model, base })),
})
type Snapshot = ReturnType<typeof observe>

const booked = host<App_, Action, void, Snapshot>({
  open,
  observe,
  act(app, action) {
    app.store.save = "none"
    if (action.op === "storage") app.store.full = !app.store.full
    else if (action.op === "reload") app.tabs[action.tab] = app.tab()
    else {
      const tab = requiredAt(app.tabs, action.tab)
      const before = tab.story.model.library
      // Focus and scroll commands stay pending, as a slow render would leave them.
      for (const { command } of tab.story.current.pending) tab.story.keepPending(command)
      tab.story.send(action.msg)
      const after = tab.story.model.library
      if (after === before) return
      const failed = app.save(tab.base, after).length > 0
      app.store.save = failed ? "failed" : "saved"
      if (!failed) tab.base = after
    }
  },
})

function messages(s: State): (typeof Msg.Type)[] {
  const day = current(s)
  const [first] = day.events
  const last = day.events.at(-1)
  const ids = [...new Set([first?.id, last?.id])].filter(id => id !== undefined)
  if (s.drag) return [Msg.Drop(), Msg.Cancel()]
  if (s.editor?._tag === "Event") {
    const { event } = s.editor
    return [
      Msg.Save(),
      Msg.Cancel(),
      Msg.Duplicate({ event }),
      Msg.Event({ event: { ...event, title: "sleep in" } }),
      Msg.Event({ event: { ...event, start: 0, end: 60 } }),
      Msg.Event({ event: { ...event, start: 1380, end: 1440 } }),
      ...(day.events.some(e => e.id === event.id) ? [Msg.Remove({ id: event.id })] : []),
    ]
  }
  if (s.editor) {
    const draft = s.editor.day
    return [
      Msg.Save(),
      Msg.Cancel(),
      Msg.Settings({ day: { ...draft, date: "" } }),
      Msg.Settings({ day: { ...draft, date: "2028-02-29" } }),
      Msg.Settings({ day: { ...draft, from: 0, to: 1440 } }),
      Msg.Settings({ day: { ...draft, military: !draft.military } }),
    ]
  }
  return [
    Msg.Choose({ index: 0 }),
    Msg.Choose({ index: 1 }),
    Msg.ToggleDark(),
    Msg.Reset(),
    Msg.Undo({ shortcut: false }),
    Msg.Undo({ shortcut: true }),
    Msg.Redo({ shortcut: false }),
    Msg.Settings({ day }),
    Msg.Event({ event: nextEvent(day) }),
    Msg.SelectRange({ anchor: day.from - 90, cursor: day.from + 40 }),
    Msg.SelectRange({ anchor: day.to + 90, cursor: day.to - 7 }),
    ...ids.flatMap(id => [
      Msg.Remove({ id }),
      Msg.Event({ event: day.events.find(e => e.id === id)! }),
      Msg.Nudge({ id, offset: 15, mode: "copy" }),
      Msg.Nudge({ id, offset: -90, mode: "move" }),
      Msg.Drag({ id, offset: 1500, mode: "end" }),
      Msg.Drag({ id, offset: -1500, mode: "start" }),
      Msg.Drag({ id, offset: 45, mode: "move" }),
    ]),
  ]
}

function valid(day: Day) {
  assert(day.from < day.to && day.from >= 0 && day.to <= 1440, "the visible day is a real range")
  assert(new Set(day.events.map(e => e.id)).size === day.events.length, "event ids are unique")
  for (const e of day.events) {
    assert(day.from <= e.start && e.start < e.end && e.end <= day.to, "events stay inside the day")
    assert(e.start % 15 === 0 && e.end % 15 === 0, "events stay on the quarter hour")
  }
}

type Last = { before: Snapshot; action: Action } | null
export default test<Action, { last: Last }, { booked: typeof booked }>({
  id: "editor-and-drafts",
  maxSteps: 40,
  hosts: { booked },
  state: () => ({ last: null }),
  choices({ snapshots: { booked: s } }) {
    const actions: Action[] = [{ op: "storage" }]
    for (const [tab, { model }] of s.tabs.entries()) {
      actions.push({ op: "reload", tab })
      for (const msg of messages(model)) actions.push({ op: "send", tab, msg })
    }
    return actions.map(a => choice(a))
  },
  act({ state, hosts, snapshots }, action) {
    state.last = { before: snapshots.booked, action }
    hosts.booked.send(action)
  },
  check(ctx) {
    const {
      state: { last },
      snapshots: { booked: s },
    } = ctx
    for (const { model } of s.tabs) {
      for (const day of model.library.drafts) valid(day)
      valid(preview(model))
      assert(model.past.length <= 50, "history is bounded")
    }
    for (const day of s.stored.drafts) valid(day)
    if (!last) return
    const { before, action } = last
    if (action.op !== "send") {
      expect(s.stored, "reloads and quota changes never write").toEqual(before.stored)
      if (action.op === "reload") {
        expect(requiredAt(s.tabs, action.tab).model.library, "a reload shows the saved drafts").toEqual(before.stored)
      }
      return
    }
    const old = requiredAt(before.tabs, action.tab)
    const now = requiredAt(s.tabs, action.tab).model
    const other = 1 - action.tab
    expect(requiredAt(s.tabs, other), "one tab never changes the other").toEqual(requiredAt(before.tabs, other))
    const { msg } = action
    if (["Drag", "SelectRange", "Cancel", "Event", "Settings", "Duplicate"].includes(msg._tag)) {
      expect(now.library, "previews and cancels commit nothing").toEqual(old.model.library)
    }
    if (s.save === "saved") {
      ctx.collect("saved")
      expect(s.stored.current, "save the selected calendar").toEqual(now.library.current)
      for (const [i, day] of now.library.drafts.entries()) {
        const edited = !sameDay(day, requiredAt(old.base.drafts, i))
        const stored = requiredAt(before.stored.drafts, i)
        expect(requiredAt(s.stored.drafts, i), "merge only the drafts this tab edited").toEqual(edited ? day : stored)
        if (!edited && !sameDay(day, stored)) ctx.collect("kept the other tab's edit")
      }
    } else {
      if (!s.full) expect(now.library, "every change is saved while storage has room").toEqual(old.model.library)
      expect(s.stored, "a failed or unneeded save leaves storage alone").toEqual(before.stored)
      if (s.save === "failed") ctx.collect("save failed")
    }
    if (msg._tag === "Undo" && old.model.past.length) {
      ctx.collect("undo")
      expect(current(now), "undo restores the previous day").toEqual(old.model.past.at(-1)!)
      expect(now.future.at(-1), "redo can bring it back").toEqual(current(old.model))
    }
    if (msg._tag === "Redo" && old.model.future.length) {
      ctx.collect("redo")
      expect(current(now), "redo restores the undone day").toEqual(old.model.future.at(-1)!)
    }
    if (msg._tag === "Reset") {
      expect(current(now), "reset restores the example").toEqual(requiredAt(defaults.drafts, now.library.current))
    }
  },
})
