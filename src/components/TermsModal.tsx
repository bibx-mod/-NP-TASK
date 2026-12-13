import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { BrandMark } from './BrandMark';

interface TermsModalProps {
  onAccept: () => Promise<void> | void;
}

export const TermsModal: React.FC<TermsModalProps> = ({ onAccept }) => {
  const { lang, setLang, t } = useI18n();
  const { app, texts } = useSettings();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleContinue = async () => {
    if (!checked) {
      setError(t('mustAcceptTerms'));
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onAccept();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="dhaka-strip w-full" />
        <div className="p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandMark size={40} className="rounded-full" />
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'ne' ? texts.termsTitleNe : texts.termsTitleEn}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {app.appName || 'Np Task'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                  lang === 'en'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ne')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                  lang === 'ne'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                नेपाली
              </button>
            </div>
          </div>

          <div className="mt-4 max-h-64 overflow-y-auto rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
            {lang === 'ne' ? texts.termsBodyNe : texts.termsBodyEn}
          </div>

          <label className="mt-4 flex items-start gap-3 cursor-pointer select-none min-h-[44px] py-1">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
                if (e.target.checked) setError('');
              }}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-[#DC143C] focus:ring-[#DC143C]"
            />
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t('termsCheckbox')}
            </span>
          </label>

          {error && (
            <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleContinue}
            className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white py-3 px-4 text-sm font-semibold transition min-h-[48px] disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? t('loading') : t('acceptAndContinue')}
          </button>
        </div>
      </div>
    </div>
  );
};
