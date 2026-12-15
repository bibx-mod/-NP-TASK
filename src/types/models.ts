import type { FontPresetId } from '../config/fonts';

export type LanguageCode = 'en' | 'ne';
export type ThemeMode = 'light' | 'dark';
export type UserRole = 'user' | 'admin';
export type TaskCategory = 'follow' | 'like' | 'subscribe' | 'install' | 'share' | 'other';
export type TaskStatus = 'active' | 'paused' | 'expired';
export type UserTaskStatus = 'pending' | 'active' | 'paused' | 'completed' | 'rejected' | 'cancelled';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export type PaymentPurpose = 'user_task' | 'wallet_topup' | 'promote_topup';
export type LedgerType =
  | 'task_reward'
  | 'checkin'
  | 'referral_bonus'
  | 'withdrawal_lock'
  | 'withdrawal_approved'
  | 'withdrawal_refund'
  | 'task_escrow'
  | 'task_refund'
  | 'topup_credit'
  | 'admin_adjustment'
  | 'promote_topup'
  | 'promote_spend'
  | 'promote_refund'
  | 'promote_adjustment'
  | 'shortlink_reward'
  | 'ad_reward'
  | 'tap_reward'
  | 'leaderboard_reward';

export type AdPlacement = 'all' | 'profile' | 'checkin' | 'watch';

export interface PromotionPackage {
  id: string;
  labelEn: string;
  labelNe: string;
  durationHours: number;
  priceRs: number;
  priceCoins: number;
  maxClaims: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  coinBalance: number;
  lockedCoins: number;
  lifetimeCoins: number;
  promoteBalanceRs?: number;
  totalWithdrawnRs?: number;
  referralCode: string;
  referredBy?: string;
  referredByCode?: string;
  referralEarningsCoins?: number;
  referralCount?: number;
  esewaNumber?: string;
  esewaName?: string;
  language?: LanguageCode;
  theme?: ThemeMode;
  banned: boolean;
  banReason?: string;
  streakCount?: number;
  lastCheckinDay?: number;
  lastClaimedLinkId?: string;
  lastWatchAdAtMs?: number;
  watchAdsDayIndex?: number;
  watchAdsTodayCount?: number;
  lastTapDayIndex?: number;
  tapClaimsTodayCount?: number;
  termsAcceptedAt?: string;
  deviceFingerprint?: string;
  rejectedCount?: number;
  createdAt: any;
  updatedAt: any;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  maskedName: string;
  photoURL?: string;
  lifetimeCoins: number;
  updatedAt: any;
}

export interface AdminRecord {
  uid: string;
  email: string;
  role: 'super_admin' | 'admin';
  addedBy?: string;
  createdAt: any;
}

export interface AdminInvite {
  email: string;
  addedBy: string;
  createdAt: any;
}

export interface AppBrandingSettings {
  appName: string;
  taglineEn: string;
  taglineNe: string;
  logoUrl: string;
  developerLogoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  whatsappUrl: string;
  whatsappGroupName?: string;
  supportEmail: string;
  tiktokUrl: string;
  facebookUrl: string;
  telegramUrl: string;
  customReferralUrl?: string;
  customReferralMode?: 'append_code' | 'exact';
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcementBanner: string;
  announcementEnabled: boolean;
  fontPreset?: FontPresetId;
  fontV2Migrated?: boolean;
  updatedAt?: any;
  updatedBy?: string;
}

export interface EconomySettings {
  coinsPerRupee: number;
  minWithdrawRs: number;
  withdrawalFeePercent: number;
  onePendingWithdrawalOnly: boolean;
  referralCommissionPercent: number;
  referralJoinBonusCoins?: number;
  referralV2Migrated?: boolean;
  referralBonusPaidByPlatform: boolean;
  tiktokTaskRewardCoins: number;
  userTaskPlatformFeePercent: number;
  minUserTaskRewardCoins: number;
  paymentTiersRs: number[];
  allowCustomPaymentAmount: boolean;
  refundUnusedUserTaskCoins: boolean;
  promotionPackages?: PromotionPackage[];
  watchAdRewardCoins?: number;
  watchAdCooldownSec?: number;
  watchAdDurationSec?: number;
  watchAdDailySlots?: number;
  tapChallengeTargetTaps?: number;
  tapChallengeRewardCoins?: number;
  tapChallengeLinkInterval?: number;
  tapChallengeDailyLimit?: number;
  tapChallengeDirectUrl?: string;
  leaderboardFirstRewardCoins?: number;
  leaderboardSecondRewardCoins?: number;
  leaderboardThirdRewardCoins?: number;
  leaderboardCycleDays?: number;
  leaderboardCycleEndsAtMs?: number;
  updatedAt?: any;
  updatedBy?: string;
}

