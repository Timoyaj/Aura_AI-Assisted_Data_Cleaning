import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  Copy,
  Check,
  BookOpen,
  Server,
  FileJson,
  Calculator,
  Plug,
  Keyboard,
  ShieldCheck,
  ArrowRight,
  Columns3,
} from 'lucide-react';
import {
  DATA_CONNECTORS,
  FILTER_OPERATORS,
  FORMULA_FUNCTIONS,
  HTTP_ENDPOINTS,
  KEYBOARD_SHORTCUTS,
  RECIPE_OPS,
  SAMPLE_RECIPE_JSON,
  type DocsSectionId,
  type RecipeCategory,
} from '../utils/apiDocsData';

interface DocsModalProps {
  initialSection?: DocsSectionId;
  onClose: () => void;
}

const NAV_ITEMS: {
  id: DocsSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview & Guide', icon: BookOpen },
  { id: 'http-api', label: 'HTTP API', icon: Server },
  { id: 'recipes', label: 'Recipe Operations', icon: FileJson },
  { id: 'formulas', label: 'Formulas & Filters', icon: Calculator },
  { id: 'connectors', label: 'Data Connectors', icon: Plug },
  { id: 'shortcuts', label: 'Shortcuts & Privacy', icon: Keyboard },
];

const RECIPE_CATEGORIES: ('All' | RecipeCategory)[] = [
  'All',
  'Text',
  'Missing',
  'Numbers',
  'Dates',
  'Rows & Columns',
  'Transform',
  'Wrangle',
  'Explore & Pro',
];

