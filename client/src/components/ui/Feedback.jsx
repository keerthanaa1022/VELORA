import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';

export function LoadingState({ message = 'Curating your experience...' }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center py-16 text-velora-sage">
      <Loader2 className="h-8 w-8 animate-spin text-velora-emerald dark:text-velora-sand" aria-hidden="true" />
      <p className="mt-3 text-sm tracking-wide">{message}</p>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, description, action = null }) {
  return (
    <div className="card-luxury flex flex-col items-center justify-center px-6 py-14 text-center">
      <Icon className="h-10 w-10 text-velora-sage" aria-hidden="true" />
      <h3 className="mt-4 font-heading text-xl text-velora-emerald dark:text-velora-ivory">{title}</h3>
      {description && <p className="mt-2 max-w-md text-sm text-velora-sage">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorAlert({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-sm border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-xs font-bold underline">
          Dismiss
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="flex items-start justify-between gap-3 rounded-sm border border-velora-sage bg-velora-soft-sage/40 px-4 py-3 text-sm text-velora-emerald dark:border-velora-sage dark:bg-velora-emerald/30 dark:text-velora-ivory"
    >
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-velora-emerald dark:text-velora-sand" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-xs font-bold underline">
          Close
        </button>
      )}
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', onConfirm, onCancel, loading = false }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="card-luxury w-full max-w-md p-6">
        <h3 id="confirm-dialog-title" className="font-heading text-xl text-velora-emerald dark:text-velora-ivory">
          {title}
        </h3>
        <p className="mt-2 text-sm text-velora-charcoal dark:text-velora-soft-sage">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onCancel} className="btn-ghost" disabled={loading}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="btn-primary" disabled={loading}>
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
