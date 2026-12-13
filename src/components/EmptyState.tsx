import React from 'react';
import { EmptyStateIllustration } from './Illustrations';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action }) => (
  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center flex flex-col items-center">
    <EmptyStateIllustration className="w-24 h-24" />
    <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">{title}</h3>
    {description && (
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">{description}</p>
    )}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