const CodeBlock: React.FC<{ code: string; label?: string }> = ({ code, label }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800">
        <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
          {label || 'Example'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 text-[11px] leading-relaxed font-mono overflow-x-auto text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const DocsModal: React.FC<DocsModalProps> = ({ initialSection = 'overview', onClose }) => {
  const [section, setSection] = useState<DocsSectionId>(initialSection);
  const [query, setQuery] = useState('');
  const [recipeCategory, setRecipeCategory] = useState<'All' | RecipeCategory>('All');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const q = query.trim().toLowerCase();

  const filteredEndpoints = useMemo(() => {
    if (!q) return HTTP_ENDPOINTS;
    return HTTP_ENDPOINTS.filter(
      (ep) =>
        ep.path.toLowerCase().includes(q) ||
        ep.title.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.params.some((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
    );
  }, [q]);

  const filteredOps = useMemo(() => {
    return RECIPE_OPS.filter((op) => {
      if (recipeCategory !== 'All' && op.category !== recipeCategory) return false;
      if (!q) return true;
      return (
        op.op.toLowerCase().includes(q) ||
        op.menuPath.toLowerCase().includes(q) ||
        op.description.toLowerCase().includes(q) ||
        op.equivalent.toLowerCase().includes(q) ||
        op.category.toLowerCase().includes(q)
      );
    });
  }, [q, recipeCategory]);

  const filteredFormulas = useMemo(() => {
    if (!q) return FORMULA_FUNCTIONS;
    return FORMULA_FUNCTIONS.filter(
      (f) =>
        f.signature.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.example.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredOperators = useMemo(() => {
    if (!q) return FILTER_OPERATORS;
    return FILTER_OPERATORS.filter(
      (o) =>
        o.id.toLowerCase().includes(q) ||
        o.label.toLowerCase().includes(q) ||
        o.note.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredConnectors = useMemo(() => {
    if (!q) return DATA_CONNECTORS;
    return DATA_CONNECTORS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.formats.toLowerCase().includes(q)
    );
  }, [q]);

  const searchMatchesCount = useMemo(() => {
    if (!q) return null;
    return {
      'http-api': filteredEndpoints.length,
      recipes: filteredOps.length,
      formulas: filteredFormulas.length + filteredOperators.length,
      connectors: filteredConnectors.length,
    };
  }, [q, filteredEndpoints.length, filteredOps.length, filteredFormulas.length, filteredOperators.length, filteredConnectors.length]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docs-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-5xl h-[88vh] max-h-[820px] rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="docs-modal-title" className="text-sm font-bold text-slate-900 truncate">
                Aura Documentation & App API Reference
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Guides, HTTP endpoints, 49 recipe operations, formula syntax, and connectors
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search API, ops, formulas..."
                className="pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-56 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear documentation search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close documentation"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Search */}
        <div className="sm:hidden px-4 py-2 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search API, ops, formulas..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col md:flex-row flex-grow min-h-0 overflow-hidden">
          {/* Sidebar Navigation */}
          <nav
            aria-label="Documentation sections"
            className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/80 p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              const badge =
                searchMatchesCount && item.id in searchMatchesCount
                  ? searchMatchesCount[item.id as keyof typeof searchMatchesCount]
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                    <span>{item.label}</span>
                  </span>
                  {badge !== null && (
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${
                        isActive ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Content Area */}
          <div className="flex-grow overflow-y-auto p-5 sm:p-6 space-y-6 bg-white">
            {/* OVERVIEW */}
            {section === 'overview' && (
              <div className="space-y-6 max-w-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">How Aura Works</h3>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    Aura is a deterministic, auditable data-cleaning and wrangling workbench inspired by
                    pandas, tidyverse, Polars, pyjanitor, and OpenRefine. Every transformation updates a
                    live diff snapshot, supports full Undo/Redo, and exports cleanly as Python, R, or a
                    replayable JSON recipe.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      step: '1. Import & Preview',
                      desc: 'Load CSV, TSV, JSON, JSONL, multi-sheet Excel, Google Drive/Sheets, GitHub, Hugging Face, or REST APIs. Confirm headers and delimiters before entering the workbench.',
                    },
                    {
                      step: '2. Profile & Audit',
                      desc: 'Inspect completeness, distributions, outliers, duplicates, and data quality alerts inside the right-hand Profiler or via Explore → Data quality alerts.',
                    },
                    {
                      step: '3. Clean & Transform',
                      desc: 'Use the toolbar menus for Text, Missing, Numbers, Dates, Rows, Columns, Transform, Wrangle, and Explore—or toggle AI Assist to review explainable suggestions.',
                    },
                    {
                      step: '4. Diff, Replay & Export',
                      desc: 'Compare Current vs Diff vs Original at any time, step back in history, or export cleaned data alongside reproducible pandas (.py), tidyverse (.R), or recipe (.json) files.',
                    },
                  ].map((card) => (
                    <div
                      key={card.step}
                      className="p-4 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <div className="text-xs font-semibold text-slate-900">{card.step}</div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{card.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/60 flex items-start gap-3">
                  <Columns3 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950">
                    <span className="font-semibold">Tip: Column-scoped operations.</span> Click any column
                    header or pick a column from the Profiler dropdown to enable single-column actions
                    (like case conversion, IQR outlier handling, rounding, window functions, and gap filling).
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2.5">
                    Jump to a Reference Section
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        id: 'http-api' as DocsSectionId,
                        title: 'Server HTTP API (4 endpoints)',
                        sub: 'AI scan, model discovery, provider test, connector proxy',
                      },
                      {
                        id: 'recipes' as DocsSectionId,
                        title: 'Recipe Schema (49 operations)',
                        sub: 'JSON format & pandas/tidyverse equivalents',
                      },
                      {
                        id: 'formulas' as DocsSectionId,
                        title: 'Formulas & Filter Operators',
                        sub: '13 expression functions & 12 comparison operators',
                      },
                      {
                        id: 'connectors' as DocsSectionId,
                        title: 'Data Connectors & Formats',
                        sub: 'Google Drive/Sheets, Excel, GitHub, Hugging Face, REST',
                      },
                    ].map((link) => (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => setSection(link.id)}
                        className="text-left p-3 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900">{link.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{link.sub}</div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* HTTP API */}
            {section === 'http-api' && (
              <div className="space-y-6 max-w-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Server HTTP API</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    All server routes accept and return <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800">application/json</code> on the same origin as the app (default port <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800">3000</code>).
                  </p>
                </div>

                {filteredEndpoints.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    No API endpoints match &ldquo;{query}&rdquo;.
                  </p>
                ) : (
                  filteredEndpoints.map((ep) => (
                    <div
                      key={ep.id}
                      className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                    >
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-600 text-white tracking-wider">
                            {ep.method}
                          </span>
                          <code className="text-xs font-mono font-semibold text-slate-900">
                            {ep.path}
                          </code>
                        </div>
                        <span className="text-xs font-medium text-slate-600">{ep.title}</span>
                      </div>

                      <div className="p-4 space-y-4">
                        <p className="text-xs text-slate-700 leading-relaxed">{ep.summary}</p>

                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                            Request Parameters
                          </div>
                          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
                            {ep.params.map((p) => (
                              <div
                                key={p.name}
                                className="px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3"
                              >
                                <div className="flex items-center gap-1.5 shrink-0 sm:w-52">
                                  <code className="font-mono font-semibold text-slate-900">
                                    {p.name}
                                  </code>
                                  {p.required && (
                                    <span className="text-[10px] font-semibold text-red-600">
                                      required
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <code className="text-[11px] font-mono text-slate-500">
                                    {p.type}
                                  </code>
                                  <p className="text-slate-600 mt-0.5">{p.description}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          <CodeBlock label="Request JSON" code={ep.requestExample} />
                          <CodeBlock label="Response JSON" code={ep.responseExample} />
                        </div>

                        <CodeBlock label="cURL" code={ep.curlExample} />

                        {ep.notes.length > 0 && (
                          <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
                            {ep.notes.map((n, i) => (
                              <li key={i}>{n}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* RECIPE OPS */}
            {section === 'recipes' && (
              <div className="space-y-5 max-w-4xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Replayable Recipe Operations</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Export your transformation history via <span className="font-medium text-slate-900">Export → Export replayable recipe (.json)</span> and re-run it on future datasets with matching column names.
                  </p>
                </div>

                <CodeBlock label="Sample Recipe JSON" code={SAMPLE_RECIPE_JSON} />

                <div className="flex flex-wrap items-center gap-1.5">
                  {RECIPE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRecipeCategory(cat)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                        recipeCategory === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase tracking-wider">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Operation (op)</th>
                          <th className="px-3 py-2 font-semibold">Menu Path</th>
                          <th className="px-3 py-2 font-semibold">Description & Params</th>
                          <th className="px-3 py-2 font-semibold">Equivalent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredOps.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-3 py-8 text-center text-slate-500">
                              No recipe operations match your filter.
                            </td>
                          </tr>
                        ) : (
                          filteredOps.map((op) => (
                            <tr key={op.op} className="hover:bg-slate-50/70 align-top">
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <code className="font-mono font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                  {op.op}
                                </code>
                                <div className="text-[10px] text-slate-400 mt-1">
                                  {op.category}
                                  {op.requiresColumn ? ' · needs col' : ''}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-slate-700 font-medium whitespace-nowrap">
                                {op.menuPath}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600 min-w-[220px]">
                                <div>{op.description}</div>
                                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                  params: {op.paramsSummary}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                {op.equivalent}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* FORMULAS & FILTERS */}
            {section === 'formulas' && (
              <div className="space-y-6 max-w-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Formula & Filter Reference</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Use square brackets to reference columns in <span className="font-medium text-slate-900">Transform → Calculated column (Formula)</span>. Supports arithmetic <code className="font-mono bg-slate-100 px-1 rounded">+ - * / %</code>, parentheses, string literals, and the built-in functions below.
                  </p>
                </div>

                <CodeBlock
                  label="Formula Syntax Examples"
                  code={`round(([Revenue] - [Cost]) / [Revenue] * 100, 1)
concat(upper(trim([Country])), " - ", [Region])
days_between([Order_Date], [Delivery_Date])
coalesce([Preferred_Email], [Work_Email], "missing")`}
                />

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                    Built-in Functions ({filteredFormulas.length})
                  </h4>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {filteredFormulas.map((fn) => (
                      <div
                        key={fn.signature}
                        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <code className="font-mono font-semibold text-slate-900">
                              {fn.signature}
                            </code>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                              {fn.category}
                            </span>
                          </div>
                          <p className="text-slate-600 mt-0.5">{fn.description}</p>
                        </div>
                        <code className="font-mono text-[11px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded border border-emerald-100 whitespace-nowrap shrink-0">
                          {fn.example}
                        </code>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                    Filter & Conditional Operators ({filteredOperators.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredOperators.map((op) => (
                      <div
                        key={op.id}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{op.label}</span>
                          <code className="font-mono text-[10px] text-slate-500">{op.id}</code>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">{op.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* DATA CONNECTORS */}
            {section === 'connectors' && (
              <div className="space-y-5 max-w-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Data Connectors & Formats</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Import directly from your computer, clipboard, cloud spreadsheets, repositories, or APIs before confirming column headers in the preview step.
                  </p>
                </div>

                <div className="space-y-3">
                  {filteredConnectors.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl border border-slate-200 bg-white space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">{c.name}</h4>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {c.auth}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{c.description}</p>
                      <div className="text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">Formats:</span> {c.formats}
                      </div>
                      <ul className="list-disc pl-4 text-[11px] text-slate-600 space-y-0.5 pt-0.5">
                        {c.tips.map((t, idx) => (
                          <li key={idx}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SHORTCUTS & PRIVACY */}
            {section === 'shortcuts' && (
              <div className="space-y-6 max-w-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Keyboard Shortcuts</h3>
                  <div className="mt-3 border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {KEYBOARD_SHORTCUTS.map((s) => (
                      <div
                        key={s.keys}
                        className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <span className="font-medium text-slate-800">{s.action}</span>
                          <span className="ml-2 text-[10px] text-slate-400">{s.scope}</span>
                        </div>
                        <kbd className="font-mono text-[11px] text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 whitespace-nowrap">
                          {s.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Privacy & Data Handling</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1.5 leading-relaxed">
                    <li>
                      <span className="font-medium text-slate-800">Local cleaning:</span> Uploading files,
                      profiling, transformations, diffs, and exports all run directly inside your browser.
                    </li>
                    <li>
                      <span className="font-medium text-slate-800">AI Assist is opt-in:</span> In Manual
                      Only mode, zero dataset rows are sent to any AI provider. When enabled, only a small
                      sample (up to 20 rows) is sent, and you can exclude sensitive columns.
                    </li>
                    <li>
                      <span className="font-medium text-slate-800">BYOK keys & tokens:</span> Google Drive
                      and Sheets use read-only permissions with in-memory tokens. Optional REST API headers
                      are never stored and are removed automatically on cross-origin redirects.
                    </li>
                    <li>
                      <span className="font-medium text-slate-800">Safe remote fetching:</span> Server-side
                      URL imports validate every redirect, block internal/private addresses, enforce a
                      20-second timeout, and cap downloads at 8–10 MB.
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DocsModal;
