import React, { useEffect, useState } from 'react';
import { ExternalLink, PlayCircle } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { isSafeHttpUrl } from '../lib/utils';
import { trackAdClick } from '../services/firestoreService';
import type { AdItem, AdPlacement } from '../types/models';

export const AdCarousel: React.FC<{
  limitCount?: number;
  placement?: AdPlacement;
}> = ({ limitCount = 5, placement }) => {
  const [ads, setAds] = useState<AdItem[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'ads'), where('active', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdItem, 'id'>) }))
          .filter((ad) => !placement || !ad.placement || ad.placement === 'all' || ad.placement === placement)
          .slice(0, limitCount);
        setAds(list);
      },
      () => setAds([])
    );
    return () => unsub();
  }, [limitCount, placement]);

  if (ads.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {ads.map((ad) => (
        <div
          key={ad.id}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
        >
          {ad.type === 'video' && ad.mediaUrl && isSafeHttpUrl(ad.mediaUrl) ? (
            <div className="relative bg-slate-950 aspect-video">
              <video
                src={ad.mediaUrl}
                controls
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-contain"
              />
            </div>
          ) : ad.mediaUrl && isSafeHttpUrl(ad.mediaUrl) ? (
            <div className="relative aspect-[16/9] bg-slate-100 dark:bg-slate-800">
              <img
                src={ad.mediaUrl}
                alt={ad.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : null}

          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                {ad.type === 'video' ? (
                  <PlayCircle className="w-3.5 h-3.5 text-[#DC143C]" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5 text-[#003893] dark:text-blue-400" />
                )}
                <span>Sponsored</span>
              </p>
              <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                {ad.title}
              </h3>
              {ad.description && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {ad.description}
                </p>
              )}
            </div>

            {ad.ctaUrl && isSafeHttpUrl(ad.ctaUrl) && (
              <a
                href={ad.ctaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void trackAdClick(ad)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white transition min-h-[40px]"
              >
                Visit Link
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
