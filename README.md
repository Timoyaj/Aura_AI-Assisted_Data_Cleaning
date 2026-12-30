# Aura — AI-Assisted Data Cleaning & Wrangling Workbench

**Aura** is an open-source, auditable data-cleaning, profiling, and transformation workbench built for analysts, researchers, and engineers. It combines deterministic spreadsheet-grade cleaning tools (inspired by **pandas**, **tidyverse**, **Polars**, **pyjanitor**, **ydata-profiling**, and **OpenRefine**) with live cell-level diffs, time-travel undo/redo, reproducible Python/R/JSON recipe exports, professional data connectors, and **opt-in** explainable AI assistance with Bring-Your-Own-Key (BYOK) multi-provider support.

---

## Table of Contents

- [Key Features](#key-features)
- [Data Connectors & Supported Formats](#data-connectors--supported-formats)
- [BYOK AI Providers & Model Discovery](#byok-ai-providers--model-discovery)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Scripts](#scripts)
- [Server HTTP API](#server-http-api)
- [Replayable Recipes & Formula Syntax](#replayable-recipes--formula-syntax)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Security & Privacy](#security--privacy)
- [Contributing](#contributing)

---

## Key Features

### 1. Deterministic Data Cleaning
- **Text:** Trim whitespace (column or whole table), convert case (`UPPER`, `lower`, `Title`), unify inconsistent casing variants, fuzzy cluster near-duplicate typos, strip special characters, and regex-enabled Find & Replace.
- **Missing Values:** Normalize placeholder null tokens (`N/A`, `null`, `None`, `-`, `?`), impute using mean/median/mode/forward-fill/custom values, or drop rows with missing cells.
- **Numbers:** Strip currency symbols/commas/percent signs, round to fixed decimals, and winsorize (cap) or remove 1.5×IQR statistical outliers.
- **Dates:** Standardize mixed date formats to ISO 8601 (`YYYY-MM-DD`) and extract `year`, `month`, or `day` into new columns.
- **Rows & Columns:** Deduplicate (exact or by key column), single- or multi-column sorting, split by delimiter, merge columns, preview & cast data types (`string`, `integer`, `float`, `boolean`, `date`), rename, reorder, duplicate, and delete columns.

### 2. Transformation & Wrangling Suite (`Transform` & `Wrangle` Menus)
- **Group By & Summarize:** Aggregate rows by one or more key columns with `count`, `sum`, `mean`, `median`, `min`, `max`, `std`, and `nunique`.
- **Pivot & Unpivot / Melt:** Reshape Long → Wide (with aggregations) or Wide → Long cleanly.
- **Rule-Based Filter:** Keep or drop rows using compound `AND` / `OR` logic across 12 comparison operators.
- **Calculated, Conditional & Binned Columns:** Create formula columns with arithmetic and built-in functions, ordered `IF / ELSE IF / ELSE` rules, or equal-width / quantile numeric buckets.
- **Joins, As-Of Join & Append:** Merge a second CSV with `left`, `inner`, `right`, `full`, `anti`, or nearest **as-of** time-series/numeric joins, or vertically stack rows.
- **Column Selection & Reordering:** Curate and reorder columns in a single replayable step.
- **Window & Running Functions:** `cumsum`, `cummean`, `cumcount`, `rank`, `pct_of_total`, `lag`, `lead`, `diff`, `pct_change`, `rolling_mean`, and `rolling_sum`.
- **Regex Extract & Explode Rows:** Extract capture groups into new columns or unnest delimited cell lists into separate rows.
- **ML Prep & QA:** Z-score, min-max, `log1p`, and robust IQR scaling; one-hot, label, and frequency encoding; validation rule flagging (`not_empty`, `numeric_range`, `regex_match`, `in_set`, `unique`, `is_email`, `is_date`, `max_length`); reproducible random sampling and seeded train/test splits.

### 3. Exploration & Quality Auditing (`Explore` Menu)
- **Data Quality Alerts:** Automatic warnings for skewness, high cardinality, constant columns, missing spikes, and one-click fixes.
- **Correlation Matrix:** Interactive Pearson ($r$) and Spearman ($\rho$) correlation matrix across numeric columns.
- **Data Dictionary Export:** Schema summary with inferred types, missingness, and stats exportable to **Markdown** or **CSV**.
- **Structural Cleanup (`pyjanitor`-style):** Standardize column names (`snake_case`, `camelCase`, lowercase, Title), promote any row to header, remove completely empty rows/columns, and transpose the table.
- **Coalesce, Complete Grid & Gap Fill:** Take the first valid value across fallback columns, expand missing key combinations, and apply forward-fill, back-fill, or linear interpolation.
- **Value Facet & Bulk Recode (`OpenRefine`-style):** Inspect value frequency counts and recode multiple labels in bulk.

### 4. Auditing, Live Diffs & Exports
- **View Modes:** Switch effortlessly between **Current**, **Diff** (inline before → after comparison), and **Original**.
- **Dataset Health Strip & Filters:** Live cleanliness percentage, missing/duplicate/whitespace/outlier/alert counts, one-click row filtering, and cell-change highlighting.
- **Column Profiler:** Dropdown column selector with type inference, completeness bars, numeric histograms, IQR outlier counts, date ranges, and top-value frequencies.
- **Time-Travel Undo/Redo & Log:** Full snapshot history (`Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z`) with rollback to any logged step.
- **Exports:** Download cleaned **CSV**, **TSV**, or **JSON**; generate reproducible **Python (`pandas`)** or **R (`tidyverse`)** scripts; or export/import **replayable `.json` recipes** covering 49 operation types.

### 5. In-App Docs, App API Reference & Tooltips
- Click **Docs & API** in the header (or the book icon in the toolbar) to open a searchable reference covering workflows, HTTP endpoints (with copyable JSON & `curl` examples), all 49 recipe operations with pandas/tidyverse equivalents, formula functions, filter operators, data connectors, and shortcuts.
- Interactive hover/focus tooltips appear across the header, import connectors, every toolbar menu trigger and dropdown item, the health strip, filters, diff controls, and inspector tabs.

---

## Data Connectors & Supported Formats

| Source | Auth Required | Supported Formats & Features |
| :--- | :--- | :--- |
| **Local File Upload** | None (parsed locally) | `.csv`, `.tsv`, `.txt`, `.json`, `.jsonl`, `.ndjson`, `.xlsx`, `.xls` (with multi-sheet picker & nested JSON flattening) |
| **Google Drive & Sheets** | Read-only Google OAuth | Browse/search Drive spreadsheets, CSV, Excel, JSON; multi-tab Google Sheet picker; direct public Sheet URL import |
| **Paste Data** | None (parsed locally) | Excel/Sheets TSV, CSV, semicolon, pipe, Markdown pipe tables, JSON, JSONL |
| **GitHub** | None (public repos) | `github.com/.../blob/...` URLs (auto-rewritten to `raw.githubusercontent.com`) + public repo file browser |
| **Hugging Face Hub** | None (public datasets) | Browse dataset configs & splits via Datasets Server and load configurable row samples |
| **REST API / Dropbox** | Optional Bearer or API-key header | JSON (with dot-path extraction, e.g. `data.items`), JSONL, CSV, TSV; Dropbox share links auto-converted to raw downloads |

---

## BYOK AI Providers & Model Discovery

Aura defaults to **Manual Only** mode—zero rows leave your browser unless you explicitly switch to **AI Assist** and click **Run Scan**.

When AI Assist is enabled, you can use the built-in server-managed Gemini provider or configure your own **OpenAI-compatible** or **Anthropic** endpoint under **Settings**:

- **Built-in:** Gemini (Built-in Server)
- **Popular Free-Tier & Cloud Presets:** OpenRouter, Groq, Google AI Studio (BYOK), Cerebras, Mistral, GitHub Models, SambaNova, NVIDIA NIM, Cohere, Hugging Face Router, Cloudflare Workers AI, FreeLLMAPI, AgentRouter, LiteLLM, OpenAI, and Anthropic
- **Custom Providers:** Add any OpenAI-compatible or Anthropic-protocol gateway
- **Auto Model Discovery:** Fetch live `/models` catalogs directly from providers (keyless when supported) and filter for **free-tier models**
- **Built-in Connection Tester:** Measure connectivity and latency before running a scan
- **Column Exclusion:** Omit sensitive or identifier columns before sending a sample (up to 20 rows; 12 on wide tables)

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Vite 6, Tailwind CSS, `lucide-react`
- **Parsing & Auth:** `papaparse` (CSV/TSV), `xlsx` (client-side Excel workbooks), `firebase` (Google Workspace OAuth popup with in-memory access token)
- **Backend Server:** Express 5 (`server.ts`, run with `tsx` in development and `node` in production)
  - Mounts Vite middleware in development and serves `dist/` static assets in production
  - Proxies AI provider calls (`/api/suggestions`, `/api/providers/models`, `/api/providers/test`) using `@google/genai` or standard `fetch`
  - Provides a guarded outbound dataset proxy (`/api/connectors/fetch`) with redirect re-validation, size caps, and header allowlists

---

## Project Structure

```text
.
├── App.tsx                         # App shell, header, history/undo stack, Docs & Settings modals
├── server.ts                       # Express server, AI proxy routes, guarded connector fetch proxy
├── types.ts                        # Shared TypeScript interfaces & RecipeOperation union (49 ops)
├── config.ts                       # App configuration
├── metadata.json                   # App name, description & capabilities
├── index.html                      # HTML entry point
├── components/
│   ├── DataImportScreen.tsx        # File upload, URL import & professional connector entry cards
│   ├── DataConnectorsModal.tsx     # Google Drive/Sheets, Paste, GitHub, Hugging Face, REST/Dropbox hub
│   ├── ImportPreview.tsx           # Delimiter & header confirmation before loading
│   ├── DataCleaningWorkbench.tsx   # Main split workbench (toolbar, health strip, table, log, inspector)
│   ├── WorkbenchToolbar.tsx        # 10 dropdown menus, Undo/Redo, Docs, Shortcuts, AI toggle & Export
│   ├── DataTable.tsx               # Interactive grid with diff/highlight rendering
│   ├── ColumnProfiler.tsx          # Per-column stats, histograms, outliers & quick actions
│   ├── SuggestionsPanel.tsx        # AI Assist controls (scope, focus areas, excluded columns)
│   ├── SuggestionCard.tsx          # Explainable approve/reject AI suggestion cards
│   ├── TransformationLog.tsx       # Chronological audit log with step rollback
│   ├── CleaningModals.tsx          # Find/Replace, Fill Missing, Split, Merge, Cast, Rename modals
│   ├── AdvancedCleaningModals.tsx  # Fuzzy Cluster, Multi-Sort, Shortcuts modals
│   ├── WranglingModals.tsx         # Group By, Pivot/Unpivot, Rule Filter, Formula/Conditional/Bin modals
│   ├── AdvancedWranglingModals.tsx # Join/As-Of/Append, Select Cols, Window, Regex/Explode, Scale/Encode, QA, Sample
│   ├── ProWranglingModals.tsx      # Quality Alerts, Correlations, Data Dict, Clean Names, Coalesce, Gap Fill, Recode
│   ├── SettingsModal.tsx           # BYOK provider manager, model discovery & connection test
│   ├── DocsModal.tsx               # Searchable in-app Documentation & App API Reference modal
│   ├── Tooltip.tsx                 # Portal-based, viewport-clamped Tooltip component
│   └── ToastContainer.tsx          # Action notifications with quick Undo
├── services/
│   ├── geminiService.ts            # Client wrapper for /api/suggestions
│   └── googleWorkspaceAuth.ts      # Read-only Google Drive v3 & Sheets v4 helpers (in-memory token)
└── utils/
    ├── aiProviders.ts              # Built-in provider presets & local settings persistence
    ├── apiDocsData.ts              # Structured docs data powering DocsModal
    ├── codeGenerator.ts            # Python (pandas) & R (tidyverse) code generation
    ├── dataCleaner.ts              # Core cleaning ops & recipe replay dispatcher
    ├── dataParsers.ts              # Excel, CSV/TSV, Markdown, JSON/JSONL parsers & URL normalizers
    ├── dataProfiler.ts             # Dataset health metrics & column statistics
    ├── diffUtils.ts                # Cell- and schema-level diff computation
    ├── exporter.ts                 # CSV, TSV, JSON, script & recipe download helpers
    ├── proWranglingEngine.ts       # Alerts, correlations, data dict, janitor ops, coalesce, gap fill, as-of join
    ├── sampleData.ts               # Built-in 24-row messy survey sample dataset
    ├── wranglingEngine.ts          # Group By, Pivot/Unpivot, rule filter, safe formula evaluator, binning
    └── advancedWranglingEngine.ts  # Joins, window functions, regex/explode, scaling/encoding, validation, sampling
```

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20` (tested on Node `v22`)
- **npm** or **bun** (a `bun.lock` lockfile is included)

### Installation

```bash
# 1. Install dependencies
npm install
# or with bun:
# bun install

# 2. Copy environment variables template
cp .env.example .env.local

# 3. (Optional) Add your GEMINI_API_KEY in .env.local if using the built-in server AI provider

# 4. Start the development server (runs Express + Vite middleware on port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser. You can immediately click **Try sample survey dataset (24 rows)** to explore every cleaning, wrangling, profiling, and export tool without uploading a file or configuring any API keys.

---

## Environment Variables

Defined in `.env.example` (never commit real secrets):

| Variable | Required | Default | Description |
| :--- | :---: | :---: | :--- |
| `GEMINI_API_KEY` | Optional | — | Server-side key for the built-in Gemini AI Scan provider. Not required for Manual Only mode or BYOK providers. |
| `ALLOW_LOCAL_LLM_URLS` | Optional | `false` | Set to `true` on self-hosted setups to allow local/private AI gateway URLs such as Ollama or local LiteLLM. |
| `VITE_GOOGLE_API_KEY` | Optional | — | Optional client key configuration placeholder for Google Workspace integrations. |
| `VITE_GOOGLE_CLIENT_ID` | Optional | — | Optional OAuth client ID placeholder for Google Workspace integrations. |

> **Note:** Google Drive & Sheets integration in this app uses Firebase Auth (`firebase-applet-config.json`) with read-only OAuth scopes (`drive.readonly`, `spreadsheets.readonly`).

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite development server on port `3000` (`tsx server.ts`). |
| `npm run build` | Builds the production frontend bundle into `dist/` (`vite build`). |
| `npm run start` | Runs the production Express server (`node server.ts`). |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
| `npm run preview` | Previews the built Vite bundle locally. |

---

## Server HTTP API

All routes accept and return `application/json` on the same origin as the app (default `http://localhost:3000`). Full schemas and copyable examples are available inside the in-app **Docs & API** modal.

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/suggestions` | Sends a small sampled subset of rows (up to 20 rows; 12 on wide tables) to the selected AI provider and returns structured cleaning suggestions. Timeout: `90s`. |
| `POST` | `/api/providers/models` | Queries an OpenAI-compatible or Anthropic provider's `/models` endpoint and normalizes results with free-tier detection. |
| `POST` | `/api/providers/test` | Runs a minimal probe prompt against a provider and reports connectivity status and latency. Timeout: `30s`. |
| `POST` | `/api/connectors/fetch` | Safely fetches remote CSV/TSV/JSON/text datasets with redirect hop validation (max 4 hops), blocked internal/metadata hosts, header allowlisting, `20s` timeout, and `8–10 MB` streaming byte cap. |

### Quick Example

```bash
curl -X POST http://localhost:3000/api/connectors/fetch \
  -H "Content-Type: application/json" \
  -d '{"url":"https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv"}'
```

---

## Replayable Recipes & Formula Syntax

### Sample Recipe JSON

Export via **Export → Export replayable recipe (.json)** and replay on future files with **Export → Import & replay recipe (.json)**:

```json
{
  "version": 1,
  "exportedAt": "2026-12-30T12:00:00.000Z",
  "steps": [
    { "op": "clean_names", "params": { "style": "snake" } },
    { "op": "trim_whitespace", "params": { "scope": "all" } },
    { "op": "normalize_missing", "params": { "scope": "all" } },
    { "op": "remove_duplicates", "params": { "scope": "all" } }
  ]
}
```

Aura supports **49 recipe operations** across Text, Missing, Numbers, Dates, Rows & Columns, Transform, Wrangle, and Explore & Pro (all documented inside **Docs & API → Recipe Operations**).

### Calculated Column Formulas

Reference columns with square brackets inside **Transform → Calculated column (Formula)**. Supported arithmetic operators: `+`, `-`, `*`, `/`, `%`, and parentheses.

```text
round(([Revenue] - [Cost]) / [Revenue] * 100, 1)
concat(upper(trim([Country])), " - ", [Region])
days_between([Order_Date], [Delivery_Date])
coalesce([Preferred_Email], [Work_Email], "missing")
```

Built-in functions: `abs`, `round`, `floor`, `ceil`, `min`, `max`, `len`, `upper`, `lower`, `trim`, `concat`, `coalesce`, and `days_between`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl / Cmd + Z` | Undo last cleaning step |
| `Ctrl / Cmd + Shift + Z` *(or `Ctrl/Cmd + Y`)* | Redo step |
| `Ctrl / Cmd + F` | Focus row search box |
| `Ctrl / Cmd + H` | Open Find & Replace dialog |
| `?` | Open Keyboard Shortcuts modal |
| `Esc` | Close open dropdown menu or modal |

---

## Security & Privacy

- **Local-First Cleaning:** Local file parsing, profiling, transformations, diffs, undo history, and exports execute completely inside your browser.
- **Opt-In AI:** In **Manual Only** mode, zero dataset data is transmitted to any AI provider. When **AI Assist** is enabled, only a small sample is sent, and columns can be excluded before scanning.
- **Read-Only Workspace Tokens:** Google Drive and Google Sheets use read-only scopes (`drive.readonly`, `spreadsheets.readonly`). Access tokens are kept strictly in memory for the current session—never written to `localStorage` or `sessionStorage`.
- **Safe Outbound Requests:** Server-side connector and AI proxy routes block private, loopback, and cloud metadata hosts by default, enforce timeouts and byte caps, scrub API keys/tokens from error messages, and strip sensitive headers case-insensitively on cross-origin redirects.
- **Spreadsheet Parser Advisory Note:** Local `.xlsx`/`.xls` parsing runs client-side via `xlsx@0.18.5`, which has two published upstream advisories (`GHSA-4r6h-8v6p-xvw6` and `GHSA-5pgg-2g8v-p4x9`) because newer SheetJS releases are no longer published on npm. Only open spreadsheets from trusted sources.

---

## Contributing

Contributions, bug reports, new deterministic transforms, recipe exporters, and documentation improvements are welcome. Before opening a pull request:

1. Run type-checking: `npm run lint`
2. Verify the production build: `npm run build`
3. Keep transformations deterministic, undoable, and covered by both Python/R script generation and recipe replay where applicable.
4. Never commit API keys, OAuth secrets, or `.env.local` files.
