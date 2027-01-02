import { Effect, Layer, Option, Schema, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Mount } from "effect/ui"
import { type Day, sameDay } from "./calendar"
import { defaults, draftAt, Library } from "./examples"
import { Msg } from "./state"

export const draftKey = "booked.days.v2"

// Some browsers block the localStorage getter itself. Keep reads available
// and report the same write failure as a full or read-only store.
const disabledStorage = Layer.effect(KeyValueStore.KeyValueStore)(
  Effect.map(KeyValueStore.KeyValueStore, store => ({
    ...store,
    set: (key: string) =>
      Effect.fail(new KeyValueStore.KeyValueStoreError({ method: "set", key, message: "Storage disabled" })),
  })),
).pipe(Layer.provide(KeyValueStore.layerMemory))

export const browserStorage = Layer.unwrap(
  Effect.try({
    try: () => window.localStorage,
    catch: cause => new KeyValueStore.KeyValueStoreError({ method: "open", message: "Storage blocked", cause }),
  }).pipe(
    Effect.match({
      onSuccess: storage => KeyValueStore.layerStorage(() => storage),
      onFailure: () => disabledStorage,
    }),
  ),
)

function valid(day: Day) {
  const date = new Date(day.date + "T00:00:00Z")
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === day.date &&
    day.from % 60 === 0 &&
    day.to % 60 === 0 &&
    day.from < day.to &&
    new Set(day.events.map(e => e.id)).size === day.events.length &&
    day.events.every(
      e => day.from <= e.start && e.start < e.end && e.end <= day.to && e.start % 15 === 0 && e.end % 15 === 0,
    )
  )
}

// An in-progress editor may have an empty date. Only enforce these
// constraints when crossing the persistence boundary.
const SavedLibrary = Library.check(
  Schema.makeFilter(
    ({ current, drafts }) =>
      (drafts.length === defaults.drafts.length && current >= 0 && current < drafts.length && drafts.every(valid)) ||
      "Invalid calendar library",
  ),
)
const libraries = Effect.map(KeyValueStore.KeyValueStore, store => KeyValueStore.toSchemaStore(store, SavedLibrary))

export const load = Effect.gen(function* () {
  const saved = yield* libraries
  const result = yield* saved.get(draftKey).pipe(Effect.catchTag("SchemaError", () => Effect.succeedNone))
  if (Option.isSome(result)) return result.value

  // v1 had one extra example at the front. Leave that key untouched so
  // any edits to the retired example remain recoverable.
  const legacy = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Library)
  const old = yield* legacy.get("booked.days.v1")
  if (Option.isNone(old)) return defaults
  const { current, drafts } = old.value
  const migrated = { current: Math.max(0, current - 1), drafts: drafts.slice(1) }
  return current >= 0 && Schema.is(SavedLibrary)(migrated) ? migrated : defaults
}).pipe(Effect.orElseSucceed(() => defaults))

export const saveChanges = (initial: Library, changes: Stream.Stream<Library>) =>
  Stream.fromEffect(libraries).pipe(
    Stream.flatMap(store =>
      changes.pipe(
        // Merge only the calendars edited in this tab since its last successful
        // write. Switching templates must not overwrite a newer draft elsewhere.
        Stream.mapAccumEffect(
          () => initial,
          (previous, library) =>
            Effect.gen(function* () {
              const latest = yield* store.get(draftKey).pipe(Effect.catchTag("SchemaError", () => Effect.succeedNone))
              const drafts = library.drafts.map((day, i) =>
                Option.isSome(latest) && sameDay(day, draftAt(previous, i)) ? draftAt(latest.value, i) : day,
              )
              yield* store.set(draftKey, { current: library.current, drafts })
              return [library, [false]] as const
            }).pipe(Effect.orElseSucceed(() => [previous, [true]] as const)),
        ),
      ),
    ),
    Stream.changes,
    Stream.filter(failed => failed),
    Stream.map(() => Msg.Notice({ text: "Changes will only last until you reload." })),
  )

export const Save = Mount.makeStream("Save", { args: { library: Library } }, (_: HTMLElement, { library }, changes) =>
  saveChanges(
    library,
    changes.pipe(
      Stream.drop(1), // Wait for a committed edit before writing back the initial value.
      Stream.map(({ library }) => library),
    ),
  ),
)
