import { Schema } from "effect"

export const colors = {
  Tomato: "#f4511e",
  Banana: "#f6bf26",
  Pistachio: "#7cb342",
  Basil: "#0b8043",
  Peacock: "#039be5",
  Blueberry: "#4285f4",
  Grape: "#8e24aa",
  Flamingo: "#e67c73",
  Graphite: "#616161",
}
export type Color = keyof typeof colors
// Calendar uses lighter event fills and switches to dark ink for bright
// backgrounds in its dark theme. Keep each event's saved color unchanged.
const darkColors: Record<Color, string> = {
  Tomato: "#ef8265",
  Banana: "#f1cf69",
  Pistachio: "#95c36c",
  Basil: "#77af88",
  Peacock: "#75bce5",
  Blueberry: "#72a6df",
  Grape: "#9244ab",
  Flamingo: "#e89b95",
  Graphite: "#6d7176",
}
export function eventPaint(color: Color, dark: boolean) {
  return {
    fill: dark ? darkColors[color] : colors[color],
    text: dark && color !== "Grape" && color !== "Graphite" ? "#101214" : "#fff",
  }
}

export const palette = Object.keys(colors) as Color[]
const minute = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1440 }))
export const Appointment = Schema.Struct({
  id: Schema.Int,
  title: Schema.String,
  start: minute,
  end: minute,
  color: Schema.Literals(palette),
})
export type Appointment = typeof Appointment.Type

export const Day = Schema.Struct({
  date: Schema.String,
  zone: Schema.String,
  dark: Schema.Boolean,
  military: Schema.Boolean,
  from: minute,
  to: minute,
  events: Schema.Array(Appointment),
})
export type Day = typeof Day.Type
export const sameDay = Schema.toEquivalence(Day)

// Minutes after local midnight. A zone is just a label on the screenshot.
export function clock(time: number, military: boolean, axis = false) {
  const hour = Math.floor(time / 60) % 24
  const minutes = time % 60
  const digits = String(minutes).padStart(2, "0")
  if (military) return String(hour).padStart(2, "0") + ":" + digits
  return (
    String(hour % 12 || 12) +
    (minutes ? ":" + digits : "") +
    (axis ? (hour < 12 ? " AM" : " PM") : hour < 12 ? "am" : "pm")
  )
}

export function duration(event: Appointment, military: boolean) {
  const { start, end } = event
  if (start === 0 && end === 1440) return "All day"
  let first = clock(start, military)
  const last = clock(end, military)
  if (!military && end !== 1440 && first.slice(-2) === last.slice(-2)) first = first.slice(0, -2)
  return first + " – " + last
}

export function put(day: Day, event: Appointment): Day {
  return {
    ...day,
    from: Math.min(day.from, Math.floor(event.start / 60) * 60),
    to: Math.max(day.to, Math.ceil(event.end / 60) * 60),
    events: day.events.some(e => e.id === event.id)
      ? day.events.map(e => (e.id === event.id ? event : e))
      : [...day.events, event],
  }
}

export const Adjustment = Schema.Literals(["move", "start", "end", "copy"])
export type Adjustment = typeof Adjustment.Type

// Apply the full distance from the original press, never the previous frame.
// Hitting a limit and dragging back should always retrace the same times.
export function adjust(day: Day, id: number, offset: number, mode: Adjustment): Day {
  const event = day.events.find(e => e.id === id)
  if (!event) return day
  if (mode === "start") {
    const start = Math.max(day.from, Math.min(event.start + offset, event.end - 15))
    return start === event.start ? day : put(day, { ...event, start })
  }
  if (mode === "end") {
    const end = Math.min(day.to, Math.max(event.end + offset, event.start + 15))
    return end === event.end ? day : put(day, { ...event, end })
  }
  const by = Math.max(day.from - event.start, Math.min(offset, day.to - event.end))
  if (!by) return day
  return put(day, {
    ...event,
    id: mode === "copy" ? nextEvent(day).id : id,
    start: event.start + by,
    end: event.end + by,
  })
}

export function nextEvent(day: Day, at?: number): Appointment {
  const last = Math.max(day.from, ...day.events.map(e => e.end))
  const start = Math.min(1425, at ?? (last === 1440 ? day.from : last))
  return {
    id: Math.max(0, ...day.events.map(e => e.id)) + 1,
    title: "",
    start,
    end: Math.min(start + 60, 1440),
    color: "Blueberry",
  }
}

// Both endpoints snap to the grid. At either edge a short gesture still
// selects the nearest quarter hour without changing the visible range.
export function selectRange(day: Day, anchor: number, cursor: number): Appointment {
  const snap = (time: number) => Math.max(day.from, Math.min(day.to, Math.round(time / 15) * 15))
  const a = snap(anchor)
  const b = snap(cursor)
  const start = Math.min(a, b, day.to - 15)
  return { ...nextEvent(day, start), end: Math.max(a, b, start + 15) }
}

export const width = 948
export const top = 240
export const perHour = 100
export const height = (day: Day) => top + ((day.to - day.from) / 60) * perHour + 24
export const units = (minutes: number) => (minutes * perHour) / 60

// Stagger intersecting events like a single-day calendar. Leave the left
// edge exposed so the event underneath can still be clicked.
export function layout(day: Day) {
  const ordered = [...day.events].sort((a, b) => a.start - b.start || b.end - a.end)
  const active: number[] = []
  const rows = ordered.map(event => {
    const y = top + units(event.start - day.from) - 1
    const h = Math.max(35, units(event.end - event.start) - 5)
    while (active.length && active.at(-1)! <= y) active.pop()
    const depth = active.length
    active.push(y + h)
    return { event, y, h, depth }
  })
  const indent = Math.min(94, 470 / Math.max(1, ...rows.map(r => r.depth)))
  return rows.map(({ depth, ...row }) => {
    const x = 140 + indent * depth
    return { ...row, x, w: 914 - x, overlap: depth > 0 }
  })
}
