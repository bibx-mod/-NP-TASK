export const VAST_SPOTS = [
  'https://bid.onclckstr.com/vast?spot_id=6155263',
  'https://bid.onclckstr.com/vast?spot_id=6155262',
  'https://bid.onclckstr.com/vast?spot_id=6155269',
  'https://bid.onclckstr.com/vast?spot_id=6156085',
];

export interface ParsedVastAd {
  spotUrl: string;
  mediaUrl: string | null;
  clickThroughUrl: string | null;
  durationSeconds: number;
  impressionUrls: string[];
  trackingEvents: {
    start: string[];
    firstQuartile: string[];
    midpoint: string[];
    thirdQuartile: string[];
    complete: string[];
  };
}

const BLOCKED_ADULT_PATTERN =
  /\b(livesex|porn|xxx|xvideos|pornhub|chaturbate|stripchat|cam4|onlyfans|adult|sex|nsfw|fetish|escort)\b/i;

function isSafeFamilyMediaUrl(rawUrl: string): boolean {
  if (!/^https?:\/\//i.test(rawUrl)) return false;
  return !BLOCKED_ADULT_PATTERN.test(rawUrl);
}

function unescapeXmlUrl(raw: string): string {
  return raw
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseDurationToSeconds(raw: string | null | undefined): number {
  if (!raw) return 20;
  const parts = raw.trim().split(':').map(Number);
  if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
    const secs = parts[0] * 3600 + parts[1] * 60 + parts[2];
    return Math.max(20, Math.min(35, Math.round(secs)));
  }
  return 20;
}

function getTexts(parent: Document | Element, tagName: string): string[] {
  const nodes = Array.from(parent.getElementsByTagName(tagName));
  return nodes
    .map((n) => unescapeXmlUrl(n.textContent || ''))
    .filter((t) => /^https?:\/\//i.test(t));
}

export function fireTrackingUrls(urls: string[]) {
  urls.forEach((url) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    } catch {
      // Ignore pixel beacon error
    }
  });
}

async function fetchAndParseVastOnce(url: string, depth = 0): Promise<ParsedVastAd | null> {
  if (depth > 6 || !isSafeFamilyMediaUrl(url)) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
    });
    clearTimeout(timeoutId);
    if (!res.ok) return null;

    const xmlText = await res.text();
    if (!xmlText || !xmlText.includes('<VAST')) return null;

    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const adNodes = Array.from(doc.getElementsByTagName('Ad'));
    const scopes: (Document | Element)[] = adNodes.length > 0 ? adNodes : [doc];

    for (const scope of scopes) {
      const impressionUrls = getTexts(scope, 'Impression');

      // Follow VAST Wrapper hops cleanly
      const wrapperTagUris = getTexts(scope, 'VASTAdTagURI');
      for (const wrapperUri of wrapperTagUris) {
        if (!isSafeFamilyMediaUrl(wrapperUri)) continue;
        const inner = await fetchAndParseVastOnce(wrapperUri, depth + 1);
        if (inner && inner.mediaUrl && isSafeFamilyMediaUrl(inner.mediaUrl)) {
          return {
            ...inner,
            impressionUrls: [...impressionUrls, ...inner.impressionUrls],
          };
        }
      }

      const mediaFiles = Array.from(scope.getElementsByTagName('MediaFile'));
      let chosenMedia: string | null = null;
      for (const mf of mediaFiles) {
        const type = (mf.getAttribute('type') || '').toLowerCase();
        const apiFramework = (mf.getAttribute('apiFramework') || '').toLowerCase();
        const src = unescapeXmlUrl(mf.textContent || '');
        if (!isSafeFamilyMediaUrl(src)) continue;
        if (apiFramework === 'vpaid' || type.includes('javascript')) continue;
        if (type.includes('mp4') || type.includes('webm') || type.includes('ogg')) {
          chosenMedia = src;
          break;
        }
        if (type.startsWith('video/') || /\.(mp4|webm|ogg|mov)(\?|$)/i.test(src)) {
          if (!chosenMedia) chosenMedia = src;
        }
      }

      if (!chosenMedia) continue;

      const durationRaw = scope.getElementsByTagName('Duration')[0]?.textContent;
      const durationSeconds = parseDurationToSeconds(durationRaw);
      const clickThroughRaw = getTexts(scope, 'ClickThrough')[0] || null;
      const clickThroughUrl =
        clickThroughRaw && isSafeFamilyMediaUrl(clickThroughRaw) ? clickThroughRaw : null;

      const trackingNodes = Array.from(scope.getElementsByTagName('Tracking'));
      const trackingEvents = {
        start: [] as string[],
        firstQuartile: [] as string[],
        midpoint: [] as string[],
        thirdQuartile: [] as string[],
        complete: [] as string[],
      };

      trackingNodes.forEach((node) => {
        const event = node.getAttribute('event') as keyof typeof trackingEvents | null;
        const trackUrl = unescapeXmlUrl(node.textContent || '');
        if (event && event in trackingEvents && /^https?:\/\//i.test(trackUrl)) {
          trackingEvents[event].push(trackUrl);
        }
      });

      return {
        spotUrl: url,
        mediaUrl: chosenMedia,
        clickThroughUrl,
        durationSeconds,
        impressionUrls,
        trackingEvents,
      };
    }

    return null;
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

