import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { DIRECT_LINKS, openDirectLinkNow } from '../lib/directAds';

interface BannerAdWidgetProps {
  size?: '320x50' | '160x600' | 'banner';
  className?: string;
}

function buildAtOptionsSrcDoc(key: string, width: number, height: number): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        width: 100%;
        height: 100%;
      }
    </style>
  </head>
  <body>
    <script type="text/javascript">
      atOptions = {
        'key' : '${key}',
        'format' : 'iframe',
        'height' : ${height},
        'width' : ${width},
        'params' : {}
      };
      function notifyEmpty() {
        try {
          window.parent.postMessage({ type: 'nptask-banner-empty', key: '${key}' }, '*');
        } catch (e) {}
      }
      setTimeout(function () {
        var hasContent = document.body && (document.body.querySelector('iframe, img, a, ins, div') !== null);
        if (!hasContent) notifyEmpty();
      }, 4500);
    </script>
    <script
      type="text/javascript"
      data-cfasync="false"
      src="https://bicea.org/22/${key}"
      onerror="notifyEmpty()"
    ></script>
  </body>
</html>`;
}

export const BannerAdWidget: React.FC<BannerAdWidgetProps> = ({
  size = 'banner',
  className = '',
}) => {
  const { lang } = useI18n();
  const [iframeFailed, setIframeFailed] = useState(false);

  const iframeConfig = useMemo(() => {
    if (size === '320x50') {
      return {
        key: 'ee83cc457fa55243ef8b736e7c147e96',
        width: 320,
        height: 50,
        srcDoc: buildAtOptionsSrcDoc('ee83cc457fa55243ef8b736e7c147e96', 320, 50),
      };
    }
    if (size === '160x600') {
      return {
        key: '8de372dabfcc801e9b31fcda1707bbdf',
        width: 160,
        height: 600,
        srcDoc: buildAtOptionsSrcDoc('8de372dabfcc801e9b31fcda1707bbdf', 160, 600),
      };
    }
    return null;
  }, [size]);

  useEffect(() => {
    setIframeFailed(false);
    if (!iframeConfig) return undefined;
    const onMsg = (e: MessageEvent) => {
      if (e.data && e.data.type === 'nptask-banner-empty' && e.data.key === iframeConfig.key) {
        setIframeFailed(true);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [iframeConfig]);

  const sponsorUrl = useMemo(
    () => DIRECT_LINKS[Math.floor(Math.random() * DIRECT_LINKS.length)],
    []
  );

  if (iframeConfig) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden ${className}`}
      >
        <div className="w-full flex items-center justify-between mb-1.5 px-1 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
            <Sparkles className="w-3 h-3" />
            {lang === 'ne' ? 'प्रायोजित विज्ञापन' : 'Sponsored Ad'}
          </span>
          <button
            type="button"
            data-no-direct-ad="true"
            onClick={(e) => {
              e.stopPropagation();
              openDirectLinkNow('https://arwf.org/4/000b23e5e0b8c1b696e61d3d3e4dce82');
            }}
            className="text-[11px] font-semibold text-[#003893] dark:text-blue-400 hover:underline cursor-pointer"
          >
            {lang === 'ne' ? 'खोल्नुहोस्' : 'Open Offer'}
          </button>
        </div>

        <div
          className={`relative flex items-center justify-center rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 max-w-full ${
            size === '160x600' ? 'w-[160px] h-[600px]' : 'w-[320px] h-[50px]'
          }`}
        >
          {/* Steady interactive fallback visible underneath so the banner slot is never blank or dead */}
          <button
            type="button"
            data-no-direct-ad="true"
            onClick={(e) => {
              e.stopPropagation();
              openDirectLinkNow(sponsorUrl);
            }}
            className={`absolute inset-0 flex items-center justify-between gap-2 px-3 bg-gradient-to-r from-[#071434] via-[#003893] to-[#DC143C] text-white text-left cursor-pointer ${
              iframeFailed ? 'z-20' : 'z-0'
            }`}
          >
            <span className="text-[11px] font-extrabold truncate">
              {size === '160x600'
                ? 'Featured Partner Offers'
                : 'Exclusive Partner Rewards & Bonus'}
            </span>
            <span className="text-[10px] font-extrabold bg-[#F5B301] text-slate-950 px-2 py-0.5 rounded shrink-0">
              Open
            </span>
          </button>

          {/* Sandbox intentionally excludes allow-top-navigation so banners never hijack the main app tab */}
          {!iframeFailed && (
            <iframe
              title={`Sponsored Banner ${iframeConfig.width}x${iframeConfig.height}`}
              srcDoc={iframeConfig.srcDoc}
              width={iframeConfig.width}
              height={iframeConfig.height}
              scrolling="no"
              frameBorder={0}
              sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
              className="relative z-10 border-0 block"
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs ${className}`}
    >
      <div className="flex items-center justify-between mb-2 text-[11px] text-slate-400 px-1">
        <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
          <Sparkles className="w-3 h-3" />
          {lang === 'ne' ? 'विशेष प्रायोजित अफर' : 'Sponsored Promotion'}
        </span>
        <span>Ad Partner</span>
      </div>
      <a
        href={sponsorUrl}
        target="_blank"
        rel="noopener noreferrer"
        data-no-direct-ad="true"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openDirectLinkNow('https://arwf.org/4/000b23e5e0b8c1b696e61d3d3e4dce82');
        }}
        className="w-full p-4 rounded-xl bg-gradient-to-r from-[#003893] to-[#DC143C] text-white font-bold flex items-center justify-between gap-3 shadow-sm hover:opacity-95 transition min-h-[56px]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="p-2 rounded-lg bg-white/20 shrink-0">
            <ExternalLink className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate">
              {lang === 'ne' ? 'विशेष अफर र बोनस हेर्नुहोस्' : 'Special Partner Offer & Rewards'}
            </p>
            <p className="text-[11px] text-white/80 truncate">
              {lang === 'ne' ? 'क्लिक गरेर प्रायोजित अफर खोल्नुहोस्' : 'Tap to explore featured partner offer'}
            </p>
          </div>
        </div>
        <span className="text-xs bg-white text-[#003893] font-extrabold px-3 py-1.5 rounded-lg shrink-0">
          {lang === 'ne' ? 'हेर्नुहोस्' : 'Visit'}
        </span>
      </a>
    </div>
  );
};
