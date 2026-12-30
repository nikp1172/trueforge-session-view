import { X } from 'lucide-react';
import { useEffect } from 'react';
import type { DeckNotification } from '../storage/schemas';
import { StatusBadge } from './StatusBadge';

const TOAST_DURATION_MS = 8000;

interface ToastProps {
  toast: DeckNotification;
  onOpenSession: (sessionId: string) => void;
  onDismiss: (id: string) => void;
}

function Toast({ toast, onOpenSession, onDismiss }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [onDismiss, toast.id]);

  return (
    <li className="flex items-start gap-2 rounded-lg border border-line bg-panel p-3 shadow-lg">
      <button
        type="button"
        className="min-w-0 flex-1 cursor-pointer text-left"
        onClick={() => onOpenSession(toast.sessionId)}
      >
        <StatusBadge status={toast.status} />
        <span className="block truncate text-sm">{toast.sessionTitle}</span>
      </button>
      <button
        type="button"
        className="button button-quiet h-7 px-1.5"
        aria-label="Dismiss"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={15} aria-hidden />
      </button>
    </li>
  );
}

interface ToastStackProps extends Omit<ToastProps, 'toast'> {
  toasts: DeckNotification[];
}

export function ToastStack({ toasts, onOpenSession, onDismiss }: ToastStackProps) {
  return (
    <ul aria-live="polite" className="fixed right-4 bottom-4 z-40 w-80 space-y-2">
      {toasts.map(toast => (
        <Toast key={toast.id} toast={toast} onOpenSession={onOpenSession} onDismiss={onDismiss} />
      ))}
    </ul>
  );
}
