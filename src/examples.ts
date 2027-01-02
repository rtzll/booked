import { Schema } from "effect"
import { Day, type Color } from "./calendar"

function example(
  name: string,
  date: string,
  from: number,
  to: number,
  rows: [number, number, Color, string][],
  dark = false,
) {
  const day: Day = {
    date,
    zone: "ET",
    from: from * 60,
    to: to * 60,
    dark,
    military: false,
    events: rows.map(([start, end, color, title], id) => ({
      id,
      title,
      start: start * 60,
      end: end * 60,
      color,
    })),
  }
  return { name, day }
}

export const examples = [
  example("No meeting Monday", "2027-01-04", 8, 18, [
    [8, 9, "Blueberry", "No meeting Monday kickoff"],
    [9.5, 10, "Peacock", "quick sync on fewer syncs"],
    [10, 11, "Grape", "align on the definition of a meeting"],
    [11, 12.5, "Blueberry", "focus time"],
    [11.25, 12, "Flamingo", "got a sec?"],
    [13, 14, "Pistachio", "working lunch"],
    [14, 16, "Peacock", "meeting reduction task force"],
    [16.5, 17, "Grape", "reschedule actual work"],
    [17, 18, "Blueberry", "No meeting Monday retro"],
  ]),
  example(
    "Night shift",
    "2027-02-13",
    14,
    24,
    [
      [14, 16, "Grape", "wake up slowly"],
      [16, 16.5, "Tomato", "hiss at the sun"],
      [17, 18, "Blueberry", "order blackout curtains"],
      [18, 19, "Grape", "avoid mirrors"],
      [19.5, 20, "Flamingo", "dentist (just the two teeth)"],
      [20, 22, "Tomato", "dinner with a friend"],
      [22.5, 24, "Blueberry", "turn into a bat"],
    ],
    true,
  ),
  example("A dog’s life", "2027-03-07", 7, 17, [
    [7, 7.5, "Banana", "wake the humans"],
    [7.5, 8, "Pistachio", "breakfast"],
    [8, 8.5, "Basil", "pretend nobody fed me"],
    [8.5, 9, "Pistachio", "breakfast"],
    [9, 11, "Peacock", "watch the door"],
    [11, 11.5, "Tomato", "DEFEND HOUSE FROM MAIL"],
    [12, 14, "Banana", "nap in sunbeam"],
    [14, 15, "Pistachio", "read the neighborhood news"],
    [15, 16.5, "Basil", "carry a very good stick home"],
    [16.5, 17, "Pistachio", "lose stick"],
  ]),
  example("Launch day", "2027-04-01", 9, 19, [
    [9, 10, "Flamingo", "ship it"],
    [10, 10.5, "Grape", "check analytics"],
    [10.5, 11, "Blueberry", "refresh analytics"],
    [11, 13, "Tomato", "figure out why we have one user"],
    [13, 13.5, "Flamingo", "thank mom"],
    [14, 15.5, "Grape", "find out it’s me"],
    [15.5, 16, "Blueberry", "call mom again"],
    [16, 17, "Pistachio", "second user!"],
    [17, 19, "Grape", "write about 100% growth"],
  ]),
  example("Blank calendar", "2026-12-18", 9, 19, []),
]

export const Library = Schema.Struct({ current: Schema.Int, drafts: Schema.Array(Day) })
export type Library = typeof Library.Type
export const defaults: Library = { current: 0, drafts: examples.map(e => e.day) }

export function draftAt(library: Library, index: number) {
  const day = library.drafts[index]
  if (!day) throw new RangeError(`Missing draft at index ${index}`)
  return day
}

export function exampleAt(index: number) {
  const template = examples[index]
  if (!template) throw new RangeError(`Missing example at index ${index}`)
  return template
}
