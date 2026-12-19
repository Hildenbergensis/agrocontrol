import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastActions, useToastState, type ToastType } from '../../contexts/ToastContext';

const styleMap: Record<ToastType, { box: string; icon: typeof CheckCircle2 }> = {
  success: { box: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: CheckCircle2 },
  error: { box: 'bg-red-50 border-red-200 text-red-900', icon: XCircle },
  warning: { box: 'bg-amber-50 border-amber-200 text-amber-900', icon: AlertTriangle },
  info: { box: 'bg-sky-50 border-sky-200 text-sky-900', icon: Info },
};

export function ToastContainer() {
  const toasts = useToastState();
  const { removeToast } = useToastActions();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 sm:w-96 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const cfg = styleMap[toast.type];
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${cfg.box}`}
          >
            <Icon className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs opacity-90">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dispensar aviso"
              className="rounded p-0.5 opacity-60 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
