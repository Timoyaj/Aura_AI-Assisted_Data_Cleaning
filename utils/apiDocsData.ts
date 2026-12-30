export type DocsSectionId =
  | 'overview'
  | 'http-api'
  | 'recipes'
  | 'formulas'
  | 'connectors'
  | 'shortcuts';

export interface HttpEndpointDoc {
  id: string;
  method: 'POST';
  path: string;
  title: string;
  summary: string;
  requestExample: string;
  responseExample: string;
  params: { name: string; type: string; required?: boolean; description: string }[];
  notes: string[];
  curlExample: string;
}

export type RecipeCategory =
  | 'Text'
  | 'Missing'
  | 'Numbers'
  | 'Dates'
  | 'Rows & Columns'
  | 'Transform'
  | 'Wrangle'
  | 'Explore & Pro';

export interface RecipeOpDoc {
  op: string;
  category: RecipeCategory;
  menuPath: string;
  requiresColumn: boolean;
  description: string;
  paramsSummary: string;
  equivalent: string;
}

export interface FormulaFuncDoc {
  signature: string;
  category: 'Math' | 'Text' | 'Utility' | 'Date';
  description: string;
  example: string;
}

export interface ConnectorDoc {
  id: string;
  name: string;
  auth: string;
  formats: string;
  description: string;
  tips: string[];
}

