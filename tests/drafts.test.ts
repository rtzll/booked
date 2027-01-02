import { expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { defaults } from "../src/examples"
import { draftKey, load, saveChanges } from "../src/drafts"
import { requiredAt } from "./requiredAt"

test("saved calendars retain the active template and edited events", () =>
  Effect.gen(function* () {
    expect(yield* load).toEqual(defaults)
    const saved = JSON.parse(JSON.stringify(defaults))
    saved.current = 1
    saved.drafts[1].events[0].title = "sleep in"
    yield* Stream.runDrain(saveChanges(defaults, Stream.make(saved)))
    expect(yield* load).toEqual(saved)
  }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runPromise))

test("corrupt drafts cannot break the clock, date or layout", () =>
  Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore
    for (const patch of [{ from: 6 }, { to: 600 }, { date: "2027-02-29" }, { events: [{}] }]) {
      const drafts = [...defaults.drafts]
      drafts[0] = Object.assign({}, drafts[0], patch)
      yield* store.set(draftKey, JSON.stringify({ current: 0, drafts }))
      expect(yield* load).toBe(defaults)
    }
    for (const invalid of ["{", "null", JSON.stringify({ ...defaults, current: -1 })]) {
      yield* store.set(draftKey, invalid)
      expect(yield* load).toBe(defaults)
    }
  }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runPromise))

test("v1 drafts survive a broken current entry and follow the remaining templates", () =>
  Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore
    const drafts = [requiredAt(defaults.drafts, 0), ...defaults.drafts]
    drafts[4] = { ...requiredAt(drafts, 4), zone: "CET" }
    yield* store.set(draftKey, "{")
    for (const current of [0, 4, 5]) {
      const legacy = JSON.stringify({ current, drafts })
      yield* store.set("booked.days.v1", legacy)
      const migrated = yield* load
      expect(migrated.current).toBe(Math.max(0, current - 1))
      expect(migrated.drafts).toEqual(drafts.slice(1))
      expect(yield* store.get("booked.days.v1")).toBe(legacy)
    }
  }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runPromise))

test("storage failures warn once until saving succeeds again", () => {
  let writes = 0
  const blocked = KeyValueStore.layerStorage(() => ({
    length: 0,
    key: () => null,
    removeItem: () => {},
    clear: () => {},
    getItem: () => null,
    setItem: () => {
      if (++writes !== 3) throw new Error("Full")
    },
  }))
  return Effect.gen(function* () {
    expect(yield* load).toBe(defaults)
    const notices = yield* Stream.runCollect(saveChanges(defaults, Stream.make(defaults, defaults, defaults, defaults)))
    expect(notices).toHaveLength(2)
    expect(requiredAt(notices, 0).text).toContain("until you reload")
  }).pipe(Effect.provide(blocked), Effect.runPromise)
})

test("a failed edit is retried even when the next action selects another calendar", () => {
  let saved = JSON.stringify(defaults)
  let full = true
  const storage = KeyValueStore.layerStorage(() => ({
    length: 1,
    key: () => draftKey,
    removeItem: () => {},
    clear: () => {},
    getItem: () => saved,
    setItem: (_, value) => {
      if (full) {
        full = false
        throw new Error("Full")
      }
      saved = value
    },
  }))
  return Effect.gen(function* () {
    const drafts = [...defaults.drafts]
    drafts[0] = { ...requiredAt(drafts, 0), zone: "CET" }
    const changes = Stream.make({ current: 0, drafts }, { current: 1, drafts })
    const notices = yield* Stream.runCollect(saveChanges(defaults, changes))
    expect(notices).toHaveLength(1)
    expect(yield* load).toEqual({ current: 1, drafts })
  }).pipe(Effect.provide(storage), Effect.runPromise)
})
