import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { generateUuid } from '../lib/format';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

interface ToastActionsValue {
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
}

const ToastStateContext = createContext<ToastMessage[]>([]);
const ToastActionsContext = createContext<ToastActionsValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = generateUuid();
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      const timer = window.setTimeout(() => removeToast(id), 4500);
      timersRef.current.set(id, timer);
    },
    [removeToast],
  );

  const actions = useMemo<ToastActionsValue>(
    () => ({ addToast, removeToast }),
    [addToast, removeToast],
  );

  return (
    <ToastActionsContext.Provider value={actions}>
      <ToastStateContext.Provider value={toasts}>{children}</ToastStateContext.Provider>
    </ToastActionsContext.Provider>
  );
}

export function useToastActions(): ToastActionsValue {
  const ctx = useContext(ToastActionsContext);
  if (!ctx) {
    throw new Error('useToastActions deve ser utilizado dentro de ToastProvider.');
  }
  return ctx;
}

export function useToastState(): ToastMessage[] {
  return useContext(ToastStateContext);
}
