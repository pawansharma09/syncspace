import React from 'react';
import { useBoardStore } from '../store/useBoardStore';

export const Toast: React.FC = () => {
  const { toast } = useBoardStore();
  if (!toast) return null;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="animate-toast pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-slate-700/20 bg-slate-900/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md dark:border-slate-600/50 dark:bg-white/95 dark:text-slate-900"
    >
      {toast.message}
    </div>
  );
};
