import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const ALLOW_LOCAL_LLM_URLS = process.env.ALLOW_LOCAL_LLM_URLS === 'true';

const ALLOWED_SUGGESTION_TYPES = new Set([
  'STANDARDIZE_TEXT',
  'FLAG_OUTLIER',
  'FIX_FORMAT',
  'IMPUTE_MISSING',
  'REMOVE_DUPLICATE',
]);

const suggestionArraySchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      suggestion_type: {
        type: 'string',
        description:
          "Type of cleaning suggestion. E.g., 'STANDARDIZE_TEXT', 'FLAG_OUTLIER', 'FIX_FORMAT', 'IMPUTE_MISSING', 'REMOVE_DUPLICATE'.",
        enum: [
          'STANDARDIZE_TEXT',
          'FLAG_OUTLIER',
          'FIX_FORMAT',
          'IMPUTE_MISSING',
          'REMOVE_DUPLICATE',
        ],
      },
      column_name: {
        type: 'string',
        description: 'The name of the column where the issue is found.',
      },
      row_index: {
        type: 'integer',
        description:
          "The zero-based index of the specific row if the issue is in a single cell. Omit this field if the suggestion applies to multiple rows (e.g. standardizing all 'N/A' to null).",
      },
      description: {
        type: 'string',
        description: 'A user-friendly, one-sentence description of the suggested change.',
      },
      rationale: {
        type: 'string',
        description: 'A clear, concise explanation of why this suggestion is being made (Explainable AI).',
      },
      original_value: {
        type: 'string',
        description: 'The original value that needs changing. Required for STANDARDIZE_TEXT.',
      },
      suggested_value: {
        type: 'string',
        description: 'The proposed new value. Can be an empty string for deletions.',
      },
    },
    required: ['suggestion_type', 'column_name', 'description', 'rationale'],
  },
};

function sanitizeSuggestion(raw: Record<string, unknown>) {
  const cleaned: Record<string, unknown> = {
    suggestion_type: raw.suggestion_type,
    column_name: raw.column_name,
    description: raw.description,
    rationale: raw.rationale,
  };
  if (typeof raw.row_index === 'number' && Number.isInteger(raw.row_index) && raw.row_index >= 0) {
    cleaned.row_index = raw.row_index;
  }
  if (typeof raw.original_value === 'string') {
    cleaned.original_value = raw.original_value;
  }
  if (typeof raw.suggested_value === 'string') {
    cleaned.suggested_value = raw.suggested_value;
  }
  return cleaned;
}

const FOCUS_DESCRIPTIONS: Record<string, string> = {
  standardize:
    'Inconsistent text responses that should be standardized (e.g., "USA", "U.S.A.", "United States" should all be "USA").',
  typos: 'Clear data entry errors, misspellings, or typos.',
  formats:
    'Structural errors or formatting issues (e.g., inconsistent date formats, currency symbols, stray punctuation).',
  outliers: 'Statistical outliers in numerical columns that might be data entry errors.',
  missing: 'Placeholder missing value tokens (e.g., "N/A", "null", "-") or imputable gaps.',
};

interface ProviderPayload {
  apiStyle: 'gemini-builtin' | 'openai-compatible' | 'anthropic';
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

function redactSecret(text: string, secret?: string): string {
  if (!secret || secret.length < 6) return text;
  return text.split(secret).join('[redacted]');
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local')
  ) {
    return true;
  }

  // IPv6 unique local addresses
  if (h.startsWith('fc') || h.startsWith('fd')) {
    return true;
  }

  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 127) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function isMetadataOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (
    h === 'metadata.google.internal' ||
    h === 'metadata.goog' ||
    h === '0.0.0.0' ||
    h === '::' ||
    h.startsWith('fe80:')
  ) {
    return true;
  }
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  // Block link-local (including cloud metadata 169.254.169.254) and 0.0.0.0/8
  if (a === 169 && b === 254) return true;
  if (a === 0) return true;
  return false;
}

function validateExternalBaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Provider Base URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid provider Base URL. Enter a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Provider Base URL must use http:// or https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Provider Base URL must not include embedded credentials.');
  }
  if (isMetadataOrBlockedHost(parsed.hostname)) {
    throw new Error('That destination host is not permitted.');
  }
  if (!ALLOW_LOCAL_LLM_URLS && isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(
      'Local or private network URLs are blocked by default. To allow local gateways like LiteLLM or Ollama on self-hosted setups, set ALLOW_LOCAL_LLM_URLS=true.'
    );
  }
  return parsed;
}

function buildEndpointUrl(parsedBase: URL, suffix: string): string {
  const base = parsedBase.toString().replace(/\/+$/, '');
  if (base.endsWith(suffix)) return base;
  return `${base}${suffix}`;
}

function parseProviderPayload(raw: unknown): ProviderPayload {
  if (!raw || typeof raw !== 'object') {
    return { apiStyle: 'gemini-builtin' };
  }
  const obj = raw as Record<string, unknown>;
  const apiStyle = obj.apiStyle;
  if (apiStyle === 'gemini-builtin' || apiStyle === undefined) {
    return { apiStyle: 'gemini-builtin' };
  }
  if (apiStyle !== 'openai-compatible' && apiStyle !== 'anthropic') {
    throw new Error('Unsupported provider protocol.');
  }
  const baseUrl = typeof obj.baseUrl === 'string' ? obj.baseUrl.trim() : '';
  const model = typeof obj.model === 'string' ? obj.model.trim() : '';
  const apiKey = typeof obj.apiKey === 'string' ? obj.apiKey.trim() : '';

  if (!model || model.length > 160) {
    throw new Error('A valid model name is required.');
  }
  if (apiKey.length > 1024) {
    throw new Error('API key exceeds maximum allowed length.');
  }

  return { apiStyle, baseUrl, model, apiKey };
}

function extractTextFromOpenAiContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : ''
      )
      .join('\n');
  }
  return '';
}

function formatProviderError(error: unknown, apiKey?: string, model?: string, timeoutMs?: number): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError' || /timed? out|aborted due to timeout/i.test(error.message)) {
      const secs = timeoutMs ? Math.round(timeoutMs / 1000) : 90;
      return `The request to ${model || 'the selected model'} timed out after ${secs}s. Free-tier or reasoning models can be slow or queued—try a faster model (such as Groq llama-3.3-70b-versatile or gemini-2.5-flash), scan a single column, or retry.`;
    }
    return redactSecret(error.message, apiKey);
  }
  return 'Request failed.';
}

function extractSuggestionsArray(rawText: string): unknown[] {
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): unknown[] | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { suggestions?: unknown }).suggestions)) {
        return (parsed as { suggestions: unknown[] }).suggestions;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  // Fallback: locate the outermost JSON array or object block
  const arrStart = cleaned.indexOf('[');
  const arrEnd = cleaned.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) {
    const sub = tryParse(cleaned.slice(arrStart, arrEnd + 1));
    if (sub) return sub;
  }

  const objStart = cleaned.indexOf('{');
  const objEnd = cleaned.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) {
    const sub = tryParse(cleaned.slice(objStart, objEnd + 1));
    if (sub) return sub;
  }

  throw new Error('The AI provider returned a response that could not be parsed as JSON suggestions.');
}

