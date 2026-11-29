# Token Radar v5 — make.fun token-radar-01 entry

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/competitions/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kriptmwan/token-radar-v5/rank.svg)](https://make.fun/competitions/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kriptmwan/token-radar-v5/reward.svg)](https://make.fun/competitions/token-radar-01)

A ranked board of pre-token protocols by implied value, with a concrete farm plan for each one — built for the [make.fun token-radar-01](https://make.fun/competitions/token-radar-01) bounty.

## What it is

`main.ts` (Node 22, stdlib only) reads the sealed DefiLlama snapshot (`/input/snapshot.json`, 758 protocols, 40 on the watchlist), scores every pre-token protocol, and writes:

- `board.json` — 198 ranked rows (rank 1..198, implied value non-increasing, farm steps on every row, all 40 watchlist protocols covered)
- `data.js` — the board's data for the dashboard
- `dashboard/` — a static, no-network page: sortable/filterable board, detail view per protocol with a value breakdown, methodology in the open
- `screenshots/` — board, detail, and filtered views
- `dossier.json` — built with the kit's vendored `buildDossier`

## The model

```
implied = round(TVL^0.7 × 40 × growth × age × breadth × category)
growth   = 1 + clamp(7d change, −50%, +200%)
age      = 1 + 0.3 × min(days/730, 1) to 2 years, then decays to 1.1× at 5 years
breadth  = 1 + 0.05 × min(chains − 1, 4)
category = published weight 0.85–1.15 (Dexs/Lending 1.10, … Chain 0.85)
```

The board holds every protocol that **records no token** and passes the watchlist's own product rule (no exchange, no wrapped/staked/bridged product of a token that already trades, no versioned name) — the watchlist's $50M floor dropped on purpose, so the 40 watchlist protocols plus every smaller early one that passes the same rule. 144 no-token protocols are set aside under that rule (exchanges and wrapped products) and listed separately, as are the already-launched tokens. Every factor comes from the snapshot's own figures; no hardcoded list of names. Implied value is this entry's own claim, never make.fun's.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path/to/snapshot.json>
```

## License

MIT — see [LICENSE](LICENSE).
