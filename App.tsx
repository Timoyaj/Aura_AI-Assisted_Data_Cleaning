import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { BookOpen, Settings } from 'lucide-react';
import DataImportScreen from './components/DataImportScreen';
import ImportPreview from './components/ImportPreview';
import DataCleaningWorkbench from './components/DataCleaningWorkbench';
import SettingsModal from './components/SettingsModal';
import DocsModal from './components/DocsModal';
import Tooltip from './components/Tooltip';
import ToastContainer from './components/ToastContainer';
import type { DocsSectionId } from './utils/apiDocsData';
import { getCleaningSuggestions } from './services/geminiService';
import type {
  AiScanOptions,
  AiSettings,
  CleaningResult,
  CsvData,
  DataDiff,
  PendingImport,
  RecipeOperation,
  Suggestion,
  ToastMessage,
  TransformationLogEntry,
} from './types';
import { generatePseudoCode } from './utils/codeGenerator';
import { replayRecipeStep } from './utils/dataCleaner';
import { computeDataDiff, emptyDataDiff } from './utils/diffUtils';
import {
  getActiveProvider,
  loadAiSettings,
  saveAiSettings,
} from './utils/aiProviders';

interface HistorySnapshot {
  csvData: CsvData;
  logEntries: TransformationLogEntry[];
  suggestions: Suggestion[];
  label: string;
}

const AI_PREF_KEY = 'aura_ai_enabled';

