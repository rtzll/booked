import { defineConfig } from "cf/config"

export default defineConfig({
  worker: {
    name: "booked",
    compatibilityDate: "2026-12-16",
    domains: ["booked.christianrotzoll.com"],
    workersDev: false,
    previewUrls: false,
  },
})
