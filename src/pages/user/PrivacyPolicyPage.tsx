import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Lock, MessageSquare, ShieldCheck } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';

export const PrivacyPolicyPage: React.FC = () => {
  const { lang } = useI18n();
  const { app, texts } = useSettings();

  const privacyBody = lang === 'ne' ? texts.privacyBodyNe : texts.privacyBodyEn;

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>
        <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
          Privacy Policy
        </span>
      </div>

      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {app.appName || 'Np Task'} Privacy Policy
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              How we collect, protect, and use your account information
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
          {privacyBody}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#003893] dark:text-blue-400" />
              Authentication &amp; Wallet Security
            </p>
            <p className="leading-relaxed">
              Sign-in uses verified Google authentication via Firebase. Your eSewa or Khalti payout ID is used solely for processing requested withdrawals.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              Questions or Data Support
            </p>
            <p className="leading-relaxed">
              Need assistance with your account or proof reviews? Message our team directly inside Help &amp; Support.
            </p>
          </div>
        </div>

        <div className="pt-2">
          <Link
            to="/messages"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-xs font-extrabold shadow-sm min-h-[44px]"
          >
            <MessageSquare className="w-4 h-4" />
            Contact Help &amp; Support
          </Link>
        </div>
      </div>
    </div>
  );
};