export const HTTP_ENDPOINTS: HttpEndpointDoc[] = [
  {
    id: 'suggestions',
    method: 'POST',
    path: '/api/suggestions',
    title: 'Generate AI Cleaning Suggestions',
    summary:
      'Analyzes a sample of rows and returns structured, explainable cleaning suggestions with before/after values and rationale.',
    params: [
      {
        name: 'header',
        type: 'string[]',
        required: true,
        description: 'Column names of the dataset.',
      },
      {
        name: 'rows',
        type: 'string[][]',
        required: true,
        description: 'Row values aligned with header. Up to 20 rows (12 on wide tables) are sampled.',
      },
      {
        name: 'targetColumn',
        type: 'string | null',
        description: 'Restrict suggestions to a single column while keeping others as context.',
      },
      {
        name: 'focusAreas',
        type: "('standardize' | 'typos' | 'formats' | 'outliers' | 'missing')[]",
        description: 'Subset of quality categories to scan.',
      },
      {
        name: 'excludedColumns',
        type: 'string[]',
        description: 'Sensitive or ID columns omitted before sending data to the AI provider.',
      },
      {
        name: 'provider',
        type: 'ProviderConfig',
        description:
          "Defaults to 'gemini-builtin'. Supports 'openai-compatible' and 'anthropic' BYOK providers.",
      },
    ],
    requestExample: `{
  "header": ["name", "country", "age"],
  "rows": [
    ["Alice", "USA", "31"],
    ["Bob", "U.S.A.", "29"]
  ],
  "targetColumn": "country",
  "focusAreas": ["standardize", "typos"],
  "excludedColumns": ["name"],
  "provider": {
    "apiStyle": "gemini-builtin"
  }
}`,
    responseExample: `{
  "suggestions": [
    {
      "suggestion_type": "STANDARDIZE_TEXT",
      "column_name": "country",
      "description": "Standardize 'U.S.A.' to 'USA'.",
      "rationale": "Consistent country codes improve grouping and filtering.",
      "original_value": "U.S.A.",
      "suggested_value": "USA"
    }
  ]
}`,
    notes: [
      'Suggestion types: STANDARDIZE_TEXT, FLAG_OUTLIER, FIX_FORMAT, IMPUTE_MISSING, REMOVE_DUPLICATE.',
      'External provider requests time out after 90 seconds and redact API keys from error messages.',
      'Use excludedColumns to keep PII out of outbound prompts.',
    ],
    curlExample: `curl -X POST http://localhost:3000/api/suggestions \\
  -H "Content-Type: application/json" \\
  -d '{"header":["country"],"rows":[["USA"],["U.S.A."]],"focusAreas":["standardize"]}'`,
  },
  {
    id: 'provider-models',
    method: 'POST',
    path: '/api/providers/models',
    title: 'Discover Provider Models',
    summary:
      'Queries a configured OpenAI-compatible or Anthropic provider endpoint (/models) and flags models with free tiers.',
    params: [
      {
        name: 'provider.apiStyle',
        type: "'gemini-builtin' | 'openai-compatible' | 'anthropic'",
        required: true,
        description: 'Protocol used to query the provider.',
      },
      {
        name: 'provider.baseUrl',
        type: 'string',
        description: 'Base API URL (e.g. https://openrouter.ai/api/v1). Required for BYOK providers.',
      },
      {
        name: 'provider.apiKey',
        type: 'string',
        description: 'Optional for providers that support keyless model discovery.',
      },
    ],
    requestExample: `{
  "provider": {
    "apiStyle": "openai-compatible",
    "baseUrl": "https://openrouter.ai/api/v1",
    "apiKey": ""
  }
}`,
    responseExample: `{
  "ok": true,
  "models": [
    {
      "id": "meta-llama/llama-3.3-70b-instruct:free",
      "label": "Llama 3.3 70B Instruct",
      "isFree": true,
      "pricingNote": "Free"
    }
  ],
  "totalCount": 240,
  "freeCount": 32
}`,
    notes: [
      'Private, loopback, and cloud metadata hosts are blocked by default unless ALLOW_LOCAL_LLM_URLS=true is set on the server.',
      'Redirects are disabled on provider calls to protect API keys.',
    ],
    curlExample: `curl -X POST http://localhost:3000/api/providers/models \\
  -H "Content-Type: application/json" \\
  -d '{"provider":{"apiStyle":"openai-compatible","baseUrl":"https://openrouter.ai/api/v1"}}'`,
  },
  {
    id: 'provider-test',
    method: 'POST',
    path: '/api/providers/test',
    title: 'Test Provider Connection',
    summary:
      'Runs a minimal probe prompt against the active AI provider and reports connectivity status and latency.',
    params: [
      {
        name: 'provider',
        type: 'ProviderConfig',
        required: true,
        description: 'Contains apiStyle, baseUrl, model, and optional apiKey.',
      },
    ],
    requestExample: `{
  "provider": {
    "apiStyle": "openai-compatible",
    "baseUrl": "https://api.groq.com/openai/v1",
    "model": "llama-3.3-70b-versatile",
    "apiKey": "gsk_..."
  }
}`,
    responseExample: `{
  "ok": true,
  "latencyMs": 312,
  "model": "llama-3.3-70b-versatile",
  "message": "Connected successfully to llama-3.3-70b-versatile."
}`,
    notes: [
      'Probe times out after 30 seconds.',
      'Keys are never persisted on the server and are scrubbed from error responses.',
    ],
    curlExample: `curl -X POST http://localhost:3000/api/providers/test \\
  -H "Content-Type: application/json" \\
  -d '{"provider":{"apiStyle":"gemini-builtin"}}'`,
  },
  {
    id: 'connectors-fetch',
    method: 'POST',
    path: '/api/connectors/fetch',
    title: 'Fetch Remote Dataset (Proxy)',
    summary:
      'Safely retrieves CSV, TSV, JSON, or plain-text datasets from public URLs, GitHub, Dropbox, Hugging Face, or REST APIs.',
    params: [
      {
        name: 'url',
        type: 'string',
        required: true,
        description: 'Absolute http:// or https:// URL (max 2048 chars).',
      },
      {
        name: 'headers',
        type: 'Record<string, string>',
        description:
          'Optional allowlisted headers: Authorization, X-API-Key, api-key, X-App-Token, Accept.',
      },
      {
        name: 'maxBytes',
        type: 'number',
        description: 'Streaming size cap in bytes (default 8 MB, max 10 MB).',
      },
    ],
    requestExample: `{
  "url": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv",
  "maxBytes": 4194304
}`,
    responseExample: `{
  "ok": true,
  "content": "total_bill,tip,sex,smoker,day,time,size\\n16.99,1.01,Female,No,Sun,Dinner,2",
  "contentType": "text/plain; charset=utf-8",
  "finalUrl": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv",
  "truncated": false
}`,
    notes: [
      'Follows up to 4 redirects manually, re-validating every hop against blocked internal/metadata addresses.',
      'Sensitive auth headers are stripped case-insensitively on any cross-origin redirect.',
      'Timeout is 20 seconds per request.',
    ],
    curlExample: `curl -X POST http://localhost:3000/api/connectors/fetch \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv"}'`,
  },
];

