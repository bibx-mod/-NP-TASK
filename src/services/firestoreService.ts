import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { FIXED_TIKTOK_REWARD_COINS, SYSTEM_TIKTOK_TASK_ID } from '../config/constants';
import {
  getNepalDateFromIndex,
  getNepalDayIndex,
  getSyncedNowMs,
  setFirestoreServerNowMs,
} from '../lib/nepalTime';
import {
  coinsToRs,
  isSafeHttpUrl,
  maskDisplayName,
  sanitizeAssetUrl,
  sanitizeText,
  sanitizeUrl,
} from '../lib/utils';
import type {
  AdItem,
  CheckinSettings,
  EconomySettings,
  ShortLinkItem,
  TaskCategory,
  TaskItem,
  TaskSubmission,
  UserProfile,
  UserTask,
} from '../types/models';

function safeNonNegInt(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

function buildSafeUserPatch(
  user: UserProfile,
  updates: Record<string, unknown>
): Record<string, unknown> {
  return {
    coinBalance: safeNonNegInt(user.coinBalance),
    lockedCoins: safeNonNegInt(user.lockedCoins),
    lifetimeCoins: safeNonNegInt(user.lifetimeCoins),
    ...updates,
    updatedAt: serverTimestamp(),
  };
}

async function resolveFirestoreNowMs(uid: string): Promise<number> {
  try {
    const syncRef = doc(db, 'clockSync', uid);
    await setDoc(syncRef, { ts: serverTimestamp() });
    const fresh = await getDocFromServer(syncRef);
    const serverMs = fresh.data()?.ts?.toMillis?.();
    if (typeof serverMs === 'number' && Number.isFinite(serverMs) && serverMs > 0) {
      const truncated = Math.trunc(serverMs);
      setFirestoreServerNowMs(truncated);
      return truncated;
    }
  } catch (err) {
    console.warn('Firestore server clock sync fallback:', err);
  }
  return Math.trunc(getSyncedNowMs());
}

export async function syncFirestoreClock(uid: string): Promise<number> {
  return resolveFirestoreNowMs(uid);
}

export async function claimDailyCheckin(
  uid: string,
  checkinSettings: CheckinSettings
): Promise<{ rewardCoins: number; streakDay: number }> {
  const serverNowMs = await resolveFirestoreNowMs(uid);
  const dayIndex = getNepalDayIndex(serverNowMs);
  const nepalDate = getNepalDateFromIndex(dayIndex);
  const checkinDocId = `${uid}_${dayIndex}`;
  const checkinRef = doc(db, 'checkins', checkinDocId);
  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);
  const ledgerRef = doc(collection(db, 'ledger'));

  let result: {
    rewardCoins: number;
    streakDay: number;
    newLifetime: number;
    safeName: string;
    safePhoto: string;
  };

  try {
    result = await runTransaction(db, async (tx) => {
      const [userSnap, checkinSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(checkinRef),
      ]);

      if (!userSnap.exists()) throw new Error('User profile not found.');
      if (checkinSnap.exists()) throw new Error("You have already claimed today's check-in.");

      const user = userSnap.data() as UserProfile;
      if (user.banned) throw new Error('Account is suspended.');

      const prevDay = safeNonNegInt(user.lastCheckinDay);
      if (prevDay >= dayIndex) {
        throw new Error('Already checked in for today.');
      }

      const prevStreak = safeNonNegInt(user.streakCount);
      const nextStreak = prevDay === dayIndex - 1 ? prevStreak + 1 : 1;
      const cycleLen = Math.max(1, Math.round(checkinSettings.cycleLength || 7));
      const rewards = checkinSettings.rewardsByDay?.length
        ? checkinSettings.rewardsByDay
        : [10, 15, 20, 30, 40, 60, 100];
      const rewardIdx = (nextStreak - 1) % Math.min(cycleLen, rewards.length);
      const rewardCoins = Math.max(1, Math.min(50000, Math.round(Number(rewards[rewardIdx] || 10))));

      const currentBalance = safeNonNegInt(user.coinBalance);
      const currentLifetime = safeNonNegInt(user.lifetimeCoins);
      const newBalance = currentBalance + rewardCoins;
      const newLifetime = currentLifetime + rewardCoins;
      const safeName = (
        sanitizeText(user.displayName || '', 120) ||
        user.email?.split('@')[0] ||
        'Member'
      ).slice(0, 120);
      const safePhoto = isSafeHttpUrl(user.photoURL) ? user.photoURL!.trim().slice(0, 950) : '';

      tx.set(checkinRef, {
        userId: uid,
        nepalDayIndex: dayIndex,
        nepalDate,
        streakDay: nextStreak,
        rewardCoins,
        claimedAt: serverTimestamp(),
      });

      tx.update(
        userRef,
        buildSafeUserPatch(user, {
          coinBalance: newBalance,
          lifetimeCoins: newLifetime,
          streakCount: nextStreak,
          lastCheckinDay: dayIndex,
        })
      );

      tx.set(ledgerRef, {
        userId: uid,
        type: 'checkin',
        amountCoins: rewardCoins,
        balanceAfter: newBalance,
        refId: checkinDocId,
        note: `Daily Check-in Day ${nextStreak} (${nepalDate})`,
        createdAt: serverTimestamp(),
      });

      return {
        rewardCoins,
        streakDay: nextStreak,
        newLifetime,
        safeName,
        safePhoto,
      };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already') ||
        err.message.includes('Already') ||
        err.message.includes('suspended') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    console.error('Daily check-in transaction error:', err);
    handleFirestoreError(err, OperationType.WRITE, `checkins/${checkinDocId}`);
  }

  // Post-commit leaderboard sync (non-blocking if race occurs; verified by rules against users/{uid}.lifetimeCoins)
  try {
    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      await updateDoc(lbRef, {
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lbRef, {
        uid,
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (lbErr) {
    console.warn('Post-checkin leaderboard sync warning:', lbErr);
  }

  return { rewardCoins: result.rewardCoins, streakDay: result.streakDay };
}

export async function submitTaskProof(params: {
  taskId: string;
  taskSource: 'system' | 'admin' | 'user';
  taskTitle: string;
  rewardCoins: number;
  repeatable: boolean;
  user: UserProfile;
  screenshotUrl: string;
  thumbUrl?: string;
  deleteUrl?: string;
  note?: string;
}): Promise<string> {
  const {
    taskId,
    taskSource,
    taskTitle,
    rewardCoins,
    repeatable,
    user,
    screenshotUrl,
    thumbUrl,
    deleteUrl,
    note,
  } = params;

  let submissionId = repeatable
    ? `${taskId}__${user.uid}__${Date.now()}`
    : `${taskId}__${user.uid}`;
  let subRef = doc(db, 'submissions', submissionId);

  try {
    const existingQ = query(
      collection(db, 'submissions'),
      where('userId', '==', user.uid),
      where('taskId', '==', taskId)
    );
    const existingList = await getDocs(existingQ);
    const hasPending = existingList.docs.some((d) => d.data().status === 'pending');
    if (hasPending) {
      throw new Error('You already have a pending submission for this task.');
    }

    if (!repeatable) {
      const hasApproved = existingList.docs.some((d) => d.data().status === 'approved');
      if (hasApproved) {
        throw new Error('You have already completed this task.');
      }
      const existingSnap = await getDoc(subRef);
      if (existingSnap.exists()) {
        if (existingSnap.data().status === 'rejected') {
          submissionId = `${taskId}__${user.uid}__r${Date.now()}`;
          subRef = doc(db, 'submissions', submissionId);
        } else {
          throw new Error('You have already submitted proof for this task.');
        }
      }
    }

    await setDoc(subRef, {
      taskId,
      taskSource,
      taskTitle: sanitizeText(taskTitle, 180),
      rewardCoins: Math.max(1, Math.round(rewardCoins)),
      userId: user.uid,
      userName: sanitizeText(user.displayName, 120),
      userEmail: user.email,
      screenshotUrl: sanitizeUrl(screenshotUrl),
      thumbUrl: sanitizeUrl(thumbUrl || ''),
      deleteUrl: sanitizeUrl(deleteUrl || ''),
      note: sanitizeText(note || '', 500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return submissionId;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `submissions/${submissionId}`);
  }
}

export async function approveSubmission(params: {
  submission: TaskSubmission;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { submission, adminUid, adminEmail } = params;
  const subRef = doc(db, 'submissions', submission.id);
  const userRef = doc(db, 'users', submission.userId);
  const lbRef = doc(db, 'leaderboard', submission.userId);
  const ledgerRef = doc(collection(db, 'ledger'));
  const notifRef = doc(collection(db, 'notifications'));
  const auditRef = doc(collection(db, 'auditLogs'));

  const taskCollection =
    submission.taskSource === 'user' ? 'userTasks' : 'tasks';
  const taskRef = doc(db, taskCollection, submission.taskId);

  try {
    await runTransaction(db, async (tx) => {
      const [subSnap, userSnap, lbSnap, taskSnap] = await Promise.all([
        tx.get(subRef),
        tx.get(userRef),
        tx.get(lbRef),
        tx.get(taskRef),
      ]);

      if (!subSnap.exists()) throw new Error('Submission not found.');
      if (subSnap.data().status !== 'pending') throw new Error('Submission already reviewed.');
      if (!userSnap.exists()) throw new Error('User not found.');

      const user = userSnap.data() as UserProfile;
      const reward = Math.max(1, Math.round(Number(submission.rewardCoins || 0)));
      const newBalance = safeNonNegInt(user.coinBalance) + reward;
      const newLifetime = safeNonNegInt(user.lifetimeCoins) + reward;

      tx.update(subRef, {
        status: 'approved',
        reviewedBy: adminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        coinBalance: newBalance,
        lifetimeCoins: newLifetime,
        updatedAt: serverTimestamp(),
      });

      if (lbSnap.exists()) {
        tx.update(lbRef, {
          lifetimeCoins: newLifetime,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(lbRef, {
          uid: user.uid,
          displayName: user.displayName,
          maskedName: maskDisplayName(user.displayName),
          photoURL: user.photoURL || '',
          lifetimeCoins: newLifetime,
          updatedAt: serverTimestamp(),
        });
      }

      if (taskSnap.exists()) {
        const taskData = taskSnap.data() as any;
        const nextCount = Number(taskData.completedCount || 0) + 1;
        if (submission.taskSource === 'user') {
          const maxC = Number(taskData.maxCompletions || 0);
          const nextStatus = maxC > 0 && nextCount >= maxC ? 'completed' : taskData.status;
          const remainingEscrow = Math.max(0, Number(taskData.escrowCoins || 0) - reward);
          tx.update(taskRef, {
            completedCount: nextCount,
            escrowCoins: remainingEscrow,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        } else {
          const maxC = Number(taskData.maxCompletions || 0);
          const nextStatus =
            submission.taskSource === 'admin' && maxC > 0 && nextCount >= maxC
              ? 'paused'
              : taskData.status;
          tx.update(taskRef, {
            completedCount: nextCount,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(ledgerRef, {
        userId: user.uid,
        type: 'task_reward',
        amountCoins: reward,
        balanceAfter: newBalance,
        refId: submission.id,
        note: `Task approved: ${submission.taskTitle}`,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: user.uid,
        title: 'Task Approved',
        message: `Your proof for "${submission.taskTitle}" was approved (+${reward} coins).`,
        type: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'approve_submission',
        targetType: 'submission',
        targetId: submission.id,
        details: `Approved ${reward} coins for ${user.email} (${submission.taskTitle})`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `submissions/${submission.id}`);
  }
}

export async function rejectSubmission(params: {
  submission: TaskSubmission;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { submission, reason, adminUid, adminEmail } = params;
  const cleanReason = sanitizeText(reason || 'Screenshot proof did not meet task requirements.', 500);
  const subRef = doc(db, 'submissions', submission.id);
  const userRef = doc(db, 'users', submission.userId);
  const notifRef = doc(collection(db, 'notifications'));
  const auditRef = doc(collection(db, 'auditLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const [subSnap, userSnap] = await Promise.all([tx.get(subRef), tx.get(userRef)]);
      if (!subSnap.exists()) throw new Error('Submission not found.');
      if (subSnap.data().status !== 'pending') throw new Error('Submission already reviewed.');

      tx.update(subRef, {
        status: 'rejected',
        rejectionReason: cleanReason,
        reviewedBy: adminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (userSnap.exists()) {
        const currentRejected = Number(userSnap.data().rejectedCount || 0);
        tx.update(userRef, {
          rejectedCount: currentRejected + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(notifRef, {
        userId: submission.userId,
        title: 'Task Proof Rejected',
        message: `"${submission.taskTitle}" rejected: ${cleanReason}`,
        type: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'reject_submission',
        targetType: 'submission',
        targetId: submission.id,
        details: `Rejected ${submission.userEmail}: ${cleanReason}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `submissions/${submission.id}`);
  }
}

export async function requestWithdrawal(params: {
  uid: string;
  payoutMethod?: 'esewa' | 'khalti';
  esewaNumber: string;
  esewaName: string;
  amountCoins: number;
  economy: EconomySettings;
}): Promise<string> {
  const { uid, payoutMethod = 'esewa', esewaNumber, esewaName, amountCoins, economy } = params;
  if (payoutMethod === 'khalti') {
    throw new Error('Khalti withdrawals are coming soon. Please use eSewa for now.');
  }
  const methodLabel = 'eSewa';
  const cleanNumber = sanitizeText(esewaNumber, 32);
  const cleanName = sanitizeText(esewaName, 120);
  const coins = Math.floor(amountCoins);
  const minCoins = Math.round(economy.minWithdrawRs * economy.coinsPerRupee);

  if (coins < minCoins) {
    throw new Error(`Minimum withdrawal is ${minCoins} coins (Rs ${economy.minWithdrawRs}).`);
  }

  if (economy.onePendingWithdrawalOnly) {
    const pendingQ = query(
      collection(db, 'withdrawals'),
      where('userId', '==', uid),
      where('status', '==', 'pending'),
      limit(1)
    );
    const pendingSnap = await getDocs(pendingQ);
    if (!pendingSnap.empty) {
      throw new Error('You already have a pending withdrawal request.');
    }
  }

  const userRef = doc(db, 'users', uid);
  const withdrawalRef = doc(collection(db, 'withdrawals'));
  const ledgerRef = doc(collection(db, 'ledger'));

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;
      if (user.banned) throw new Error('Account is suspended.');

      const available = safeNonNegInt(user.coinBalance);
      if (coins > available) {
        throw new Error('Insufficient coin balance.');
      }

      const feeCoins = Math.round(coins * ((economy.withdrawalFeePercent || 0) / 100));
      const netCoins = Math.max(0, coins - feeCoins);
      const amountRs = coinsToRs(coins, economy.coinsPerRupee);
      const netRs = coinsToRs(netCoins, economy.coinsPerRupee);

      const nextBalance = available - coins;
      const nextLocked = safeNonNegInt(user.lockedCoins) + coins;

      tx.update(
        userRef,
        buildSafeUserPatch(user, {
          coinBalance: nextBalance,
          lockedCoins: nextLocked,
          esewaNumber: cleanNumber,
          esewaName: cleanName,
        })
      );

      tx.set(withdrawalRef, {
        userId: uid,
        userName: user.displayName,
        userEmail: user.email,
        payoutMethod,
        esewaNumber: cleanNumber,
        esewaName: cleanName,
        amountCoins: coins,
        amountRs,
        feeCoins,
        netRs,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        userId: uid,
        type: 'withdrawal_lock',
        amountCoins: -coins,
        balanceAfter: nextBalance,
        refId: withdrawalRef.id,
        note: `Locked for ${methodLabel} withdrawal (${cleanNumber})`,
        createdAt: serverTimestamp(),
      });
    });

    return withdrawalRef.id;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient') || err.message.includes('Minimum') || err.message.includes('pending') || err.message.includes('suspended'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'withdrawals');
  }
}

export async function approveWithdrawal(params: {
  withdrawalId: string;
  esewaRefId: string;
  adminUid: string;
  adminEmail: string;
  economy: EconomySettings;
}): Promise<void> {
  const { withdrawalId, esewaRefId, adminUid, adminEmail, economy } = params;
  const wRef = doc(db, 'withdrawals', withdrawalId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const userNotifRef = doc(collection(db, 'notifications'));
  const userLedgerRef = doc(collection(db, 'ledger'));

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('Withdrawal request not found.');
      const w = wSnap.data() as any;
      if (w.status !== 'pending') throw new Error('Withdrawal already processed.');

      const userRef = doc(db, 'users', w.userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;

      const referrerUid = user.referredBy || '';
      const commissionPct = Math.max(0, Number(economy.referralCommissionPercent ?? 5));
      const commissionCoins =
        referrerUid && commissionPct > 0
          ? Math.floor(Number(w.amountCoins) * (commissionPct / 100))
          : 0;

      let refUserSnap: any = null;
      let refLbSnap: any = null;
      let refDocSnap: any = null;
      if (referrerUid && commissionCoins > 0) {
        const refUserRef = doc(db, 'users', referrerUid);
        const refLbRef = doc(db, 'leaderboard', referrerUid);
        const refDocRef = doc(db, 'referrals', user.uid);
        [refUserSnap, refLbSnap, refDocSnap] = await Promise.all([
          tx.get(refUserRef),
          tx.get(refLbRef),
          tx.get(refDocRef),
        ]);
      }

      const nextLocked = Math.max(0, safeNonNegInt(user.lockedCoins) - safeNonNegInt(w.amountCoins));
      const nextWithdrawnRs = Math.round((Number(user.totalWithdrawnRs || 0) + Number(w.netRs || w.amountRs)) * 100) / 100;

      tx.update(wRef, {
        status: 'approved',
        esewaRefId: sanitizeText(esewaRefId || 'MANUAL', 120),
        reviewedBy: adminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        lockedCoins: nextLocked,
        totalWithdrawnRs: nextWithdrawnRs,
        updatedAt: serverTimestamp(),
      });

      const methodLabel = w.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa';

      tx.set(userLedgerRef, {
        userId: user.uid,
        type: 'withdrawal_approved',
        amountCoins: 0,
        balanceAfter: safeNonNegInt(user.coinBalance),
        refId: withdrawalId,
        note: `${methodLabel} payout approved: Rs ${w.netRs} (Ref: ${sanitizeText(esewaRefId || 'Verified', 60)})`,
        createdAt: serverTimestamp(),
      });

      tx.set(userNotifRef, {
        userId: user.uid,
        title: `${methodLabel} Withdrawal Paid`,
        message: `Rs ${w.netRs} sent to ${methodLabel} ${w.esewaNumber}.`,
        type: 'withdrawal',
        read: false,
        createdAt: serverTimestamp(),
      });

      // Lifetime referral commission credit
      if (referrerUid && commissionCoins > 0 && refUserSnap?.exists()) {
        const refUser = refUserSnap.data() as UserProfile;
        const refNewBalance = safeNonNegInt(refUser.coinBalance) + commissionCoins;
        const refNewLifetime = safeNonNegInt(refUser.lifetimeCoins) + commissionCoins;
        const refNewEarned = safeNonNegInt(refUser.referralEarningsCoins) + commissionCoins;

        tx.update(doc(db, 'users', referrerUid), {
          coinBalance: refNewBalance,
          lifetimeCoins: refNewLifetime,
          referralEarningsCoins: refNewEarned,
          updatedAt: serverTimestamp(),
        });

        if (refLbSnap?.exists()) {
          tx.update(doc(db, 'leaderboard', referrerUid), {
            lifetimeCoins: refNewLifetime,
            updatedAt: serverTimestamp(),
          });
        }

        if (refDocSnap?.exists()) {
          tx.update(doc(db, 'referrals', user.uid), {
            totalCommissionCoins: Number(refDocSnap.data().totalCommissionCoins || 0) + commissionCoins,
            updatedAt: serverTimestamp(),
          });
        }

        const refLedgerRef = doc(collection(db, 'ledger'));
        tx.set(refLedgerRef, {
          userId: referrerUid,
          type: 'referral_bonus',
          amountCoins: commissionCoins,
          balanceAfter: refNewBalance,
          refId: withdrawalId,
          note: `${commissionPct}% lifetime referral commission from ${user.displayName}'s withdrawal`,
          createdAt: serverTimestamp(),
        });

        const refNotifRef = doc(collection(db, 'notifications'));
        tx.set(refNotifRef, {
          userId: referrerUid,
          title: 'Referral Bonus Earned',
          message: `You received +${commissionCoins} coins (${commissionPct}%) from ${user.displayName}'s withdrawal.`,
          type: 'referral',
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'approve_withdrawal',
        targetType: 'withdrawal',
        targetId: withdrawalId,
        details: `Approved Rs ${w.netRs} to ${w.esewaNumber} (${w.userEmail})${commissionCoins > 0 ? ` + ${commissionCoins} ref bonus` : ''}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function rejectWithdrawal(params: {
  withdrawalId: string;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { withdrawalId, reason, adminUid, adminEmail } = params;
  const cleanReason = sanitizeText(reason || 'Invalid eSewa details.', 500);
  const wRef = doc(db, 'withdrawals', withdrawalId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const notifRef = doc(collection(db, 'notifications'));
  const ledgerRef = doc(collection(db, 'ledger'));

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('Withdrawal not found.');
      const w = wSnap.data() as any;
      if (w.status !== 'pending') throw new Error('Withdrawal already processed.');

      const userRef = doc(db, 'users', w.userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;

      const returnCoins = safeNonNegInt(w.amountCoins);
      const nextBalance = safeNonNegInt(user.coinBalance) + returnCoins;
      const nextLocked = Math.max(0, safeNonNegInt(user.lockedCoins) - returnCoins);

      tx.update(wRef, {
        status: 'rejected',
        rejectionReason: cleanReason,
        reviewedBy: adminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        coinBalance: nextBalance,
        lockedCoins: nextLocked,
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        userId: user.uid,
        type: 'withdrawal_refund',
        amountCoins: returnCoins,
        balanceAfter: nextBalance,
        refId: withdrawalId,
        note: `Withdrawal rejected & coins returned: ${cleanReason}`,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: user.uid,
        title: 'Withdrawal Rejected',
        message: `${returnCoins} coins returned to your balance. Reason: ${cleanReason}`,
        type: 'withdrawal',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'reject_withdrawal',
        targetType: 'withdrawal',
        targetId: withdrawalId,
        details: `Rejected ${w.userEmail} (${returnCoins} coins returned): ${cleanReason}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function createUserTaskWithCoins(params: {
  user: UserProfile;
  title: string;
  instructions: string;
  targetUrl: string;
  category: TaskCategory;
  rewardCoins: number;
  maxCompletions: number;
  economy: EconomySettings;
  packageId?: string;
  durationHours?: number;
  planCoinsOverride?: number;
}): Promise<string> {
  const {
    user,
    title,
    instructions,
    targetUrl,
    category,
    rewardCoins,
    maxCompletions,
    economy,
    packageId = 'boost_24h',
    durationHours = 24,
    planCoinsOverride,
  } = params;
  const escrowCoins = Math.round(rewardCoins * maxCompletions);
  const platformFeeCoins = Math.round(escrowCoins * ((economy.userTaskPlatformFeePercent || 0) / 100));
  const totalCost =
    typeof planCoinsOverride === 'number' && planCoinsOverride > 0
      ? Math.round(planCoinsOverride)
      : escrowCoins + platformFeeCoins;

  const userRef = doc(db, 'users', user.uid);
  const taskRef = doc(collection(db, 'userTasks'));
  const ledgerRef = doc(collection(db, 'ledger'));
  const cleanDuration = Math.max(1, Math.min(720, Math.round(durationHours)));
  const expiresMs = Date.now() + cleanDuration * 3600 * 1000;

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const current = userSnap.data() as UserProfile;
      if (current.banned) throw new Error('Account is suspended.');
      if (Number(current.coinBalance || 0) < totalCost) {
        throw new Error(`Insufficient coins. Need ${totalCost} coins.`);
      }

      const nextBalance = safeNonNegInt(current.coinBalance) - totalCost;
      if (nextBalance < 0) {
        throw new Error(`Insufficient coins. Need ${totalCost} coins.`);
      }

      tx.update(
        userRef,
        buildSafeUserPatch(current, {
          coinBalance: nextBalance,
        })
      );

      tx.set(taskRef, {
        creatorId: user.uid,
        creatorName: user.displayName,
        title: sanitizeText(title, 160),
        instructions: sanitizeText(instructions, 2000),
        targetUrl: sanitizeUrl(targetUrl),
        category,
        rewardCoins: Math.round(rewardCoins),
        maxCompletions: Math.round(maxCompletions),
        completedCount: 0,
        escrowCoins: totalCost,
        platformFeeCoins,
        paymentMethod: 'coins',
        packageId,
        durationHours: cleanDuration,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        userId: user.uid,
        type: 'task_escrow',
        amountCoins: -totalCost,
        balanceAfter: nextBalance,
        refId: taskRef.id,
        note: `Promoted task pending approval (${cleanDuration}h): ${sanitizeText(title, 90)}`,
        createdAt: serverTimestamp(),
      });
    });

    return taskRef.id;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient') || err.message.includes('suspended'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'userTasks');
  }
}

export async function createUserTaskWithPromoteWallet(params: {
  user: UserProfile;
  title: string;
  instructions: string;
  targetUrl: string;
  category: TaskCategory;
  rewardCoins: number;
  maxCompletions: number;
  packageId: string;
  durationHours: number;
  priceRs: number;
}): Promise<string> {
  const {
    user,
    title,
    instructions,
    targetUrl,
    category,
    rewardCoins,
    maxCompletions,
    packageId,
    durationHours,
    priceRs,
  } = params;
  const costRs = Math.max(1, Number(priceRs));
  const cleanDuration = Math.max(1, Math.min(720, Math.round(durationHours)));
  const expiresMs = Date.now() + cleanDuration * 3600 * 1000;

  const userRef = doc(db, 'users', user.uid);
  const taskRef = doc(collection(db, 'userTasks'));
  const ledgerRef = doc(collection(db, 'ledger'));

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const current = userSnap.data() as UserProfile;
      if (current.banned) throw new Error('Account is suspended.');

      const availableRs = Number(current.promoteBalanceRs || 0);
      if (availableRs < costRs) {
        throw new Error(`Insufficient Promote Wallet balance. Need Rs ${costRs}.`);
      }

      const nextPromoteRs = Math.round((availableRs - costRs) * 100) / 100;

      tx.update(
        userRef,
        buildSafeUserPatch(current, {
          promoteBalanceRs: nextPromoteRs,
        })
      );

      tx.set(taskRef, {
        creatorId: user.uid,
        creatorName: user.displayName,
        title: sanitizeText(title, 160),
        instructions: sanitizeText(instructions, 2000),
        targetUrl: sanitizeUrl(targetUrl),
        category,
        rewardCoins: Math.round(rewardCoins),
        maxCompletions: Math.round(maxCompletions),
        completedCount: 0,
        escrowCoins: Math.round(rewardCoins * maxCompletions),
        platformFeeCoins: 0,
        paymentMethod: 'promote_wallet',
        paymentAmountRs: costRs,
        packageId,
        durationHours: cleanDuration,
        expiresAt: new Date(expiresMs).toISOString(),
        expiresAtMs: expiresMs,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        userId: user.uid,
        type: 'promote_spend',
        amountCoins: 0,
        balanceAfter: Number(current.coinBalance || 0),
        refId: taskRef.id,
        note: `Promote Wallet spent Rs ${costRs} (${cleanDuration}h): ${sanitizeText(title, 90)}`,
        createdAt: serverTimestamp(),
      });
    });

    return taskRef.id;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient') || err.message.includes('suspended'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'userTasks');
  }
}

export async function createUserTaskWithEsewa(params: {
  user: UserProfile;
  title: string;
  instructions: string;
  targetUrl: string;
  category: TaskCategory;
  rewardCoins: number;
  maxCompletions: number;
  amountRs: number;
  paymentMethod?: 'esewa' | 'khalti';
  transactionId: string;
  screenshotUrl: string;
  thumbUrl?: string;
  deleteUrl?: string;
  packageId?: string;
  durationHours?: number;
}): Promise<{ taskId: string; paymentId: string }> {
  const {
    user,
    title,
    instructions,
    targetUrl,
    category,
    rewardCoins,
    maxCompletions,
    amountRs,
    paymentMethod = 'esewa',
    transactionId,
    screenshotUrl,
    thumbUrl,
    deleteUrl,
    packageId = 'boost_24h',
    durationHours = 24,
  } = params;

  const cleanDuration = Math.max(1, Math.min(720, Math.round(durationHours)));
  const methodLabel = paymentMethod === 'khalti' ? 'Khalti' : 'eSewa';
  const taskRef = doc(collection(db, 'userTasks'));
  const paymentRef = doc(collection(db, 'payments'));

  try {
    await runTransaction(db, async (tx) => {
      tx.set(taskRef, {
        creatorId: user.uid,
        creatorName: user.displayName,
        title: sanitizeText(title, 160),
        instructions: sanitizeText(instructions, 2000),
        targetUrl: sanitizeUrl(targetUrl),
        category,
        rewardCoins: Math.round(rewardCoins),
        maxCompletions: Math.round(maxCompletions),
        completedCount: 0,
        escrowCoins: Math.round(rewardCoins * maxCompletions),
        platformFeeCoins: 0,
        paymentMethod,
        paymentAmountRs: amountRs,
        paymentId: paymentRef.id,
        packageId,
        durationHours: cleanDuration,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(paymentRef, {
        userId: user.uid,
        userName: user.displayName,
        userEmail: user.email,
        paymentMethod,
        amountRs,
        transactionId: sanitizeText(transactionId, 120),
        screenshotUrl: sanitizeUrl(screenshotUrl),
        thumbUrl: sanitizeUrl(thumbUrl || ''),
        deleteUrl: sanitizeUrl(deleteUrl || ''),
        purpose: 'user_task',
        userTaskId: taskRef.id,
        note: `Promoted task via ${methodLabel} (${cleanDuration}h): ${sanitizeText(title, 110)}`,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return { taskId: taskRef.id, paymentId: paymentRef.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'payments');
  }
}

export async function submitStandalonePaymentProof(params: {
  user: UserProfile;
  amountRs: number;
  paymentMethod?: 'esewa' | 'khalti';
  transactionId: string;
  screenshotUrl: string;
  thumbUrl?: string;
  deleteUrl?: string;
  note?: string;
}): Promise<string> {
  const {
    user,
    amountRs,
    paymentMethod = 'esewa',
    transactionId,
    screenshotUrl,
    thumbUrl,
    deleteUrl,
    note,
  } = params;
  const methodLabel = paymentMethod === 'khalti' ? 'Khalti' : 'eSewa';
  const cleanAmount = Math.round(Number(amountRs) * 100) / 100;
  if (cleanAmount < 1) throw new Error('Enter a valid NPR amount (min Rs 1).');
  const paymentRef = doc(collection(db, 'payments'));
  try {
    await setDoc(paymentRef, {
      userId: user.uid,
      userName: user.displayName,
      userEmail: user.email,
      paymentMethod,
      amountRs: cleanAmount,
      transactionId: sanitizeText(transactionId, 120),
      screenshotUrl: sanitizeUrl(screenshotUrl),
      thumbUrl: sanitizeUrl(thumbUrl || ''),
      deleteUrl: sanitizeUrl(deleteUrl || ''),
      purpose: 'promote_topup',
      note: sanitizeText(note || `Promote Wallet Deposit via ${methodLabel}`, 500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return paymentRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'payments');
  }
}

export async function approvePaymentProof(params: {
  paymentId: string;
  adminUid: string;
  adminEmail: string;
  economy: EconomySettings;
}): Promise<void> {
  const { paymentId, adminUid } = params;
  const safeAdminEmail = sanitizeText(params.adminEmail || 'admin@nptask.app', 250) || 'admin@nptask.app';
  const pRef = doc(db, 'payments', paymentId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const notifRef = doc(collection(db, 'notifications'));

  try {
    await runTransaction(db, async (tx) => {
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) throw new Error('Payment proof not found.');
      const p = pSnap.data() as any;
      if (p.status !== 'pending') throw new Error('Payment proof already reviewed.');

      const methodLabel = p.paymentMethod === 'khalti' ? 'Khalti' : 'eSewa';
      const userRef = doc(db, 'users', p.userId);
      const userSnap = await tx.get(userRef);
      let taskSnap: any = null;
      if (p.userTaskId) {
        taskSnap = await tx.get(doc(db, 'userTasks', p.userTaskId));
      }

      tx.update(pRef, {
        status: 'approved',
        reviewedBy: safeAdminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (p.purpose === 'user_task' && p.userTaskId && taskSnap?.exists()) {
        const taskData = taskSnap.data() as any;
        const rawHours = Number(taskData.durationHours || 24);
        const durationHours = Number.isFinite(rawHours) ? Math.max(1, Math.round(rawHours)) : 24;
        const expiresMs = Math.round(Date.now() + durationHours * 3600 * 1000);
        tx.update(doc(db, 'userTasks', p.userTaskId), {
          status: 'active',
          expiresAt: new Date(expiresMs).toISOString(),
          expiresAtMs: expiresMs,
          updatedAt: serverTimestamp(),
        });
        tx.set(notifRef, {
          userId: p.userId,
          title: 'Payment Verified & Task Live',
          message: sanitizeText(
            `Your Rs ${p.amountRs} ${methodLabel} payment was verified and your ${durationHours}h promoted task is now live!`,
            550
          ),
          type: 'payment',
          read: false,
          createdAt: serverTimestamp(),
        });
      } else if ((p.purpose === 'promote_topup' || p.purpose === 'wallet_topup') && userSnap.exists()) {
        const user = userSnap.data() as UserProfile;
        const rawAmount = Number(p.amountRs || 0);
        const addRs = Number.isFinite(rawAmount) ? Math.max(0, Math.round(rawAmount * 100) / 100) : 0;
        const rawExistingPromote = Number(user.promoteBalanceRs || 0);
        const existingPromote = Number.isFinite(rawExistingPromote) ? Math.max(0, rawExistingPromote) : 0;
        const nextPromoteRs = Math.round((existingPromote + addRs) * 100) / 100;
        const rawCoinBalance = Number(user.coinBalance || 0);
        const safeCoinBalance = Number.isFinite(rawCoinBalance) ? Math.max(0, Math.round(rawCoinBalance)) : 0;
        tx.update(userRef, {
          promoteBalanceRs: nextPromoteRs,
          updatedAt: serverTimestamp(),
        });
        const ledgerRef = doc(collection(db, 'ledger'));
        tx.set(ledgerRef, {
          userId: p.userId,
          type: 'promote_topup',
          amountCoins: 0,
          balanceAfter: safeCoinBalance,
          refId: paymentId,
          note: sanitizeText(
            `Promote Wallet credited +Rs ${addRs} via ${methodLabel} (Txn ${p.transactionId || paymentId})`,
            280
          ),
          createdAt: serverTimestamp(),
        });
        tx.set(notifRef, {
          userId: p.userId,
          title: 'Promote Wallet Credited',
          message: sanitizeText(
            `Rs ${addRs} verified via ${methodLabel} and added to your Promote Wallet (Balance: Rs ${nextPromoteRs}).`,
            550
          ),
          type: 'payment',
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail: safeAdminEmail,
        action: 'approve_payment',
        targetType: 'payment',
        targetId: paymentId,
        details: sanitizeText(
          `Verified Rs ${p.amountRs} via ${methodLabel} from ${p.userEmail || p.userId} (Txn: ${p.transactionId || paymentId})`,
          750
        ),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${paymentId}`);
  }
}

export async function rejectPaymentProof(params: {
  paymentId: string;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { paymentId, reason, adminUid } = params;
  const safeAdminEmail = sanitizeText(params.adminEmail || 'admin@nptask.app', 250) || 'admin@nptask.app';
  const cleanReason = sanitizeText(reason || 'Payment could not be verified.', 500) || 'Payment could not be verified.';
  const pRef = doc(db, 'payments', paymentId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const notifRef = doc(collection(db, 'notifications'));

  try {
    await runTransaction(db, async (tx) => {
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) throw new Error('Payment proof not found.');
      const p = pSnap.data() as any;
      if (p.status !== 'pending') throw new Error('Payment already processed.');

      let taskSnap: any = null;
      if (p.userTaskId) {
        taskSnap = await tx.get(doc(db, 'userTasks', p.userTaskId));
      }

      tx.update(pRef, {
        status: 'rejected',
        rejectionReason: cleanReason,
        reviewedBy: safeAdminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (p.userTaskId && taskSnap?.exists()) {
        tx.update(doc(db, 'userTasks', p.userTaskId), {
          status: 'rejected',
          rejectionReason: cleanReason,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(notifRef, {
        userId: p.userId,
        title: 'Payment Proof Rejected',
        message: sanitizeText(`Rs ${p.amountRs} deposit rejected: ${cleanReason}`, 550),
        type: 'payment',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail: safeAdminEmail,
        action: 'reject_payment',
        targetType: 'payment',
        targetId: paymentId,
        details: sanitizeText(`Rejected Rs ${p.amountRs} from ${p.userEmail || p.userId}: ${cleanReason}`, 750),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${paymentId}`);
  }
}

export async function approveUserTask(params: {
  taskId: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { taskId, adminUid, adminEmail } = params;
  const taskRef = doc(db, 'userTasks', taskId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const notifRef = doc(collection(db, 'notifications'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) throw new Error('User task not found.');
      const t = snap.data() as UserTask;
      const durationHours = Math.max(1, Number(t.durationHours || 24));
      const expiresMs = Date.now() + durationHours * 3600 * 1000;

      tx.update(taskRef, {
        status: 'active',
        expiresAt: new Date(expiresMs).toISOString(),
        expiresAtMs: expiresMs,
        updatedAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: t.creatorId,
        title: 'Your Promoted Task is Live',
        message: `"${t.title}" (${durationHours}h) is now live to all Np Task users.`,
        type: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'approve_user_task',
        targetType: 'userTask',
        targetId: taskId,
        details: `Approved user task "${t.title}" (${durationHours}h) by ${t.creatorName}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `userTasks/${taskId}`);
  }
}

export async function deleteUserTaskDoc(params: {
  taskId: string;
  adminUid?: string;
  adminEmail?: string;
}): Promise<void> {
  const { taskId, adminUid, adminEmail } = params;
  try {
    await deleteDoc(doc(db, 'userTasks', taskId));
    if (adminUid && adminEmail) {
      await setDoc(doc(collection(db, 'auditLogs')), {
        adminId: adminUid,
        adminEmail,
        action: 'delete_user_task',
        targetType: 'userTask',
        targetId: taskId,
        details: `Deleted promoted task ${taskId}`,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `userTasks/${taskId}`);
  }
}

export async function adminAdjustPromoteBalance(params: {
  targetUid: string;
  deltaRs: number;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { targetUid, deltaRs, reason, adminUid, adminEmail } = params;
  const cleanReason = sanitizeText(reason || 'Admin Promote Wallet adjustment', 260);
  const delta = Math.round(Number(deltaRs) * 100) / 100;
  if (delta === 0) throw new Error('Adjustment amount cannot be 0.');

  const userRef = doc(db, 'users', targetUid);
  const ledgerRef = doc(collection(db, 'ledger'));
  const notifRef = doc(collection(db, 'notifications'));
  const auditRef = doc(collection(db, 'auditLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User not found.');
      const user = snap.data() as UserProfile;
      const nextPromote = Math.round((Number(user.promoteBalanceRs || 0) + delta) * 100) / 100;
      if (nextPromote < 0) throw new Error('Promote Wallet balance cannot be negative.');

      tx.update(userRef, {
        promoteBalanceRs: nextPromote,
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        userId: targetUid,
        type: 'promote_adjustment',
        amountCoins: 0,
        balanceAfter: Number(user.coinBalance || 0),
        refId: adminUid,
        note: `Promote Wallet ${delta > 0 ? '+' : ''}Rs ${delta}: ${cleanReason}`,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: targetUid,
        title: delta > 0 ? 'Promote Wallet Credited' : 'Promote Wallet Updated',
        message: `${delta > 0 ? '+' : ''}Rs ${delta} in your Promote Wallet (New Balance: Rs ${nextPromote}).`,
        type: 'payment',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'adjust_promote_balance',
        targetType: 'user',
        targetId: targetUid,
        details: `${delta > 0 ? '+' : ''}Rs ${delta} promote balance for ${user.email}: ${cleanReason}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('negative') || err.message.includes('cannot be 0'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function rejectOrRefundUserTask(params: {
  taskId: string;
  reason: string;
  refundCoins: boolean;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { taskId, reason, refundCoins, adminUid, adminEmail } = params;
  const cleanReason = sanitizeText(reason || 'Rejected by admin.', 500);
  const taskRef = doc(db, 'userTasks', taskId);
  const auditRef = doc(collection(db, 'auditLogs'));
  const notifRef = doc(collection(db, 'notifications'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) throw new Error('User task not found.');
      const t = snap.data() as UserTask;

      const userRef = doc(db, 'users', t.creatorId);
      const userSnap = await tx.get(userRef);

      const escrowToRefund =
        refundCoins && t.paymentMethod === 'coins' ? Math.max(0, Number(t.escrowCoins || 0)) : 0;
      const promoteRsToRefund =
        refundCoins && t.paymentMethod === 'promote_wallet'
          ? Math.round(Math.max(0, Number(t.paymentAmountRs || 0)) * 100) / 100
          : 0;

      tx.update(taskRef, {
        status: t.status === 'cancelled' ? 'cancelled' : 'rejected',
        escrowCoins: escrowToRefund > 0 ? 0 : t.escrowCoins,
        rejectionReason: cleanReason,
        updatedAt: serverTimestamp(),
      });

      if (escrowToRefund > 0 && userSnap.exists()) {
        const user = userSnap.data() as UserProfile;
        const nextBalance = Number(user.coinBalance || 0) + escrowToRefund;
        tx.update(userRef, {
          coinBalance: nextBalance,
          updatedAt: serverTimestamp(),
        });
        const ledgerRef = doc(collection(db, 'ledger'));
        tx.set(ledgerRef, {
          userId: user.uid,
          type: 'task_refund',
          amountCoins: escrowToRefund,
          balanceAfter: nextBalance,
          refId: taskId,
          note: `Refund unused escrow for task: ${t.title}`,
          createdAt: serverTimestamp(),
        });
      } else if (promoteRsToRefund > 0 && userSnap.exists()) {
        const user = userSnap.data() as UserProfile;
        const nextPromoteRs =
          Math.round((Number(user.promoteBalanceRs || 0) + promoteRsToRefund) * 100) / 100;
        tx.update(userRef, {
          promoteBalanceRs: nextPromoteRs,
          updatedAt: serverTimestamp(),
        });
        const ledgerRef = doc(collection(db, 'ledger'));
        tx.set(ledgerRef, {
          userId: user.uid,
          type: 'promote_refund',
          amountCoins: 0,
          balanceAfter: Number(user.coinBalance || 0),
          refId: taskId,
          note: `Promote Wallet refunded +Rs ${promoteRsToRefund} for task: ${t.title}`,
          createdAt: serverTimestamp(),
        });
      }

      const anyRefund = escrowToRefund > 0 || promoteRsToRefund > 0;
      tx.set(notifRef, {
        userId: t.creatorId,
        title: anyRefund ? 'Promoted Task Refunded' : 'Promoted Task Rejected',
        message:
          escrowToRefund > 0
            ? `"${t.title}": ${escrowToRefund} unused coins refunded. (${cleanReason})`
            : promoteRsToRefund > 0
            ? `"${t.title}": Rs ${promoteRsToRefund} refunded to your Promote Wallet. (${cleanReason})`
            : `"${t.title}" rejected: ${cleanReason}`,
        type: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'reject_refund_user_task',
        targetType: 'userTask',
        targetId: taskId,
        details: `${t.title} — refund ${
          escrowToRefund > 0
            ? `${escrowToRefund} coins`
            : promoteRsToRefund > 0
            ? `Rs ${promoteRsToRefund}`
            : 'none'
        } (${cleanReason})`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `userTasks/${taskId}`);
  }
}

export async function applyReferralCode(
  user: UserProfile,
  codeInput: string
): Promise<{ bonusCoins: number }> {
  const code = codeInput.trim().toUpperCase();
  if (!code || code.length < 4) throw new Error('Enter a valid referral code.');
  if (user.referredBy) throw new Error('You have already applied a referral code.');
  if (code === user.referralCode) throw new Error('You cannot refer yourself.');

  try {
    const [codeSnap, econSnap] = await Promise.all([
      getDoc(doc(db, 'referralCodes', code)),
      getDoc(doc(db, 'settings', 'economy')),
    ]);
    if (!codeSnap.exists()) throw new Error('Referral code not found.');
    const ownerUid = codeSnap.data().ownerUid as string;
    if (ownerUid === user.uid) throw new Error('You cannot refer yourself.');

    const rawBonus = econSnap.exists() ? econSnap.data()?.referralJoinBonusCoins : undefined;
    const bonusCoins =
      typeof rawBonus === 'number' && Number.isFinite(rawBonus) && rawBonus >= 0
        ? Math.trunc(rawBonus)
        : 200;

    const userRef = doc(db, 'users', user.uid);
    const referralRef = doc(db, 'referrals', user.uid);
    const lbRef = doc(db, 'leaderboard', user.uid);
    const ledgerRef = doc(collection(db, 'ledger'));

    let result = {
      bonusCoins,
      newLifetime: safeNonNegInt(user.lifetimeCoins) + bonusCoins,
      safeName: sanitizeText(user.displayName || '', 120) || 'Member',
      safePhoto: isSafeHttpUrl(user.photoURL) ? user.photoURL!.trim().slice(0, 950) : '',
    };

    await runTransaction(db, async (tx) => {
      const [userSnap, existingRefSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(referralRef),
      ]);
      if (!userSnap.exists()) throw new Error('User profile missing.');
      const uData = userSnap.data() as UserProfile;
      if (uData.referredBy || existingRefSnap.exists()) {
        throw new Error('Referral already applied.');
      }

      const newBalance = safeNonNegInt(uData.coinBalance) + bonusCoins;
      const newLifetime = safeNonNegInt(uData.lifetimeCoins) + bonusCoins;
      const safeName = (
        sanitizeText(uData.displayName || '', 120) ||
        uData.email?.split('@')[0] ||
        'Member'
      ).slice(0, 120);
      const safePhoto = isSafeHttpUrl(uData.photoURL) ? uData.photoURL!.trim().slice(0, 950) : '';

      tx.update(
        userRef,
        buildSafeUserPatch(uData, {
          referredBy: ownerUid,
          referredByCode: code,
          coinBalance: newBalance,
          lifetimeCoins: newLifetime,
        })
      );

      tx.set(referralRef, {
        referrerId: ownerUid,
        referredUserId: user.uid,
        referredUserName: safeName,
        referralCode: code,
        totalCommissionCoins: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (bonusCoins > 0) {
        tx.set(ledgerRef, {
          userId: user.uid,
          type: 'referral_bonus',
          amountCoins: bonusCoins,
          balanceAfter: newBalance,
          refId: code,
          note: `Referral welcome bonus (Code: ${code})`,
          createdAt: serverTimestamp(),
        });
      }

      result = { bonusCoins, newLifetime, safeName, safePhoto };
    });

    // Post-commit leaderboard sync
    try {
      const lbSnap = await getDoc(lbRef);
      if (lbSnap.exists()) {
        await updateDoc(lbRef, {
          displayName: result.safeName,
          maskedName: maskDisplayName(result.safeName),
          photoURL: result.safePhoto,
          lifetimeCoins: result.newLifetime,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(lbRef, {
          uid: user.uid,
          displayName: result.safeName,
          maskedName: maskDisplayName(result.safeName),
          photoURL: result.safePhoto,
          lifetimeCoins: result.newLifetime,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // non-fatal
    }

    return { bonusCoins: result.bonusCoins };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already') ||
        err.message.includes('yourself') ||
        err.message.includes('not found') ||
        err.message.includes('valid'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminAdjustUserCoins(params: {
  targetUid: string;
  deltaCoins: number;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { targetUid, deltaCoins, reason, adminUid, adminEmail } = params;
  const cleanReason = sanitizeText(reason || 'Admin balance adjustment', 280);
  const delta = Math.round(deltaCoins);
  if (delta === 0) throw new Error('Adjustment amount cannot be 0.');

  const userRef = doc(db, 'users', targetUid);
  const lbRef = doc(db, 'leaderboard', targetUid);
  const ledgerRef = doc(collection(db, 'ledger'));
  const notifRef = doc(collection(db, 'notifications'));
  const auditRef = doc(collection(db, 'auditLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const [userSnap, lbSnap] = await Promise.all([tx.get(userRef), tx.get(lbRef)]);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;

      const nextBalance = safeNonNegInt(user.coinBalance) + delta;
      if (nextBalance < 0) throw new Error('Resulting coin balance cannot be negative.');
      const nextLifetime =
        delta > 0
          ? safeNonNegInt(user.lifetimeCoins) + delta
          : safeNonNegInt(user.lifetimeCoins);

      tx.update(userRef, {
        coinBalance: nextBalance,
        lifetimeCoins: nextLifetime,
        updatedAt: serverTimestamp(),
      });

      if (lbSnap.exists()) {
        tx.update(lbRef, {
          lifetimeCoins: nextLifetime,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(ledgerRef, {
        userId: targetUid,
        type: 'admin_adjustment',
        amountCoins: delta,
        balanceAfter: nextBalance,
        refId: adminUid,
        note: cleanReason,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: targetUid,
        title: delta > 0 ? 'Coins Added' : 'Balance Adjusted',
        message: `${delta > 0 ? '+' : ''}${delta} coins: ${cleanReason}`,
        type: 'system',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'adjust_coins',
        targetType: 'user',
        targetId: targetUid,
        details: `${delta > 0 ? '+' : ''}${delta} coins for ${user.email}: ${cleanReason}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('negative') || err.message.includes('cannot be 0'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function toggleBanUser(params: {
  targetUid: string;
  banned: boolean;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { targetUid, banned, reason, adminUid, adminEmail } = params;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      banned,
      banReason: banned ? sanitizeText(reason || 'Policy violation', 300) : '',
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: banned ? 'ban_user' : 'unban_user',
      targetType: 'user',
      targetId: targetUid,
      details: reason || (banned ? 'Banned' : 'Unbanned'),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function upsertAdminTask(params: {
  taskId?: string;
  data: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'completedCount'> & { completedCount?: number };
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const { taskId, data, adminUid, adminEmail } = params;
  const ref = taskId ? doc(db, 'tasks', taskId) : doc(collection(db, 'tasks'));
  const isLockedSystem = taskId === SYSTEM_TIKTOK_TASK_ID;
  const resolvedRewardCoins = isLockedSystem
    ? FIXED_TIKTOK_REWARD_COINS
    : Math.max(1, Math.round(data.rewardCoins));
  const resolvedStatus = isLockedSystem ? 'active' : data.status;

  try {
    if (taskId) {
      await updateDoc(ref, {
        title: sanitizeText(data.title, 160),
        description: sanitizeText(data.description || '', 2000),
        instructions: sanitizeText(data.instructions, 2000),
        targetUrl: sanitizeUrl(data.targetUrl),
        category: data.category,
        rewardCoins: resolvedRewardCoins,
        iconUrl: sanitizeAssetUrl(data.iconUrl || ''),
        maxCompletions: Math.max(0, Math.round(data.maxCompletions || 0)),
        repeatable: Boolean(data.repeatable),
        priority: Math.round(data.priority || 0),
        status: resolvedStatus,
        expiresAt: data.expiresAt || '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        title: sanitizeText(data.title, 160),
        description: sanitizeText(data.description || '', 2000),
        instructions: sanitizeText(data.instructions, 2000),
        targetUrl: sanitizeUrl(data.targetUrl),
        category: data.category,
        rewardCoins: resolvedRewardCoins,
        iconUrl: sanitizeAssetUrl(data.iconUrl || ''),
        maxCompletions: Math.max(0, Math.round(data.maxCompletions || 0)),
        completedCount: 0,
        repeatable: Boolean(data.repeatable),
        priority: Math.round(data.priority || 0),
        status: resolvedStatus,
        expiresAt: data.expiresAt || '',
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: taskId ? 'update_task' : 'create_task',
      targetType: 'task',
      targetId: ref.id,
      details: data.title,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tasks/${ref.id}`);
  }
}

export async function deleteAdminTask(
  taskId: string,
  adminUid: string,
  adminEmail: string
): Promise<void> {
  if (taskId === SYSTEM_TIKTOK_TASK_ID) {
    throw new Error('This permanent task cannot be deleted.');
  }
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: 'delete_task',
      targetType: 'task',
      targetId: taskId,
      details: `Deleted task ${taskId}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
  }
}

export async function upsertAd(params: {
  adId?: string;
  data: Omit<AdItem, 'id' | 'createdAt' | 'updatedAt' | 'impressions' | 'clicks'>;
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const { adId, data, adminUid, adminEmail } = params;
  const ref = adId ? doc(db, 'ads', adId) : doc(collection(db, 'ads'));
  try {
    if (adId) {
      await updateDoc(ref, {
        type: data.type,
        title: sanitizeText(data.title, 160),
        description: sanitizeText(data.description || '', 600),
        mediaUrl: sanitizeUrl(data.mediaUrl || ''),
        ctaUrl: sanitizeUrl(data.ctaUrl || ''),
        placement: data.placement || 'all',
        durationSec: Math.max(10, Math.min(300, Math.round(Number(data.durationSec || 30)))),
        active: Boolean(data.active),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        type: data.type,
        title: sanitizeText(data.title, 160),
        description: sanitizeText(data.description || '', 600),
        mediaUrl: sanitizeUrl(data.mediaUrl || ''),
        ctaUrl: sanitizeUrl(data.ctaUrl || ''),
        placement: data.placement || 'all',
        durationSec: Math.max(10, Math.min(300, Math.round(Number(data.durationSec || 30)))),
        active: Boolean(data.active),
        impressions: 0,
        clicks: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: adId ? 'update_ad' : 'create_ad',
      targetType: 'ad',
      targetId: ref.id,
      details: `${data.type}: ${data.title}`,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ads/${ref.id}`);
  }
}

export async function deleteAd(adId: string, adminUid: string, adminEmail: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'ads', adId));
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: 'delete_ad',
      targetType: 'ad',
      targetId: adId,
      details: `Deleted ad ${adId}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `ads/${adId}`);
  }
}

export async function trackAdClick(ad: AdItem): Promise<void> {
  try {
    await updateDoc(doc(db, 'ads', ad.id), {
      clicks: Number(ad.clicks || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-critical telemetry
  }
}

export async function saveSettingsSection(
  sectionId: 'app' | 'economy' | 'payment' | 'integrations' | 'texts' | 'checkin',
  payload: Record<string, any>,
  adminUid: string,
  adminEmail: string
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'settings', sectionId),
      {
        ...payload,
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: `update_settings_${sectionId}`,
      targetType: 'settings',
      targetId: sectionId,
      details: `Updated ${sectionId} settings`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${sectionId}`);
  }
}

export async function addAdminInvite(
  email: string,
  adminUid: string,
  adminEmail: string
): Promise<{ promotedExistingUser: boolean }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@')) throw new Error('Enter a valid Google email address.');
  let promotedExistingUser = false;

  try {
    await setDoc(doc(db, 'adminInvites', cleanEmail), {
      email: cleanEmail,
      addedBy: adminEmail,
      createdAt: serverTimestamp(),
    });

    // If this user has already signed up, immediately grant admins/{uid} + role='admin'
    const usersSnap = await getDocs(collection(db, 'users'));
    for (const uDoc of usersSnap.docs) {
      const uData = uDoc.data() as UserProfile;
      if ((uData.email || '').trim().toLowerCase() === cleanEmail) {
        promotedExistingUser = true;
        const adminRef = doc(db, 'admins', uDoc.id);
        const existingAdmin = await getDoc(adminRef);
        if (!existingAdmin.exists()) {
          await setDoc(adminRef, {
            uid: uDoc.id,
            email: cleanEmail,
            role: 'admin',
            addedBy: adminEmail,
            createdAt: serverTimestamp(),
          });
        }
        if (uData.role !== 'admin') {
          await updateDoc(doc(db, 'users', uDoc.id), {
            role: 'admin',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: 'add_admin_invite',
      targetType: 'adminInvite',
      targetId: cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_'),
      details: promotedExistingUser
        ? `Granted immediate admin access to existing user ${cleanEmail}`
        : `Granted admin invite to ${cleanEmail}`,
      createdAt: serverTimestamp(),
    });
    return { promotedExistingUser };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `adminInvites/${cleanEmail}`);
  }
}

export async function removeAdminAccess(params: {
  targetUid?: string;
  targetEmail: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { targetUid, targetEmail, adminUid, adminEmail } = params;
  const cleanEmail = targetEmail.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, 'adminInvites', cleanEmail));
    if (targetUid) {
      await deleteDoc(doc(db, 'admins', targetUid));
      await updateDoc(doc(db, 'users', targetUid), {
        role: 'user',
        updatedAt: serverTimestamp(),
      });
    }
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: 'remove_admin',
      targetType: 'admin',
      targetId: targetUid || cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_'),
      details: `Revoked admin access for ${cleanEmail}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid || cleanEmail}`);
  }
}

export function generateShortLinkKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  };
  return `NPT-${part(4)}-${part(4)}`;
}

export async function upsertShortLink(params: {
  linkId?: string;
  title: string;
  description?: string;
  shortUrl: string;
  rewardCoins: number;
  secretKey: string;
  active: boolean;
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const { linkId, title, description, shortUrl, rewardCoins, secretKey, active, adminUid, adminEmail } = params;
  const cleanTitle = sanitizeText(title, 160);
  const cleanDesc = sanitizeText(description || '', 600);
  const cleanUrl = sanitizeUrl(shortUrl);
  const cleanReward = Math.max(1, Math.min(1000000, Math.round(rewardCoins)));
  const cleanKey = sanitizeText(secretKey, 64).toUpperCase().replace(/\s+/g, '');

  if (cleanTitle.length < 2) throw new Error('Title must be at least 2 characters.');
  if (!cleanUrl) throw new Error('Enter a valid http:// or https:// shortener URL.');
  if (cleanKey.length < 3) throw new Error('Secret key must be at least 3 characters.');

  const linkRef = linkId ? doc(db, 'shortLinks', linkId) : doc(collection(db, 'shortLinks'));
  const secretRef = doc(db, 'shortLinkSecrets', linkRef.id);

  try {
    if (linkId) {
      await updateDoc(linkRef, {
        title: cleanTitle,
        description: cleanDesc,
        shortUrl: cleanUrl,
        rewardCoins: cleanReward,
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      });
      const existingSecret = await getDoc(secretRef);
      if (existingSecret.exists()) {
        await updateDoc(secretRef, {
          secretKey: cleanKey,
          rewardCoins: cleanReward,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(secretRef, {
          linkId: linkRef.id,
          secretKey: cleanKey,
          rewardCoins: cleanReward,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(linkRef, {
        title: cleanTitle,
        description: cleanDesc,
        shortUrl: cleanUrl,
        rewardCoins: cleanReward,
        active: Boolean(active),
        claimCount: 0,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(secretRef, {
        linkId: linkRef.id,
        secretKey: cleanKey,
        rewardCoins: cleanReward,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: linkId ? 'update_short_link' : 'create_short_link',
      targetType: 'shortLink',
      targetId: linkRef.id,
      details: `${cleanTitle} (+${cleanReward} coins)`,
      createdAt: serverTimestamp(),
    });

    return linkRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shortLinks/${linkRef.id}`);
  }
}

export async function toggleShortLinkActive(params: {
  linkId: string;
  active: boolean;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { linkId, active, adminUid, adminEmail } = params;
  try {
    await updateDoc(doc(db, 'shortLinks', linkId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: active ? 'activate_short_link' : 'pause_short_link',
      targetType: 'shortLink',
      targetId: linkId,
      details: `${active ? 'Activated' : 'Paused'} complete link ${linkId}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shortLinks/${linkId}`);
  }
}

export async function deleteShortLink(
  linkId: string,
  adminUid: string,
  adminEmail: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'shortLinkSecrets', linkId));
    await deleteDoc(doc(db, 'shortLinks', linkId));
    await setDoc(doc(collection(db, 'auditLogs')), {
      adminId: adminUid,
      adminEmail,
      action: 'delete_short_link',
      targetType: 'shortLink',
      targetId: linkId,
      details: `Deleted complete link ${linkId}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shortLinks/${linkId}`);
  }
}

export async function claimShortLinkWithKey(params: {
  user: UserProfile;
  link: ShortLinkItem;
  submittedKey: string;
}): Promise<{ rewardCoins: number }> {
  const { user, link, submittedKey } = params;
  if (user.banned) throw new Error('Account is suspended.');

  const cleanKey = submittedKey.trim().toUpperCase();
  if (cleanKey.length < 3) {
    throw new Error('Please enter the valid key from the completed link.');
  }

  const secretRef = doc(db, 'shortLinkSecrets', link.id);
  const secretSnap = await getDoc(secretRef);
  if (secretSnap.exists()) {
    const expectedKey = (secretSnap.data()?.secretKey || '').trim().toUpperCase();
    if (expectedKey && cleanKey !== expectedKey) {
      throw new Error('Wrong key! Please open the link above and copy the exact key.');
    }
  }

  const claimId = `${link.id}__${user.uid}`;
  const claimRef = doc(db, 'linkClaims', claimId);
  const userRef = doc(db, 'users', user.uid);
  const lbRef = doc(db, 'leaderboard', user.uid);
  const ledgerRef = doc(collection(db, 'ledger'));

  let rewardResult: {
    rewardCoins: number;
    newLifetime: number;
    safeName: string;
    safePhoto: string;
  };

  try {
    rewardResult = await runTransaction(db, async (tx) => {
      const [claimSnap, userSnap] = await Promise.all([tx.get(claimRef), tx.get(userRef)]);
      if (claimSnap.exists() && claimSnap.data()?.credited === true) {
        throw new Error('You have already claimed this link reward.');
      }
      if (!userSnap.exists()) throw new Error('User profile not found.');

      const uData = userSnap.data() as UserProfile;
      if (uData.banned) throw new Error('Account is suspended.');

      const rewardCoins = Math.max(1, Math.trunc(Number(link.rewardCoins || 1)));
      const currentBalance = safeNonNegInt(uData.coinBalance);
      const currentLifetime = safeNonNegInt(uData.lifetimeCoins);
      const newBalance = currentBalance + rewardCoins;
      const newLifetime = currentLifetime + rewardCoins;
      const safeName = (
        sanitizeText(uData.displayName || '', 120) ||
        uData.email?.split('@')[0] ||
        'Member'
      ).slice(0, 120);
      const safePhoto = isSafeHttpUrl(uData.photoURL) ? uData.photoURL!.trim().slice(0, 950) : '';
      const safeLinkTitle = sanitizeText(link.title || 'Complete Link', 160) || 'Complete Link';

      tx.set(claimRef, {
        linkId: link.id,
        linkTitle: safeLinkTitle,
        userId: user.uid,
        submittedKey: cleanKey.slice(0, 64),
        rewardCoins,
        credited: true,
        claimedAt: serverTimestamp(),
      });

      tx.update(
        userRef,
        buildSafeUserPatch(uData, {
          coinBalance: newBalance,
          lifetimeCoins: newLifetime,
          lastClaimedLinkId: link.id,
        })
      );

      tx.set(ledgerRef, {
        userId: user.uid,
        type: 'shortlink_reward',
        amountCoins: rewardCoins,
        balanceAfter: newBalance,
        refId: claimId,
        note: `Complete Link reward: ${safeLinkTitle.slice(0, 120)}`,
        createdAt: serverTimestamp(),
      });

      return { rewardCoins, newLifetime, safeName, safePhoto };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already claimed') ||
        err.message.includes('Wrong key') ||
        err.message.includes('suspended') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `linkClaims/${claimId}`);
  }

  // Sync leaderboard entry after commit
  try {
    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      await updateDoc(lbRef, {
        displayName: rewardResult.safeName,
        maskedName: maskDisplayName(rewardResult.safeName),
        photoURL: rewardResult.safePhoto,
        lifetimeCoins: rewardResult.newLifetime,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lbRef, {
        uid: user.uid,
        displayName: rewardResult.safeName,
        maskedName: maskDisplayName(rewardResult.safeName),
        photoURL: rewardResult.safePhoto,
        lifetimeCoins: rewardResult.newLifetime,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (lbErr) {
    console.warn('Post-shortlink leaderboard sync warning:', lbErr);
  }

  return { rewardCoins: rewardResult.rewardCoins };
}

export async function claimWatchAdReward(params: {
  uid: string;
  slotNumber: number;
  economy: EconomySettings;
}): Promise<{ rewardCoins: number; todayCount: number }> {
  const { uid, slotNumber, economy } = params;
  const serverNowMs = await resolveFirestoreNowMs(uid);
  const dayIndex = getNepalDayIndex(serverNowMs);
  const cooldownMs = Math.max(10, Math.round(Number(economy.watchAdCooldownSec ?? 60))) * 1000;
  const effectiveCooldownMs = Math.max(5000, cooldownMs - 3000);
  const dailySlots = Math.max(1, Math.round(Number(economy.watchAdDailySlots ?? 5)));
  const rewardCoins = Math.max(1, Math.round(Number(economy.watchAdRewardCoins ?? 10)));

  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);
  const ledgerRef = doc(collection(db, 'ledger'));

  let result: {
    rewardCoins: number;
    todayCount: number;
    newLifetime: number;
    safeName: string;
    safePhoto: string;
  };

  try {
    result = await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User profile not found.');
      const user = userSnap.data() as UserProfile;
      if (user.banned) throw new Error('Account is suspended.');

      const lastAt = Math.trunc(Number(user.lastWatchAdAtMs || 0));
      if (lastAt > 0 && serverNowMs - lastAt < effectiveCooldownMs) {
        const waitSec = Math.max(1, Math.ceil((cooldownMs - (serverNowMs - lastAt)) / 1000));
        throw new Error(`Please wait ${waitSec}s before watching the next ad.`);
      }

      const prevDay = safeNonNegInt(user.watchAdsDayIndex);
      const prevCount = prevDay === dayIndex ? safeNonNegInt(user.watchAdsTodayCount) : 0;
      if (prevCount >= dailySlots) {
        throw new Error(`Daily limit reached (${dailySlots}/${dailySlots} ads watched today).`);
      }

      const currentBalance = safeNonNegInt(user.coinBalance);
      const currentLifetime = safeNonNegInt(user.lifetimeCoins);
      const newBalance = currentBalance + rewardCoins;
      const newLifetime = currentLifetime + rewardCoins;
      const nextCount = prevCount + 1;
      const safeName = (
        sanitizeText(user.displayName || '', 120) ||
        user.email?.split('@')[0] ||
        'Member'
      ).slice(0, 120);
      const safePhoto = isSafeHttpUrl(user.photoURL) ? user.photoURL!.trim().slice(0, 950) : '';

      tx.update(
        userRef,
        buildSafeUserPatch(user, {
          coinBalance: newBalance,
          lifetimeCoins: newLifetime,
          lastWatchAdAtMs: Math.trunc(serverNowMs),
          watchAdsDayIndex: dayIndex,
          watchAdsTodayCount: nextCount,
        })
      );

      tx.set(ledgerRef, {
        userId: uid,
        type: 'ad_reward',
        amountCoins: rewardCoins,
        balanceAfter: newBalance,
        refId: `watch_ad_${dayIndex}_${slotNumber}`,
        note: `Watch Ad Reward (Slot #${slotNumber})`,
        createdAt: serverTimestamp(),
      });

      return { rewardCoins, todayCount: nextCount, newLifetime, safeName, safePhoto };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Please wait') ||
        err.message.includes('Daily limit') ||
        err.message.includes('suspended') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  try {
    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      await updateDoc(lbRef, {
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lbRef, {
        uid,
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (lbErr) {
    console.warn('Post-watchad leaderboard sync warning:', lbErr);
  }

  return { rewardCoins: result.rewardCoins, todayCount: result.todayCount };
}

export async function claimTapChallengeReward(params: {
  uid: string;
  economy: EconomySettings;
}): Promise<{ rewardCoins: number; todayCount: number }> {
  const { uid, economy } = params;
  const serverNowMs = await resolveFirestoreNowMs(uid);
  const dayIndex = getNepalDayIndex(serverNowMs);
  const rewardCoins = Math.max(1, Math.round(Number(economy.tapChallengeRewardCoins ?? 25)));
  const targetTaps = Math.max(10, Math.round(Number(economy.tapChallengeTargetTaps ?? 50)));
  const dailyLimit = Math.max(1, Math.round(Number(economy.tapChallengeDailyLimit ?? 5)));

  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);
  const ledgerRef = doc(collection(db, 'ledger'));

  let result: {
    rewardCoins: number;
    todayCount: number;
    newLifetime: number;
    safeName: string;
    safePhoto: string;
  };

  try {
    result = await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User profile not found.');
      const user = userSnap.data() as UserProfile;
      if (user.banned) throw new Error('Account is suspended.');

      const prevDay = safeNonNegInt(user.lastTapDayIndex);
      const prevCount = prevDay === dayIndex ? safeNonNegInt(user.tapClaimsTodayCount) : 0;

      if (prevCount >= dailyLimit) {
        throw new Error(
          `Daily limit reached (${dailyLimit}/${dailyLimit} Tap Challenges completed today).`
        );
      }

      const nextCount = prevCount + 1;
      const currentBalance = safeNonNegInt(user.coinBalance);
      const currentLifetime = safeNonNegInt(user.lifetimeCoins);
      const newBalance = currentBalance + rewardCoins;
      const newLifetime = currentLifetime + rewardCoins;
      const safeName = (
        sanitizeText(user.displayName || '', 120) ||
        user.email?.split('@')[0] ||
        'Member'
      ).slice(0, 120);
      const safePhoto = isSafeHttpUrl(user.photoURL) ? user.photoURL!.trim().slice(0, 950) : '';

      tx.update(
        userRef,
        buildSafeUserPatch(user, {
          coinBalance: newBalance,
          lifetimeCoins: newLifetime,
          lastTapDayIndex: dayIndex,
          tapClaimsTodayCount: nextCount,
        })
      );

      tx.set(ledgerRef, {
        userId: uid,
        type: 'tap_reward',
        amountCoins: rewardCoins,
        balanceAfter: newBalance,
        refId: `tap_${dayIndex}_${nextCount}`,
        note: `Tap Tap Challenge Completed (${targetTaps} taps)`,
        createdAt: serverTimestamp(),
      });

      return { rewardCoins, todayCount: nextCount, newLifetime, safeName, safePhoto };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Daily limit') ||
        err.message.includes('suspended') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  try {
    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      await updateDoc(lbRef, {
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lbRef, {
        uid,
        displayName: result.safeName,
        maskedName: maskDisplayName(result.safeName),
        photoURL: result.safePhoto,
        lifetimeCoins: result.newLifetime,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal
  }

  return { rewardCoins: result.rewardCoins, todayCount: result.todayCount };
}

export async function updateUserProfileInfo(params: {
  uid: string;
  displayName: string;
  photoURL?: string;
  esewaNumber?: string;
  esewaName?: string;
}): Promise<void> {
  const { uid, displayName, photoURL, esewaNumber, esewaName } = params;
  const cleanName = sanitizeText(displayName, 120);
  if (cleanName.length < 2) throw new Error('Display name must be at least 2 characters.');
  const cleanPhoto = photoURL && isSafeHttpUrl(photoURL) ? photoURL.trim().slice(0, 950) : '';

  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);

  try {
    const payload: Record<string, any> = {
      displayName: cleanName,
      esewaNumber: sanitizeText(esewaNumber || '', 32),
      esewaName: sanitizeText(esewaName || '', 120),
      updatedAt: serverTimestamp(),
    };
    if (photoURL !== undefined) {
      payload.photoURL = cleanPhoto;
    }
    await updateDoc(userRef, payload);

    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      const lbPayload: Record<string, any> = {
        displayName: cleanName,
        maskedName: maskDisplayName(cleanName),
        updatedAt: serverTimestamp(),
      };
      if (photoURL !== undefined) {
        lbPayload.photoURL = cleanPhoto;
      }
      await updateDoc(lbRef, lbPayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function distributeLeaderboardRewards(params: {
  adminUid: string;
  adminEmail: string;
  firstCoins: number;
  secondCoins: number;
  thirdCoins: number;
}): Promise<number> {
  const { adminUid, adminEmail, firstCoins, secondCoins, thirdCoins } = params;
  const rewards = [
    Math.max(0, Math.round(firstCoins)),
    Math.max(0, Math.round(secondCoins)),
    Math.max(0, Math.round(thirdCoins)),
  ];

  const topQ = query(collection(db, 'leaderboard'), orderBy('lifetimeCoins', 'desc'), limit(3));
  const topSnap = await getDocs(topQ);
  if (topSnap.empty) return 0;

  let paidCount = 0;

  for (let i = 0; i < topSnap.docs.length; i++) {
    const reward = rewards[i] || 0;
    if (reward <= 0) continue;

    const entry = topSnap.docs[i].data() as { uid: string; displayName: string };
    const rank = i + 1;
    const userRef = doc(db, 'users', entry.uid);
    const lbRef = doc(db, 'leaderboard', entry.uid);
    const ledgerRef = doc(collection(db, 'ledger'));
    const notifRef = doc(collection(db, 'notifications'));
    const auditRef = doc(collection(db, 'auditLogs'));

    await runTransaction(db, async (tx) => {
      const [uSnap, lSnap] = await Promise.all([tx.get(userRef), tx.get(lbRef)]);
      if (!uSnap.exists()) return;
      const u = uSnap.data() as UserProfile;
      const nextBalance = Math.max(0, Math.trunc(Number(u.coinBalance || 0))) + reward;
      const nextLifetime = Math.max(0, Math.trunc(Number(u.lifetimeCoins || 0))) + reward;

      tx.update(userRef, {
        coinBalance: nextBalance,
        lifetimeCoins: nextLifetime,
        updatedAt: serverTimestamp(),
      });

      if (lSnap.exists()) {
        tx.update(lbRef, {
          lifetimeCoins: nextLifetime,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(ledgerRef, {
        userId: entry.uid,
        type: 'leaderboard_reward',
        amountCoins: reward,
        balanceAfter: nextBalance,
        refId: `rank_${rank}`,
        note: `Leaderboard Rank #${rank} Reward`,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: entry.uid,
        title: `Leaderboard #${rank} Winner!`,
        message: `Congratulations! You received +${reward} coins for finishing #${rank} on the leaderboard.`,
        type: 'system',
        read: false,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        adminId: adminUid,
        adminEmail,
        action: 'distribute_leaderboard_reward',
        targetType: 'user',
        targetId: entry.uid,
        details: `Paid +${reward} coins to Rank #${rank} (${u.email})`,
        createdAt: serverTimestamp(),
      });

      paidCount += 1;
    });
  }

  return paidCount;
}

export async function sendSupportMessage(params: {
  conversationUid: string;
  senderId: string;
  senderName: string;
  senderEmail?: string;
  senderPhoto?: string;
  senderRole: 'user' | 'admin';
  text: string;
}): Promise<void> {
  const { conversationUid, senderId, senderName, senderEmail, senderPhoto, senderRole, text } = params;
  const cleanText = sanitizeText(text, 1000);
  if (!cleanText) throw new Error('Message cannot be empty.');

  const convRef = doc(db, 'conversations', conversationUid);
  const msgRef = doc(collection(db, 'conversations', conversationUid, 'messages'));
  const cleanSenderName = sanitizeText(senderName || 'User', 120);
  const cleanEmail = sanitizeText(senderEmail || 'user@nptask.app', 256);
  const cleanPhoto = senderPhoto && isSafeHttpUrl(senderPhoto) ? senderPhoto.trim().slice(0, 950) : '';

  try {
    await runTransaction(db, async (tx) => {
      const convSnap = await tx.get(convRef);
      if (convSnap.exists()) {
        const prev = convSnap.data() as any;
        tx.update(convRef, {
          lastMessage: cleanText,
          lastSenderRole: senderRole,
          unreadByAdmin: senderRole === 'user' ? Number(prev.unreadByAdmin || 0) + 1 : 0,
          unreadByUser: senderRole === 'admin' ? Number(prev.unreadByUser || 0) + 1 : 0,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(convRef, {
          userId: conversationUid,
          userName: cleanSenderName,
          userEmail: cleanEmail,
          userPhoto: cleanPhoto,
          lastMessage: cleanText,
          lastSenderRole: senderRole,
          unreadByAdmin: senderRole === 'user' ? 1 : 0,
          unreadByUser: senderRole === 'admin' ? 1 : 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(msgRef, {
        conversationId: conversationUid,
        senderId,
        senderName: cleanSenderName,
        senderRole,
        text: cleanText,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${conversationUid}/messages`);
  }
}

export async function markConversationRead(
  conversationUid: string,
  readerRole: 'user' | 'admin'
): Promise<void> {
  try {
    const convRef = doc(db, 'conversations', conversationUid);
    const snap = await getDoc(convRef);
    if (!snap.exists()) return;
    await updateDoc(convRef, {
      ...(readerRole === 'admin' ? { unreadByAdmin: 0 } : { unreadByUser: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}
