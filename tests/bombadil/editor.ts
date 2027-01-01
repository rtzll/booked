import { always, eventually, next } from "@antithesishq/bombadil"
import { actions, extract, getFingerprint, weighted } from "@antithesishq/bombadil/browser"
import { reload, scroll } from "@antithesishq/bombadil/browser/defaults/actions"
import type { Library } from "../../src/examples"

export * from "@antithesishq/bombadil/browser/defaults/properties"

const editor = extract(({ document, window, lastAction }) => {
  const tabs = [...document.querySelectorAll(".thumbnail")]
  const current = tabs.findIndex(tab => tab.matches('[aria-current="true"]'))
  const saved: Library | null = JSON.parse(window.localStorage.getItem("booked.days.v2") ?? "null")
  const day = saved?.drafts[current]
  const ids = [...document.querySelectorAll<HTMLElement>("[data-event]")].map(el => Number(el.dataset.event))
  const dialog = !!document.querySelector('[role="dialog"]')
  const sheet = document.querySelector<HTMLElement>(".sheet")
  const focus = document.activeElement
  return {
    ready: !!sheet,
    height: window.innerHeight,
    dialog,
    current,
    ids,
    selected: tabs.filter(tab => tab.matches('[aria-current="true"]')).length,
    saved: saved?.current ?? null,
    drafts: saved?.drafts.map(day => JSON.stringify(day)) ?? [],
    matches:
      !saved ||
      (!!day &&
        day.events.length === ids.length &&
        day.events.every(
          e =>
            ids.includes(e.id) &&
            day.from <= e.start &&
            e.start < e.end &&
            e.end <= day.to &&
            e.start % 15 === 0 &&
            e.end % 15 === 0,
        )),
    reloaded: lastAction === "Reload",
    dragged: !!lastAction && typeof lastAction === "object" && "MouseDrag" in lastAction,
    stuck: !!sheet?.dataset.gesture || !!document.querySelector(".selection, [data-moving=yes]"),
    typing: !!focus?.matches('.popup input:not([type="date"])'),
    event: !!focus?.matches("[data-event]"),
    fits: document.documentElement.scrollWidth <= window.innerWidth,
  }
})

export const loaded = eventually(() => editor.current.ready).within(5, "seconds")
export const consistentCalendar = always(() => {
  const s = editor.current
  return (
    !s.ready ||
    (s.fits &&
      !s.stuck &&
      s.selected === 1 &&
      new Set(s.ids).size === s.ids.length &&
      (s.saved === null || s.saved === s.current) &&
      (s.dialog || s.matches))
  )
})

export const previewsStayUnsaved = always(() => {
  const before = editor.current
  if (!before.ready) return true
  return next(() => {
    const after = editor.current
    return (
      !after.dialog ||
      (before.current === after.current && JSON.stringify(before.drafts) === JSON.stringify(after.drafts))
    )
  })
})

export const draftsStaySeparate = always(() => {
  const before = editor.current
  if (!before.ready) return true
  return next(() => {
    const after = editor.current
    if (!after.ready) return true
    if (after.reloaded && before.current !== after.current) return false
    return before.drafts.every(
      (draft, i) => (!after.reloaded && i === before.current && i === after.current) || draft === after.drafts[i],
    )
  })
})

// Dragging an empty slot only opens a draft. Moving or resizing keeps every ID.
export const dragPreservesEvents = always(() => {
  const before = editor.current
  if (!before.ready || before.dialog) return true
  return next(() => {
    const after = editor.current
    return (
      !after.dragged ||
      after.dialog ||
      (before.ids.length === after.ids.length && before.ids.every(id => after.ids.includes(id)))
    )
  })
})

// Aim at a visible part of each control, including partially obscured events.
function clicks(selector: string) {
  const targets = extract(({ document }) =>
    [...document.querySelectorAll(selector)].flatMap(element => {
      const rect = element.getBoundingClientRect()
      const y = rect.top + rect.height / 2
      for (const fraction of [0.5, 0.04]) {
        const x = rect.left + rect.width * fraction
        if (element.contains(document.elementFromPoint(x, y))) {
          return [{ Click: { point: { x, y }, fingerprint: getFingerprint(element) } }]
        }
      }
      return []
    }),
  )
  return actions(() => targets.current)
}

const drags = clicks("[data-slot], [data-event], [data-edge]").flatMap(action => {
  if (typeof action === "string" || !("Click" in action)) return []
  const { x, y } = action.Click.point
  if (typeof x !== "number" || typeof y !== "number") return []
  return [-90, -20, 20, 90]
    .map(dy => y + dy)
    .filter(end => end >= 0 && end < editor.current.height)
    .map(end => ({ MouseDrag: { from: { x, y }, to: { x, y: end }, steps: 6, delayMillis: 10 } }))
})

export const waitForPage = actions(() => ["Wait"]).when(() => !editor.current.ready)
export const explore = weighted([
  [14, clicks("header button:enabled, .add, nav button")],
  [13, clicks(".hit")],
  [18, drags],
  [
    10,
    actions(() =>
      [38, 40].flatMap(code => [
        { PressKey: { code } },
        { PressKey: { code, alt: true } },
        { PressKey: { code, shift: true } },
      ]),
    ).when(() => editor.current.event),
  ],
  [16, clicks(".popup input, .palette button, .popup .tool, .popup .switch")],
  [16, clicks(".popup .primary")],
  [
    16,
    actions(() => [
      { TypeText: { text: { Regexp: "[a-zA-Z ]{1,20}" } } },
      { PressKey: { code: 8 } },
      { PressKey: { code: 13 } },
    ]).when(() => editor.current.typing),
  ],
  [5, actions(() => [{ PressKey: { code: 27 } }]).when(() => editor.current.dialog)],
  [3, scroll],
  [3, reload],
]).when(() => editor.current.ready)
