import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Link2 } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import { coinsToRs, formatCoins, formatRs, formatUserFacingError } from '../lib/utils';
import { claimShortLinkWithKey } from '../services/firestoreService';
import { CoinIcon } from './Illustrations';
import { EmptyState } from './EmptyState';
import { CardSkeleton } from './Skeletons';
import type { ShortLinkClaim, ShortLinkItem } from '../types/models';

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as any).toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any).seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export const CompleteLinksPanel: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [links, setLinks] = useState<ShortLinkItem[]>([]);
  const [claimsMap, setClaimsMap] = useState<Record<string, ShortLinkClaim>>({});
  const [keysByLink, setKeysByLink] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const qLinks = query(collection(db, 'shortLinks'), where('active', '==', true));
    const unsubLinks = onSnapshot(
      qLinks,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortLinkItem, 'id'>) }))
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setLinks(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsubLinks();
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    const qClaims = query(collection(db, 'linkClaims'), where('userId', '==', profile.uid));
    const unsubClaims = onSnapshot(
      qClaims,
      (snap) => {
        const map: Record<string, ShortLinkClaim> = {};
        snap.docs.forEach((d) => {
          const item = { id: d.id, ...(d.data() as Omit<ShortLinkClaim, 'id'>) };
          map[item.linkId] = item;
        });
        setClaimsMap(map);
      },
      () => setClaimsMap({})
    );
    return () => unsubClaims();
  }, [profile?.uid]);

  const handleClaim = async (e: React.FormEvent, link: ShortLinkItem) => {
    e.preventDefault();
    if (!profile || submittingId) return;
    const enteredKey = (keysByLink[link.id] || '').trim();
    if (!enteredKey) {
      showToast(
        lang === 'ne' ? 'कृपया लिङ्कबाट प्राप्त कि (Key) हाल्नुहोस्।' : 'Please enter the key first.',
        'error'
      );
      return;
    }
    setSubmittingId(link.id);
    try {
      const res = await claimShortLinkWithKey({
        user: profile,
        link,
        submittedKey: enteredKey,
      });
      setKeysByLink((prev) => ({ ...prev, [link.id]: '' }));
      showToast(
        lang === 'ne'
          ? `बधाई छ! +${res.rewardCoins} सिक्का खातामा थपियो।`
          : `Verified! +${res.rewardCoins} coins added to your wallet.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        formatUserFacingError(
          err,
          lang === 'ne' ? 'प्रमाणीकरण असफल भयो। कृपया कि जाँच गर्नुहोस्।' : 'Verification failed. Check your key.',
          lang
        ),
        'error'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  if (loading) {
    return <CardSkeleton rows={3} />;
  }

  if (links.length === 0) {
    return (
      <EmptyState
        title={t('noCompleteLinksTitle')}
        description={t('noCompleteLinksDesc')}
      />
    );
  }

  return (
    <div className="space-y-4">
      {links.map((link, idx) => {
        const claim = claimsMap[link.id];
        const isClaimed = Boolean(claim?.credited);
        const keyInput = keysByLink[link.id] || '';
        const isBusy = submittingId === link.id;

        return (
          <div
            key={link.id}
            className={`rounded-2xl border p-4 sm:p-5 bg-white dark:bg-slate-900 space-y-4 transition ${
              isClaimed
                ? 'border-emerald-200 dark:border-emerald-900/60'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            {/* Top row: Link details + Open Link CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#003893] dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Link2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num font-bold text-[#003893] dark:text-blue-400">
                      Link #{idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono-num font-bold text-amber-600 dark:text-amber-400">
                      <CoinIcon className="w-3.5 h-3.5" />
                      +{formatCoins(link.rewardCoins)} {t('coins')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {formatRs(coinsToRs(link.rewardCoins, economy.coinsPerRupee))}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white break-words">
                    {link.title}
                  </h3>
                  {link.description && (
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 break-words">
                      {link.description}
                    </p>
                  )}
                </div>
              </div>

              <a
                href={link.shortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-4 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] shrink-0 transition"
              >
                <ExternalLink className="w-4 h-4" />
                {lang === 'ne' ? 'लिङ्क खोल्नुहोस्' : 'Open Link'}
              </a>
            </div>

            {/* Dedicated Key Entry Box Directly Below This Link */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              {isClaimed ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3 text-emerald-800 dark:text-emerald-200">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('linkClaimedBadge')}</span>
                  </div>
                  <span className="font-mono-num text-xs sm:text-sm font-extrabold">
                    +{formatCoins(link.rewardCoins)} {t('coins')}
                  </span>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleClaim(e, link)}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <div className="relative flex-1 min-w-0">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={keyInput}
                      onChange={(e) =>
                        setKeysByLink((prev) => ({
                          ...prev,
                          [link.id]: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder={t('enterKeyPlaceholder')}
                      maxLength={64}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm font-mono-num uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#003893] min-h-[44px]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isBusy || !keyInput.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] disabled:opacity-50 shrink-0 transition"
                  >
                    {isBusy ? t('loading') : t('verifyAndClaim')}
                  </button>
                </form>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
