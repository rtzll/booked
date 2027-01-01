# Booked

**Fake calendars for the group chat.**

Make up a day, download the PNG, and send it to your friends. Everything runs in your browser. No sign-in, uploads, or access to your real calendar.

[![Creating a calendar from scratch. Mom signs up at 9, Dad signs up at 10, and at 11 we announce 100% growth. The demo ends with the downloaded PNG.](docs/demo.gif)](docs/demo.mp4)

[Try Booked](https://booked.christianrotzoll.com/) · [Watch the 21-second demo](docs/demo.mp4) · [See the exported PNG](docs/growth.png)

## Make a day

- Choose **+** for a blank calendar or edit one of four examples, including [No meeting Monday](docs/no-meeting-monday.png).
- Drag up or down on empty calendar space to set a time range in 15-minute steps. Release to name the event and press Enter to save. Escape cancels the selection or closes the editor.
- Click an event to edit its title, start, end, or color. Click **Done** to keep the change or press Escape to cancel. The same panel lets you duplicate or delete an event.
- Drag the top or bottom edge of an event to change its start or end. Drag the middle to move it. Hold Option on Mac or Alt elsewhere when you start dragging the middle to place a copy.
- Changes snap to 15-minute steps within the visible hours. Escape cancels a drag and Undo reverses a completed gesture. Click an empty half hour to fill a gap, or choose **Add event** to append one.
- Click the date or the sliders to set the date, zone label, visible hours, and 12- or 24-hour clock. The label is cosmetic. Changing it keeps the same times. The visible range always includes all events.
- Use the moon to switch to dark mode. **Copy** and **Download PNG** export just the calendar. The opening example is 948 × 1264 pixels. Each extra hour adds 100 pixels of height.

On a scrollable day, swipe to scroll or hold for a moment until the outline appears, then drag. On days that fit the screen, drag immediately.

With a keyboard, the half hours are one Tab stop. Press ↑ or ↓ to pick one and Enter to add an event there. With an event focused, press ↑ or ↓ to move it. Hold Option (Alt) to adjust its start or Shift to adjust its end. Enter opens the event editor. Use ⌘Z or Ctrl+Z to undo and add Shift to redo. Ctrl+Y also redoes an edit. Inside an editor these shortcuts keep their usual text-editing behavior.

Each thumbnail keeps a local draft. If you edit the same calendar in two tabs, the last save wins. Reload to see edits from another tab. The reset arrow restores the example. Undo and redo cover the current editing session until you switch calendars. Clearing site data removes drafts. If storage is blocked, changes last until reload.

## Run locally

Use the Bun version in [package.json](package.json) and Node from [.node-version](.node-version).

```sh
bun install --frozen-lockfile
bun run dev
```

Open the URL Vite prints. Copying images requires localhost or HTTPS and clipboard access.

## Check the app

With [just](https://github.com/casey/just), `just setup` installs the locked dependencies and test browsers, then:

```sh
just check      # format, lint, types, seeded tests, browser tests and production build (what CI runs)
just fmt        # write formatting
just stress 42  # ten times the property cases and 2,500 Tear sequences from this seed
just dry-run    # production build and deployment package, without publishing
```

Each recipe forwards to a script in [package.json](package.json), so `bun run check` works without just.

Bun runs the unit and Effect UI tests plus 3,000 [fast-check cases](tests/properties.test.ts) covering selection, moving, copying, resizing and overlapping events. A failure includes a small reproducer, seed and path. The seed is fixed; set `PBT_SEED` to try another.

A [Tear simulation](tests/editor.tear.ts) drives the editor in two tabs sharing storage that can fill up at any time. It checks history, previews, reloads and that saving merges only the calendars a tab edited. A failing sequence is shrunk and printed with a replay command.

The build type-checks the app and tests, then writes a static site to `dist/`. Playwright runs a production preview on port 4196, exercises editing and persistence in desktop Chromium and mobile WebKit, and compares decoded PNG pixels against the preview. A separate visual test compares the opening day to [the saved sample](docs/no-meeting-monday.png), allowing for small differences in how browsers draw text. Clipboard tests substitute a local receiver so they leave your clipboard alone.

## Explore random interactions

With Node 24 or newer and Chrome or Chromium installed, run [Bombadil](tests/bombadil/editor.ts) in a fresh headless browser. It builds the app on port 4197 and tries sequences of edits, drags, keyboard shortcuts, calendar switches and reloads. It checks that previews stay unsaved, drafts stay separate and the visible events agree with storage. The mobile option uses a 390 × 844 viewport with mouse input.

```sh
bun run test:explore
bun run test:explore --mobile --duration 2m --keep-trace
bun run test:explore --reproduce .cache/bombadil/recording.mobile.bin
```

Runs default to 60 seconds. Failures keep the printed trace in `.cache/bombadil/`. Substitute that path in the replay command. Replay is best effort.

## Implementation

[Effect UI](src/app.ts) handles the editor, history, and export commands. The [toolbar](src/view.ts) and [editor](src/editor.ts) use Effect UI Kit for buttons, dialog focus, text inputs, color selection and the 24-hour switch. Arrow keys move between toolbar controls and between colors. The date field and time menus use native browser pickers.

The [layout](src/calendar.ts) supplies both the clickable regions and the [canvas renderer](src/render.ts). The fonts ship with the app.

## Deployment

[GitHub Actions](.github/workflows/test.yml) runs `bun run check` on pull requests and pushes to `main`. Failed browser tests save traces as CI artifacts.

The production build uses absolute URLs for the [Open Graph card](public/og.png) and [X card](public/og-x.png). For a fork, change the Worker name and domain in [cloudflare.config.ts](cloudflare.config.ts), the production URL in [package.json](package.json), and the link above.

Check the production build and deployment package locally without publishing anything.

```sh
just dry-run
```

[Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) watches `main`. On each push, Cloudflare runs `bun test && bun run build:production`, then `bun run deploy` publishes only the static files in `dist/` to [booked.christianrotzoll.com](https://booked.christianrotzoll.com/).

## License

[MIT](LICENSE) © 2026 Christian Rotzoll. See [third-party notices](public/THIRD_PARTY_NOTICES.txt) for the bundled font, icons and libraries.
