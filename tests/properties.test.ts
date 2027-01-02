import { expect, test } from "bun:test"
import * as fc from "fast-check"
import { adjust, height, layout, nextEvent, put, selectRange, width, type Day } from "../src/calendar"
import { defaults } from "../src/examples"
import { requiredAt } from "./requiredAt"

const seed = Number(process.env.PBT_SEED ?? 23)
// The stress run raises every case count.
const scale = Number(process.env.PBT_SCALE ?? 1)
fc.configureGlobal({ seed })

const monday = requiredAt(defaults.drafts, 0)
const crop = fc.integer({ min: 0, max: 23 }).chain(first =>
  fc.integer({ min: first + 1, max: 24 }).map(
    last =>
      ({
        ...monday,
        from: first * 60,
        to: last * 60,
        events: [],
      }) satisfies Day,
  ),
)
const pointer = fc.integer({ min: -1440, max: 2880 })
const grid = { numRuns: 1000 * scale }

test("dragging either direction selects the same whole quarters inside the crop", () => {
  void fc.assert(
    fc.property(crop, pointer, pointer, (day, a, b) => {
      const event = selectRange(day, a, b)
      expect(event).toEqual(selectRange(day, b, a))
      expect(event.start % 15).toBe(0)
      expect(event.end % 15).toBe(0)
      expect(event.start).toBeGreaterThanOrEqual(day.from)
      expect(event.end).toBeLessThanOrEqual(day.to)
      expect(event.end - event.start).toBeGreaterThanOrEqual(15)
    }),
    grid,
  )
})

const mode = fc.constantFrom("move", "copy", "start", "end")
test("adjustments preserve the opposite edge or duration and respect midnight", () => {
  void fc.assert(
    fc.property(crop, pointer, pointer, mode, fc.integer({ min: -96, max: 96 }), (day, a, b, action, steps) => {
      const event = selectRange(day, a, b)
      const result = adjust(put(day, event), event.id, steps * 15, action)
      const changed = result.events.at(-1)!
      expect(changed.start).toBeGreaterThanOrEqual(day.from)
      expect(changed.end).toBeLessThanOrEqual(day.to)
      expect(changed.end - changed.start).toBeGreaterThanOrEqual(15)
      if (action === "start") expect(changed.end).toBe(event.end)
      else if (action === "end") expect(changed.start).toBe(event.start)
      else expect(changed.end - changed.start).toBe(event.end - event.start)
      if (action === "copy") {
        expect(result.events[0]).toEqual(event)
        if (changed.start !== event.start) expect(changed.id).not.toBe(event.id)
      } else expect(changed.id).toBe(event.id)
    }),
    grid,
  )
})

const slot = fc.integer({ min: 0, max: 95 })
test("each overlapping event has an exposed edge and fits within the exported day", () => {
  void fc.assert(
    fc.property(fc.array(fc.tuple(slot, slot), { maxLength: 40 }), intervals => {
      const full = { ...monday, from: 0, to: 1440 }
      const events = intervals.map(([a, b], id) => ({
        ...nextEvent(full),
        id,
        start: Math.min(a, b) * 15,
        end: (Math.max(a, b) + 1) * 15,
      }))
      const day = { ...full, events }
      const rows = layout(day)
      expect(rows).toHaveLength(events.length)
      for (const [i, row] of rows.entries()) {
        expect(row.y + row.h).toBeLessThanOrEqual(height(day))
        expect(row.x + row.w).toBeLessThanOrEqual(width)
        const under = rows.slice(0, i).filter(r => r.y + r.h > row.y)
        expect(row.overlap).toBe(under.length > 0)
        for (const other of under) expect(row.x).toBeGreaterThan(other.x)
      }
    }),
    grid,
  )
})
