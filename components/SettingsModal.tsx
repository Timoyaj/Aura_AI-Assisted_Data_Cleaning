import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { AiApiStyle, AiProviderConfig, AiSettings, DiscoveredModel } from '../types';
import { DEFAULT_PROVIDERS, formatContextLength } from '../utils/aiProviders';
import {
  discoverProviderModels,
  testProviderConnection,
  type ProviderTestResult,
} from '../services/geminiService';

interface SettingsModalProps {
  settings: AiSettings;
  onUpdateSettings: (next: AiSettings) => void;
  onClose: () => void;
  onNotify: (kind: 'success' | 'info' | 'error', text: string) => void;
}

const protocolLabel: Record<AiApiStyle, string> = {
  'gemini-builtin': 'Server-managed',
  'openai-compatible': 'OpenAI-compatible',
  anthropic: 'Anthropic Messages API',
};

const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string>(settings.activeProviderId);
  const [providerFilter, setProviderFilter] = useState<'all' | 'free'>('all');
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);

  // Automatic model discovery state
  const [discoveredByProvider, setDiscoveredByProvider] = useState<
    Record<string, DiscoveredModel[]>
  >({});
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [modelSearch, setModelSearch] = useState('');
  const [freeModelsOnly, setFreeModelsOnly] = useState(false);
  const autoDiscoveredRef = useRef<Set<string>>(new Set());

  // Add-custom-provider form state
  const [newName, setNewName] = useState('');
  const [newStyle, setNewStyle] = useState<'openai-compatible' | 'anthropic'>('openai-compatible');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const selectedProvider =
    settings.providers.find((p) => p.id === selectedId) ?? settings.providers[0];

  const defaultPreset = DEFAULT_PROVIDERS.find((p) => p.id === selectedProvider?.id);

  const visibleProviders = useMemo(
    () =>
      providerFilter === 'free'
        ? settings.providers.filter((p) => p.hasFreeTier)
        : settings.providers,
    [settings.providers, providerFilter]
  );

  const freeTierProviderCount = useMemo(
    () => settings.providers.filter((p) => p.hasFreeTier).length,
    [settings.providers]
  );

  const runDiscovery = useCallback(async (provider: AiProviderConfig) => {
    setIsDiscovering(true);
    setDiscoverError(null);
    try {
      const result = await discoverProviderModels(provider);
      if (!result.ok) {
        setDiscoverError(result.error ?? 'Failed to discover models.');
        return;
      }
      setDiscoveredByProvider((prev) => ({ ...prev, [provider.id]: result.models }));
      // Default to "Free only" when a provider mixes free & paid models (e.g. OpenRouter)
      const hasMixedPricing = result.freeCount > 0 && result.freeCount < result.totalCount;
      setFreeModelsOnly(hasMixedPricing);
      setModelSearch('');
    } finally {
      setIsDiscovering(false);
    }
  }, []);

  useEffect(() => {
    setTestResult(null);
    setShowKey(false);
    setDiscoverError(null);
    setModelSearch('');
  }, [selectedId, isAddingCustom]);

  // Automatically fetch models once when selecting a provider that supports keyless discovery (e.g. OpenRouter)
  useEffect(() => {
    if (
      isAddingCustom ||
      !selectedProvider ||
      selectedProvider.apiStyle === 'gemini-builtin' ||
      !selectedProvider.supportsKeylessDiscovery
    ) {
      return;
    }
    if (
      discoveredByProvider[selectedProvider.id] ||
      autoDiscoveredRef.current.has(selectedProvider.id)
    ) {
      return;
    }
    autoDiscoveredRef.current.add(selectedProvider.id);
    void runDiscovery(selectedProvider);
  }, [isAddingCustom, selectedProvider, discoveredByProvider, runDiscovery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const currentDiscovered = selectedProvider
    ? discoveredByProvider[selectedProvider.id] ?? null
    : null;

  const discoveredFreeCount = useMemo(
    () => (currentDiscovered ? currentDiscovered.filter((m) => m.isFree).length : 0),
    [currentDiscovered]
  );

  const filteredDiscoveredModels = useMemo(() => {
    if (!currentDiscovered) return [];
    const q = modelSearch.trim().toLowerCase();
    return currentDiscovered.filter((m) => {
      if (freeModelsOnly && !m.isFree) return false;
      if (!q) return true;
      return m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q);
    });
  }, [currentDiscovered, freeModelsOnly, modelSearch]);

  const updateProviderField = (id: string, patch: Partial<AiProviderConfig>) => {
    const providers = settings.providers.map((p) => (p.id === id ? { ...p, ...patch } : p));
    onUpdateSettings({ ...settings, providers });
    setTestResult(null);
  };

  const handleSetActive = (id: string) => {
    onUpdateSettings({ ...settings, activeProviderId: id });
    const target = settings.providers.find((p) => p.id === id);
    if (target) {
      onNotify('info', `Active AI provider set to ${target.name}.`);
    }
  };

  const handleTest = async () => {
    if (!selectedProvider) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testProviderConnection(selectedProvider);
      setTestResult(result);
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddCustomProvider = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const trimmedName = newName.trim();
    const trimmedUrl = newBaseUrl.trim();
    const trimmedModel = newModel.trim();

    if (!trimmedName) {
      setAddError('Enter a provider name.');
      return;
    }
    if (!trimmedUrl) {
      setAddError('Enter a Base URL (for example https://api.groq.com/openai/v1).');
      return;
    }
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setAddError('Base URL must start with http:// or https://.');
        return;
      }
    } catch {
      setAddError('Please enter a valid Base URL.');
      return;
    }
    if (!trimmedModel) {
      setAddError('Enter a default model name.');
      return;
    }

    const customId = `custom-${Date.now()}`;
    const newProvider: AiProviderConfig = {
      id: customId,
      name: trimmedName,
      apiStyle: newStyle,
      baseUrl: trimmedUrl,
      model: trimmedModel,
      apiKey: newApiKey.trim(),
      isCustom: true,
      allowEmptyKey: true,
      note: 'Custom user-added provider.',
      keyPlaceholder: 'API key (optional for keyless gateways)',
    };

    onUpdateSettings({
      ...settings,
      activeProviderId: customId,
      providers: [...settings.providers, newProvider],
    });
    setSelectedId(customId);
    setProviderFilter('all');
    setIsAddingCustom(false);
    setNewName('');
    setNewBaseUrl('');
    setNewModel('');
    setNewApiKey('');
    onNotify('success', `Added and selected custom provider: ${trimmedName}`);
  };

  const handleDeleteCustomProvider = (id: string) => {
    const remaining = settings.providers.filter((p) => p.id !== id);
    const nextActive =
      settings.activeProviderId === id ? 'gemini-builtin' : settings.activeProviderId;
    onUpdateSettings({
      ...settings,
      activeProviderId: nextActive,
      providers: remaining,
    });
    setSelectedId(nextActive);
    onNotify('info', 'Removed custom provider.');
  };

  const handleClearAllKeys = () => {
    const providers = settings.providers.map((p) => ({ ...p, apiKey: '' }));
    onUpdateSettings({ ...settings, providers });
    setTestResult(null);
    onNotify('info', 'Cleared all saved BYOK API keys.');
  };

  const anySavedKeys = settings.providers.some((p) => p.apiKey.trim().length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="settings-modal-title" className="text-sm font-semibold text-slate-900">
              Settings — AI Providers (BYOK)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect free-tier or paid providers, auto-discover available models, and filter for
              free models.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Split */}
        <div className="flex-grow min-h-0 flex flex-col sm:flex-row overflow-hidden">
          {/* Provider List Rail */}
          <aside className="sm:w-60 border-b sm:border-b-0 sm:border-r border-slate-200 bg-slate-50/70 flex flex-col shrink-0 max-h-52 sm:max-h-none">
            <div className="p-2 border-b border-slate-200/80 shrink-0">
              <div className="inline-flex w-full p-0.5 bg-slate-200/70 rounded-md">
                <button
                  type="button"
                  onClick={() => setProviderFilter('all')}
                  className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors tabular-nums ${
                    providerFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({settings.providers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProviderFilter('free')}
                  className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors tabular-nums ${
                    providerFilter === 'free'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Free tier ({freeTierProviderCount})
                </button>
              </div>
            </div>

            <ul className="flex-grow overflow-y-auto p-2 space-y-0.5">
              {visibleProviders.map((provider) => {
                const isSelected = !isAddingCustom && provider.id === selectedId;
                const isActive = provider.id === settings.activeProviderId;
                const hasKey =
                  provider.apiStyle === 'gemini-builtin' || provider.apiKey.trim().length > 0;

                return (
                  <li key={provider.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingCustom(false);
                        setSelectedId(provider.id);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      <span className="truncate font-medium">{provider.name}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {provider.hasFreeTier && provider.apiStyle !== 'gemini-builtin' && (
                          <span
                            className={`text-[10px] font-medium ${
                              isSelected ? 'text-emerald-300' : 'text-emerald-700'
                            }`}
                          >
                            free
                          </span>
                        )}
                        {provider.apiStyle !== 'gemini-builtin' && hasKey && (
                          <KeyRound
                            className={`w-3 h-3 ${isSelected ? 'text-slate-300' : 'text-slate-400'}`}
                          />
                        )}
                        {isActive && (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-500"
                            title="Active provider"
                          />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="p-2 border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsAddingCustom(true);
                  setAddError(null);
                }}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  isAddingCustom
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Provider</span>
              </button>
            </div>
          </aside>

          {/* Detail / Form Pane */}
          <div className="flex-grow overflow-y-auto p-5">
            {isAddingCustom ? (
              <form onSubmit={handleAddCustomProvider} className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Add Custom Provider</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add any OpenAI-compatible or Anthropic-compatible gateway (e.g. DeepSeek,
                    Together AI, SiliconFlow, vLLM, or a self-hosted proxy).
                  </p>
                </div>

                {addError && (
                  <div className="px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{addError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Provider Name
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. DeepSeek, Together AI"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      API Format
                    </label>
                    <select
                      value={newStyle}
                      onChange={(e) =>
                        setNewStyle(e.target.value as 'openai-compatible' | 'anthropic')
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    >
                      <option value="openai-compatible">
                        OpenAI-compatible (/chat/completions)
                      </option>
                      <option value="anthropic">Anthropic (/messages)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Base URL</label>
                  <input
                    type="url"
                    value={newBaseUrl}
                    onChange={(e) => setNewBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default Model
                  </label>
                  <input
                    type="text"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    placeholder="e.g. deepseek-chat"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    API Key{' '}
                    <span className="font-normal text-slate-400">
                      (optional for keyless gateways)
                    </span>
                  </label>
                  <input
                    type="password"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder="sk-..."
                    autoComplete="off"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddingCustom(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    Add & Use Provider
                  </button>
                </div>
              </form>
            ) : (
              selectedProvider && (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {selectedProvider.name}
                        </h3>
                        {selectedProvider.freeTierNote && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            · {selectedProvider.freeTierNote}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {protocolLabel[selectedProvider.apiStyle]}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {selectedProvider.id === settings.activeProviderId ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetActive(selectedProvider.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                        >
                          Use Provider
                        </button>
                      )}
                      {selectedProvider.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomProvider(selectedProvider.id)}
                          aria-label={`Remove ${selectedProvider.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedProvider.note && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 leading-relaxed">
                      {selectedProvider.note}
                    </p>
                  )}

                  {selectedProvider.apiStyle !== 'gemini-builtin' ? (
                    <>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">Base URL</label>
                          {defaultPreset && selectedProvider.baseUrl !== defaultPreset.baseUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                updateProviderField(selectedProvider.id, {
                                  baseUrl: defaultPreset.baseUrl,
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset default</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="url"
                          value={selectedProvider.baseUrl}
                          onChange={(e) =>
                            updateProviderField(selectedProvider.id, { baseUrl: e.target.value })
                          }
                          placeholder="https://api.example.com/v1"
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">API Key</label>
                          {selectedProvider.docsUrl &&
                            selectedProvider.docsUrl.startsWith('https://') && (
                              <a
                                href={selectedProvider.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                              >
                                <span>Get free/API key</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                        </div>
                        <div className="relative">
                          <input
                            type={showKey ? 'text' : 'password'}
                            value={selectedProvider.apiKey}
                            onChange={(e) =>
                              updateProviderField(selectedProvider.id, { apiKey: e.target.value })
                            }
                            placeholder={selectedProvider.keyPlaceholder ?? 'Enter API key'}
                            autoComplete="off"
                            className="w-full pl-3 pr-9 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKey((prev) => !prev)}
                            aria-label={showKey ? 'Hide API key' : 'Show API key'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          >
                            {showKey ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                          Your key stays in your browser
                          {settings.persistKeys ? '' : ' (current tab only)'} and is forwarded
                          through the server proxy solely to reach your chosen provider—never logged
                          or saved on the server.
                        </p>
                      </div>

                      {/* Model Selection + Automatic Discovery */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-slate-700">Model</label>
                          <button
                            type="button"
                            disabled={isDiscovering || !selectedProvider.baseUrl.trim()}
                            onClick={() => void runDiscovery(selectedProvider)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isDiscovering ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {isDiscovering
                                ? 'Discovering...'
                                : currentDiscovered
                                  ? 'Refresh Models'
                                  : 'Discover Models'}
                            </span>
                          </button>
                        </div>

                        <input
                          type="text"
                          value={selectedProvider.model}
                          onChange={(e) =>
                            updateProviderField(selectedProvider.id, { model: e.target.value })
                          }
                          placeholder="Enter or pick a model ID"
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        />

                        {discoverError && (
                          <div className="px-3 py-2 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{discoverError}</span>
                          </div>
                        )}

                        {currentDiscovered && currentDiscovered.length > 0 && (
                          <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                            <div className="px-2.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                              <div className="relative flex-grow min-w-[140px]">
                                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={modelSearch}
                                  onChange={(e) => setModelSearch(e.target.value)}
                                  placeholder={`Search ${currentDiscovered.length} models...`}
                                  className="w-full pl-6 pr-2 py-1 text-[11px] bg-white border border-slate-200 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                                />
                              </div>

                              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setFreeModelsOnly(false)}
                                  className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors tabular-nums ${
                                    !freeModelsOnly
                                      ? 'bg-white text-slate-900 shadow-sm'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  All ({currentDiscovered.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setFreeModelsOnly(true)}
                                  disabled={discoveredFreeCount === 0}
                                  className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors tabular-nums disabled:opacity-40 ${
                                    freeModelsOnly
                                      ? 'bg-white text-emerald-800 shadow-sm'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  Free only ({discoveredFreeCount})
                                </button>
                              </div>
                            </div>

                            <ul className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredDiscoveredModels.length === 0 ? (
                                <li className="px-3 py-4 text-center text-[11px] text-slate-500">
                                  No models match your current filter.
                                </li>
                              ) : (
                                filteredDiscoveredModels.map((model) => {
                                  const isSelected = selectedProvider.model === model.id;
                                  const ctx = formatContextLength(model.contextLength);
                                  return (
                                    <li key={model.id}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateProviderField(selectedProvider.id, {
                                            model: model.id,
                                          })
                                        }
                                        className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] transition-colors ${
                                          isSelected
                                            ? 'bg-slate-900 text-white'
                                            : 'text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="font-mono font-medium truncate">
                                            {model.id}
                                          </div>
                                          {model.label && model.label !== model.id && (
                                            <div
                                              className={`text-[10px] truncate ${
                                                isSelected ? 'text-slate-300' : 'text-slate-400'
                                              }`}
                                            >
                                              {model.label}
                                            </div>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[10px]">
                                          {ctx && (
                                            <span
                                              className={
                                                isSelected ? 'text-slate-300' : 'text-slate-400'
                                              }
                                            >
                                              {ctx}
                                            </span>
                                          )}
                                          {model.pricingNote && (
                                            <span
                                              className={
                                                model.isFree
                                                  ? isSelected
                                                    ? 'text-emerald-300 font-semibold'
                                                    : 'text-emerald-700 font-semibold'
                                                  : isSelected
                                                    ? 'text-slate-300'
                                                    : 'text-slate-500'
                                              }
                                            >
                                              {model.pricingNote}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    </li>
                                  );
                                })
                              )}
                            </ul>
                          </div>
                        )}

                        {!currentDiscovered &&
                          selectedProvider.suggestedModels &&
                          selectedProvider.suggestedModels.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {selectedProvider.suggestedModels.map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() =>
                                    updateProviderField(selectedProvider.id, { model: m })
                                  }
                                  className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                                    selectedProvider.model === m
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {m}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-600 leading-relaxed">
                      Model:{' '}
                      <span className="font-mono text-slate-900">{selectedProvider.model}</span>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Zero browser setup required. Requests use the server environment&apos;s{' '}
                        <span className="font-mono">GEMINI_API_KEY</span>.
                      </p>
                    </div>
                  )}

                  {/* Connection Test Row */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={handleTest}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                    >
                      {isTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
                    </button>

                    {testResult && (
                      <div
                        className={`text-xs flex items-center gap-1.5 min-w-0 ${
                          testResult.ok ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {testResult.ok
                            ? `${testResult.message ?? 'Connected'}${
                                testResult.latencyMs !== undefined
                                  ? ` (${testResult.latencyMs} ms)`
                                  : ''
                              }`
                            : testResult.error}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.persistKeys}
              onChange={(e) => onUpdateSettings({ ...settings, persistKeys: e.target.checked })}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
            />
            <span>Remember API keys in this browser</span>
          </label>

          <div className="flex items-center gap-2">
            {anySavedKeys && (
              <button
                type="button"
                onClick={handleClearAllKeys}
                className="px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md transition-colors"
              >
                Clear saved keys
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
