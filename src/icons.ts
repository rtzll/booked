import { Button } from "effect/ui/kit"
import type { IconNode } from "lucide"
import type { H, Msg } from "./state"

export function icon(h: H, paths: IconNode, size = 17) {
  return h.svg
    .attrs({
      viewBox: "0 0 24 24",
      width: String(size),
      height: String(size),
      stroke: "currentColor",
      fill: "none",
      "stroke-width": "1.9",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .children(
      paths.map(([tag, props]) =>
        h[tag as "path"].attrs(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, String(v)]))),
      ),
    )
}

export function tool(h: H, label: string, paths: IconNode, action: typeof Msg.Type) {
  return Button(h, { onPress: action })
    .class("tool")
    .attrs({ "aria-label": label, title: label })
    .children(icon(h, paths, 18))
}