export async function resolveVastCandidates(startIndex = 0): Promise<ParsedVastAd[]> {
  const orderedSpots = VAST_SPOTS.map(
    (_, i) => VAST_SPOTS[(startIndex + i) % VAST_SPOTS.length]
  );

  try {
    const settled = await Promise.allSettled(
      orderedSpots.map((spot) => fetchAndParseVastOnce(spot))
    );
    const valid: ParsedVastAd[] = [];
    const seen = new Set<string>();
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value?.mediaUrl) {
        if (!seen.has(item.value.mediaUrl)) {
          seen.add(item.value.mediaUrl);
          valid.push(item.value);
        }
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export async function resolveVastAd(startIndex = 0): Promise<ParsedVastAd | null> {
  const orderedSpots = VAST_SPOTS.map(
    (_, i) => VAST_SPOTS[(startIndex + i) % VAST_SPOTS.length]
  );

  try {
    const firstValid = await new Promise<ParsedVastAd | null>((resolve) => {
      let pending = orderedSpots.length;
      let resolved = false;

      orderedSpots.forEach((spot) => {
        void fetchAndParseVastOnce(spot)
          .then((parsed) => {
            if (!resolved && parsed && parsed.mediaUrl) {
              resolved = true;
              resolve(parsed);
              return;
            }
            pending -= 1;
            if (!resolved && pending === 0) {
              resolve(null);
            }
          })
          .catch(() => {
            pending -= 1;
            if (!resolved && pending === 0) {
              resolve(null);
            }
          });
      });
    });

    return firstValid;
  } catch {
    return null;
  }
}

export function verifyPlayableVideoUrl(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !url || !isSafeFamilyMediaUrl(url)) {
      resolve(false);
      return;
    }

    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    probe.playsInline = true;

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      probe.removeEventListener('loadedmetadata', onReady);
      probe.removeEventListener('canplay', onReady);
      probe.removeEventListener('error', onFail);
      try {
        probe.removeAttribute('src');
        probe.load();
      } catch {
        // Ignore cleanup errors
      }
      resolve(ok);
    };

    const onReady = () => finish(true);
    const onFail = () => finish(false);

    const timer = window.setTimeout(() => finish(false), timeoutMs);
    probe.addEventListener('loadedmetadata', onReady, { once: true });
    probe.addEventListener('canplay', onReady, { once: true });
    probe.addEventListener('error', onFail, { once: true });
    probe.src = url;
  });
}
