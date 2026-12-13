import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  PauseCircle,
  PlayCircle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import { formatCoins, formatTimestamp } from '../../lib/utils';
import {
  deleteShortLink,
  generateShortLinkKey,
  toggleShortLinkActive,
  upsertShortLink,
} from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { ShortLinkClaim, ShortLinkItem, ShortLinkSecret } from '../../types/models';

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as any).toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any).seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export const AdminCompleteLinksPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [links, setLinks] = useState<ShortLinkItem[]>([]);
  const [secretsMap, setSecretsMap] = useState<Record<string, ShortLinkSecret>>({});
  const [claimsCountByLink, setClaimsCountByLink] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [secretKey, setSecretKey] = useState(() => generateShortLinkKey());
  const [rewardCoins, setRewardCoins] = useState(50);
  const [shortUrl, setShortUrl] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const u1 = onSnapshot(
      collection(db, 'shortLinks'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortLinkItem, 'id'>) }))
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setLinks(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const u2 = onSnapshot(
      collection(db, 'shortLinkSecrets'),
      (snap) => {
        const map: Record<string, ShortLinkSecret> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as ShortLinkSecret;
        });
        setSecretsMap(map);
      },
      () => setSecretsMap({})
    );

    const u3 = onSnapshot(
      collection(db, 'linkClaims'),
      (snap) => {
        const counts: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const c = d.data() as ShortLinkClaim;
          if (c.credited) {
            counts[c.linkId] = (counts[c.linkId] || 0) + 1;
          }
        });
        setClaimsCountByLink(counts);
      },
      () => setClaimsCountByLink({})
    );

    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSecretKey(generateShortLinkKey());
    setRewardCoins(50);
    setShortUrl('');
    setDescription('');
    setActive(true);
  };

  const handleCopy = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      showToast('Copied!', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === idKey ? null : prev)), 1800);
    } catch {
      showToast('Copy failed. Please copy manually.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSaving(true);
    try {
      await upsertShortLink({
        linkId: editingId || undefined,
        title,
        description,
        shortUrl,
        rewardCoins,
        secretKey,
        active,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(
        editingId ? 'Complete Link updated!' : 'Complete Link saved & published!',
        'success'
      );
      resetForm();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save Complete Link.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item: ShortLinkItem) => {
    const sec = secretsMap[item.id];
    setEditingId(item.id);
    setTitle(item.title);
    setSecretKey(sec?.secretKey || generateShortLinkKey());
    setRewardCoins(item.rewardCoins);
    setShortUrl(item.shortUrl);
    setDescription(item.description || '');
    setActive(item.active);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggle = async (item: ShortLinkItem) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    try {
      await toggleShortLinkActive({
        linkId: item.id,
        active: !item.active,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(item.active ? 'Link paused.' : 'Link activated.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update status.', 'error');
    }
  };

  const handleDelete = async (item: ShortLinkItem) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    try {
      await deleteShortLink(item.id, firebaseUser.uid, firebaseUser.email);
      if (editingId === item.id) resetForm();
      showToast('Complete Link deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete link.', 'error');
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Manage Complete Link
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Generate a unique secret key, place it at the destination of your link shortener, paste the short URL below, and set the token/coin reward. Each user can claim each link only once.
        </p>
      </div>

      {/* Create / Edit Complete Link Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#003893] dark:text-blue-400" />
            {editingId ? 'Edit Complete Link' : 'Create New Complete Link'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {/* Step 1: Secret Key Generator */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              1. Generate Key (put this key inside your shortened link destination)
            </label>
            <button
              type="button"
              onClick={() => setSecretKey(generateShortLinkKey())}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-2 text-xs font-extrabold min-h-[38px]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate Key
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              required
              minLength={3}
              maxLength={64}
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              placeholder="NPT-XXXX-XXXX"
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono-num font-bold tracking-wider uppercase"
            />
            <button
              type="button"
              onClick={() => void handleCopy(secretKey, 'form-key')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-semibold shrink-0 min-h-[44px]"
            >
              {copiedId === 'form-key' ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copiedId === 'form-key' ? 'Copied' : 'Copy Key'}
            </button>
          </div>
        </div>

        {/* Step 2: Title & Token Reward */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              2. Link Title
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Visit Sponsor Link #1 & Get Key"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Token / Coin Reward
            </label>
            <input
              type="number"
              required
              min={1}
              max={1000000}
              value={rewardCoins}
              onChange={(e) => setRewardCoins(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
        </div>

        {/* Step 3: Add Your URL */}
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            3. Add Your URL (Shortened Link)
          </label>
          <input
            type="url"
            required
            value={shortUrl}
            onChange={(e) => setShortUrl(e.target.value)}
            placeholder="https://your-shortener-link.com/..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Instructions / Note (optional)
          </label>
          <input
            type="text"
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Open link, complete verification steps, and paste the key below."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Active (visible to users immediately)
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-6 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingId ? 'Update Complete Link' : 'Save Complete Link'}
          </button>
        </div>
      </form>

      {/* Existing Complete Links List */}
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
          Published Complete Links ({links.length})
        </h2>

        {loading ? (
          <CardSkeleton rows={3} />
        ) : links.length === 0 ? (
          <EmptyState
            title="No Complete Links added yet"
            description="Create your first link shortener challenge above with a generated secret key and coin reward."
          />
        ) : (
          <div className="space-y-3">
            {links.map((item) => {
              const sec = secretsMap[item.id];
              const isRevealed = Boolean(revealedIds[item.id]);
              const claimedUsers = claimsCountByLink[item.id] || 0;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2 text-xs">
                        <span
                          className={`font-bold px-2 py-0.5 rounded-md ${
                            item.active
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {item.active ? 'Active' : 'Paused'}
                        </span>
                        <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
                          +{formatCoins(item.rewardCoins)} coins
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono-num text-slate-600 dark:text-slate-300">
                          {claimedUsers} claimed
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-slate-400">{formatTimestamp(item.createdAt)}</span>
                      </div>

                      <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white break-words">
                        {item.title}
                      </h3>

                      <a
                        href={item.shortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs text-[#003893] dark:text-blue-400 hover:underline break-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        {item.shortUrl}
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggle(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold min-h-[38px]"
                      >
                        {item.active ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
                            Pause
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5 text-emerald-500" />
                            Activate
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold min-h-[38px]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-2 text-xs font-semibold min-h-[38px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {/* Secret Key Row */}
                  {sec?.secretKey && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2 font-mono-num">
                        <KeyRound className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="text-slate-500">Secret Key:</span>
                        <span className="font-bold text-slate-900 dark:text-white tracking-wider">
                          {isRevealed ? sec.secretKey : '••••••••••••'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 font-semibold"
                        >
                          {isRevealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {isRevealed ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(sec.secretKey, item.id)}
                          className="inline-flex items-center gap-1 text-[#003893] dark:text-blue-400 font-semibold"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === item.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
