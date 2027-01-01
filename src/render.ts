import { clock, type Day, duration, eventPaint, height, layout, perHour, top, width } from "./calendar"

const display = '"Google Sans Variable", sans-serif'
// Render the original UI sizes at 2×. WebKit chooses the optical design
// from the CSS size even with a fixed opsz axis on the font face.
const textScale = 2
const font = (size: number, weight = 400) => weight + " " + size / textScale + 'px "Calendar Text", ' + display
const dateFont = "400 33px " + display

export function loadFonts(day: Day) {
  const chars = ("0123456789Friday" + day.zone + day.events.map(e => e.title).join("")).replace(/\s+/g, "")
  // Let every available face finish. Preview and export share the same
  // fallback fonts if a particular request fails.
  return Promise.allSettled([
    document.fonts.load(dateFont, "0123456789"),
    document.fonts.load(font(30), chars),
    document.fonts.load(font(30, 500), chars),
  ])
}

function shorten(text: string, available: number, measure: (text: string) => number) {
  if (measure(text) <= available) return text
  const parts = Array.from(new Intl.Segmenter().segment(text), s => s.segment)
  let lo = 0,
    hi = parts.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(parts.slice(0, mid).join("") + "…") <= available) lo = mid
    else hi = mid - 1
  }
  return parts.slice(0, lo).join("") + "…"
}

export function paint(canvas: HTMLCanvasElement, day: Day, scale = 1) {
  const ctx = canvas.getContext("2d")!
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height(day) * scale)
  ctx.scale(scale, scale)
  const paper = day.dark ? "#131314" : "#ffffff"
  const ink = day.dark ? "#e3e3e3" : "#444746"
  ctx.fillStyle = day.dark ? "#1b1b1b" : "#f8fafd"
  ctx.fillRect(0, 0, width, height(day))
  ctx.fillStyle = paper
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height(day), [68, 68, 0, 0])
  ctx.fill()

  // Keep the entire layout, including line fitting, in exported pixels.
  const measure = (value: string) => ctx.measureText(value).width * textScale
  function label(value: string, x: number, y: number, maxWidth = width) {
    ctx.save()
    ctx.scale(textScale, textScale)
    ctx.fillText(value, x / textScale, y / textScale, maxWidth / textScale)
    ctx.restore()
  }

  const date = new Date(day.date + "T12:00:00")
  ctx.textAlign = "center"
  ctx.fillStyle = ink
  ctx.font = font(27.5, 500)
  ctx.letterSpacing = "0.8px"
  label(date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(), 220, 69)
  ctx.fillStyle = day.dark ? "#f5f5f5" : "#1f1f1f"
  ctx.font = dateFont
  ctx.letterSpacing = "0px"
  label(String(date.getDate()), 220, 159)

  ctx.fillStyle = ink
  ctx.textAlign = "right"
  ctx.font = font(27.5, 500)
  ctx.letterSpacing = "0.1px"
  label(day.zone, 120, 189, 112)
  ctx.strokeStyle = day.dark ? "#333537" : "#e1e3e1"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(141, 160)
  ctx.lineTo(141, height(day))
  for (let time = day.from; time <= day.to; time += 60) {
    const y = top + ((time - day.from) / 60) * perHour
    ctx.moveTo(120, y)
    ctx.lineTo(width, y)
    label(clock(time, day.military, true), 100, y + 13, 96)
  }
  ctx.stroke()

  ctx.textAlign = "left"
  for (const { event, x, y, w, h, overlap } of layout(day)) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 15)
    if (overlap) {
      ctx.lineWidth = 4
      ctx.strokeStyle = paper
      ctx.stroke()
    }
    const { fill, text } = eventPaint(event.color, day.dark)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.clip()
    ctx.fillStyle = text
    const compact = h < 76
    const size = h < 40 ? 27.5 : 30
    ctx.letterSpacing = "0.125px"
    const baseline = y + (compact ? Math.round(h / 2 + size * 0.3) : 33)
    const suffix = compact ? ", " + clock(event.start, day.military) : ""
    ctx.font = font(size)
    const room = w - 30 - measure(suffix)
    ctx.font = font(size, 500)
    const title = shorten(event.title.trim() || "(No title)", room, measure)
    const left = x + (overlap ? 16.5 : 14.5)
    label(title, left, baseline)
    const length = measure(title)
    ctx.font = font(size)
    if (compact) label(suffix, left + length, baseline)
    else label(duration(event, day.military), left, y + 71)
    ctx.restore()
  }
}