export const RECIPE_OPS: RecipeOpDoc[] = [
  // Text
  {
    op: 'trim_whitespace',
    category: 'Text',
    menuPath: 'Text → Trim whitespace',
    requiresColumn: false,
    description: 'Removes leading/trailing spaces and collapses internal repeated whitespace.',
    paramsSummary: 'scope: column | all',
    equivalent: 'str.strip() / str_squish()',
  },
  {
    op: 'change_case',
    category: 'Text',
    menuPath: 'Text → Convert case',
    requiresColumn: true,
    description: 'Converts text in a column to UPPERCASE, lowercase, or Title Case.',
    paramsSummary: 'mode: upper | lower | title',
    equivalent: 'str.upper() / str.title()',
  },
  {
    op: 'unify_case',
    category: 'Text',
    menuPath: 'Text → Unify inconsistent casing',
    requiresColumn: true,
    description: 'Merges variants like "usa", "USA", and "Usa" into the most frequent spelling.',
    paramsSummary: 'none',
    equivalent: 'canonical group-by mode',
  },
  {
    op: 'fuzzy_cluster',
    category: 'Text',
    menuPath: 'Text → Cluster similar values...',
    requiresColumn: true,
    description: 'Groups near-duplicate text strings using edit-distance similarity for bulk merging.',
    paramsSummary: 'mapping: Record<string, string>',
    equivalent: 'OpenRefine cluster & merge',
  },
  {
    op: 'strip_special_chars',
    category: 'Text',
    menuPath: 'Text → Strip special characters',
    requiresColumn: true,
    description: 'Removes non-alphanumeric punctuation while keeping spaces and basic word characters.',
    paramsSummary: 'none',
    equivalent: 'str.replace(r"[^\\w\\s]", "")',
  },
  {
    op: 'find_replace',
    category: 'Text',
    menuPath: 'Text → Find & replace...',
    requiresColumn: false,
    description: 'Replaces exact text or regular expressions across one column or the entire table.',
    paramsSummary: 'find, replace, useRegex, matchCase, wholeCell',
    equivalent: 'df.replace() / str_replace_all()',
  },

  // Missing
  {
    op: 'normalize_missing',
    category: 'Missing',
    menuPath: 'Missing → Normalize missing tokens',
    requiresColumn: false,
    description: 'Converts placeholder tokens (N/A, null, -, ?, None) into true empty cells.',
    paramsSummary: 'scope: column | all',
    equivalent: 'replace(na_tokens, pd.NA)',
  },
  {
    op: 'fill_missing',
    category: 'Missing',
    menuPath: 'Missing → Fill missing values...',
    requiresColumn: true,
    description: 'Imputes blanks using Mean, Median, Mode, Forward-Fill, or a constant value.',
    paramsSummary: 'strategy, customValue?',
    equivalent: 'fillna() / tidyr::replace_na()',
  },
  {
    op: 'drop_missing',
    category: 'Missing',
    menuPath: 'Missing → Drop rows missing...',
    requiresColumn: false,
    description: 'Removes rows containing blank values in the active column or in any column.',
    paramsSummary: 'scope: column | all',
    equivalent: 'dropna() / tidyr::drop_na()',
  },

  // Numbers
  {
    op: 'clean_numeric',
    category: 'Numbers',
    menuPath: 'Numbers → Clean currency / commas / %',
    requiresColumn: true,
    description: 'Strips $, €, £, commas, and % signs so numeric columns parse cleanly.',
    paramsSummary: 'none',
    equivalent: 'readr::parse_number()',
  },
  {
    op: 'round_numeric',
    category: 'Numbers',
    menuPath: 'Numbers → Round to 0 / 2 decimals',
    requiresColumn: true,
    description: 'Rounds parseable numbers in the active column to a fixed decimal precision.',
    paramsSummary: 'decimals: number',
    equivalent: 'Series.round(n)',
  },
  {
    op: 'cap_outliers',
    category: 'Numbers',
    menuPath: 'Numbers → Cap IQR outliers (winsorize)',
    requiresColumn: true,
    description: 'Clamps extreme values outside [Q1 − 1.5×IQR, Q3 + 1.5×IQR] to the fence bounds.',
    paramsSummary: 'none',
    equivalent: 'clip(lower, upper)',
  },
  {
    op: 'remove_outliers',
    category: 'Numbers',
    menuPath: 'Numbers → Remove IQR outlier rows',
    requiresColumn: true,
    description: 'Drops rows whose value in the active column falls outside the 1.5×IQR fences.',
    paramsSummary: 'none',
    equivalent: 'filter(between(x, lo, hi))',
  },

  // Dates
  {
    op: 'standardize_dates',
    category: 'Dates',
    menuPath: 'Dates → Standardize to ISO',
    requiresColumn: true,
    description: 'Normalizes recognizable date formats into ISO 8601 (YYYY-MM-DD).',
    paramsSummary: 'none',
    equivalent: 'pd.to_datetime().dt.strftime()',
  },
  {
    op: 'extract_date_part',
    category: 'Dates',
    menuPath: 'Dates → Extract year / month / day',
    requiresColumn: true,
    description: 'Creates a new column containing the extracted year, month, or day of each date.',
    paramsSummary: 'part: year | month | day',
    equivalent: 'lubridate::year/month/day()',
  },

  // Rows & Columns
  {
    op: 'remove_duplicates',
    category: 'Rows & Columns',
    menuPath: 'Rows → Remove duplicates',
    requiresColumn: false,
    description: 'Keeps the first occurrence and drops exact duplicate rows or duplicates by one column.',
    paramsSummary: 'scope: all | column',
    equivalent: 'drop_duplicates() / distinct()',
  },
  {
    op: 'sort_multi',
    category: 'Rows & Columns',
    menuPath: 'Rows → Sort / Multi-column sort...',
    requiresColumn: false,
    description: 'Sorts rows ascending or descending across one or multiple prioritized columns.',
    paramsSummary: 'rules: { columnName, direction }[]',
    equivalent: 'sort_values() / arrange()',
  },
  {
    op: 'split_column',
    category: 'Rows & Columns',
    menuPath: 'Columns → Split column by delimiter...',
    requiresColumn: true,
    description: 'Splits one text column into multiple new columns at a delimiter string.',
    paramsSummary: 'delimiter, prefix?, keepOriginal?',
    equivalent: 'str.split(expand=True)',
  },
  {
    op: 'merge_columns',
    category: 'Rows & Columns',
    menuPath: 'Columns → Merge two columns...',
    requiresColumn: false,
    description: 'Concatenates two columns with a separator into a new column.',
    paramsSummary: 'colA, colB, separator, newName',
    equivalent: 'tidyr::unite()',
  },
  {
    op: 'cast_type',
    category: 'Rows & Columns',
    menuPath: 'Columns → Cast column type...',
    requiresColumn: true,
    description: 'Converts values to string, integer, float, boolean, or ISO date with preview.',
    paramsSummary: 'targetType',
    equivalent: 'astype() / as.numeric()',
  },
  {
    op: 'move_column',
    category: 'Rows & Columns',
    menuPath: 'Columns → Move column left / right',
    requiresColumn: true,
    description: 'Shifts the active column one position left or right.',
    paramsSummary: 'direction: left | right',
    equivalent: 'dplyr::relocate()',
  },
  {
    op: 'rename_column',
    category: 'Rows & Columns',
    menuPath: 'Columns → Rename active column...',
    requiresColumn: true,
    description: 'Renames the active column header across the dataset.',
    paramsSummary: 'newName',
    equivalent: 'df.rename() / dplyr::rename()',
  },
  {
    op: 'duplicate_column',
    category: 'Rows & Columns',
    menuPath: 'Columns → Duplicate active column',
    requiresColumn: true,
    description: 'Inserts a copy of the active column so you can experiment safely.',
    paramsSummary: 'none',
    equivalent: 'df[new] = df[old]',
  },
  {
    op: 'delete_column',
    category: 'Rows & Columns',
    menuPath: 'Columns → Delete active column',
    requiresColumn: true,
    description: 'Removes the active column from the table.',
    paramsSummary: 'none',
    equivalent: 'df.drop(columns=[...])',
  },

  // Transform
  {
    op: 'group_summarize',
    category: 'Transform',
    menuPath: 'Transform → Group By & Summarize...',
    requiresColumn: false,
    description: 'Aggregates rows by one or more key columns (count, sum, mean, median, min, max, std, nunique).',
    paramsSummary: 'groupCols, aggregations[]',
    equivalent: 'groupby().agg() / summarise()',
  },
  {
    op: 'pivot_wider',
    category: 'Transform',
    menuPath: 'Transform → Pivot (Long → Wide)...',
    requiresColumn: false,
    description: 'Rotates unique values from a column into new header columns with aggregated values.',
    paramsSummary: 'indexCols, pivotCol, valueCol, aggFn',
    equivalent: 'pivot_table() / pivot_wider()',
  },
  {
    op: 'unpivot_longer',
    category: 'Transform',
    menuPath: 'Transform → Unpivot / Melt (Wide → Long)...',
    requiresColumn: false,
    description: 'Stacks multiple wide columns into key-value variable and value columns.',
    paramsSummary: 'idCols, valueCols, varName, valName',
    equivalent: 'pd.melt() / pivot_longer()',
  },
  {
    op: 'rule_filter',
    category: 'Transform',
    menuPath: 'Transform → Rule-based filter (AND/OR)...',
    requiresColumn: false,
    description: 'Keeps or drops rows matching compound AND/OR filter conditions.',
    paramsSummary: 'rules[], logic: AND | OR, action: keep | drop',
    equivalent: 'df.query() / dplyr::filter()',
  },
  {
    op: 'calculated_column',
    category: 'Transform',
    menuPath: 'Transform → Calculated column (Formula)...',
    requiresColumn: false,
    description: 'Computes a new column using arithmetic, [Column] references, and built-in functions.',
    paramsSummary: 'newName, formula',
    equivalent: 'df.assign() / dplyr::mutate()',
  },
  {
    op: 'conditional_column',
    category: 'Transform',
    menuPath: 'Transform → Conditional column (IF / ELSE)...',
    requiresColumn: false,
    description: 'Assigns labels based on ordered IF / ELSE IF / ELSE conditions.',
    paramsSummary: 'newName, rules[], elseValue',
    equivalent: 'np.select() / case_when()',
  },
  {
    op: 'bin_column',
    category: 'Transform',
    menuPath: 'Transform → Bin numeric column...',
    requiresColumn: true,
    description: 'Groups continuous numbers into equal-width or quantile (equal-count) buckets.',
    paramsSummary: 'newName, bins, method: equal | quantile',
    equivalent: 'pd.cut() / pd.qcut()',
  },

  // Wrangle
  {
    op: 'join_datasets',
    category: 'Wrangle',
    menuPath: 'Wrangle → Join / Merge CSV... or As-Of Join',
    requiresColumn: false,
    description: 'Joins a second CSV/table via left, inner, right, full, anti, or nearest as-of match.',
    paramsSummary: 'joinType, leftKey, rightKey, suffix',
    equivalent: 'pd.merge() / merge_asof()',
  },
  {
    op: 'append_datasets',
    category: 'Wrangle',
    menuPath: 'Wrangle → Append / Stack CSV...',
    requiresColumn: false,
    description: 'Vertically stacks rows from another CSV table, aligning columns by name.',
    paramsSummary: 'rightData',
    equivalent: 'pd.concat() / bind_rows()',
  },
  {
    op: 'select_columns',
    category: 'Wrangle',
    menuPath: 'Wrangle → Choose & reorder columns...',
    requiresColumn: false,
    description: 'Keeps a curated subset of columns and reorders them in one step.',
    paramsSummary: 'selectedCols[]',
    equivalent: 'df[cols] / dplyr::select()',
  },
  {
    op: 'window_function',
    category: 'Wrangle',
    menuPath: 'Wrangle → Window & running functions...',
    requiresColumn: true,
    description: 'Computes cumsum, cummean, cumcount, rank, pct_of_total, lag, lead, diff, pct_change, or rolling stats.',
    paramsSummary: 'fn, newName, groupBy?, orderBy?, window?',
    equivalent: 'groupby().transform() / rolling()',
  },
  {
    op: 'regex_extract',
    category: 'Wrangle',
    menuPath: 'Wrangle → Regex extract...',
    requiresColumn: true,
    description: 'Extracts regex capture groups into one or more new columns.',
    paramsSummary: 'pattern, groupNames[]',
    equivalent: 'str.extract() / tidyr::extract()',
  },
  {
    op: 'explode_rows',
    category: 'Wrangle',
    menuPath: 'Wrangle → Explode / split to rows...',
    requiresColumn: true,
    description: 'Splits delimited lists inside a cell into separate normalized rows.',
    paramsSummary: 'delimiter, trimItems',
    equivalent: 'df.explode() / separate_rows()',
  },
  {
    op: 'scale_column',
    category: 'Wrangle',
    menuPath: 'Wrangle → Scale & encode features...',
    requiresColumn: true,
    description: 'Normalizes numeric columns using z-score, min-max, log1p, or robust IQR scaling.',
    paramsSummary: 'method: zscore | minmax | log1p | robust',
    equivalent: 'sklearn StandardScaler / RobustScaler',
  },
  {
    op: 'encode_column',
    category: 'Wrangle',
    menuPath: 'Wrangle → Scale & encode features...',
    requiresColumn: true,
    description: 'Encodes categories using one-hot columns, label integers, or frequency counts.',
    paramsSummary: 'method: onehot | label | frequency',
    equivalent: 'pd.get_dummies() / LabelEncoder',
  },
  {
    op: 'validate_rules',
    category: 'Wrangle',
    menuPath: 'Wrangle → Validate & flag rules...',
    requiresColumn: false,
    description: 'Checks not_empty, numeric_range, regex_match, in_set, unique, is_email, is_date, or max_length.',
    paramsSummary: 'rules[], action: flag | keep_valid | keep_invalid',
    equivalent: 'pandera / great_expectations',
  },
  {
    op: 'sample_split',
    category: 'Wrangle',
    menuPath: 'Wrangle → Sample & train/test split...',
    requiresColumn: false,
    description: 'Draws reproducible random samples or adds a seeded train/test split column.',
    paramsSummary: 'mode, size, seed, stratifyCol?',
    equivalent: 'train_test_split(random_state=...)',
  },

  // Explore & Pro
  {
    op: 'clean_names',
    category: 'Explore & Pro',
    menuPath: 'Explore → Clean column names...',
    requiresColumn: false,
    description: 'Normalizes headers to snake_case, camelCase, Title Case, or removes special chars.',
    paramsSummary: 'style: snake | camel | title | lower',
    equivalent: 'janitor::clean_names()',
  },
  {
    op: 'promote_header',
    category: 'Explore & Pro',
    menuPath: 'Explore → Promote row to header...',
    requiresColumn: false,
    description: 'Promotes a chosen data row to become the table header (great for messy spreadsheets).',
    paramsSummary: 'rowIndex, dropAbove',
    equivalent: 'janitor::row_to_names()',
  },
  {
    op: 'remove_empty',
    category: 'Explore & Pro',
    menuPath: 'Explore → Remove empty rows / cols...',
    requiresColumn: false,
    description: 'Strips completely blank rows and/or completely empty columns.',
    paramsSummary: 'rows: boolean, cols: boolean',
    equivalent: 'janitor::remove_empty()',
  },
  {
    op: 'transpose',
    category: 'Explore & Pro',
    menuPath: 'Explore → Transpose table...',
    requiresColumn: false,
    description: 'Swaps rows and columns so headers become the first column.',
    paramsSummary: 'none',
    equivalent: 'df.T / t()',
  },
  {
    op: 'coalesce_columns',
    category: 'Explore & Pro',
    menuPath: 'Explore → Coalesce fallback columns...',
    requiresColumn: false,
    description: 'Creates a column filled with the first non-empty value across ordered fallback columns.',
    paramsSummary: 'columns[], newName',
    equivalent: 'bfill(axis=1) / dplyr::coalesce()',
  },
  {
    op: 'complete_grid',
    category: 'Explore & Pro',
    menuPath: 'Explore → Complete missing combinations...',
    requiresColumn: false,
    description: 'Expands the Cartesian product of key columns so missing combinations appear explicitly.',
    paramsSummary: 'keyCols[], fillValue',
    equivalent: 'tidyr::complete()',
  },
  {
    op: 'gap_fill',
    category: 'Explore & Pro',
    menuPath: 'Explore → Fill down / up / interpolate...',
    requiresColumn: true,
    description: 'Propagates values downward (forward fill), upward (back fill), or linearly interpolates gaps.',
    paramsSummary: 'method: down | up | interpolate',
    equivalent: 'Polars fill_null / interpolate()',
  },
  {
    op: 'recode_values',
    category: 'Explore & Pro',
    menuPath: 'Explore → Value facet & bulk recode...',
    requiresColumn: true,
    description: 'Shows frequency counts of every distinct value and maps multiple labels in bulk.',
    paramsSummary: 'mapping: Record<string, string>',
    equivalent: 'OpenRefine text facet recode',
  },
];