const App: React.FC = () => {
  const [fileName, setFileName] = useState<string>('');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [hasAiScanned, setHasAiScanned] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);

  const [aiEnabled, setAiEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AI_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [docsSection, setDocsSection] = useState<DocsSectionId | null>(null);

  const activeProvider = useMemo(() => getActiveProvider(aiSettings), [aiSettings]);

  const handleUpdateAiSettings = useCallback((next: AiSettings) => {
    setAiSettings(next);
    saveAiSettings(next);
  }, []);

  const current = historyIndex >= 0 ? history[historyIndex] : null;
  const csvData = current?.csvData ?? null;
  const originalCsvData = history.length > 0 ? history[0].csvData : null;
  const previousCsvData = historyIndex > 0 ? history[historyIndex - 1].csvData : null;
  const transformationLog = current?.logEntries ?? [];
  const suggestions = current?.suggestions ?? [];

  const lastActionDiff = useMemo<DataDiff>(() => {
    if (!previousCsvData || !csvData || transformationLog.length === 0) {
      return emptyDataDiff();
    }
    return computeDataDiff(previousCsvData, csvData, transformationLog[0]?.actionType);
  }, [previousCsvData, csvData, transformationLog]);

  const stepDiffs = useMemo<Record<number, DataDiff>>(() => {
    const map: Record<number, DataDiff> = {};
    for (let i = 1; i < history.length; i++) {
      const topEntry = history[i].logEntries[0];
      if (!topEntry || map[topEntry.id]) continue;
      map[topEntry.id] = computeDataDiff(
        history[i - 1].csvData,
        history[i].csvData,
        topEntry.actionType
      );
    }
    return map;
  }, [history]);

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex >= 0 && historyIndex < history.length - 1;
  const undoLabel = canUndo ? history[historyIndex]?.label ?? null : null;
  const redoLabel = canRedo ? history[historyIndex + 1]?.label ?? null : null;

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastMessage['kind'], text: string, undoable = false) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, kind, text, undoable }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const handleToggleAi = useCallback(
    (enabled: boolean) => {
      setAiEnabled(enabled);
      setError(null);
      try {
        window.localStorage.setItem(AI_PREF_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
      notify(
        'info',
        enabled
          ? 'AI Assist enabled. Configure scope and click Run Scan.'
          : 'Switched to Manual Only mode.'
      );
    },
    [notify]
  );

  const pushSnapshot = useCallback(
    (next: HistorySnapshot) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, next];
      });
      setHistoryIndex((prev) => prev + 1);
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const undoneLabel = history[historyIndex]?.label;
    setHistoryIndex((prev) => prev - 1);
    notify('info', undoneLabel ? `Undid: ${undoneLabel}` : 'Undid last step.');
  }, [canUndo, history, historyIndex, notify]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const redoneLabel = history[historyIndex + 1]?.label;
    setHistoryIndex((prev) => prev + 1);
    notify('info', redoneLabel ? `Redid: ${redoneLabel}` : 'Redid step.');
  }, [canRedo, history, historyIndex, notify]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!csvData) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [csvData, handleUndo, handleRedo]);

  const initializeDataset = useCallback((structuredData: CsvData, name: string) => {
    setFileName(name);
    setHistory([
      {
        csvData: {
          header: [...structuredData.header],
          rows: structuredData.rows.map((r) => [...r]),
        },
        logEntries: [],
        suggestions: [],
        label: 'Initial import',
      },
    ]);
    setHistoryIndex(0);
    setHasAiScanned(false);
    setError(null);
    setIsLoading(false);
  }, []);

  const handleConfirmImport = useCallback(
    (data: CsvData, name: string) => {
      const isSample = pendingImport?.source === 'sample';
      setPendingImport(null);
      initializeDataset(data, name);
      notify(
        isSample ? 'info' : 'success',
        isSample
          ? `Loaded sample dataset: ${name}`
          : `Loaded ${name} (${data.rows.length} rows × ${data.header.length} columns)`
      );
    },
    [pendingImport, initializeDataset, notify]
  );

  const handleRunAiScan = useCallback(
    async (options: AiScanOptions) => {
      if (!csvData || !aiEnabled) return;
      setIsLoading(true);
      setError(null);
      setHasAiScanned(true);
      try {
        const aiSuggestions = await getCleaningSuggestions(csvData, options, activeProvider);
        setHistory((prev) => {
          const copy = [...prev];
          if (historyIndex >= 0 && copy[historyIndex]) {
            copy[historyIndex] = {
              ...copy[historyIndex],
              suggestions: aiSuggestions,
            };
          }
          return copy;
        });
        notify(
          aiSuggestions.length > 0 ? 'success' : 'info',
          aiSuggestions.length > 0
            ? `AI scan found ${aiSuggestions.length} suggestion${aiSuggestions.length === 1 ? '' : 's'}.`
            : 'AI scan complete — no issues flagged.'
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to get cleaning suggestions.';
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [csvData, aiEnabled, activeProvider, historyIndex, notify]
  );

  const handleApplyCleaning = useCallback(
    (result: CleaningResult) => {
      if (!current) return;
      const newEntry: TransformationLogEntry = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        timestamp: new Date().toISOString(),
        source: 'manual',
        actionType: result.actionType,
        columnName: result.columnName,
        description: result.description,
        affectedRows: result.affectedRows,
        affectedCells: result.affectedCells,
        recipeOp: result.recipeOp,
        pseudoCode: result.pseudoCode,
      };
      pushSnapshot({
        csvData: result.nextData,
        logEntries: [newEntry, ...current.logEntries],
        suggestions: current.suggestions,
        label: result.description,
      });
      notify('success', result.description, true);
    },
    [current, pushSnapshot, notify]
  );

  const handleApproveSuggestion = useCallback(
    (suggestion: Suggestion, suggestionIndex: number) => {
      if (!current) return;
      const newCsvData: CsvData = {
        header: [...current.csvData.header],
        rows: current.csvData.rows.map((row) => [...row]),
      };

      const colIndex = newCsvData.header.indexOf(suggestion.column_name);
      if (colIndex === -1) return;

      let affectedCells = 0;
      const rowSet = new Set<number>();

      if (suggestion.suggestion_type === 'REMOVE_DUPLICATE') {
        const seen = new Set<string>();
        const kept: string[][] = [];
        newCsvData.rows.forEach((row) => {
          const sig = JSON.stringify(row);
          if (!seen.has(sig)) {
            seen.add(sig);
            kept.push(row);
          }
        });
        const removed = newCsvData.rows.length - kept.length;
        newCsvData.rows = kept;
        affectedCells = removed * newCsvData.header.length;
        for (let i = 0; i < removed; i++) rowSet.add(i);
      } else if (suggestion.row_index !== undefined && suggestion.row_index !== null) {
        if (newCsvData.rows[suggestion.row_index] && suggestion.suggested_value !== undefined) {
          newCsvData.rows[suggestion.row_index][colIndex] = suggestion.suggested_value;
          affectedCells = 1;
          rowSet.add(suggestion.row_index);
        }
      } else if (suggestion.suggested_value !== undefined) {
        newCsvData.rows.forEach((row, idx) => {
          if (row[colIndex] === suggestion.original_value) {
            row[colIndex] = suggestion.suggested_value!;
            affectedCells++;
            rowSet.add(idx);
          }
        });
      }

      const newLogEntry: TransformationLogEntry = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        source: 'ai',
        actionType: suggestion.suggestion_type,
        columnName: suggestion.column_name,
        description: suggestion.description,
        affectedRows: rowSet.size,
        affectedCells,
        suggestion,
        pseudoCode: generatePseudoCode(suggestion),
      };

      pushSnapshot({
        csvData: newCsvData,
        logEntries: [newLogEntry, ...current.logEntries],
        suggestions: current.suggestions.filter((_, idx) => idx !== suggestionIndex),
        label: suggestion.description,
      });
      notify('success', `Applied AI suggestion: ${suggestion.description}`, true);
    },
    [current, pushSnapshot, notify]
  );

  const handleRejectSuggestion = useCallback(
    (suggestionIndex: number) => {
      if (!current) return;
      setHistory((prev) => {
        const copy = [...prev];
        if (historyIndex >= 0 && copy[historyIndex]) {
          copy[historyIndex] = {
            ...copy[historyIndex],
            suggestions: copy[historyIndex].suggestions.filter((_, idx) => idx !== suggestionIndex),
          };
        }
        return copy;
      });
    },
    [current, historyIndex]
  );

  const handleResetOriginal = useCallback(() => {
    if (history.length === 0) return;
    const initial = history[0];
    pushSnapshot({
      csvData: {
        header: [...initial.csvData.header],
        rows: initial.csvData.rows.map((r) => [...r]),
      },
      logEntries: [],
      suggestions: [],
      label: 'Reset to original dataset',
    });
    setHasAiScanned(false);
    notify('info', 'Reverted to original imported dataset.', true);
  }, [history, pushSnapshot, notify]);

  const handleRollbackToStep = useCallback(
    (entryIndexFromNewest: number) => {
      if (!current) return;
      const targetEntry = current.logEntries[entryIndexFromNewest];
      if (!targetEntry) return;
      const targetSnapshot = history.find((snap) => snap.logEntries[0]?.id === targetEntry.id);
      if (!targetSnapshot) {
        notify('error', 'Unable to restore that historical snapshot.');
        return;
      }
      pushSnapshot({
        csvData: {
          header: [...targetSnapshot.csvData.header],
          rows: targetSnapshot.csvData.rows.map((r) => [...r]),
        },
        logEntries: [...targetSnapshot.logEntries],
        suggestions: current.suggestions,
        label: `Restored to: ${targetEntry.description}`,
      });
      notify('info', `Restored dataset to "${targetEntry.description}"`, true);
    },
    [current, history, pushSnapshot, notify]
  );

  const handleReplayRecipe = useCallback(
    (steps: RecipeOperation[]) => {
      if (!current) return;
      let workingData: CsvData = {
        header: [...current.csvData.header],
        rows: current.csvData.rows.map((r) => [...r]),
      };
      const newEntries: TransformationLogEntry[] = [];
      let appliedCount = 0;

      for (const step of steps) {
        const res = replayRecipeStep(workingData, step);
        if (!res) continue;
        workingData = res.nextData;
        appliedCount++;
        newEntries.unshift({
          id: Date.now() + appliedCount + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          source: 'manual',
          actionType: res.actionType,
          columnName: res.columnName,
          description: res.description,
          affectedRows: res.affectedRows,
          affectedCells: res.affectedCells,
          recipeOp: res.recipeOp,
          pseudoCode: res.pseudoCode,
        });
      }

      if (appliedCount === 0) {
        notify('info', 'No recipe steps matched the columns in this dataset.');
        return;
      }

      pushSnapshot({
        csvData: workingData,
        logEntries: [...newEntries, ...current.logEntries],
        suggestions: current.suggestions,
        label: `Replayed recipe (${appliedCount} step${appliedCount === 1 ? '' : 's'})`,
      });
      notify(
        'success',
        `Replayed ${appliedCount} of ${steps.length} recipe step${steps.length === 1 ? '' : 's'}.`,
        true
      );
    },
    [current, pushSnapshot, notify]
  );

  const resetApp = () => {
    setPendingImport(null);
    setHistory([]);
    setHistoryIndex(-1);
    setFileName('');
    setHasAiScanned(false);
    setIsLoading(false);
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      <header className="h-[53px] bg-white border-b border-slate-200 px-5 flex justify-between items-center gap-4 shrink-0 z-40">
        <Tooltip content="Aura data cleaning & wrangling workbench" placement="bottom">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-default">
            Aura
          </span>
        </Tooltip>
        <div className="flex items-center gap-2 shrink-0">
          <Tooltip content="Open user guide, App HTTP API, recipe ops, and formula reference" placement="bottom">
            <button
              type="button"
              onClick={() => setDocsSection('overview')}
              className="inline-flex items-center gap-1.5 text-xs border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium py-1.5 px-2.5 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <BookOpen className="w-3.5 h-3.5 text-slate-500" />
              <span>Docs & API</span>
            </button>
          </Tooltip>
          <Tooltip content="Configure AI providers (BYOK), discover free models, and adjust key storage" placement="bottom">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="inline-flex items-center gap-1.5 text-xs border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium py-1.5 px-2.5 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Settings</span>
              {activeProvider.apiStyle !== 'gemini-builtin' && (
                <span className="hidden sm:inline text-[11px] text-slate-400">
                  · {activeProvider.name}
                </span>
              )}
            </button>
          </Tooltip>
          {csvData && (
            <Tooltip content="Return to import screen and load a different dataset" placement="bottom">
              <button
                type="button"
                onClick={resetApp}
                className="text-xs border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold py-1.5 px-3 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Load New Dataset
              </button>
            </Tooltip>
          )}
        </div>
      </header>

      <main className="flex-grow">
        {!csvData ? (
          pendingImport ? (
            <ImportPreview
              pendingImport={pendingImport}
              onConfirm={handleConfirmImport}
              onCancel={() => setPendingImport(null)}
            />
          ) : (
            <DataImportScreen onStageImport={setPendingImport} />
          )
        ) : (
          <DataCleaningWorkbench
            fileName={fileName}
            csvData={csvData}
            originalCsvData={originalCsvData}
            lastActionDiff={lastActionDiff}
            stepDiffs={stepDiffs}
            suggestions={suggestions}
            transformationLog={transformationLog}
            onApplyCleaning={handleApplyCleaning}
            onApproveSuggestion={handleApproveSuggestion}
            onRejectSuggestion={handleRejectSuggestion}
            onResetOriginal={handleResetOriginal}
            onRollbackToStep={handleRollbackToStep}
            onReplayRecipe={handleReplayRecipe}
            canUndo={canUndo}
            canRedo={canRedo}
            undoLabel={undoLabel}
            redoLabel={redoLabel}
            onUndo={handleUndo}
            onRedo={handleRedo}
            aiEnabled={aiEnabled}
            onToggleAi={handleToggleAi}
            onRunAiScan={handleRunAiScan}
            activeProvider={activeProvider}
            onOpenSettings={() => setShowSettings(true)}
            onOpenDocs={(sec) => setDocsSection(sec ?? 'overview')}
            hasAiScanned={hasAiScanned}
            isLoading={isLoading}
            error={error}
            onNotify={(kind, text) => notify(kind, text)}
          />
        )}
      </main>

      {showSettings && (
        <SettingsModal
          settings={aiSettings}
          onUpdateSettings={handleUpdateAiSettings}
          onClose={() => setShowSettings(false)}
          onNotify={(kind, text) => notify(kind, text)}
        />
      )}

      {docsSection && (
        <DocsModal
          initialSection={docsSection}
          onClose={() => setDocsSection(null)}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        onUndo={canUndo ? handleUndo : undefined}
      />
    </div>
  );
};

export default App;