import React, { useEffect, useState } from 'react';
import { CheckSquare, Edit3, Lock, Plus, Trash2, Upload, X } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  FIXED_TIKTOK_REWARD_COINS,
  SYSTEM_TIKTOK_TASK_ID,
} from '../../config/constants';
import { db } from '../../lib/firebase';
import { uploadScreenshotToImgBB } from '../../lib/imgbb';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { deleteAdminTask, upsertAdminTask } from '../../services/firestoreService';
import { formatCoins, isSafeAssetUrl, isSafeHttpUrl } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { TaskCategory, TaskItem, TaskStatus } from '../../types/models';

const CATEGORIES: TaskCategory[] = ['follow', 'like', 'subscribe', 'install', 'share', 'other'];

export const AdminTasksPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { integrations } = useSettings();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [category, setCategory] = useState<TaskCategory>('follow');
  const [rewardCoins, setRewardCoins] = useState(50);
  const [maxCompletions, setMaxCompletions] = useState(0);
  const [repeatable, setRepeatable] = useState(false);
  const [priority, setPriority] = useState(0);
  const [status, setStatus] = useState<TaskStatus>('active');
  const [expiresAt, setExpiresAt] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'tasks'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
          .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        setTasks(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const openCreate = () => {
    setEditingId(undefined);
    setTitle('');
    setDescription('');
    setInstructions('');
    setTargetUrl('');
    setIconUrl('');
    setCategory('follow');
    setRewardCoins(50);
    setMaxCompletions(0);
    setRepeatable(false);
    setPriority(0);
    setStatus('active');
    setExpiresAt('');
    setModalOpen(true);
  };

  const openEdit = (tItem: TaskItem) => {
    const isLockedSystem = tItem.id === SYSTEM_TIKTOK_TASK_ID;
    setEditingId(tItem.id);
    setTitle(tItem.title);
    setDescription(tItem.description || '');
    setInstructions(tItem.instructions);
    setTargetUrl(tItem.targetUrl);
    setIconUrl(tItem.iconUrl || '');
    setCategory(tItem.category);
    setRewardCoins(isLockedSystem ? FIXED_TIKTOK_REWARD_COINS : tItem.rewardCoins);
    setMaxCompletions(tItem.maxCompletions || 0);
    setRepeatable(Boolean(tItem.repeatable));
    setPriority(tItem.priority ?? 0);
    setStatus(isLockedSystem ? 'active' : tItem.status);
    setExpiresAt(tItem.expiresAt || '');
    setModalOpen(true);
  };

  const handleUploadIcon = async (file: File) => {
    setUploadingIcon(true);
    try {
      const res = await uploadScreenshotToImgBB(file, {
        apiKey: integrations.imgbbApiKey,
        endpoint: integrations.imgbbEndpoint,
      });
      setIconUrl(res.url);
      showToast('Task thumbnail uploaded!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    if (title.trim().length < 2 || instructions.trim().length < 2) {
      showToast('Title and instructions must be at least 2 characters.', 'error');
      return;
    }
    if (!isSafeHttpUrl(targetUrl)) {
      showToast('Enter a valid https:// or http:// target URL.', 'error');
      return;
    }

    const isLockedSystem = editingId === SYSTEM_TIKTOK_TASK_ID;

    setSaving(true);
    try {
      await upsertAdminTask({
        taskId: editingId,
        data: {
          title,
          description,
          instructions,
          targetUrl,
          iconUrl,
          category,
          rewardCoins: isLockedSystem ? FIXED_TIKTOK_REWARD_COINS : rewardCoins,
          maxCompletions,
          repeatable,
          priority,
          status: isLockedSystem ? 'active' : status,
          expiresAt,
        },
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      setModalOpen(false);
      showToast(editingId ? 'Task updated.' : 'New task created.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save task.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirmId || !firebaseUser?.uid || !firebaseUser?.email) return;
    try {
      await deleteAdminTask(deleteConfirmId, firebaseUser.uid, firebaseUser.email);
      setDeleteConfirmId(null);
      showToast('Task deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Tasks Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create, edit, or delete official tasks (lower priority number appears higher).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-4 py-2.5 text-sm font-bold min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create Task
          </button>
        </div>
      </div>

      {/* Official Admin Tasks */}
      {loading ? (
        <CardSkeleton rows={3} />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No official tasks yet"
          description="Create your first task to let Np Task users earn coins."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-semibold"
            >
              Create Task
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => {
            const isLockedSystem = task.id === SYSTEM_TIKTOK_TASK_ID;
            const displayCoins = isLockedSystem ? FIXED_TIKTOK_REWARD_COINS : task.rewardCoins;
            const thumb =
              task.iconUrl && isSafeAssetUrl(task.iconUrl)
                ? task.iconUrl
                : '';
            return (
              <div
                key={task.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={task.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#003893] dark:text-blue-400 flex items-center justify-center shrink-0">
                      <CheckSquare className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-bold capitalize ${
                          task.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {task.status}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="capitalize text-slate-500 dark:text-slate-400">{task.category}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
                        +{formatCoins(displayCoins)} coins
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-num text-slate-500 dark:text-slate-400">
                        {task.completedCount}
                        {task.maxCompletions ? `/${task.maxCompletions}` : ''} done
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-num text-slate-500 dark:text-slate-400">
                        Priority {task.priority ?? 0}
                      </span>
                      {task.repeatable && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-[#003893] dark:text-blue-400 font-semibold">Repeatable</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {task.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{task.targetUrl}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {isLockedSystem ? (
                    <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <Lock className="w-3.5 h-3.5" />
                      Permanent
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(task.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-2 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingId ? 'Edit Official Task' : 'Create Official Task'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Task Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TaskCategory)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm capitalize"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={editingId === SYSTEM_TIKTOK_TASK_ID ? 'active' : status}
                    disabled={editingId === SYSTEM_TIKTOK_TASK_ID}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm capitalize disabled:opacity-60"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="expired">Expired</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Target URL
                </label>
                <input
                  type="url"
                  required
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Task Image / Thumbnail URL (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={iconUrl}
                    onChange={(e) => setIconUrl(e.target.value)}
                    placeholder="https://... or /assets/..."
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingIcon ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadIcon(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {editingId === SYSTEM_TIKTOK_TASK_ID ? 'Coins (Fixed 50)' : 'Reward Coins'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    disabled={editingId === SYSTEM_TIKTOK_TASK_ID}
                    value={editingId === SYSTEM_TIKTOK_TASK_ID ? FIXED_TIKTOK_REWARD_COINS : rewardCoins}
                    onChange={(e) => setRewardCoins(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Max Claims (0=∞)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={maxCompletions}
                    onChange={(e) => setMaxCompletions(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Priority Order
                  </label>
                  <input
                    type="number"
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Short Description (optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Step-by-Step Instructions
                </label>
                <textarea
                  rows={3}
                  required
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={repeatable}
                  onChange={(e) => setRepeatable(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Allow users to repeat this task multiple times
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#003893] text-white px-5 py-2.5 text-xs font-bold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-bold">Delete Official Task?</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Existing submissions remain in history, but users will no longer see this task.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
