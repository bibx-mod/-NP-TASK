import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { setFirestoreServerNowMs } from '../lib/nepalTime';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  generateReferralCode,
  getDeviceFingerprint,
  isSafeHttpUrl,
  isSuperAdminEmail,
  maskDisplayName,
} from '../lib/utils';
import type { UserProfile } from '../types/models';
import { useI18n } from './I18nContext';
import { useTheme } from './ThemeContext';
import { useSettings } from './SettingsContext';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  termsAccepted: boolean;
  acceptTerms: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  pendingRefCode: string;
  updatePendingRefCode: (code: string) => void;
  clearPendingRefCode: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const TERMS_STORAGE_KEY = 'nptask_terms_accepted_at';
const REF_STORAGE_KEY = 'nptask_pending_ref';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdminRecord, setIsAdminRecord] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(() => {
    try {
      return Boolean(
        localStorage.getItem(TERMS_STORAGE_KEY) ||
          localStorage.getItem('bibxop_terms_accepted_at')
      );
    } catch {
      return false;
    }
  });
  const [pendingRefCode, setPendingRefCode] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      let ref = (urlParams.get('ref') || '').trim().toUpperCase();
      if (!ref && window.location.hash.includes('?')) {
        const hashQuery = window.location.hash.split('?')[1] || '';
        ref = (new URLSearchParams(hashQuery).get('ref') || '').trim().toUpperCase();
      }
      if (ref) {
        localStorage.setItem(REF_STORAGE_KEY, ref);
        return ref;
      }
      return (
        localStorage.getItem(REF_STORAGE_KEY) ||
        localStorage.getItem('bibxop_pending_ref') ||
        ''
      )
        .trim()
        .toUpperCase();
    } catch {
      return '';
    }
  });

  const { setLang } = useI18n();
  const { setTheme } = useTheme();
  const { seedDefaultsIfAdmin } = useSettings();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setIsAdminRecord(false);
        setAuthReady(true);
        return;
      }

      let initStep = 'token';
      try {
        // Ensure Auth ID token is ready before issuing Firestore rules-protected queries
        await user.getIdToken();

        const normalizedEmail = (user.email || '').trim().toLowerCase();
        const superAdmin = isSuperAdminEmail(normalizedEmail);
        let invitedAdmin = false;

        if (!superAdmin && normalizedEmail) {
          try {
            initStep = 'adminInvites/get';
            const inviteSnap = await getDoc(doc(db, 'adminInvites', normalizedEmail));
            if (inviteSnap.exists()) {
              invitedAdmin = true;
              const adminRef = doc(db, 'admins', user.uid);
              const adminSnap = await getDoc(adminRef);
              if (!adminSnap.exists()) {
                await setDoc(adminRef, {
                  uid: user.uid,
                  email: normalizedEmail,
                  role: 'admin',
                  addedBy: inviteSnap.data()?.addedBy || 'super_admin',
                  createdAt: serverTimestamp(),
                });
              }
            }
          } catch {
            // not invited
          }
        }

        if (superAdmin) {
          initStep = 'admins/bootstrap';
          try {
            const adminRef = doc(db, 'admins', user.uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                uid: user.uid,
                email: normalizedEmail,
                role: 'super_admin',
                addedBy: 'system',
                createdAt: serverTimestamp(),
              });
            }
          } catch (adminErr) {
            console.warn('Super admin doc sync skipped:', adminErr);
          }
        }

        // Check admins/{uid}
        let hasAdminDoc = superAdmin || invitedAdmin;
        if (!hasAdminDoc) {
          try {
            initStep = 'admins/get';
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            hasAdminDoc = adminSnap.exists();
          } catch {
            hasAdminDoc = false;
          }
        }
        setIsAdminRecord(hasAdminDoc);

        // Ensure user document & collision-checked referral code exist
        initStep = 'users/get';
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          const displayName = (
            user.displayName ||
            normalizedEmail.split('@')[0] ||
            'Np Task Member'
          ).slice(0, 120);
          const safePhoto = isSafeHttpUrl(user.photoURL)
            ? user.photoURL!.trim().slice(0, 950)
            : '';

          initStep = 'referralCodes/check';
          let uniqueCode = generateReferralCode(displayName);
          for (let attempt = 0; attempt < 6; attempt++) {
            const codeSnap = await getDoc(doc(db, 'referralCodes', uniqueCode));
            if (!codeSnap.exists()) break;
            uniqueCode = generateReferralCode(displayName);
          }

          // Check pending referral code (from /?ref=CODE or typed on Login screen)
          let activePendingRef = pendingRefCode;
          if (!activePendingRef) {
            try {
              activePendingRef = (
                localStorage.getItem(REF_STORAGE_KEY) ||
                localStorage.getItem('bibxop_pending_ref') ||
                ''
              )
                .trim()
                .toUpperCase();
            } catch {
              activePendingRef = '';
            }
          }

          let referrerId = '';
          let referrerCode = '';
          let joinBonusCoins = 0;
          if (activePendingRef && activePendingRef !== uniqueCode) {
            try {
              const [refCodeSnap, econSnap] = await Promise.all([
                getDoc(doc(db, 'referralCodes', activePendingRef)),
                getDoc(doc(db, 'settings', 'economy')),
              ]);
              if (refCodeSnap.exists()) {
                const refOwner = refCodeSnap.data()?.ownerUid;
                if (refOwner && refOwner !== user.uid) {
                  referrerId = refOwner;
                  referrerCode = activePendingRef;
                  const rawBonus = econSnap.exists()
                    ? econSnap.data()?.referralJoinBonusCoins
                    : undefined;
                  joinBonusCoins =
                    typeof rawBonus === 'number' && Number.isFinite(rawBonus) && rawBonus >= 0
                      ? Math.trunc(rawBonus)
                      : 200;
                }
              }
            } catch {
              // invalid code ignored safely
            }
          }

          const acceptedAt = (() => {
            try {
              return (
                localStorage.getItem(TERMS_STORAGE_KEY) ||
                localStorage.getItem('bibxop_terms_accepted_at') ||
                new Date().toISOString()
              ).slice(0, 64);
            } catch {
              return new Date().toISOString().slice(0, 64);
            }
          })();

          initStep = 'users/createTransaction';
          const bonusLedgerRef = doc(collection(db, 'ledger'));
          await runTransaction(db, async (tx) => {
            tx.set(userRef, {
              uid: user.uid,
              email: user.email || normalizedEmail,
              displayName,
              photoURL: safePhoto,
              role: hasAdminDoc ? 'admin' : 'user',
              coinBalance: joinBonusCoins,
              lockedCoins: 0,
              lifetimeCoins: joinBonusCoins,
              promoteBalanceRs: 0,
              totalWithdrawnRs: 0,
              referralCode: uniqueCode,
              referredBy: referrerId,
              referredByCode: referrerCode,
              referralEarningsCoins: 0,
              referralCount: 0,
              esewaNumber: '',
              esewaName: '',
              language: 'en',
              theme: 'light',
              banned: false,
              streakCount: 0,
              lastCheckinDay: 0,
              termsAcceptedAt: acceptedAt,
              deviceFingerprint: getDeviceFingerprint(),
              rejectedCount: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'referralCodes', uniqueCode), {
              code: uniqueCode,
              ownerUid: user.uid,
              ownerName: displayName,
              createdAt: serverTimestamp(),
            });

            tx.set(doc(db, 'leaderboard', user.uid), {
              uid: user.uid,
              displayName,
              maskedName: maskDisplayName(displayName),
              photoURL: safePhoto,
              lifetimeCoins: joinBonusCoins,
              updatedAt: serverTimestamp(),
            });

            if (referrerId && referrerCode) {
              tx.set(doc(db, 'referrals', user.uid), {
                referrerId,
                referredUserId: user.uid,
                referredUserName: displayName,
                referralCode: referrerCode,
                totalCommissionCoins: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });

              if (joinBonusCoins > 0) {
                tx.set(bonusLedgerRef, {
                  userId: user.uid,
                  type: 'referral_bonus',
                  amountCoins: joinBonusCoins,
                  balanceAfter: joinBonusCoins,
                  refId: referrerCode,
                  note: `Referral welcome bonus (Code: ${referrerCode})`,
                  createdAt: serverTimestamp(),
                });
              }
            }
          });

          try {
            localStorage.removeItem(REF_STORAGE_KEY);
            setPendingRefCode('');
          } catch {
            // ignore
          }
        } else {
          // Ensure role sync if superAdmin / invitedAdmin
          const data = userSnap.data() as UserProfile;
          if (hasAdminDoc && data.role !== 'admin') {
            initStep = 'users/roleSync';
            await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
          }
          if (data.termsAcceptedAt) {
            setTermsAccepted(true);
          }

          // Backfill leaderboard entry if missing for existing users
          try {
            const lbRef = doc(db, 'leaderboard', user.uid);
            const lbSnap = await getDoc(lbRef);
            if (!lbSnap.exists()) {
              const safeName = (
                data.displayName ||
                user.displayName ||
                normalizedEmail.split('@')[0] ||
                'Member'
              ).slice(0, 120);
              const safePhoto = isSafeHttpUrl(data.photoURL || user.photoURL)
                ? (data.photoURL || user.photoURL || '').trim().slice(0, 950)
                : '';
              await setDoc(lbRef, {
                uid: user.uid,
                displayName: safeName,
                maskedName: maskDisplayName(safeName),
                photoURL: safePhoto,
                lifetimeCoins: Math.max(0, Math.round(Number(data.lifetimeCoins || 0))),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // non-fatal
          }
        }

        // Sync Firestore server time offset so Nepal day checks match Firestore request.time
        try {
          const syncRef = doc(db, 'clockSync', user.uid);
          await setDoc(syncRef, { ts: serverTimestamp() });
          const freshSync = await getDocFromServer(syncRef);
          const serverMs = freshSync.data()?.ts?.toMillis?.();
          if (typeof serverMs === 'number' && serverMs > 0) {
            setFirestoreServerNowMs(serverMs);
          }
        } catch {
          // non-fatal clock sync fallback
        }

        if (hasAdminDoc && normalizedEmail) {
          initStep = 'settings/seed';
          await seedDefaultsIfAdmin(normalizedEmail);
        }
      } catch (err) {
        console.error(`Auth initialization error (${initStep}):`, err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Live listener on current user's profile & real-time admin/invite status
  useEffect(() => {
    if (!firebaseUser || !authReady) return;
    const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
    const superAdmin = isSuperAdminEmail(normalizedEmail);

    const userRef = doc(db, 'users', firebaseUser.uid);
    const unsubUser = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.language) setLang(data.language);
          if (data.theme) setTheme(data.theme);
          if (data.termsAcceptedAt) setTermsAccepted(true);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
    );

    const unsubAdminDoc = onSnapshot(
      doc(db, 'admins', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setIsAdminRecord(true);
        } else if (!superAdmin) {
          setIsAdminRecord(false);
        }
      },
      () => undefined
    );

    const unsubInviteDoc =
      !superAdmin && normalizedEmail
        ? onSnapshot(
            doc(db, 'adminInvites', normalizedEmail),
            async (snap) => {
              if (!snap.exists()) return;
              setIsAdminRecord(true);
              try {
                const adminRef = doc(db, 'admins', firebaseUser.uid);
                const adminSnap = await getDoc(adminRef);
                if (!adminSnap.exists()) {
                  await setDoc(adminRef, {
                    uid: firebaseUser.uid,
                    email: normalizedEmail,
                    role: 'admin',
                    addedBy: snap.data()?.addedBy || 'super_admin',
                    createdAt: serverTimestamp(),
                  });
                }
                const uSnap = await getDoc(userRef);
                if (uSnap.exists() && uSnap.data()?.role !== 'admin') {
                  await updateDoc(userRef, {
                    role: 'admin',
                    updatedAt: serverTimestamp(),
                  });
                }
                await seedDefaultsIfAdmin(normalizedEmail);
              } catch {
                // ignore background sync retry
              }
            },
            () => undefined
          )
        : () => undefined;

    return () => {
      unsubUser();
      unsubAdminDoc();
      unsubInviteDoc();
    };
  }, [firebaseUser, authReady]);

  const acceptTerms = async () => {
    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(TERMS_STORAGE_KEY, nowIso);
    } catch {
      // ignore
    }
    setTermsAccepted(true);
    if (firebaseUser && profile && !profile.termsAcceptedAt) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          termsAcceptedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const updatePendingRefCode = (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    try {
      if (clean) {
        localStorage.setItem(REF_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(REF_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    setPendingRefCode(clean);
  };

  const clearPendingRefCode = () => {
    try {
      localStorage.removeItem(REF_STORAGE_KEY);
      localStorage.removeItem('bibxop_pending_ref');
    } catch {
      // ignore
    }
    setPendingRefCode('');
  };

  const isSuperAdmin = isSuperAdminEmail(firebaseUser?.email);
  const isAdmin = isSuperAdmin || isAdminRecord || profile?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        isAdmin,
        isSuperAdmin,
        termsAccepted,
        acceptTerms,
        signInWithGoogle,
        logout,
        pendingRefCode,
        updatePendingRefCode,
        clearPendingRefCode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
