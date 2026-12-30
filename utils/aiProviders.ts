import type { AiProviderConfig, AiSettings } from '../types';

export const AI_SETTINGS_STORAGE_KEY = 'aura_ai_settings_v1';

export const DEFAULT_PROVIDERS: AiProviderConfig[] = [
  {
    id: 'gemini-builtin',
    name: 'Gemini (Built-in Server)',
    apiStyle: 'gemini-builtin',
    baseUrl: '',
    model: 'gemini-helium',
    apiKey: '',
    note: 'Uses the server-configured GEMINI_API_KEY. No browser key required.',
    suggestedModels: ['gemini-helium'],
    allowEmptyKey: true,
    hasFreeTier: true,
    freeTierNote: 'Server-managed',
    supportsKeylessDiscovery: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    apiKey: '',
    keyPlaceholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    note: 'Access 200+ models with dozens of $0/token free models. Discover models even before adding a key.',
    suggestedModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemini-2.0-flash-exp:free',
      'deepseek/deepseek-r1:free',
      'qwen/qwen-2.5-72b-instruct:free',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free models',
    supportsKeylessDiscovery: true,
  },
  {
    id: 'groq',
    name: 'Groq',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    apiKey: '',
    keyPlaceholder: 'gsk_...',
    docsUrl: 'https://console.groq.com/keys',
    note: 'Ultra-fast inference with a generous free rate-limited tier.',
    suggestedModels: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'qwen/qwen3-32b',
      'gemma2-9b-it',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'gemini-byok',
    name: 'Google AI Studio (BYOK)',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    apiKey: '',
    keyPlaceholder: 'AIza...',
    docsUrl: 'https://aistudio.google.com/apikey',
    note: 'Connect your own Google AI Studio key via the OpenAI-compatible endpoint.',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'llama-3.3-70b',
    apiKey: '',
    keyPlaceholder: 'csk-...',
    docsUrl: 'https://cloud.cerebras.ai/',
    note: 'High-speed inference with a generous free daily token tier.',
    suggestedModels: ['llama-3.3-70b', 'llama3.1-8b', 'qwen-3-32b'],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
    apiKey: '',
    keyPlaceholder: 'Mistral API key',
    docsUrl: 'https://console.mistral.ai/api-keys/',
    note: 'Mistral Experiment plan offers a generous free tier for testing and open-source apps.',
    suggestedModels: ['mistral-small-latest', 'open-mistral-nemo', 'codestral-latest'],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'github-models',
    name: 'GitHub Models',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://models.inference.ai.azure.com',
    model: 'gpt-4o-mini',
    apiKey: '',
    keyPlaceholder: 'github_pat_...',
    docsUrl: 'https://github.com/settings/tokens',
    note: 'Free prototyping tier using a GitHub personal access token with models permission.',
    suggestedModels: [
      'gpt-4o-mini',
      'Meta-Llama-3.3-70B-Instruct',
      'DeepSeek-R1',
      'Phi-4',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.sambanova.ai/v1',
    model: 'Meta-Llama-3.3-70B-Instruct',
    apiKey: '',
    keyPlaceholder: 'API key',
    docsUrl: 'https://cloud.sambanova.ai/apis',
    note: 'Fast open-weights models with a generous free developer tier.',
    suggestedModels: [
      'Meta-Llama-3.3-70B-Instruct',
      'DeepSeek-R1',
      'Meta-Llama-3.1-8B-Instruct',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.3-70b-instruct',
    apiKey: '',
    keyPlaceholder: 'nvapi-...',
    docsUrl: 'https://build.nvidia.com/',
    note: 'Free developer credits for Llama, DeepSeek, Qwen, and Mistral models.',
    suggestedModels: [
      'meta/llama-3.3-70b-instruct',
      'deepseek-ai/deepseek-r1',
      'qwen/qwen2.5-72b-instruct',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free credits',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    model: 'command-a-03-2025',
    apiKey: '',
    keyPlaceholder: 'Cohere API key',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    note: 'Free trial API key through Cohere’s OpenAI-compatible endpoint.',
    suggestedModels: ['command-a-03-2025', 'command-r-plus-08-2024', 'command-r-08-2024'],
    hasFreeTier: true,
    freeTierNote: 'Free trial',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Router',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://router.huggingface.co/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    apiKey: '',
    keyPlaceholder: 'hf_...',
    docsUrl: 'https://huggingface.co/settings/tokens',
    note: 'Free monthly inference credits across open-weight models.',
    suggestedModels: [
      'meta-llama/Llama-3.3-70B-Instruct',
      'Qwen/Qwen2.5-72B-Instruct',
      'deepseek-ai/DeepSeek-R1',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free credits',
  },
  {
    id: 'cloudflare-workers-ai',
    name: 'Cloudflare Workers AI',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID/ai/v1',
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: '',
    keyPlaceholder: 'Cloudflare API token',
    docsUrl: 'https://dash.cloudflare.com/',
    note: 'Replace YOUR_ACCOUNT_ID in the Base URL. Includes a generous daily free neuron allocation.',
    suggestedModels: [
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      '@cf/meta/llama-3.1-8b-instruct',
    ],
    hasFreeTier: true,
    freeTierNote: 'Free daily',
  },
  {
    id: 'freellmapi',
    name: 'FreeLLMAPI',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.freellmapi.com/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    keyPlaceholder: 'sk-...',
    note: 'OpenAI-compatible endpoint. Update the Base URL if pointing to your own deployment.',
    suggestedModels: ['gpt-4o-mini', 'llama-3.3-70b-versatile', 'deepseek-r1'],
    allowEmptyKey: true,
    hasFreeTier: true,
    freeTierNote: 'Free tier',
  },
  {
    id: 'agentrouter',
    name: 'AgentRouter',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://agentrouter.org/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    keyPlaceholder: 'sk-...',
    note: 'OpenAI-compatible routing gateway. Customize Base URL or model as needed.',
    suggestedModels: ['gpt-4o-mini', 'claude-3-5-haiku-latest', 'deepseek-chat'],
  },
  {
    id: 'litellm',
    name: 'LiteLLM',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://your-litellm-gateway.example/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    keyPlaceholder: 'sk-...',
    note: 'Point to your LiteLLM proxy URL. For localhost/private hosts when self-hosting, set ALLOW_LOCAL_LLM_URLS=true on the server.',
    suggestedModels: ['gpt-4o-mini', 'claude-3-5-haiku-latest', 'llama-3.3-70b'],
    allowEmptyKey: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    apiStyle: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    apiStyle: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-3-5-haiku-latest',
    apiKey: '',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    suggestedModels: [
      'claude-3-5-haiku-latest',
      'claude-3-7-sonnet-latest',
      'claude-sonnet-4-20250514',
    ],
  },
];

export function createDefaultAiSettings(): AiSettings {
  return {
    activeProviderId: 'gemini-builtin',
    providers: DEFAULT_PROVIDERS.map((p) => ({ ...p })),
    persistKeys: true,
  };
}

export function loadAiSettings(): AiSettings {
  const defaults = createDefaultAiSettings();
  try {
    const raw = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    if (!parsed || !Array.isArray(parsed.providers)) return defaults;

    const persistKeys = parsed.persistKeys !== false;
    const savedById = new Map<string, Partial<AiProviderConfig>>();
    for (const p of parsed.providers) {
      if (p && typeof p.id === 'string') {
        savedById.set(p.id, p);
      }
    }

    const mergedPresets = DEFAULT_PROVIDERS.map((preset) => {
      const saved = savedById.get(preset.id);
      if (!saved) return { ...preset };
      return {
        ...preset,
        baseUrl:
          typeof saved.baseUrl === 'string' && saved.baseUrl.trim() !== ''
            ? saved.baseUrl
            : preset.baseUrl,
        model:
          typeof saved.model === 'string' && saved.model.trim() !== ''
            ? saved.model
            : preset.model,
        apiKey: persistKeys && typeof saved.apiKey === 'string' ? saved.apiKey : '',
      };
    });

    const presetIds = new Set(DEFAULT_PROVIDERS.map((p) => p.id));
    const customProviders: AiProviderConfig[] = parsed.providers
      .filter(
        (p): p is AiProviderConfig =>
          !!p &&
          typeof p.id === 'string' &&
          !presetIds.has(p.id) &&
          typeof p.name === 'string' &&
          (p.apiStyle === 'openai-compatible' || p.apiStyle === 'anthropic')
      )
      .map((p) => ({
        id: p.id,
        name: p.name.trim() || 'Custom Provider',
        apiStyle: p.apiStyle,
        baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl : '',
        model: typeof p.model === 'string' ? p.model : '',
        apiKey: persistKeys && typeof p.apiKey === 'string' ? p.apiKey : '',
        isCustom: true,
        allowEmptyKey: true,
        note: typeof p.note === 'string' ? p.note : 'Custom user-added provider.',
        keyPlaceholder: 'API key (optional for keyless gateways)',
      }));

    const allProviders = [...mergedPresets, ...customProviders];
    const activeExists = allProviders.some((p) => p.id === parsed.activeProviderId);

    return {
      activeProviderId: activeExists ? parsed.activeProviderId! : 'gemini-builtin',
      providers: allProviders,
      persistKeys,
    };
  } catch {
    return defaults;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    const toStore: AiSettings = {
      activeProviderId: settings.activeProviderId,
      persistKeys: settings.persistKeys,
      providers: settings.providers.map((p) => ({
        id: p.id,
        name: p.name,
        apiStyle: p.apiStyle,
        baseUrl: p.baseUrl,
        model: p.model,
        apiKey: settings.persistKeys ? p.apiKey : '',
        isCustom: p.isCustom,
        allowEmptyKey: p.allowEmptyKey,
        note: p.note,
      })),
    };
    window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getActiveProvider(settings: AiSettings): AiProviderConfig {
  return (
    settings.providers.find((p) => p.id === settings.activeProviderId) ??
    settings.providers[0] ??
    DEFAULT_PROVIDERS[0]
  );
}

export function isProviderReady(provider: AiProviderConfig): boolean {
  if (provider.apiStyle === 'gemini-builtin') return true;
  if (!provider.baseUrl.trim() || !provider.model.trim()) return false;
  if (provider.apiKey.trim()) return true;
  return Boolean(provider.allowEmptyKey);
}

export function formatContextLength(tokens?: number): string | null {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return null;
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`;
  return String(tokens);
}
