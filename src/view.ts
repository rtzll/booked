import { Effect, Schema, Stream } from "effect"
import { Component, Mount } from "effect/ui"
import { Button, Toolbar } from "effect/ui/kit"
import { Copy, Download, Moon, Plus, Redo2, RotateCcw, SlidersHorizontal, Sun, Undo2 } from "lucide"
import { Day, height, nextEvent, sameDay, width } from "./calendar"
import { Drag } from "./drag"
import { Save } from "./drafts"
import { dialog, targets } from "./editor"
import { AddEvent, Thumbnail } from "./focus"
import { icon, tool } from "./icons"
import { exampleAt } from "./examples"
import { loadFonts, paint } from "./render"
import { Share } from "./share"
import { current, type H, Msg, preview, type State } from "./state"

function draw(canvas: HTMLCanvasElement, { day, small }: { day: Day; small: boolean }) {
  paint(canvas, day, small ? 0.22 : 1)
}

const Paint = Mount.make(
  "Paint",
  { args: { day: Day, small: Schema.Boolean }, paint: draw },
  (canvas: HTMLCanvasElement, _, changes) =>
    changes.pipe(
      // A slow font load must not hold up later edits or repaint a stale day.
      Stream.switchMap(args =>
        Stream.fromEffect(
          Effect.gen(function* () {
            const fonts = loadFonts(args.day)
            // Keep every event visible and tappable while the web fonts download.
            if (document.fonts.status === "loading") draw(canvas, args)
            yield* Effect.promise(() => fonts)
            draw(canvas, args)
          }),
        ),
      ),
      Stream.runDrain,
      Effect.as(Component.noop),
    ),
)

function toolbar(h: H, s: State, day: Day) {
  const commands = [
    {
      value: "undo",
      label: "Undo",
      glyph: Undo2,
      keys: "Meta+z Control+z",
      action: Msg.Undo({ shortcut: false }),
      disabled: !s.past.length,
    },
    {
      value: "redo",
      label: "Redo",
      glyph: Redo2,
      keys: "Meta+Shift+z Control+Shift+z Control+y",
      action: Msg.Redo({ shortcut: false }),
      disabled: !s.future.length,
    },
    { value: "settings", label: "Calendar settings", glyph: SlidersHorizontal, action: Msg.Settings({ day }) },
    {
      value: "theme",
      label: day.dark ? "Light mode" : "Dark mode",
      glyph: day.dark ? Sun : Moon,
      action: Msg.ToggleDark(),
    },
  ]
  // Once there is history, a spent Undo or Redo keeps focus instead of dropping it.
  const focusableWhenDisabled = s.past.length + s.future.length > 0
  return Toolbar(h, {
    key: "tools",
    props: { items: commands.map(({ value, disabled }) => ({ value, disabled, focusableWhenDisabled })) },
    view: bar =>
      bar.root(h.div.class("toolbar").attr("aria-label", "Calendar tools")).children(
        commands.flatMap(({ value, label, glyph, action, disabled, keys }) => [
          value === "settings" ? bar.separator(h.div.class("divider")) : null,
          Button(h, { element: bar.button({ element: h.button, value }), onPress: action, props: { disabled } })
            .class("tool")
            .attrs({ "aria-label": label, title: label, "aria-keyshortcuts": keys })
            .children(icon(h, glyph, 18)),
        ]),
      ),
  })
}

function templates(h: H, s: State) {
  return h.nav.attr("aria-label", "Calendars").children(
    s.library.drafts.map((day, index) => {
      const { name, day: original } = exampleAt(index)
      const selected = index === s.library.current
      const blank = !day.events.length
      return h.div
        .class("example")
        .key(name)
        .children(
          Button(h, { onPress: Msg.Choose({ index }) })
            .ref(Thumbnail.at(String(index)))
            .class("thumbnail", blank ? "blank" : "")
            .attrs({
              "aria-label": name,
              title: name,
              "aria-current": selected ? "true" : "false",
            })
            .children(blank ? icon(h, Plus, 21) : h.canvas.onMount(Paint({ day, small: true }))),
          selected && !sameDay(day, original) ? tool(h, "Reset " + name, RotateCcw, Msg.Reset()) : null,
        )
    }),
  )
}

export function view(h: H, s: State) {
  const day = preview(s)
  const busy = h.isRunning(Share)
  const active = s.drag?._tag === "Adjust" ? s.drag : null
  const activeId = active?.mode === "copy" && day !== current(s) ? day.events.at(-1)?.id : active?.id
  const gesture = s.drag?._tag === "Create" ? "selecting" : (s.drag?.mode ?? "")
  return h.main.onMount(Save({ library: s.library })).children(
    h.section.class("studio").children(
      h.header.children(
        h.h1.children(h.img.attrs({ src: "/booked.svg", width: "26", height: "26", alt: "" }), "Booked"),
        toolbar(h, s, day),
      ),
      h.div
        .class("sheet")
        .attrs({ "data-gesture": gesture, "data-theme": day.dark ? "dark" : "light" })
        .onMount(Drag())
        .style({ aspectRatio: width + " / " + height(day) })
        .children(
          h.canvas.attr("aria-label", "Calendar preview").onMount(Paint({ day, small: false })),
          targets(h, day, s.drag, activeId, s.library.current),
        ),
      h.div.class("actions").children(
        Button(h, { onPress: Msg.Event({ event: nextEvent(day) }) })
          .ref(AddEvent)
          .class("add")
          .children(icon(h, Plus, 18), "Add event"),
        Button(h, { onPress: Msg.Export({ copy: true }), props: { disabled: busy, focusableWhenDisabled: true } })
          .class("copy")
          .children(icon(h, Copy), "Copy"),
        Button(h, { onPress: Msg.Export({ copy: false }), props: { disabled: busy, focusableWhenDisabled: true } })
          .class("primary")
          .children(icon(h, Download), "Download PNG"),
      ),
    ),
    templates(h, s),
    dialog(h, s),
    h.div.class("toast").attr("role", "status").children(s.notice),
  )
}
