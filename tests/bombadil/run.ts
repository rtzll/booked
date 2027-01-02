import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir, unlink } from "node:fs/promises"
import { parseArgs } from "node:util"
import { build, preview } from "vite"

const { values } = parseArgs({
  options: {
    duration: { type: "string" },
    mobile: { type: "boolean" },
    "keep-trace": { type: "boolean" },
    reproduce: { type: "string" },
  },
})
const mobile = values.mobile ?? values.reproduce?.endsWith(".mobile.bin")
const trace = `.cache/bombadil/${Date.now()}${mobile ? ".mobile" : ""}.bin`
await mkdir(".cache/bombadil", { recursive: true })
await build({ logLevel: "warn" })
// Replay requires the same origin as the original recording.
const server = await preview({ preview: { host: "127.0.0.1", port: 4197, strictPort: true } })
try {
  const url = server.resolvedUrls?.local[0]
  if (!url) throw new Error("Missing local preview URL")
  console.log("Trace:", trace)
  const child = spawn(
    "bombadil",
    [
      "browser",
      "test",
      "--headless",
      "--output-path",
      trace,
      ...(mobile ? ["--width", "390", "--height", "844"] : []),
      ...(values.reproduce
        ? ["--reproduce", values.reproduce]
        : ["--time-limit", values.duration ?? "60s", "--exit-on-violation"]),
      url,
      "tests/bombadil/editor.ts",
    ],
    { stdio: "inherit" },
  )
  const [code] = await once(child, "exit")
  process.exitCode = code ?? 1
  if (code === 0 && !values["keep-trace"]) await unlink(trace)
} finally {
  await server.close()
}
