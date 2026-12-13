import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { AuditLog } from '../../types/models';

export const AdminAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Admin Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Immutable log of approvals, rejections, payouts, balance adjustments, and settings updates.
        </p>
      </div>

      {loading ? (
        <CardSkeleton rows={4} />
      ) : logs.length === 0 ? (
        <EmptyState
          title="No audit events yet"
          description="Admin actions are automatically logged here."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {logs.map((log) => (
            <div key={log.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono-num font-bold text-[#003893] dark:text-blue-400">
                    {log.action}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-300">{log.adminEmail}</span>
                </div>
                {log.details && (
                  <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 break-words">
                    {log.details}
                  </p>
                )}
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 font-mono-num">
                {formatTimestamp(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
