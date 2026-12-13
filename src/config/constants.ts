import type {
  AppBrandingSettings,
  CheckinSettings,
  EconomySettings,
  IntegrationsSettings,
  PaymentSettings,
  PromotionPackage,
  TaskItem,
  TextsSettings,
} from '../types/models';

import { DEFAULT_FONT_PRESET } from './fonts';
import heroVisualImg from '../assets/images/np_task_hero_visual_1795604288085.jpg';
import swayambhuTempleImg from '../assets/images/nepal-swayambhu.jpg';
import patanTempleImg from '../assets/images/nepal-patan.jpg';

export const SUPER_ADMIN_EMAILS = ['bbajgn8@gmail.com', 'bbajgain8@gmail.com'] as const;

export const APP_LOGO_PATH = '/np-task-logo.png?v=20261212';
export const HERO_VISUAL_PATH = heroVisualImg;
export const SWAYAMBHU_TEMPLE_IMAGE = swayambhuTempleImg;
export const PATAN_TEMPLE_IMAGE = patanTempleImg;

export const SYSTEM_TIKTOK_TASK_ID = 'system_tiktok_follow';
export const SYSTEM_TIKTOK_URL =
  'https://www.tiktok.com/@bibekbajgain200?_r=1&_t=ZS-9BhG4OpnMfc';

export const DEFAULT_PROMOTION_PACKAGES: PromotionPackage[] = [
  {
    id: 'boost_24h',
    labelEn: '24 Hours Boost',
    labelNe: '२४ घण्टा प्रचार',
    durationHours: 24,
    priceRs: 10,
    priceCoins: 10,
    maxClaims: 25,
  },
  {
    id: 'boost_48h',
    labelEn: '48 Hours (2 Days) Boost',
    labelNe: '४८ घण्टा (२ दिन) प्रचार',
    durationHours: 48,
    priceRs: 20,
    priceCoins: 20,
    maxClaims: 60,
  },
];

export const FIXED_TIKTOK_REWARD_COINS = 50;

export function buildSystemTikTokTask(): TaskItem {
  return {
    id: SYSTEM_TIKTOK_TASK_ID,
    title: 'Follow on TikTok',
    description:
      'Follow @bibekbajgain200 on TikTok and upload a quick screenshot to earn 50 coins.',
    instructions:
      '1. Tap "Open Link" to open the TikTok profile.\n2. Tap the Follow button.\n3. Take a clear screenshot showing "Following".\n4. Upload the screenshot below for verification.',
    targetUrl: SYSTEM_TIKTOK_URL,
    category: 'follow',
    rewardCoins: FIXED_TIKTOK_REWARD_COINS,
    iconUrl: '',
    completedCount: 0,
    repeatable: false,
    priority: 0,
    status: 'active',
    isSystemLocked: true,
    createdBy: 'system',
    createdAt: null,
    updatedAt: null,
  };
}

export const DEFAULT_APP_SETTINGS: AppBrandingSettings = {
  appName: 'Np Task',
  taglineEn: 'Complete tasks, earn coins & withdraw NPR to eSewa / Khalti',
  taglineNe: 'कार्य पूरा गर्नुहोस्, सिक्का कमाउनुहोस् र eSewa / Khalti मा निकाल्नुहोस्',
  logoUrl: '',
  developerLogoUrl: '',
  primaryColor: '#DC143C',
  secondaryColor: '#003893',
  accentColor: '#F5B301',
  whatsappUrl: '',
  whatsappGroupName: 'Np Task Official Community',
  supportEmail: 'bbajgn8@gmail.com',
  tiktokUrl: SYSTEM_TIKTOK_URL,
  facebookUrl: '',
  telegramUrl: '',
  customReferralUrl: '',
  customReferralMode: 'append_code',
  maintenanceMode: false,
  maintenanceMessage:
    'We are performing scheduled maintenance to improve your experience. Please check back shortly.',
  announcementBanner:
    'Welcome to Np Task! Use only one account per device and upload real task screenshots. Contact Help & Support for quick assistance.',
  announcementEnabled: true,
  fontPreset: DEFAULT_FONT_PRESET,
};