async function callOpenAiCompatible(
  provider: ProviderPayload,
  prompt: string,
  maxTokens: number,
  timeoutMs = 90000
): Promise<string> {
  const parsedUrl = validateExternalBaseUrl(provider.baseUrl ?? '');
  const endpoint = buildEndpointUrl(parsedUrl, '/chat/completions');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (provider.apiKey) {
    headers.Authorization = `Bearer ${provider.apiKey}`;
  }
  if (parsedUrl.hostname.toLowerCase().endsWith('openrouter.ai')) {
    headers['X-Title'] = 'Aura Data Cleaning';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.1,
      max_tokens: maxTokens,
      messages: [
        {
          role: 'system',
          content:
            'You are an expert data cleaning analyst. Respond strictly with valid JSON when asked for structured suggestions.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
    }),
  });

  const rawBody = await response.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errObj = parsed?.error as { message?: unknown } | string | undefined;
    const rawMsg =
      typeof errObj === 'string'
        ? errObj
        : errObj && typeof errObj.message === 'string'
          ? errObj.message
          : rawBody.slice(0, 240) || `Provider returned HTTP ${response.status}`;
    throw new Error(redactSecret(rawMsg, provider.apiKey));
  }

  const choices = parsed?.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new Error('Provider returned an empty response.');
  }
  const message = (choices[0] as { message?: { content?: unknown } })?.message;
  const text = extractTextFromOpenAiContent(message?.content);
  if (!text.trim()) {
    throw new Error('Provider returned no text content.');
  }
  return text;
}

async function callAnthropic(
  provider: ProviderPayload,
  prompt: string,
  maxTokens: number,
  timeoutMs = 90000
): Promise<string> {
  const parsedUrl = validateExternalBaseUrl(provider.baseUrl ?? '');
  const endpoint = buildEndpointUrl(parsedUrl, '/messages');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
  };
  if (provider.apiKey) {
    headers['x-api-key'] = provider.apiKey;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: provider.model,
      max_tokens: maxTokens,
      temperature: 0.1,
      system:
        'You are an expert data cleaning analyst. Respond strictly with valid JSON when asked for structured suggestions.',
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    }),
  });

  const rawBody = await response.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errObj = parsed?.error as { message?: unknown } | string | undefined;
    const rawMsg =
      typeof errObj === 'string'
        ? errObj
        : errObj && typeof errObj.message === 'string'
          ? errObj.message
          : rawBody.slice(0, 240) || `Anthropic returned HTTP ${response.status}`;
    throw new Error(redactSecret(rawMsg, provider.apiKey));
  }

  const content = parsed?.content;
  const text = extractTextFromOpenAiContent(content);
  if (!text.trim()) {
    throw new Error('Anthropic returned no text content.');
  }
  return text;
}

function filterValidSuggestions(
  parsed: unknown[],
  safeHeader: string[],
  targetCol: string | null
) {
  const safeSet = new Set(safeHeader);
  return parsed
    .filter((item): item is Record<string, unknown> => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.suggestion_type === 'string' &&
        ALLOWED_SUGGESTION_TYPES.has(obj.suggestion_type) &&
        typeof obj.column_name === 'string' &&
        safeSet.has(obj.column_name) &&
        typeof obj.description === 'string' &&
        typeof obj.rationale === 'string' &&
        (!targetCol || obj.column_name === targetCol)
      );
    })
    .map(sanitizeSuggestion);
}

const FREE_TIER_HOSTS = [
  'api.groq.com',
  'generativelanguage.googleapis.com',
  'api.cerebras.ai',
  'api.mistral.ai',
  'models.inference.ai.azure.com',
  'api.sambanova.ai',
  'integrate.api.nvidia.com',
  'api.cohere.ai',
  'router.huggingface.co',
  'api.cloudflare.com',
  'api.freellmapi.com',
];

function isKnownFreeTierHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return FREE_TIER_HOSTS.some((known) => h === known || h.endsWith(`.${known}`));
}

function formatPricePerMillion(rawPerToken: unknown): string | null {
  const n = Number(rawPerToken);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0) return 'Free';
  const perM = n * 1_000_000;
  if (perM < 0.01) return '<$0.01/1M';
  return `$${perM < 1 ? perM.toFixed(2) : perM.toFixed(perM < 10 ? 2 : 1)}/1M`;
}

