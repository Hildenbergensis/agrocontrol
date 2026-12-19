import React from 'react';

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-agro-50 text-agro-700">
        {icon}
      </div>
      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-xs sm:text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
