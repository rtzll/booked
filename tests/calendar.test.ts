import { expect, test } from "bun:test"
import { Schema } from "effect"
import {
  adjust,
  type Appointment,
  clock,
  duration,
  eventPaint,
  height,
  layout,
  nextEvent,
  put,
  selectRange,
} from "../src/calendar"
import { defaults, Library } from "../src/examples"
import { requiredAt } from "./requiredAt"

const monday = requiredAt(defaults.drafts, 0)
const day = {
  ...monday,
  from: 540,
  to: 1140,
  events: [
    { ...requiredAt(monday.events, 0), start: 540, end: 660 },
    { ...requiredAt(monday.events, 1), start: 615, end: 645 },
    { ...requiredAt(monday.events, 2), start: 1080, end: 1140 },
  ] satisfies [Appointment, Appointment, Appointment],
}

test("Monday has a ten-hour crop and one inset interruption", () => {
  expect(Schema.is(Library)(defaults)).toBe(true)
  expect(height(monday)).toBe(1264)
  const boxes = layout(monday)
  expect(boxes.filter(b => b.overlap).map(b => b.event.title)).toEqual(["got a sec?"])
  expect(boxes[4]).toMatchObject({ x: 234, y: 564, w: 680, h: 70 })
})

test("clock and range labels handle noon and midnight", () => {
  expect(clock(0, false, true)).toBe("12 AM")
  expect(clock(720, false, true)).toBe("12 PM")
  expect(clock(1440, true)).toBe("00:00")
  const full = { ...day.events[0], start: 0, end: 1440 }
  expect(duration(full, false)).toBe("All day")
  expect(duration(full, true)).toBe("All day")
  expect(duration({ ...full, start: 60 }, false)).toBe("1am – 12am")
  expect(duration({ ...full, start: 1425 }, false)).toBe("11:45pm – 12am")
  expect(duration(day.events[0], false)).toBe("9 – 11am")
  expect(duration({ ...day.events[0], end: 720 }, false)).toBe("9am – 12pm")
})

test("new events extend the crop and moving them keeps their identity", () => {
  const event = nextEvent(day)
  const extended = put(day, event)
  expect(extended.to).toBe(1200)
  const moved = put(extended, { ...event, start: 465, end: 525 })
  expect(moved.from).toBe(420)
  expect(moved.events.length).toBe(day.events.length + 1)
  expect(nextEvent(day, 1439)).toMatchObject({ start: 1425, end: 1440 })
})

test("dragging keeps duration, clamps at the crop and leaves the original intact", () => {
  expect(adjust(day, 0, -60, "move")).toBe(day)
  expect(adjust(day, 0, 999, "move").events[0]).toMatchObject({ start: 17 * 60, end: 19 * 60 })
  expect(day.events[0].start).toBe(9 * 60)
})

test("dark mode preserves saved colors and uses dark text on light events", () => {
  expect(eventPaint("Blueberry", false)).toEqual({ fill: "#4285f4", text: "#fff" })
  expect(eventPaint("Blueberry", true).text).toBe("#101214")
  expect(eventPaint("Grape", true).text).toBe("#fff")
})

test("selection snaps both endpoints, supports upward drags and stays in the visible day", () => {
  expect(selectRange(day, 543, 612)).toMatchObject({ start: 540, end: 615 })
  expect(selectRange(day, 612, 543)).toEqual(selectRange(day, 543, 612))
  expect(selectRange(day, 653, 654)).toMatchObject({ start: 660, end: 675 })
  expect(selectRange(day, 1138, 1310)).toMatchObject({ start: 1125, end: 1140 })
  expect(selectRange(day, 541, 300)).toMatchObject({ start: 540, end: 555 })
})

test("resizing pins the opposite edge and clamps to the visible day and 15 minutes", () => {
  const change = (offset: number, edge: "start" | "end") => requiredAt(adjust(day, 1, offset, edge).events, 1)
  expect(change(-30, "start")).toMatchObject({ start: 585, end: 645 })
  expect(change(30, "end")).toMatchObject({ start: 615, end: 675 })
  expect(change(120, "start")).toMatchObject({ start: 630, end: 645 })
  expect(change(-120, "end")).toMatchObject({ start: 615, end: 630 })
  expect(change(-900, "start").start).toBe(day.from)
  expect(change(900, "end").end).toBe(day.to)
  expect(adjust(day, 0, -15, "start")).toBe(day)
})

test("copying creates a new identity and leaves the original in place", () => {
  const copied = adjust(day, 1, 60, "copy")
  expect(copied.events.at(-1)).toEqual({ ...day.events[1], id: 3, start: 675, end: 705 })
  expect(copied.events.slice(0, -1)).toEqual([...day.events])
  expect(adjust(day, 1, 0, "copy")).toBe(day)
})
