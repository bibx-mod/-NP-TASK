import React from 'react';
import { APP_LOGO_PATH } from '../config/constants';
import { useSettings } from '../contexts/SettingsContext';
import { isSafeAssetUrl } from '../lib/utils';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, className = '' }) => {
  const { app } = useSettings();
  const [imgError, setImgError] = React.useState(false);

  const isLegacyLogo =
    !app.logoUrl ||
    app.logoUrl === '/icon.svg' ||
    app.logoUrl === '/icon-maskable.svg' ||
    app.logoUrl === '/np-task-logo.png';

  const rawCustomLogo =
    !isLegacyLogo && isSafeAssetUrl(app.logoUrl)
      ? app.logoUrl
      : '';

  const logoSrc = rawCustomLogo || APP_LOGO_PATH;

  React.useEffect(() => {
    setImgError(false);
  }, [logoSrc]);

  if (logoSrc && !imgError) {
    return (
      <img
        src={logoSrc}
        alt={app.appName || 'Np Task'}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`rounded-full object-cover shrink-0 bg-[#040B24] shadow-sm ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="npBg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={app.secondaryColor || '#003893'} />
          <stop offset="100%" stopColor="#091B44" />
        </linearGradient>
        <linearGradient id="npGold" x1="160" y1="90" x2="352" y2="280" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFD447" />
          <stop offset="100%" stopColor={app.accentColor || '#F5B301'} />
        </linearGradient>
        <linearGradient id="npCrimson" x1="90" y1="220" x2="422" y2="410" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={app.primaryColor || '#DC143C'} />
          <stop offset="100%" stopColor="#9B0A28" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill="url(#npBg)" />
      <circle cx="256" cy="184" r="68" fill="url(#npGold)" />
      <path d="M72 372L176 230L234 302L292 204L440 372H72Z" fill="url(#npCrimson)" />
      <rect x="96" y="388" width="320" height="12" rx="6" fill={app.accentColor || '#F5B301'} />
    </svg>
  );
};
