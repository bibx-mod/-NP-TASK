import React from 'react';
import { Link2 } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { CompleteLinksPanel } from '../../components/CompleteLinksPanel';
import { BannerAdWidget } from '../../components/BannerAdWidget';

export const CompleteLinksPage: React.FC = () => {
  const { t } = useI18n();

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#003893] dark:text-blue-400 flex items-center justify-center shrink-0">
          <Link2 className="w-6 h-6" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('completeLinksTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('completeLinksSubtitle')}
          </p>
        </div>
      </div>

      <CompleteLinksPanel />
      <BannerAdWidget size="banner" />
    </div>
  );
};