export const FORMULA_FUNCTIONS: FormulaFuncDoc[] = [
  {
    signature: 'abs(x)',
    category: 'Math',
    description: 'Returns the absolute value of a number.',
    example: 'abs([Profit] - [Cost])',
  },
  {
    signature: 'round(x, decimals?)',
    category: 'Math',
    description: 'Rounds x to 0–8 decimal places.',
    example: 'round([Price] * 1.08, 2)',
  },
  {
    signature: 'floor(x)',
    category: 'Math',
    description: 'Rounds x down to the nearest integer.',
    example: 'floor([Age] / 10) * 10',
  },
  {
    signature: 'ceil(x)',
    category: 'Math',
    description: 'Rounds x up to the nearest integer.',
    example: 'ceil([Minutes] / 60)',
  },
  {
    signature: 'min(a, b, ...)',
    category: 'Math',
    description: 'Returns the smallest numeric value among arguments.',
    example: 'min([Bid_A], [Bid_B], [Bid_C])',
  },
  {
    signature: 'max(a, b, ...)',
    category: 'Math',
    description: 'Returns the largest numeric value among arguments.',
    example: 'max(0, [Discount])',
  },
  {
    signature: 'len(text)',
    category: 'Text',
    description: 'Returns the character length of a cell value.',
    example: 'len([Postal_Code])',
  },
  {
    signature: 'upper(text)',
    category: 'Text',
    description: 'Converts text to UPPERCASE.',
    example: 'upper([Country_Code])',
  },
  {
    signature: 'lower(text)',
    category: 'Text',
    description: 'Converts text to lowercase.',
    example: 'lower(trim([Email]))',
  },
  {
    signature: 'trim(text)',
    category: 'Text',
    description: 'Strips leading and trailing whitespace.',
    example: 'trim([City])',
  },
  {
    signature: 'concat(a, b, ...)',
    category: 'Text',
    description: 'Joins multiple strings or columns together.',
    example: 'concat([First_Name], " ", [Last_Name])',
  },
  {
    signature: 'coalesce(a, b, ...)',
    category: 'Utility',
    description: 'Returns the first non-empty, non-missing token value.',
    example: 'coalesce([Mobile], [Home_Phone], "N/A")',
  },
  {
    signature: 'days_between(start, end)',
    category: 'Date',
    description: 'Calculates whole days from start date to end date.',
    example: 'days_between([Order_Date], [Ship_Date])',
  },
];

