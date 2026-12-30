import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import type { DataDiff, TransformationLogEntry } from '../types';
import { buildFullScript } from '../utils/codeGenerator';

interface TransformationLogProps {
  logEntries: TransformationLogEntry[];
  stepDiffs?: Record<number, DataDiff>;
  fileName: string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onExportScript: (lang: 'r' | 'python') => void;
  onResetOriginal: () => void;
  onRollbackToStep: (entryIndexFromNewest: number) => void;
}

type Tab = 'Log' | 'Python' | 'R';

const TransformationLog: React.FC<TransformationLogProps> = ({
  logEntries,
  stepDiffs,
  fileName,
  isCollapsed,
  onToggleCollapse,
  onExportScript,
  onResetOriginal,
  onRollbackToStep,
}) => {
  const [activeTab, setActiveTab] = useState<Tab>('Log');
  const [copied, setCopied] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const scriptText = useMemo(() => {
    if (activeTab === 'Python') return buildFullScript(logEntries, fileName, 'python');
    if (activeTab === 'R') return buildFullScript(logEntries, fileName, 'r');
    return '';
  }, [activeTab, logEntries, fileName]);

  const handleCopy = async () => {
    if (!scriptText) return;
    try {
      await navigator.clipboard.writeText(scriptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {(['Log', 'Python', 'R'] as Tab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                if (isCollapsed) onToggleCollapse();
              }}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab && !isCollapsed
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab === 'Log'
                ? `History (${logEntries.length})`
                : tab === 'Python'
                  ? 'Python (pandas)'
                  : 'R (tidyverse)'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isCollapsed && (activeTab === 'Python' || activeTab === 'R') && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 rounded transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => onExportScript(activeTab === 'Python' ? 'python' : 'r')}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 rounded transition-colors whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>{activeTab === 'Python' ? '.py' : '.R'}</span>
              </button>
            </>
          )}
          {!isCollapsed && logEntries.length > 0 && (
            <button
              type="button"
              onClick={onResetOriginal}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors whitespace-nowrap"
              title="Revert dataset to original imported state (can be undone)"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand log panel' : 'Collapse log panel'}
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200/70"
          >
            {isCollapsed ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="flex-grow overflow-y-auto p-3">
          {activeTab === 'Log' &&
            (logEntries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 py-4">
                No transformations yet. Use the toolbar menus, column profiler quick fixes, or AI
                suggestions to build an auditable pipeline.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {logEntries.map((entry, idx) => {
                  const diff = stepDiffs?.[entry.id];
                  const isExpanded = expandedId === entry.id;
                  const hasDetails = Boolean(diff && (diff.summaryText || diff.sampleDiffs.length > 0));

                  return (
                    <li key={entry.id} className="py-1.5 group">
                      <div className="flex items-center justify-between gap-4 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            hasDetails ? setExpandedId(isExpanded ? null : entry.id) : undefined
                          }
                          className={`flex items-center gap-1.5 min-w-0 text-left ${
                            hasDetails ? 'cursor-pointer hover:text-slate-950' : 'cursor-default'
                          }`}
                          aria-expanded={isExpanded}
                        >
                          {hasDetails ? (
                            isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )
                          ) : (
                            <span className="w-3.5 shrink-0" />
                          )}
                          <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                            {logEntries.length - idx}.
                          </span>
                          <span className="text-slate-800 truncate">{entry.description}</span>
                        </button>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => onRollbackToStep(idx)}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-700 hover:text-slate-900 underline underline-offset-2 transition-opacity"
                            >
                              Restore here
                            </button>
                          )}
                          <span>{entry.source === 'ai' ? 'AI' : 'Manual'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {entry.affectedCells > 0
                              ? `${entry.affectedCells} cell${entry.affectedCells === 1 ? '' : 's'}`
                              : `${entry.affectedRows} row${entry.affectedRows === 1 ? '' : 's'}`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-400">
                            {new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>

                      {isExpanded && diff && (
                        <div className="mt-1.5 ml-6 pl-3 border-l-2 border-emerald-300 bg-slate-50/70 rounded-r py-2 pr-3 text-[11px] space-y-1.5">
                          <div className="text-slate-700 font-medium">{diff.summaryText}</div>
                          {diff.sampleDiffs.length > 0 && (
                            <div className="space-y-1 font-mono">
                              {diff.sampleDiffs.slice(0, 6).map((sample, sIdx) => (
                                <div
                                  key={`${sample.rowNumber}-${sample.columnName}-${sIdx}`}
                                  className="flex items-center gap-2 flex-wrap text-[11px]"
                                >
                                  <span className="text-slate-400 tabular-nums shrink-0">
                                    Row {sample.rowNumber} · {sample.columnName}:
                                  </span>
                                  <span className="line-through text-red-700/85 bg-red-50 px-1 rounded-sm max-w-[200px] truncate">
                                    {sample.before === '' ? 'empty' : sample.before}
                                  </span>
                                  <span className="text-slate-400">&rarr;</span>
                                  <span className="font-semibold text-emerald-800 bg-emerald-100/70 px-1 rounded-sm max-w-[200px] truncate">
                                    {sample.after === '' ? 'empty' : sample.after}
                                  </span>
                                </div>
                              ))}
                              {diff.totalChangedCells > 6 && (
                                <div className="text-[10px] text-slate-500 font-sans">
                                  +{diff.totalChangedCells - 6} more changed cell
                                  {diff.totalChangedCells - 6 === 1 ? '' : 's'}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ))}

          {(activeTab === 'Python' || activeTab === 'R') && (
            <pre className="bg-slate-900 text-slate-100 p-3.5 rounded-md text-xs font-mono leading-relaxed whitespace-pre overflow-x-auto h-full">
              <code>{scriptText}</code>
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export default TransformationLog;