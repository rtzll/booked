import { Button, Dialog, Input, makeRadioGroup, Switch, Toolbar } from "effect/ui/kit"
import { Check, CopyPlus, Trash2, X } from "lucide"
import {
  Appointment,
  clock,
  eventPaint,
  type Day,
  duration,
  height,
  layout,
  nextEvent,
  palette,
  perHour,
  top,
  units,
  width,
} from "./calendar"
import { EventTarget, EventTitle } from "./focus"
import { icon, tool } from "./icons"
import { current, type H, Msg, type State } from "./state"

export function targets(h: H, day: Day, drag: State["drag"], active?: number, calendar = 0) {
  const total = height(day)
  const selection = drag?._tag === "Create" ? drag.event : null
  const position = (x: number, y: number, w: number, ht: number) => ({
    left: (x / width) * 100 + "%",
    top: (y / total) * 100 + "%",
    width: (w / width) * 100 + "%",
    height: (ht / total) * 100 + "%",
  })
  const hit = (label: string, action: typeof Msg.Type) =>
    Button(h, { onPress: action }).class("hit").attrs({ "aria-label": label, title: label })
  const slots = Array.from({ length: (day.to - day.from) / 30 }, (_, i) => {
    const time = day.from + i * 30
    return { time, value: calendar + "-slot-" + time }
  })
  return [
    hit("Change date and time zone", Msg.Settings({ day }))
      .class("date")
      .key(calendar + "-date")
      .style(position(0, 0, width, top - 8)),
    // Half hours are one Tab stop. Up and Down move between them.
    Toolbar(h, {
      key: "slots",
      props: { orientation: "vertical", loopFocus: false, items: slots.map(({ value }) => ({ value })) },
      view: bar =>
        bar
          .root(h.div.class("slots").attr("aria-label", "Time slots"))
          .style(position(140, top, 774, units(day.to - day.from)))
          .children(
            slots.map(({ time, value }, i) =>
              Button(h, {
                element: bar.button({ element: h.button, value }),
                onPress: Msg.Event({ event: nextEvent(day, time) }),
              })
                .class("hit")
                .attrs({
                  "aria-label": "Add event at " + clock(time, day.military),
                  title: "Add event at " + clock(time, day.military),
                  "data-slot": String(time),
                  "aria-description": "Click to add or drag to select a time range",
                })
                .style({ top: (i / slots.length) * 100 + "%", height: 100 / slots.length + "%" })
                .children(
                  h.span
                    .class("drag-time")
                    .attr("aria-hidden", "true")
                    .children("Add at " + clock(time, day.military)),
                ),
            ),
          ),
    }),
    ...layout(day).map(({ event, x, y, w, h: ht }) => {
      const range = duration(event, day.military)
      const action = Msg.Event({ event })
      const edge = (side: "start" | "end") =>
        h.span.class("edge").attrs({
          "data-edge": side,
          "aria-hidden": "true",
          title: "Drag to change " + side + " time",
        })
      return hit((event.title || "(No title)") + ", " + range, action)
        .key(calendar + "-event-" + event.id)
        .ref(EventTarget.at(String(event.id)))
        .attr("data-event", String(event.id))
        .attr(
          "aria-description",
          "Up or Down moves the event. Hold Alt to change the start or Shift to change the end.",
        )
        .attr("aria-keyshortcuts", "ArrowUp ArrowDown Alt+ArrowUp Alt+ArrowDown Shift+ArrowUp Shift+ArrowDown")
        .on(
          "keydown",
          e => {
            if (drag || e.ctrl || e.meta || e.composing || (e.alt && e.shift)) return
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return
            return Msg.Nudge({
              id: event.id,
              offset: e.key === "ArrowUp" ? -15 : 15,
              mode: e.alt ? "start" : e.shift ? "end" : "move",
            })
          },
          { preventDefault: true },
        )
        .attr("data-moving", active === event.id ? "yes" : "no")
        .style(position(x, y, w, ht))
        .children(edge("start"), edge("end"), h.span.class("drag-time").attr("aria-hidden", "true").children(range))
    }),
    selection
      ? h.div
          .class("selection", selection.end - selection.start < 30 ? "short" : "")
          .attr("role", "status")
          .style(position(140, top + units(selection.start - day.from), 774, units(selection.end - selection.start)))
          .children(h.span.children(duration(selection, day.military)))
      : null,
  ]
}

function timeField(
  h: H,
  day: Day,
  label: string,
  value: number,
  from: number,
  to: number,
  step: number,
  change: (time: number) => typeof Msg.Type,
) {
  return h.label.children(
    label,
    h.select
      .value(String(value))
      .on("change", ({ value }) => change(Number(value)))
      .children(
        Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => {
          const time = from + step * i
          const display = time === 1440 ? "Midnight" : clock(time, day.military, true)
          return h.option.attr("value", String(time)).children(display)
        }),
      ),
  )
}

