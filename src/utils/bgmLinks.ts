import type { BgmLink } from '../types';

export type ParsedBgmUrl = {
  kind: 'youtube' | 'url';
  url: string;
  videoId?: string;
  playlistId?: string;
  fallbackName: string;
  isPersonalMix?: boolean;
};

const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YT_PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;

const DRM_DOMAINS = [
  'open.spotify.com',
  'spotify.com',
  'music.apple.com',
  'itunes.apple.com',
  'tidal.com',
  'listen.tidal.com',
  'deezer.com',
  'music.amazon.com',
];

function isYouTubeHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'youtube.com' ||
    h === 'www.youtube.com' ||
    h === 'm.youtube.com' ||
    h === 'music.youtube.com' ||
    h === 'youtu.be' ||
    h === 'www.youtu.be'
  );
}

export function parseBgmUrl(rawInput: string): ParsedBgmUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a YouTube link, YouTube playlist link, or audio URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('That does not look like a valid web link.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// links are supported.');
  }

  const host = parsed.hostname.toLowerCase();

  if (DRM_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`))) {
    throw new Error(
      'Spotify, Apple Music, and Tidal links are DRM-protected and cannot stream directly inside a browser. Use a YouTube video/playlist link or a direct MP3/OGG stream URL instead.'
    );
  }

  if (isYouTubeHost(host)) {
    let videoId: string | undefined;
    let playlistId: string | undefined;
    let isPersonalMix = false;

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      if (YT_VIDEO_ID_RE.test(candidate)) videoId = candidate;
    } else {
      const vParam = parsed.searchParams.get('v')?.trim() ?? '';
      if (YT_VIDEO_ID_RE.test(vParam)) videoId = vParam;

      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        !videoId &&
        segments.length >= 2 &&
        ['shorts', 'live', 'embed', 'v'].includes(segments[0]) &&
        YT_VIDEO_ID_RE.test(segments[1])
      ) {
        videoId = segments[1];
      }
    }

    const listParam = parsed.searchParams.get('list')?.trim() ?? '';
    if (listParam && YT_PLAYLIST_ID_RE.test(listParam)) {
      if (listParam.startsWith('RD') && videoId) {
        // Dynamic personalized YouTube "Mix" lists (RD...) cannot embed as playlists
        isPersonalMix = true;
      } else {
        playlistId = listParam;
      }
    }

    if (!videoId && !playlistId) {
      throw new Error(
        'Could not find a YouTube video or playlist ID in that link.'
      );
    }

    const canonicalUrl = playlistId
      ? videoId
        ? `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`
        : `https://www.youtube.com/playlist?list=${playlistId}`
      : `https://www.youtube.com/watch?v=${videoId}`;

    return {
      kind: 'youtube',
      url: canonicalUrl,
      videoId,
      playlistId,
      isPersonalMix,
      fallbackName: playlistId ? 'YouTube Playlist' : 'YouTube Track',
    };
  }

  const lastSegment = parsed.pathname.split('/').filter(Boolean).pop() ?? '';
  const cleanFileName = decodeURIComponent(lastSegment)
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();

  return {
    kind: 'url',
    url: parsed.toString(),
    fallbackName: cleanFileName || `${host} stream`,
  };
}

export async function resolveBgmMetadata(
  parsed: ParsedBgmUrl
): Promise<{ title: string; author?: string }> {
  if (parsed.kind !== 'youtube') {
    return { title: parsed.fallbackName };
  }
  try {
    const queryUrl = parsed.videoId
      ? `https://www.youtube.com/watch?v=${parsed.videoId}`
      : parsed.url;
    const res = await fetch(
      `/api/bgm/resolve?url=${encodeURIComponent(queryUrl)}`
    );
    if (!res.ok) return { title: parsed.fallbackName };
    const data = (await res.json()) as {
      title?: string | null;
      author?: string | null;
    };
    const title = data.title?.trim() || parsed.fallbackName;
    const author = data.author?.trim() || undefined;
    return { title, author };
  } catch {
    return { title: parsed.fallbackName };
  }
}

export function createBgmLinkFromParsed(
  parsed: ParsedBgmUrl,
  customName?: string,
  author?: string
): BgmLink {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `link-${crypto.randomUUID()}`
      : `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    name: customName?.trim() || parsed.fallbackName,
    kind: parsed.kind,
    url: parsed.url,
    videoId: parsed.videoId,
    playlistId: parsed.playlistId,
    author,
  };
}

/* ---------- YouTube IFrame Player API Loader ---------- */
export type YTPlayerInstance = {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  setVolume: (volume: number) => void;
  setLoop: (loopPlaylists: boolean) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (videoId: string) => void;
  loadPlaylist: (opts: {
    list: string;
    listType: 'playlist';
    index?: number;
  }) => void;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; video_id?: string; author?: string };
  getPlaylist?: () => string[];
  destroy: () => void;
};

export type YTNamespace = {
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: {
          data: number;
          target: YTPlayerInstance;
        }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube player requires a browser.'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      reject(new Error('Timed out loading YouTube player. Check internet access.'));
    }, 12000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (previousCallback) previousCallback();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube Player API unavailable.'));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error('Could not load YouTube IFrame Player API.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}