export const FILTER_OPERATORS = [
  { id: 'equals', label: 'Equals', note: 'Case-insensitive exact match' },
  { id: 'not_equals', label: 'Does not equal', note: 'Excludes exact matches' },
  { id: 'contains', label: 'Contains', note: 'Substring match' },
  { id: 'not_contains', label: 'Does not contain', note: 'Excludes substrings' },
  { id: 'starts_with', label: 'Starts with', note: 'Prefix match' },
  { id: 'ends_with', label: 'Ends with', note: 'Suffix match' },
  { id: 'gt', label: '> (Greater than)', note: 'Numeric or date comparison' },
  { id: 'gte', label: '≥ (Greater or equal)', note: 'Numeric or date comparison' },
  { id: 'lt', label: '< (Less than)', note: 'Numeric or date comparison' },
  { id: 'lte', label: '≤ (Less or equal)', note: 'Numeric or date comparison' },
  { id: 'is_empty', label: 'Is empty / missing', note: 'Blank or placeholder token' },
  { id: 'is_not_empty', label: 'Is not empty', note: 'Non-missing values only' },
];

export const DATA_CONNECTORS: ConnectorDoc[] = [
  {
    id: 'drive',
    name: 'Google Drive & Google Sheets',
    auth: 'Read-only Google OAuth (token stays in memory only)',
    formats: 'Google Sheets (multi-tab picker), Excel (.xlsx/.xls), CSV, TSV, JSON',
    description:
      'Sign in with Google to search and load tabular files straight from your Drive or pick any tab from a Google Sheet without downloading manually.',
    tips: [
      'Filter Drive by Sheets, CSV, Excel, or JSON using the dropdown.',
      'Paste a public Google Sheet URL directly to load without signing in.',
    ],
  },
  {
    id: 'local',
    name: 'Local File Upload',
    auth: 'None — parsed 100% in your browser',
    formats: '.csv, .tsv, .txt, .json, .jsonl, .ndjson, .xlsx, .xls',
    description:
      'Drag and drop files directly onto the import card. Multi-sheet Excel workbooks show a worksheet picker before staging.',
    tips: [
      'JSON and JSONL arrays with nested objects are automatically flattened with dot notation.',
      'Header rows and delimiters are previewed before loading into the workbench.',
    ],
  },
  {
    id: 'paste',
    name: 'Paste Excel / Table / JSON',
    auth: 'None — parsed locally',
    formats: 'Excel/Sheets TSV, CSV, semicolon, pipe, Markdown pipe tables, JSON/JSONL',
    description:
      'Copy cells straight from Excel, Google Sheets, GitHub READMEs, or API payloads and parse them live.',
    tips: ['Ideal for quick ad-hoc profiling without saving temporary files.'],
  },
  {
    id: 'github',
    name: 'GitHub Repos & Raw Files',
    auth: 'None for public repos',
    formats: 'CSV, TSV, JSON, JSONL',
    description:
      'Paste any github.com/.../blob/... URL (automatically rewritten to raw.githubusercontent.com) or browse files inside public repositories.',
    tips: ['Try mwaskom/seaborn-data to explore classic benchmark tables.'],
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Datasets',
    auth: 'None for public datasets',
    formats: 'Tabular JSON rows via Datasets Server',
    description:
      'Inspect available configs/splits for any public Hugging Face dataset and pull a configurable sample of rows.',
    tips: ['Default example: scikit-learn/iris. Great for quick ML data validation.'],
  },
  {
    id: 'api',
    name: 'REST API, Dropbox & Open Data',
    auth: 'Optional in-memory Bearer token or API-key header',
    formats: 'JSON (with optional dot-path extraction), JSONL, CSV, TSV',
    description:
      'Load remote datasets via /api/connectors/fetch. Dropbox shared links automatically convert to direct raw downloads.',
    tips: [
      'Use JSON Path (e.g. data.items or features) when arrays are nested inside an envelope.',
      'Auth headers are dropped on cross-origin redirects and never persisted.',
    ],
  },
];

export const KEYBOARD_SHORTCUTS = [
  { keys: 'Ctrl / Cmd + Z', action: 'Undo last cleaning step', scope: 'Workbench' },
  { keys: 'Ctrl / Cmd + Shift + Z', action: 'Redo step (also Ctrl / Cmd + Y)', scope: 'Workbench' },
  { keys: 'Ctrl / Cmd + F', action: 'Focus row search box', scope: 'Workbench' },
  { keys: 'Ctrl / Cmd + H', action: 'Open Find & Replace dialog', scope: 'Workbench' },
  { keys: '?', action: 'Toggle keyboard shortcuts modal', scope: 'Workbench' },
  { keys: 'Esc', action: 'Close open dropdown menu or modal', scope: 'Global' },
];

export const SAMPLE_RECIPE_JSON = `{
  "version": 1,
  "exportedAt": "2026-12-30T12:00:00.000Z",
  "steps": [
    { "op": "clean_names", "params": { "style": "snake" } },
    { "op": "trim_whitespace", "params": { "scope": "all" } },
    { "op": "normalize_missing", "params": { "scope": "all" } },
    { "op": "remove_duplicates", "params": { "scope": "all" } }
  ]
}`;
