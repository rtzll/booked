import { expect, test } from "bun:test"
import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { App } from "../src/app"
import { layout, nextEvent } from "../src/calendar"
import { defaults } from "../src/examples"
import { AddEvent, EventTarget, EventTitle, recover, Thumbnail } from "../src/focus"
import { current, Msg } from "../src/state"

const open = () => Story.start(App, defaults)
type Cursor = ReturnType<typeof open>
const day = (story: Cursor) => current(story.model)
const event = (id: number) => EventTarget.at(String(id)).name

// Which element the last update asked to focus, settling that Command.
function focused(story: Cursor) {
  const pending = story.pending[0] as { command: { name: string, args: { ref: { name: string } } } } | undefined
  if (!pending) return null
  expect(pending.command.name).toBe(HtmlCommand.Focus.name)
  story.resolve(HtmlCommand.Focus, { found: true })
  return pending.command.args.ref.name
}

test("a new event and a copy take focus, an edit leaves the dialog to return it", () => {
  const story = open()
  const added = nextEvent(day(story))
  story.send(Msg.Event({ event: added })).send(Msg.Save())
  expect(focused(story)).toBe(event(added.id))
  story.send(Msg.Event({ event: { ...added, title: "renamed" } })).send(Msg.Save())
  expect(focused(story)).toBeNull()
  story.send(Msg.Duplicate({ event: added }))
  expect(focused(story)).toBe(EventTitle.name)
})

test("deleting walks to a neighbour and ends on Add event", () => {
  const story = open()
  const ids = layout(day(story)).map(row => row.event.id)
  story.send(Msg.Remove({ id: ids[0]! }))
  expect(focused(story)).toBe(event(ids[1]!))
  for (const id of ids.slice(1, -1)) {
    story.send(Msg.Remove({ id }))
    focused(story)
  }
  story.send(Msg.Remove({ id: ids.at(-1)! }))
  expect(focused(story)).toBe(AddEvent.name)
})

test("reset returns to the calendar's thumbnail", () => {
  const story = open()
  story.send(Msg.ToggleDark()).send(Msg.Reset())
  expect(focused(story)).toBe(Thumbnail.at("0").name)
})

test("only the undo shortcut has to recover focus", () => {
  const story = open()
  const added = nextEvent(day(story))
  story.send(Msg.Event({ event: added })).send(Msg.Save())
  focused(story)
  story.send(Msg.Undo({ shortcut: true }))
  expect(story.pending.map(p => p.command.name)).toEqual([recover.name])
  story.resolve(recover, undefined as never)
  story.send(Msg.Redo({ shortcut: false }))
  expect(story.pending).toEqual([])
})
