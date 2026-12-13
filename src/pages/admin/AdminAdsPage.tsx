import React, { useEffect, useRef, useState } from 'react';
import { Edit3, ExternalLink, Film, Link as LinkIcon, Plus, Trash2, UploadCloud, X } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { uploadVideoToFirebaseStorage } from '../../lib/firebaseStorage';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { deleteAd, upsertAd } from '../../services/firestoreService';
import { formatCoins, isSafeHttpUrl } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { AdItem, AdPlacement } from '../../types/models';

export const AdminAdsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [ads, setAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const [type, setType] = useState<'video' | 'link'>('video');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [placement, setPlacement] = useState<AdPlacement>('all');
  const [durationSec, setDurationSec] = useState<number>(30);
  const [active, setActive] = useState(true);

  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'ads'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdItem, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const openCreate = () => {
    setEditingId(undefined);
    setType('video');
    setTitle('');
    setDescription('');
    setMediaUrl('');
    setCtaUrl('');
    setPlacement('all');
    setDurationSec(30);
    setActive(true);
    setUploadPct(0);
    setModalOpen(true);
  };

  const openEdit = (ad: AdItem) => {
    setEditingId(ad.id);
    setType(ad.type);
    setTitle(ad.title);
    setDescription(ad.description || '');
    setMediaUrl(ad.mediaUrl || '');
    setCtaUrl(ad.ctaUrl || '');
    setPlacement(ad.placement || 'all');
    setDurationSec(ad.durationSec || 30);
    setActive(ad.active);
    setUploadPct(0);
    setModalOpen(true);
  };

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    setUploadPct(5);
    try {
      const url = await uploadVideoToFirebaseStorage(file, setUploadPct);
      setMediaUrl(url);
      showToast('Video uploaded to Firebase Storage successfully!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Video upload failed.', 'error');
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    if (title.trim().length < 2) {
      showToast('Title must be at least 2 characters.', 'error');
      return;
    }
    if (type === 'video' && !isSafeHttpUrl(mediaUrl)) {
      showToast('Upload a video or enter a valid MP4 URL.', 'error');
      return;
    }
    if (type === 'link' && !isSafeHttpUrl(ctaUrl)) {
      showToast('Enter a valid destination URL for link ad.', 'error');
      return;
    }

    setSaving(true);
    try {
      await upsertAd({
        adId: editingId,
        data: {
          type,
          title,
          description,
          mediaUrl: type === 'video' ? mediaUrl : '',
          ctaUrl,
          placement,
          durationSec,
          active,
        },
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      setModalOpen(false);
      showToast(editingId ? 'Ad updated.' : 'Ad published.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save ad.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    try {
      await deleteAd(id, firebaseUser.uid, firebaseUser.email);
      showToast('Ad deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Ads Manager (Video &amp; Link)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload video ads directly from your phone gallery to Firebase Storage or publish link ads.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] text-white px-4 py-2.5 text-sm font-bold min-h-[44px] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New Ad
        </button>
      </div>

      {loading ? (
        <CardSkeleton rows={3} />
      ) : ads.length === 0 ? (
        <EmptyState
          title="No sponsored ads yet"
          description="Create a video or link ad to display in the user app."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-semibold"
            >
              Create Ad
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ads.map((ad) => (
            <div
              key={ad.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
            >
              {ad.type === 'video' && ad.mediaUrl && (
                <div className="aspect-video bg-black">
                  <video
                    src={ad.mediaUrl}
                    controls
                    preload="metadata"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    {ad.type === 'video' ? (
                      <Film className="w-3.5 h-3.5 text-[#DC143C]" />
                    ) : (
                      <LinkIcon className="w-3.5 h-3.5 text-[#003893] dark:text-blue-400" />
                    )}
                    <span className="uppercase font-bold text-slate-600 dark:text-slate-300">
                      {ad.type}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="uppercase text-slate-500 dark:text-slate-400">
                      {ad.placement || 'all'} ({ad.durationSec || 30}s)
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-bold ${
                        ad.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {ad.active ? 'Active' : 'Inactive'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono-num text-slate-500 dark:text-slate-400">
                      {formatCoins(ad.clicks)} clicks
                    </span>
                  </div>

                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{ad.title}</h2>
                  {ad.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{ad.description}</p>
                  )}
                  {ad.ctaUrl && (
                    <a
                      href={ad.ctaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#003893] dark:text-blue-400 hover:underline break-all"
                    >
                      {ad.ctaUrl} <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEdit(ad)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(ad.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-2 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">{editingId ? 'Edit Ad' : 'Create Ad'}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setType('video')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    type === 'video' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Video Ad
                </button>
                <button
                  type="button"
                  onClick={() => setType('link')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    type === 'link' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Link Ad
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Ad Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              {type === 'video' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-500">
                    Upload Video from Gallery (Max 25 MB, 65s) or Paste MP4 URL
                  </label>
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={(e) => void handleVideoFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingVideo}
                    onClick={() => videoInputRef.current?.click()}
                    className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 hover:border-[#003893]"
                  >
                    <UploadCloud className="w-4 h-4 text-[#003893] dark:text-blue-400" />
                    {uploadingVideo ? `Uploading to Firebase Storage... ${uploadPct}%` : 'Choose Video from Device / Gallery'}
                  </button>
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://firebasestorage.googleapis.com/... or direct MP4 URL"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Destination CTA Link {type === 'video' ? '(optional)' : '(required)'}
                </label>
                <input
                  type="url"
                  required={type === 'link'}
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Placement
                  </label>
                  <select
                    value={placement}
                    onChange={(e) => setPlacement(e.target.value as AdPlacement)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="all">All Sections</option>
                    <option value="watch">Watch Ad Section</option>
                    <option value="checkin">Daily Check-in Gate</option>
                    <option value="profile">Profile Page</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Watch Duration Preset
                  </label>
                  <select
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold font-mono-num"
                  >
                    <option value={30}>30 Seconds (Sponsor Ad)</option>
                    <option value={60}>60 Seconds (1-Min Video Ad)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Show actively in user app
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingVideo}
                  className="rounded-xl bg-[#003893] text-white px-5 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Ad'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
