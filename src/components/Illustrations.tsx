import React from 'react';

export const CoinIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="14" fill="#F5B301" />
    <circle cx="16" cy="16" r="10.5" stroke="#854D0E" strokeWidth="1.5" strokeOpacity="0.45" />
    <path
      d="M16 9V23M12.5 12.5H18C19.4 12.5 20.5 13.5 20.5 14.8C20.5 16.1 19.4 17 18 17H14C12.6 17 11.5 18 11.5 19.3C11.5 20.6 12.6 21.5 14 21.5H19.5"
      stroke="#451A03"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

export const MedalSvg: React.FC<{ rank: 1 | 2 | 3; className?: string }> = ({
  rank,
  className = 'w-11 h-11',
}) => {
  const colors =
    rank === 1
      ? { rim: '#F5B301', inner: '#FEF08A', ribbon: '#DC143C', text: '#713F12' }
      : rank === 2
      ? { rim: '#94A3B8', inner: '#E2E8F0', ribbon: '#003893', text: '#1E293B' }
      : { rim: '#D97706', inner: '#FDE68A', ribbon: '#7C2D12', text: '#451A03' };

  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-label={`Rank ${rank} medal`}>
      <path d="M16 4H22L24 16H19L16 4Z" fill={colors.ribbon} />
      <path d="M32 4H26L24 16H29L32 4Z" fill={colors.ribbon} fillOpacity="0.85" />
      <circle cx="24" cy="28" r="15" fill={colors.rim} />
      <circle cx="24" cy="28" r="11.5" fill={colors.inner} />
      <text
        x="24"
        y="33"
        textAnchor="middle"
        fill={colors.text}
        fontSize="14"
        fontWeight="800"
        fontFamily="JetBrains Mono, monospace"
      >
        {rank}
      </text>
    </svg>
  );
};

export const TasksIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="8" y="6" width="32" height="36" rx="6" fill="#EFF6FF" stroke="#003893" strokeWidth="2" />
    <path d="M16 16L19 19L25 13" stroke="#DC143C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="28" y="15" width="7" height="3" rx="1.5" fill="#003893" fillOpacity="0.4" />
    <path d="M16 25L19 28L25 22" stroke="#16A34A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="28" y="24" width="7" height="3" rx="1.5" fill="#003893" fillOpacity="0.4" />
    <circle cx="20" cy="34" r="3" fill="#F5B301" />
    <rect x="26" y="32.5" width="9" height="3" rx="1.5" fill="#003893" fillOpacity="0.4" />
  </svg>
);

export const WalletIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="6" y="12" width="36" height="26" rx="6" fill="#003893" />
    <path d="M10 12C10 9.8 11.8 8 14 8H34C36.2 8 38 9.8 38 12H10Z" fill="#DC143C" />
    <rect x="28" y="20" width="14" height="10" rx="3" fill="#F5B301" />
    <circle cx="33" cy="25" r="2" fill="#091B44" />
  </svg>
);

export const ReferralIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="17" cy="17" r="6" fill="#003893" />
    <path d="M8 34C8 29 12 26 17 26C22 26 26 29 26 34" stroke="#003893" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="33" cy="19" r="5" fill="#DC143C" />
    <path d="M27 34C27 30 30 27 34 27C38 27 41 30 41 34" stroke="#DC143C" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="25" cy="11" r="4" fill="#F5B301" />
  </svg>
);

export const CheckinIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="7" y="10" width="34" height="31" rx="6" fill="#FFFBEB" stroke="#F5B301" strokeWidth="2" />
    <path d="M7 18H41" stroke="#F5B301" strokeWidth="2" />
    <path d="M16 6V12M32 6V12" stroke="#DC143C" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M17 29L22 34L32 23" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const WithdrawIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="8" y="10" width="32" height="28" rx="6" fill="#ECFDF5" stroke="#16A34A" strokeWidth="2" />
    <path d="M24 18V30M24 18L19 23M24 18L29 23" stroke="#16A34A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="36" cy="34" r="7" fill="#F5B301" />
    <text x="36" y="37" textAnchor="middle" fill="#451A03" fontSize="9" fontWeight="800">₹</text>
  </svg>
);

export const ProofIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="10" y="6" width="28" height="36" rx="5" fill="#F8FAFC" stroke="#003893" strokeWidth="2" />
    <rect x="14" y="12" width="20" height="14" rx="2" fill="#DBEAFE" />
    <path d="M16 24L21 19L25 23L29 17L32 24H16Z" fill="#003893" />
    <circle cx="34" cy="34" r="8" fill="#16A34A" />
    <path d="M30.5 34L33 36.5L37.5 31.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AdsIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="6" y="10" width="36" height="26" rx="6" fill="#FEF2F2" stroke="#DC143C" strokeWidth="2" />
    <path d="M21 18L31 23L21 28V18Z" fill="#DC143C" />
  </svg>
);

export const EmptyStateIllustration: React.FC<{ className?: string }> = ({ className = 'w-24 h-24' }) => (
  <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
    <circle cx="48" cy="48" r="40" className="fill-slate-100 dark:fill-slate-800/80" />
    <path d="M20 66L38 42L48 54L60 36L76 66H20Z" fill="#003893" fillOpacity="0.2" />
    <path d="M38 42L44 49L39 51L35 47L38 42Z" fill="#FFFFFF" fillOpacity="0.8" />
    <path d="M60 36L66 47L60 49L56 44L60 36Z" fill="#FFFFFF" fillOpacity="0.85" />
    <circle cx="68" cy="30" r="8" fill="#F5B301" fillOpacity="0.7" />
    <rect x="26" y="70" width="44" height="4" rx="2" fill="#DC143C" fillOpacity="0.4" />
  </svg>
);
