# List the recipes.
default:
    @just --list

# Install locked dependencies and the test browsers.
setup:
    bun install --frozen-lockfile
    bunx playwright install --only-shell chromium webkit

run:
    bun run dev

build:
    bun run build

fmt:
    bun run fmt

lint:
    bun run lint

# Unit tests, seeded properties and short Tear simulations.
test:
    bun run test

# What CI runs, with fixed seeds.
check:
    bun run check

# Ten times the property cases and many more Tear sequences, e.g. `just stress 7`.
stress seed="42":
    PBT_SEED={{quote(seed)}} PBT_SCALE=10 bun test tests/properties.test.ts --timeout 120000
    bun run test:tear --seed {{quote(seed)}} --runs 2500

# Build for production and inspect the upload without publishing.
dry-run:
    bun run build:production
    bun run deploy --dry-run