export const DEFAULT_ECONOMY_SETTINGS: EconomySettings = {
  coinsPerRupee: 100,
  minWithdrawRs: 50,
  withdrawalFeePercent: 0,
  onePendingWithdrawalOnly: true,
  referralCommissionPercent: 10,
  referralBonusPaidByPlatform: true,
  tiktokTaskRewardCoins: FIXED_TIKTOK_REWARD_COINS,
  userTaskPlatformFeePercent: 0,
  minUserTaskRewardCoins: 10,
  paymentTiersRs: [10, 20, 50, 100],
  allowCustomPaymentAmount: true,
  refundUnusedUserTaskCoins: true,
  promotionPackages: DEFAULT_PROMOTION_PACKAGES,
  watchAdRewardCoins: 10,
  watchAdCooldownSec: 60,
  watchAdDurationSec: 30,
  watchAdDailySlots: 5,
  tapChallengeTargetTaps: 50,
  tapChallengeRewardCoins: 25,
  tapChallengeLinkInterval: 10,
  tapChallengeDailyLimit: 5,
  tapChallengeDirectUrl: 'https://asiafilm.org/4/00c12b4fab0d77031585e997c84281cc',
  leaderboardFirstRewardCoins: 100,
  leaderboardSecondRewardCoins: 50,
  leaderboardThirdRewardCoins: 25,
  leaderboardCycleDays: 30,
  leaderboardCycleEndsAtMs: 0,
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  esewaId: '',
  esewaAccountName: 'Np Task Admin',
  esewaQrUrl: '',
  khaltiId: '',
  khaltiAccountName: 'Np Task Admin',
  khaltiQrUrl: '',
  paymentInstructionsEn:
    'Send the exact NPR amount via eSewa or Khalti to the number or QR above, enter your Transaction ID, and upload the payment receipt screenshot. Your Promote Wallet updates immediately after admin verification.',
  paymentInstructionsNe:
    'माथिको eSewa वा Khalti नम्बर / QR मा ठीक NPR रकम पठाउनुहोस्, Transaction ID लेख्नुहोस् र भुक्तानी स्क्रिनसट अपलोड गर्नुहोस्। एडमिन स्वीकृतिपछि तपाईंको प्रमोट वालेटमा पैसा जम्मा हुनेछ।',
};

export const DEFAULT_INTEGRATIONS_SETTINGS: IntegrationsSettings = {
  imgbbApiKey: import.meta.env.VITE_IMGBB_API_KEY || '',
  imgbbEndpoint: import.meta.env.VITE_IMGBB_ENDPOINT || 'https://api.imgbb.com/1/upload',
};

export const DEFAULT_TEXT_SETTINGS: TextsSettings = {
  termsTitleEn: 'Terms & Conditions',
  termsTitleNe: 'नियम तथा सर्तहरू',
  termsBodyEn: `Welcome to Np Task. By accessing or using this platform, you agree to the following terms:

1. Authentic Participation: You must complete tasks genuinely using your own real account. Fake, edited, or duplicate screenshots will lead to rejection and account suspension.
2. One Account Policy: Each person is allowed one account. Multiple accounts, automated bots, or self-referrals are strictly prohibited.
3. Coin Economy & Withdrawals: Coins have no cash value until verified and withdrawn via eSewa. Standard conversion rate is configured by the platform.
4. Verification & Processing: Task proofs, Promote Wallet deposits, and eSewa withdrawals are reviewed by administrators. Fraudulent activity forfeits pending balances.
5. Promoted Tasks: User-created promoted tasks run for their selected duration (e.g. 24h / 48h) and automatically expire afterwards.`,
  termsBodyNe: `Np Task मा स्वागत छ। यो प्लेटफर्म प्रयोग गर्नुअघि तलका नियमहरू पालना गर्नुपर्नेछ:

१. वास्तविक सहभागिता: प्रत्येक कार्य आफ्नै वास्तविक खाताबाट इमानदारीपूर्वक पूरा गर्नुपर्छ। नक्कली वा दोहोरिएको स्क्रिनसट पठाएमा खाता निलम्बन गरिनेछ।
२. एक व्यक्ति एक खाता: एउटै व्यक्तिले एकभन्दा बढी खाता खोल्न वा आफैंलाई रेफर गर्न पाइँदैन।
३. सिक्का र निकासी: प्रमाणित सिक्का मात्र eSewa मार्फत निकाल्न सकिन्छ।
४. प्रमाणीकरण: कार्य प्रमाण, प्रमोट वालेट भुक्तानी र eSewa निकासी एडमिनद्वारा जाँच गरिनेछ।
५. प्रचारित कार्यहरू: प्रयोगकर्ताले बनाएका कार्यहरू २४/४८ घण्टाको अवधि सकिएपछि स्वतः हट्छन्।`,
  privacyBodyEn:
    'Np Task collects only your Google account name, email, profile photo, eSewa payout details you provide, and task verification screenshots hosted via ImgBB. We never sell your personal data.',
  privacyBodyNe:
    'Np Task ले Google खाताको नाम, इमेल, प्रोफाइल फोटो, तपाईंले दिनुभएको eSewa विवरण र ImgBB मार्फत पठाइएका स्क्रिनसट मात्र सुरक्षित गर्छ।',
};

export const DEFAULT_CHECKIN_SETTINGS: CheckinSettings = {
  enabled: true,
  cycleLength: 7,
  rewardsByDay: [10, 15, 20, 30, 40, 60, 100],
  adGateEnabled: true,
  adDurationSec: 30,
};
