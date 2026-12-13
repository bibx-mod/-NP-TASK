import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { isSafeHttpUrl } from '../lib/utils';

interface PaymentReceiverCardProps {
  method?: 'esewa' | 'khalti';
}

export const PaymentReceiverCard: React.FC<PaymentReceiverCardProps> = ({ method = 'esewa' }) => {
  const { lang } = useI18n();
  const { payment } = useSettings();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const isKhalti = method === 'khalti';
  const methodLabel = isKhalti ? 'Khalti' : 'eSewa';
  const receiverId = isKhalti ? payment.khaltiId || '' : payment.esewaId || '';
  const receiverName = isKhalti
    ? payment.khaltiAccountName || 'Np Task Admin'
    : payment.esewaAccountName || 'Np Task Admin';
  const receiverQr = isKhalti ? payment.khaltiQrUrl || '' : payment.esewaQrUrl || '';

  const handleCopy = async () => {
    if (!receiverId) return;
    try {
      await navigator.clipboard.writeText(receiverId);
      setCopied(true);
      showToast(
        lang === 'ne' ? `${methodLabel} नम्बर कपी भयो` : `${methodLabel} number copied`,
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy failed. Please copy manually.', 'error');
    }
  };

  const handleDownloadQr = async () => {
    if (!receiverQr || !isSafeHttpUrl(receiverQr)) return;
    setDownloading(true);
    try {
      const res = await fetch(receiverQr, { mode: 'cors' });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `np-task-${method}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(lang === 'ne' ? 'QR डाउनलोड भयो' : 'QR downloaded', 'success');
    } catch {
      const a = document.createElement('a');
      a.href = receiverQr;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = `np-task-${method}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
        isKhalti
          ? 'border-purple-200 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/20'
          : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode
            className={`w-4 h-4 ${
              isKhalti
                ? 'text-purple-700 dark:text-purple-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          />
          <p
            className={`text-sm font-bold ${
              isKhalti
                ? 'text-purple-950 dark:text-purple-200'
                : 'text-emerald-950 dark:text-emerald-200'
            }`}
          >
            {lang === 'ne'
              ? `आधिकारिक भुक्तानी विवरण (${methodLabel})`
              : `Official Payment Receiver (${methodLabel})`}
          </p>
        </div>
      </div>

      {receiverId ? (
        <div
          className={`rounded-xl bg-white dark:bg-slate-900 border p-3.5 flex items-center justify-between gap-3 ${
            isKhalti
              ? 'border-purple-200/70 dark:border-slate-800'
              : 'border-emerald-200/70 dark:border-slate-800'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              {receiverName}
            </p>
            <p className="text-base font-extrabold font-mono-num text-slate-900 dark:text-white truncate mt-0.5">
              {receiverId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className={`inline-flex items-center gap-1.5 rounded-xl text-white px-3.5 py-2 text-xs font-bold shrink-0 min-h-[38px] transition ${
              isKhalti
                ? 'bg-[#5C2D91] hover:bg-[#4a2376]'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? (lang === 'ne' ? 'कपी भयो' : 'Copied') : (lang === 'ne' ? 'नम्बर कपी' : 'Copy Number')}
          </button>
        </div>
      ) : (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {lang === 'ne'
            ? `एडमिनले अहिलेसम्म ${methodLabel} नम्बर राख्नुभएको छैन।`
            : `Admin has not configured a ${methodLabel} number yet.`}
        </p>
      )}

      {receiverQr && isSafeHttpUrl(receiverQr) && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <img
            src={receiverQr}
            alt={`Admin ${methodLabel} QR Code`}
            referrerPolicy="no-referrer"
            className="w-44 h-44 rounded-2xl object-contain bg-white p-2 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
          />
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadQr()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold min-h-[40px] hover:opacity-90 transition disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading
                ? lang === 'ne'
                  ? 'डाउनलोड हुँदैछ...'
                  : 'Downloading...'
                : lang === 'ne'
                ? 'QR कोड डाउनलोड गर्नुहोस्'
                : 'Download QR Code'}
            </button>
            <a
              href={receiverQr}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003893] dark:text-blue-400 hover:underline ml-2"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'ठूलो हेर्नुहोस्' : 'Open Full'}
            </a>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        {lang === 'ne' ? payment.paymentInstructionsNe : payment.paymentInstructionsEn}
      </p>
    </div>
  );
};