export interface PaymentSettings {
  esewaId: string;
  esewaAccountName: string;
  esewaQrUrl: string;
  khaltiId?: string;
  khaltiAccountName?: string;
  khaltiQrUrl?: string;
  paymentInstructionsEn: string;
  paymentInstructionsNe: string;
  updatedAt?: any;
  updatedBy?: string;
}

export interface IntegrationsSettings {
  imgbbApiKey: string;
  imgbbEndpoint: string;
  updatedAt?: any;
  updatedBy?: string;
}

export interface TextsSettings {
  termsTitleEn: string;
  termsTitleNe: string;
  termsBodyEn: string;
  termsBodyNe: string;
  privacyBodyEn: string;
  privacyBodyNe: string;
  updatedAt?: any;
  updatedBy?: string;
}

export interface CheckinSettings {
  enabled: boolean;
  cycleLength: number;
  rewardsByDay: number[];
  adGateEnabled?: boolean;
  adDurationSec?: number;
  updatedAt?: any;
  updatedBy?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  instructions: string;
  targetUrl: string;
  category: TaskCategory;
  rewardCoins: number;
  iconUrl?: string;
  maxCompletions?: number;
  completedCount: number;
  repeatable: boolean;
  priority: number;
  status: TaskStatus;
  expiresAt?: string;
  createdBy?: string;
  isSystemLocked?: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface UserTask {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  instructions: string;
  targetUrl: string;
  category: TaskCategory;
  rewardCoins: number;
  maxCompletions: number;
  completedCount: number;
  escrowCoins: number;
  platformFeeCoins?: number;
  paymentMethod: 'coins' | 'esewa' | 'khalti' | 'promote_wallet';
  paymentAmountRs?: number;
  paymentId?: string;
  packageId?: string;
  durationHours?: number;
  expiresAt?: string;
  expiresAtMs?: number;
  status: UserTaskStatus;
  rejectionReason?: string;
  createdAt: any;
  updatedAt: any;
}

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskSource: 'system' | 'admin' | 'user';
  taskTitle: string;
  rewardCoins: number;
  userId: string;
  userName: string;
  userEmail: string;
  screenshotUrl: string;
  thumbUrl?: string;
  deleteUrl?: string;
  note?: string;
  status: SubmissionStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface PaymentProof {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  paymentMethod?: 'esewa' | 'khalti';
  amountRs: number;
  transactionId: string;
  screenshotUrl: string;
  thumbUrl?: string;
  deleteUrl?: string;
  purpose: PaymentPurpose;
  userTaskId?: string;
  note?: string;
  status: SubmissionStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  payoutMethod?: 'esewa' | 'khalti';
  esewaNumber: string;
  esewaName: string;
  amountCoins: number;
  amountRs: number;
  feeCoins: number;
  netRs: number;
  status: SubmissionStatus;
  esewaRefId?: string;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface LedgerEntry {
  id: string;
  userId: string;
  type: LedgerType;
  amountCoins: number;
  balanceAfter: number;
  refId?: string;
  note: string;
  createdAt: any;
}

export interface ReferralRecord {
  id: string;
  referrerId: string;
  referredUserId: string;
  referredUserName: string;
  referralCode: string;
  totalCommissionCoins: number;
  createdAt: any;
  updatedAt: any;
}

export interface CheckinClaim {
  id: string;
  userId: string;
  nepalDayIndex: number;
  nepalDate: string;
  streakDay: number;
  rewardCoins: number;
  claimedAt: any;
}

export interface AdItem {
  id: string;
  type: 'video' | 'link';
  title: string;
  description?: string;
  mediaUrl?: string;
  ctaUrl?: string;
  placement?: AdPlacement;
  durationSec?: number;
  active: boolean;
  impressions: number;
  clicks: number;
  createdAt: any;
  updatedAt: any;
}

export interface SupportConversation {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto?: string;
  lastMessage: string;
  lastSenderRole: 'user' | 'admin';
  unreadByAdmin: number;
  unreadByUser: number;
  createdAt: any;
  updatedAt: any;
}

export interface SupportMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: 'user' | 'admin';
  text: string;
  createdAt: any;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'task' | 'withdrawal' | 'referral' | 'payment' | 'system';
  read: boolean;
  createdAt: any;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt: any;
}

export interface ShortLinkItem {
  id: string;
  title: string;
  description?: string;
  shortUrl: string;
  rewardCoins: number;
  active: boolean;
  claimCount?: number;
  createdBy?: string;
  createdAt: any;
  updatedAt: any;
}

export interface ShortLinkSecret {
  linkId: string;
  secretKey: string;
  rewardCoins: number;
  createdAt: any;
  updatedAt: any;
}

export interface ShortLinkClaim {
  id: string;
  linkId: string;
  linkTitle: string;
  userId: string;
  submittedKey: string;
  rewardCoins: number;
  credited: boolean;
  claimedAt: any;
}