const ColorGroup = makeRadioGroup({ value: Appointment.fields.color })
const swatches = palette.map(value => ({ value }))

function editEvent(h: H, day: Day, event: Appointment) {
  const update = (patch: Partial<Appointment>) => Msg.Event({ event: { ...event, ...patch } })
  const existing = day.events.some(e => e.id === event.id)
  return [
    Input(h, { props: { value: event.title }, onUpdate: ({ value }) => update({ title: value }) })
      .ref(EventTitle)
      .class("event-title")
      .attrs({ "aria-label": "Event title", placeholder: "Add title", maxlength: "180" }),
    h.div.class("fields").children(
      timeField(h, day, "Starts", event.start, 0, 1425, 15, start =>
        update({ start, end: Math.min(1440, start + event.end - event.start) }),
      ),
      timeField(h, day, "Ends", event.end, event.start + 15, 1440, 15, end => update({ end })),
    ),
    ColorGroup(h, {
      props: { value: event.color, items: swatches },
      onEmit: { Picked: ({ value }) => update({ color: value }) },
      view: group =>
        group.root(h.div.class("palette").attr("aria-label", "Event color")).children(
          palette.map(value => {
            const { fill, text } = eventPaint(value, day.dark)
            return group
              .radio({ element: h.button, value })
              .attrs({ title: value, "aria-label": value })
              .style({ backgroundColor: fill, color: text })
              .children(group.indicator({ element: h.span, value })?.children(icon(h, Check, 15)))
          }),
        ),
    }),
    h.div.class("footer").children(
      ...(existing
        ? [
            tool(h, "Delete event", Trash2, Msg.Remove({ id: event.id })).key("delete"),
            tool(h, "Duplicate event", CopyPlus, Msg.Duplicate({ event })).key("duplicate"),
          ]
        : []),
      Button(h, { props: { type: "submit" } })
        .key("submit")
        .class("primary")
        .children(existing ? "Done" : "Add event"),
    ),
  ]
}

function settings(h: H, day: Day) {
  const change = (patch: Partial<Day>) => Msg.Settings({ day: { ...day, ...patch } })
  const first = Math.min(day.to - 60, ...day.events.map(e => e.start))
  const last = Math.max(day.from + 60, ...day.events.map(e => e.end))
  return [
    h.div.class("fields date").children(
      h.label.children(
        "Date",
        h.input
          .attrs({ type: "date", required: "", min: "0001-01-01", max: "9999-12-31" })
          .value(day.date)
          .on("change", ({ value }) => change({ date: value })),
      ),
      h.label.children(
        "Zone label",
        Input(h, {
          props: { value: day.zone },
          onUpdate: ({ value }) => change({ zone: value }),
        }).attr("maxlength", "6"),
      ),
    ),
    h.div.class("fields").children(
      timeField(h, day, "First hour", day.from, 0, first, 60, from => change({ from })),
      timeField(h, day, "Last hour", day.to, Math.ceil(last / 60) * 60, 1440, 60, to => change({ to })),
    ),
    h.div.class("footer").children(
      Switch(h, {
        props: { checked: day.military },
        onToggle: ({ checked }) => change({ military: checked }),
        view: parts =>
          h.label
            .class("format")
            .children(parts.root(h.button.class("switch")).children(parts.thumb(h.span)), "24-hour clock"),
      }),
      Button(h, { props: { type: "submit" } })
        .class("primary")
        .children("Done"),
    ),
  ]
}

export function dialog(h: H, s: State) {
  const editor = s.editor
  if (!editor) return null
  const day = current(s)
  const title =
    editor._tag === "Settings"
      ? "Calendar settings"
      : day.events.some(e => e.id === editor.event.id)
        ? "Edit event"
        : "New event"
  return Dialog(h, {
    props: { open: true },
    onEmit: { RequestedOpen: () => undefined, RequestedClose: () => Msg.Cancel(), Settled: () => undefined },
    view: parts =>
      parts
        .portal(h.div)!
        .children(
          parts
            .viewport(h.div.class("viewport"))
            .children(
              parts
                .popup(h.div.class("popup"))
                .children(
                  h.form
                    .on("submit", Msg.Save())
                    .children(
                      parts.title(h.h2).children(title),
                      editor._tag === "Event" ? editEvent(h, day, editor.event) : settings(h, editor.day),
                      parts.close(h.button.class("tool").attr("aria-label", "Cancel")).children(icon(h, X, 18)),
                    ),
                ),
            ),
        ),
  })
}