function normalizeDiscoveredModels(
  rawList: unknown[],
  hostname: string,
  apiStyle: ProviderPayload['apiStyle']
) {
  const hostHasFreeTier = isKnownFreeTierHost(hostname);
  const seen = new Set<string>();
  const models: Array<{
    id: string;
    label: string;
    isFree: boolean;
    contextLength?: number;
    pricingNote?: string;
  }> = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawId =
      typeof obj.id === 'string'
        ? obj.id.trim()
        : typeof obj.name === 'string'
          ? obj.name.trim()
          : '';
    if (!rawId || seen.has(rawId)) continue;
    // Strip Gemini "models/" prefix when returned by Google's OpenAI-compatible endpoint
    const id =
      hostname.toLowerCase().includes('generativelanguage.googleapis.com')
        ? rawId.replace(/^models\//, '')
        : rawId;
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const displayName =
      typeof obj.display_name === 'string' && obj.display_name.trim()
        ? obj.display_name.trim()
        : typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : id;

    const contextRaw =
      typeof obj.context_length === 'number'
        ? obj.context_length
        : typeof obj.context_window === 'number'
          ? obj.context_window
          : typeof obj.max_context_length === 'number'
            ? obj.max_context_length
            : undefined;

    let isFree = false;
    let pricingNote: string | undefined;

    const pricing = obj.pricing as Record<string, unknown> | undefined;
    if (pricing && typeof pricing === 'object' && pricing.prompt !== undefined) {
      const promptCost = Number(pricing.prompt);
      const completionCost =
        pricing.completion !== undefined ? Number(pricing.completion) : promptCost;
      if (
        Number.isFinite(promptCost) &&
        Number.isFinite(completionCost) &&
        promptCost === 0 &&
        completionCost === 0
      ) {
        isFree = true;
        pricingNote = 'Free';
      } else {
        const formatted = formatPricePerMillion(pricing.prompt);
        if (formatted) pricingNote = formatted;
      }
    }

    if (!isFree && (id.toLowerCase().endsWith(':free') || displayName.toLowerCase().includes('(free)'))) {
      isFree = true;
      pricingNote = 'Free';
    }

    if (!isFree && !pricing && hostHasFreeTier) {
      isFree = true;
      pricingNote = 'Free tier';
    }

    if (!pricingNote && apiStyle === 'anthropic') {
      pricingNote = 'Paid API';
    }

    models.push({
      id,
      label: displayName,
      isFree,
      contextLength:
        contextRaw && Number.isFinite(contextRaw) && contextRaw > 0 ? contextRaw : undefined,
      pricingNote,
    });
  }

  models.sort((a, b) => {
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return models.slice(0, 500);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Safe outbound connector proxy for public open data, GitHub, Dropbox, Hugging Face, and REST APIs.
  // Validates every redirect hop against private/loopback/metadata IP blocks and strips auth headers cross-origin.
  app.post('/api/connectors/fetch', async (req, res) => {
    const body = req.body as {
      url?: unknown;
      headers?: unknown;
      maxBytes?: unknown;
    } | undefined;

    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ ok: false, error: 'A valid http:// or https:// URL is required.' });
      return;
    }

    const customHeaders: Record<string, string> = {
      Accept: 'text/csv, application/json, text/plain, */*',
      'User-Agent': 'Aura-Data-Workbench/1.0',
    };
    const secretValues: string[] = [];
    const allowedCustomHeaderNames = new Set([
      'authorization',
      'x-api-key',
      'api-key',
      'x-app-token',
      'accept',
    ]);

    if (body?.headers && typeof body.headers === 'object' && !Array.isArray(body.headers)) {
      for (const [k, v] of Object.entries(body.headers as Record<string, unknown>)) {
        if (typeof v !== 'string' || !v.trim() || v.length > 2048) continue;
        const lower = k.trim().toLowerCase();
        if (!allowedCustomHeaderNames.has(lower)) continue;
        customHeaders[k.trim()] = v.trim();
        if (lower === 'authorization' || lower.includes('key') || lower.includes('token')) {
          secretValues.push(v.trim());
        }
      }
    }

    const redactAll = (text: string) =>
      secretValues.reduce((acc, s) => redactSecret(acc, s), text);

    const maxBytes = Math.min(10 * 1024 * 1024, Math.max(1024, Number(body?.maxBytes) || 8 * 1024 * 1024));

    try {
      let currentUrl = validateExternalBaseUrl(rawUrl);
      const initialOrigin = currentUrl.origin;
      let response: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const isCrossOrigin = currentUrl.origin !== initialOrigin;
        const headersForHop: Record<string, string> = {};
        for (const [k, v] of Object.entries(customHeaders)) {
          const lower = k.toLowerCase();
          if (
            isCrossOrigin &&
            (lower === 'authorization' ||
              lower === 'x-api-key' ||
              lower === 'api-key' ||
              lower === 'x-app-token')
          ) {
            continue;
          }
          headersForHop[k] = v;
        }

        const r = await fetch(currentUrl.toString(), {
          method: 'GET',
          headers: headersForHop,
          redirect: 'manual',
          signal: AbortSignal.timeout(20000),
        });

        if (r.status >= 300 && r.status < 400) {
          const location = r.headers.get('location');
          await r.body?.cancel().catch(() => {});
          if (!location) {
            throw new Error(`Redirect response (${r.status}) missing Location header.`);
          }
          const nextUrl = new URL(location, currentUrl);
          currentUrl = validateExternalBaseUrl(nextUrl.toString());
          continue;
        }
        response = r;
        break;
      }

      if (!response) {
        throw new Error('Too many redirects while fetching the remote dataset.');
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        res.status(502).json({
          ok: false,
          error: redactAll(
            `Remote source returned HTTP ${response.status} ${response.statusText}${errText ? `: ${errText.slice(0, 160)}` : ''}`
          ),
        });
        return;
      }

      const contentType = response.headers.get('content-type') ?? '';
      const reader = response.body?.getReader();
      if (!reader) {
        const text = await response.text();
        res.json({
          ok: true,
          content: text.slice(0, maxBytes),
          contentType,
          finalUrl: currentUrl.toString(),
          truncated: text.length > maxBytes,
        });
        return;
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      let truncated = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          if (total + value.byteLength > maxBytes) {
            const slice = value.subarray(0, maxBytes - total);
            chunks.push(slice);
            total += slice.byteLength;
            truncated = true;
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value);
          total += value.byteLength;
        }
      }

      const combined = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const decoder = new TextDecoder('utf-8');
      const content = decoder.decode(combined);

      res.json({
        ok: true,
        content,
        contentType,
        finalUrl: currentUrl.toString(),
        truncated,
      });
    } catch (error) {
      const msg =
        error instanceof Error ? redactAll(error.message) : 'Failed to fetch remote dataset.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/providers/models', async (req, res) => {
    const rawProvider = (req.body as { provider?: unknown } | undefined)?.provider;
    const rawObj = rawProvider && typeof rawProvider === 'object' ? (rawProvider as Record<string, unknown>) : {};
    const apiStyle = rawObj.apiStyle;

    if (apiStyle === 'gemini-builtin' || apiStyle === undefined) {
      res.json({
        ok: true,
        models: [
          {
            id: 'gemini-helium',
            label: 'Gemini Helium (Server-managed)',
            isFree: true,
            pricingNote: 'Server-managed',
          },
        ],
        totalCount: 1,
        freeCount: 1,
      });
      return;
    }

    if (apiStyle !== 'openai-compatible' && apiStyle !== 'anthropic') {
      res.status(400).json({ ok: false, error: 'Unsupported provider protocol.' });
      return;
    }

    const baseUrl = typeof rawObj.baseUrl === 'string' ? rawObj.baseUrl.trim() : '';
    const apiKey = typeof rawObj.apiKey === 'string' ? rawObj.apiKey.trim() : '';

    if (apiKey.length > 1024) {
      res.status(400).json({ ok: false, error: 'API key exceeds maximum allowed length.' });
      return;
    }

    try {
      const parsedUrl = validateExternalBaseUrl(baseUrl);
      const endpoint = buildEndpointUrl(parsedUrl, '/models');

      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (apiStyle === 'anthropic') {
        headers['anthropic-version'] = '2023-06-01';
        if (apiKey) headers['x-api-key'] = apiKey;
      } else {
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      }

      const response = await fetch(endpoint, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });

      const rawBody = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        const errObj =
          parsed && typeof parsed === 'object'
            ? ((parsed as Record<string, unknown>).error as { message?: unknown } | string | undefined)
            : undefined;
        const rawMsg =
          typeof errObj === 'string'
            ? errObj
            : errObj && typeof errObj.message === 'string'
              ? errObj.message
              : response.status === 401 || response.status === 403
                ? 'API key required or unauthorized to list models for this provider.'
                : rawBody.slice(0, 200) || `Provider returned HTTP ${response.status}`;
        res.status(502).json({ ok: false, error: redactSecret(rawMsg, apiKey) });
        return;
      }

      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown }).data)
          ? (parsed as { data: unknown[] }).data
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { models?: unknown }).models)
            ? (parsed as { models: unknown[] }).models
            : null;

      if (!rawList) {
        res.status(502).json({
          ok: false,
          error: 'Provider returned an unexpected models list format.',
        });
        return;
      }

      const models = normalizeDiscoveredModels(rawList, parsedUrl.hostname, apiStyle);
      const freeCount = models.filter((m) => m.isFree).length;

      res.json({
        ok: true,
        models,
        totalCount: models.length,
        freeCount,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? redactSecret(error.message, apiKey)
          : 'Failed to discover models.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/providers/test', async (req, res) => {
    const start = Date.now();
    let provider: ProviderPayload;
    try {
      provider = parseProviderPayload((req.body as { provider?: unknown } | undefined)?.provider);
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid provider configuration.',
      });
      return;
    }

    try {
      if (provider.apiStyle === 'gemini-builtin') {
        const hasKey = Boolean(process.env.GEMINI_API_KEY);
        if (!hasKey) {
          res.status(400).json({
            ok: false,
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }
        res.json({
          ok: true,
          latencyMs: Date.now() - start,
          model: 'gemini-helium',
          message: 'Built-in server Gemini key is configured and ready.',
        });
        return;
      }

      const testPrompt = 'Reply with only the word OK.';
      if (provider.apiStyle === 'anthropic') {
        await callAnthropic(provider, testPrompt, 32, 30000);
      } else {
        await callOpenAiCompatible(provider, testPrompt, 32, 30000);
      }

      res.json({
        ok: true,
        latencyMs: Date.now() - start,
        model: provider.model,
        message: `Connected successfully to ${provider.model}.`,
      });
    } catch (error) {
      const msg = formatProviderError(error, provider.apiKey, provider.model, 30000);
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/suggestions', async (req, res) => {
    const body = req.body as {
      header?: unknown;
      rows?: unknown;
      targetColumn?: unknown;
      focusAreas?: unknown;
      excludedColumns?: unknown;
      provider?: unknown;
    } | undefined;

    if (
      !body ||
      !Array.isArray(body.header) ||
      !body.header.every((col) => typeof col === 'string') ||
      !Array.isArray(body.rows) ||
      !body.rows.every((row) => Array.isArray(row))
    ) {
      res.status(400).json({
        error: 'Invalid CSV payload. Expected { header: string[], rows: string[][] }.',
      });
      return;
    }

    let provider: ProviderPayload;
    try {
      provider = parseProviderPayload(body.provider);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Invalid AI provider configuration.',
      });
      return;
    }

    const header = body.header as string[];
    const excluded = new Set(
      Array.isArray(body.excludedColumns)
        ? body.excludedColumns.filter((c): c is string => typeof c === 'string')
        : []
    );

    const includedIndices = header
      .map((col, idx) => ({ col, idx }))
      .filter(({ col }) => !excluded.has(col));

    if (includedIndices.length === 0) {
      res.status(400).json({
        error: 'All columns are excluded from AI scanning. Enable at least one column to scan.',
      });
      return;
    }

    const safeHeader = includedIndices.map(({ col }) => col);
    // Keep prompt concise for free-tier models by capping per-cell length and row count on wide tables
    const maxSampleRows = safeHeader.length > 20 ? 12 : 20;
    const sampleRows = (body.rows as string[][]).slice(0, maxSampleRows).map((row) =>
      includedIndices.map(({ idx }) => {
        const val = String(row[idx] ?? '');
        return val.length > 100 ? `${val.slice(0, 97)}...` : val;
      })
    );

    const csvSample = [safeHeader, ...sampleRows]
      .map((row) => row.join(','))
      .join('\n');

    const focusKeys =
      Array.isArray(body.focusAreas) && body.focusAreas.length > 0
        ? body.focusAreas.filter((f): f is string => typeof f === 'string' && f in FOCUS_DESCRIPTIONS)
        : Object.keys(FOCUS_DESCRIPTIONS);

    const focusList = focusKeys
      .map((key, idx) => `${idx + 1}. ${FOCUS_DESCRIPTIONS[key]}`)
      .join('\n');

    const targetCol =
      typeof body.targetColumn === 'string' && safeHeader.includes(body.targetColumn)
        ? body.targetColumn
        : null;

    const scopeInstruction = targetCol
      ? `IMPORTANT: Only return suggestions for the column named "${targetCol}". Use the other included columns solely as context.`
      : 'Review all included columns in the sample.';

    const prompt = `
You are an expert data analyst specializing in data cleaning for social science and market research survey data.
Your goal is to identify common data quality issues and suggest corrections.
${scopeInstruction}

Focus on these issue categories:
${focusList}

Return ONLY a valid JSON array of suggestion objects (no markdown prose outside JSON). Each object must have:
- "suggestion_type": one of "STANDARDIZE_TEXT", "FLAG_OUTLIER", "FIX_FORMAT", "IMPUTE_MISSING", "REMOVE_DUPLICATE"
- "column_name": exact column name from the header
- "row_index": optional 0-based integer row index (omit if applies to multiple rows)
- "description": concise one-sentence description
- "rationale": concise explanation of why this suggestion is being made
- "original_value": optional string
- "suggested_value": optional string

Only return suggestions for clear, unambiguous issues. Do not reference columns that were not provided. If the data looks clean, return [].

Data Sample:
---
${csvSample}
---
`;

    try {
      if (provider.apiStyle === 'gemini-builtin') {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          res.status(500).json({
            error:
              'Built-in Gemini API key is not configured on the server. Configure a BYOK provider in Settings or set GEMINI_API_KEY.',
          });
          return;
        }

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: suggestionArraySchema,
          },
        });

        const jsonString = interaction.output_text?.trim() || '[]';
        const parsed = extractSuggestionsArray(jsonString);
        res.json({ suggestions: filterValidSuggestions(parsed, safeHeader, targetCol) });
        return;
      }

      const SCAN_TIMEOUT_MS = 90000;
      const rawText =
        provider.apiStyle === 'anthropic'
          ? await callAnthropic(provider, prompt, 4096, SCAN_TIMEOUT_MS)
          : await callOpenAiCompatible(provider, prompt, 4096, SCAN_TIMEOUT_MS);

      const parsed = extractSuggestionsArray(rawText);
      res.json({ suggestions: filterValidSuggestions(parsed, safeHeader, targetCol) });
    } catch (error) {
      const safeMessage = formatProviderError(error, provider.apiKey, provider.model, 90000);
      console.error('Error generating AI suggestions:', provider.apiStyle, safeMessage);
      res.status(502).json({ error: safeMessage });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aura server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
