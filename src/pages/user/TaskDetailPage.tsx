import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Info,
  ListOrdered,
  Send,
} from 'lucide-react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import {
  buildSystemTikTokTask,
  FIXED_TIKTOK_REWARD_COINS,
  SYSTEM_TIKTOK_TASK_ID,
} from '../../config/constants';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import type { ImgBBUploadResult } from '../../lib/imgbb';
import {
  coinsToRs,
  formatCoins,
  formatRemainingTime,
  formatRs,
  formatUserFacingError,
  isSafeAssetUrl,
  isSafeHttpUrl,
} from '../../lib/utils';
import { submitTaskProof } from '../../services/firestoreService';
import { CoinIcon } from '../../components/Illustrations';
import { ProofUploadBox } from '../../components/ProofUploadBox';
import { CardSkeleton } from '../../components/Skeletons';
import type { TaskItem, TaskSubmission, UserTask } from '../../types/models';

export const TaskDetailPage: React.FC = () => {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [taskData, setTaskData] = useState<{
    rawId: string;
    source: 'system' | 'admin' | 'user';
    title: string;
    description: string;
    instructions: string;
    targetUrl: string;
    category: string;
    rewardCoins: number;
    repeatable: boolean;
    iconUrl?: string;
    expiresAtMs?: number;
  } | null>(null);
  const [existingSub, setExistingSub] = useState<TaskSubmission | null>(null);
  const [proof, setProof] = useState<ImgBBUploadResult | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const loadTask = async () => {
      setLoading(true);
      try {
        if (taskId === SYSTEM_TIKTOK_TASK_ID) {
          const snap = await getDoc(doc(db, 'tasks', SYSTEM_TIKTOK_TASK_ID));
          const fallback = buildSystemTikTokTask();
          const merged = snap.exists()
            ? { ...fallback, ...(snap.data() as TaskItem) }
            : fallback;
          if (active && merged.status === 'active') {
            setTaskData({
              rawId: SYSTEM_TIKTOK_TASK_ID,
              source: 'system',
              title: merged.title,
              description: merged.description || '',
              instructions: merged.instructions,
              targetUrl: merged.targetUrl,
              category: merged.category,
              rewardCoins: FIXED_TIKTOK_REWARD_COINS,
              repeatable: Boolean(merged.repeatable),
              iconUrl:
                merged.iconUrl && isSafeAssetUrl(merged.iconUrl)
                  ? merged.iconUrl
                  : '',
            });
          }
        } else if (taskId.startsWith('ut_')) {
          const realId = taskId.slice(3);
          const snap = await getDoc(doc(db, 'userTasks', realId));
          if (snap.exists() && active) {
            const d = snap.data() as UserTask;
            const isExpired = Boolean(d.expiresAtMs && d.expiresAtMs <= Date.now());
            if (d.status === 'active' && !isExpired) {
              setTaskData({
                rawId: realId,
                source: 'user',
                title: d.title,
                description: `Community promoted task by ${d.creatorName}`,
                instructions: d.instructions,
                targetUrl: d.targetUrl,
                category: d.category,
                rewardCoins: d.rewardCoins,
                repeatable: false,
                expiresAtMs: d.expiresAtMs,
              });
            }
          }
        } else {
          const snap = await getDoc(doc(db, 'tasks', taskId));
          if (snap.exists() && active) {
            const d = snap.data() as TaskItem;
            setTaskData({
              rawId: snap.id,
              source: 'admin',
              title: d.title,
              description: d.description || '',
              instructions: d.instructions,
              targetUrl: d.targetUrl,
              category: d.category,
              rewardCoins: d.rewardCoins,
              repeatable: Boolean(d.repeatable),
              iconUrl: d.iconUrl,
            });
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadTask();
    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    if (!profile?.uid || !taskData?.rawId) return undefined;
    const q = query(
      collection(db, 'submissions'),
      where('userId', '==', profile.uid),
      where('taskId', '==', taskData.rawId)
    );
    const unsub = onSnapshot(q, (snap) => {
      if (!snap.empty) {
        const docs = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TaskSubmission, 'id'>),
          }))
          .sort((a, b) => {
            const aMs =
              typeof (a.createdAt as any)?.toMillis === 'function'
                ? (a.createdAt as any).toMillis()
                : 0;
            const bMs =
              typeof (b.createdAt as any)?.toMillis === 'function'
                ? (b.createdAt as any).toMillis()
                : 0;
            return bMs - aMs;
          });
        setExistingSub(docs[0]);
      } else {
        setExistingSub(null);
      }
    });
    return () => unsub();
  }, [profile?.uid, taskData?.rawId]);

  const instructionSteps = useMemo(() => {
    if (!taskData?.instructions) return [];
    return taskData.instructions
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\d+[\.\)\-:]\s*/, '').trim())
      .filter(Boolean);
  }, [taskData?.instructions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !taskData) return;
    if (!proof?.url) {
      showToast('Please upload your screenshot proof first.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await submitTaskProof({
        taskId: taskData.rawId,
        taskSource: taskData.source,
        taskTitle: taskData.title,
        rewardCoins: taskData.rewardCoins,
        repeatable: taskData.repeatable,
        user: profile,
        screenshotUrl: proof.url,
        thumbUrl: proof.thumbUrl,
        deleteUrl: proof.deleteUrl,
        note,
      });
      showToast('Proof submitted! Moved to Pending for Admin review.', 'success');
      navigate('/tasks?tab=pending');
    } catch (err: unknown) {
      showToast(formatUserFacingError(err, 'Failed to submit proof.', lang), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <CardSkeleton rows={3} />;

  if (!taskData) {
    return (
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <p className="text-base font-bold">Task not found or no longer active.</p>
        <button
          type="button"
          onClick={() => navigate('/tasks')}
          className="mt-4 rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-extrabold"
        >
          Back to Tasks
        </button>
      </div>
    );
  }

  const blockedDuplicate = Boolean(
    existingSub &&
      (existingSub.status === 'pending' ||
        (!taskData.repeatable && existingSub.status === 'approved'))
  );
  const timeLeft = formatRemainingTime(taskData.expiresAtMs, lang);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Top Action Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          data-no-direct-ad="true"
          onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/tasks'))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px] shadow-2xs"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tasks
        </button>

        <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-amber-700 dark:text-amber-300">
          <Info className="w-4 h-4 text-[#FF7A00]" />
          Task Instructions
        </span>
      </div>

      {/* Centered Hero Task Card */}
      <div className="rounded-3xl border-2 border-amber-300/90 dark:border-amber-700/70 bg-white dark:bg-slate-900 p-6 text-center space-y-3 shadow-xs">
        {taskData.iconUrl && isSafeAssetUrl(taskData.iconUrl) ? (
          <img
            src={taskData.iconUrl}
            alt={taskData.title}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-2xl object-cover mx-auto border border-slate-200 dark:border-slate-700 shadow-sm"
          />
        ) : (
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#071434] to-[#003893] text-amber-300 flex items-center justify-center mx-auto shadow-sm">
            <CheckSquare className="w-9 h-9" />
          </div>
        )}

        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {taskData.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {taskData.description || 'Follow every step below before uploading proof'}
            {timeLeft ? ` · ${timeLeft}` : ''}
          </p>
        </div>

        <div className="pt-1 flex flex-col items-center">
          <div className="inline-flex items-center gap-2 font-mono-num text-2xl sm:text-3xl font-extrabold text-amber-700 dark:text-amber-300">
            <CoinIcon className="w-7 h-7" />
            <span>+{formatCoins(taskData.rewardCoins)}</span>
            <span className="text-base font-bold text-slate-700 dark:text-slate-200">
              Coins
            </span>
          </div>
          <p className="text-xs font-mono-num font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
            Worth {formatRs(coinsToRs(taskData.rewardCoins, economy.coinsPerRupee))}
          </p>
        </div>
      </div>

      {/* Numbered Step-by-Step Instructions Card */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex items-center gap-2.5 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
          <ListOrdered className="w-5 h-5 text-[#FF7A00] shrink-0" />
          <h2>Simple steps to complete this task:</h2>
        </div>

        <ol className="space-y-3">
          {instructionSteps.map((step, idx) => (
            <li key={idx} className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#FF7A00] to-[#F59E0B] text-white font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                {idx + 1}
              </span>
              <span className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {step}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {/* Primary Action 1: Open Task Link */}
      {isSafeHttpUrl(taskData.targetUrl) && (
        <a
          href={taskData.targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] hover:brightness-105 text-white py-3.5 px-5 text-sm font-extrabold shadow-md shadow-orange-500/20 transition min-h-[52px]"
        >
          <ExternalLink className="w-4 h-4" />
          <span>1. Start Task (Open Link)</span>
        </a>
      )}

      {/* Primary Action 2: Submit Screenshot Proof */}
      {blockedDuplicate && existingSub ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 flex items-start gap-3 shadow-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white capitalize">
              Status: {existingSub.status}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {existingSub.status === 'pending'
                ? 'Waiting for Admin review before coins are credited.'
                : 'Task verified and coins credited to your balance!'}
            </p>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs"
        >
          {existingSub?.status === 'rejected' && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-700 dark:text-rose-300">
              <p className="font-bold">Previous proof was rejected</p>
              {existingSub.rejectionReason && (
                <p className="mt-0.5">Reason: {existingSub.rejectionReason}</p>
              )}
            </div>
          )}

          <ProofUploadBox
            label="2. Submit Proof (Upload Screenshot)"
            value={proof}
            onChange={setProof}
          />

          <div>
            <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Optional Note / Account Username
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={250}
              placeholder="e.g. Followed from @myusername"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !proof}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#10B981] hover:bg-emerald-600 text-white py-3.5 px-5 text-sm font-extrabold shadow-md shadow-emerald-500/20 transition min-h-[52px] disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? t('loading') : '2. Submit Proof for Review'}
          </button>
        </form>
      )}
    </div>
  );
};
