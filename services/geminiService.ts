import type {
  AiProviderConfig,
  AiScanOptions,
  CsvData,
  DiscoveredModel,
  Suggestion,
} from '../types';

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  model?: string;
  message?: string;
  error?: string;
}

export interface ModelDiscoveryResult {
  ok: boolean;
  models: DiscoveredModel[];
  totalCount: number;
  freeCount: number;
  error?: string;
}

function serializeProvider(provider?: AiProviderConfig) {
  if (!provider || provider.apiStyle === 'gemini-builtin') {
    return { apiStyle: 'gemini-builtin' as const };
  }
  return {
    apiStyle: provider.apiStyle,
    baseUrl: provider.baseUrl.trim(),
    model: provider.model.trim(),
    apiKey: provider.apiKey.trim(),
  };
}

export const getCleaningSuggestions = async (
  csvData: CsvData,
  options?: AiScanOptions,
  provider?: AiProviderConfig
): Promise<Suggestion[]> => {
  const excludedSet = new Set(options?.excludedColumns ?? []);
  const includedIndices = csvData.header
    .map((col, idx) => ({ col, idx }))
    .filter(({ col }) => !excludedSet.has(col));

  // Filter out excluded columns on the client before transmitting so sensitive data never leaves the browser
  const payload = {
    header: includedIndices.map(({ col }) => col),
    rows: csvData.rows
      .slice(0, 20)
      .map((row) => includedIndices.map(({ idx }) => row[idx] ?? '')),
    targetColumn: options?.targetColumn ?? null,
    focusAreas: options?.focusAreas ?? ['standardize', 'typos', 'formats', 'outliers', 'missing'],
    excludedColumns: [],
    provider: serializeProvider(provider),
  };

  const response = await fetch('/api/suggestions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      typeof data?.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Failed to get cleaning suggestions (HTTP ${response.status}).`;
    throw new Error(message);
  }

  return Array.isArray(data?.suggestions) ? (data.suggestions as Suggestion[]) : [];
};

export const testProviderConnection = async (
  provider: AiProviderConfig
): Promise<ProviderTestResult> => {
  const response = await fetch('/api/providers/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: serializeProvider(provider) }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) {
    return {
      ok: false,
      error:
        typeof data?.error === 'string' && data.error.trim().length > 0
          ? data.error
          : `Connection test failed (HTTP ${response.status}).`,
    };
  }

  return {
    ok: true,
    latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
    model: typeof data.model === 'string' ? data.model : provider.model,
    message: typeof data.message === 'string' ? data.message : 'Connected successfully.',
  };
};

export const discoverProviderModels = async (
  provider: AiProviderConfig
): Promise<ModelDiscoveryResult> => {
  const response = await fetch('/api/providers/models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: {
        apiStyle: provider.apiStyle,
        baseUrl: provider.baseUrl.trim(),
        apiKey: provider.apiKey.trim(),
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) {
    return {
      ok: false,
      models: [],
      totalCount: 0,
      freeCount: 0,
      error:
        typeof data?.error === 'string' && data.error.trim().length > 0
          ? data.error
          : `Failed to discover models (HTTP ${response.status}).`,
    };
  }

  const models = Array.isArray(data.models) ? (data.models as DiscoveredModel[]) : [];
  return {
    ok: true,
    models,
    totalCount: typeof data.totalCount === 'number' ? data.totalCount : models.length,
    freeCount:
      typeof data.freeCount === 'number'
        ? data.freeCount
        : models.filter((m) => m.isFree).length,
  };
};
