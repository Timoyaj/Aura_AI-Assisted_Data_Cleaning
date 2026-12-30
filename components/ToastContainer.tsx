import React from 'react';
import { CheckCircle2, Info, AlertCircle, X, Undo2 } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
  onUndo?: () => void;
}

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss, onUndo }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.kind === 'error'
            ? AlertCircle
            : toast.kind === 'success'
              ? CheckCircle2
              : Info;
        const tone =
          toast.kind === 'error'
            ? 'border-red-200 bg-white text-red-800'
            : toast.kind === 'success'
              ? 'border-slate-200 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-800';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-lg text-xs font-medium ${tone}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="flex-grow">{toast.text}</span>
            {toast.undoable && onUndo && (
              <button
                type="button"
                onClick={() => {
                  onUndo();
                  onDismiss(toast.id);
                }}
                className="inline-flex items-center gap-1 underline underline-offset-2 opacity-90 hover:opacity-100 whitespace-nowrap shrink-0"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 p-0.5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastContainer;
