import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  AudioLines,
  AudioWaveform,
  CircleHelp,
  Keyboard,
  Layers,
  Library,
  Link2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Settings,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { BgmLinksModal } from './components/BgmLinksModal';
import { LibraryDrawer } from './components/LibraryDrawer';
import {
  type DecodedWaveform,
  PadEditor,
  type PreviewPlaybackState,
} from './components/PadEditor';
import { PhoneRemoteView } from './components/PhoneRemoteView';
import { remoteHttp, remoteWs } from './utils/remoteApi';
import { RemoteModal } from './components/RemoteModal';
import { SetsModal } from './components/SetsModal';
import { SettingsDrawer } from './components/SettingsDrawer';
import { ShortcutsDrawer } from './components/ShortcutsDrawer';
import { ThemeSwitch } from './components/ThemeSwitch';
import type {
  RemoteCommand,
  RemoteDeckState,
  RemotePresence,
  RemoteSessionInfo,
} from './remoteTypes';
import {
  type Asset,
  type BgmLink,
  type ConsoleTheme,
  makePads,
  type Pad,
  type PageKey,
  type Project,
  type SavedSample,
  type SavedSetMeta,
} from './types';
import {
  loadYouTubeIframeApi,
  type YTPlayerInstance,
} from './utils/bgmLinks';
import {
  cloneProject,
  createEmptyProject,
  createNewUserSet,
  deleteUserSet,
  exportSetBundle,
  importSetBundle,
  initUserSets,
  loadUserSet,
  saveUserSet,
} from './utils/storage';

export default function App() {
  const [remoteRoute, setRemoteRoute] = useState<{
    roomId: string;
    token: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get('remote')?.trim().toUpperCase() ?? '';
    const token = params.get('t')?.trim() ?? '';
    return roomId && token ? { roomId, token } : null;
  });

  if (remoteRoute) {
    return (
      <PhoneRemoteView
        roomId={remoteRoute.roomId}
        token={remoteRoute.token}
        onExitRemote={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setRemoteRoute(null);
        }}
      />
    );
  }

  return <ConsoleApp />;
}

function ConsoleApp() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [samples, setSamples] = useState<SavedSample[]>([]);
  const [pages, setPages] = useState<Record<PageKey, Pad[]>>({
    A: makePads(15),
    B: makePads(15),
    C: makePads(15),
  });
  const [activePage, setActivePage] = useState<PageKey>('A');
  const pads = pages[activePage];

  const setPads = useCallback(
    (updater: Pad[] | ((current: Pad[]) => Pad[])) => {
      setPages(currentPages => ({
        ...currentPages,
        [activePage]:
          typeof updater === 'function'
            ? updater(currentPages[activePage])
            : updater,
      }));
    },
    [activePage]
  );

  const [lockMode, setLockMode] = useState(false);
  const [theme, setTheme] = useState<ConsoleTheme>(() => {
    try {
      return window.localStorage.getItem('axdeck.theme') === 'terracotta'
        ? 'terracotta'
        : 'charcoal';
    } catch {
      return 'charcoal';
    }
  });
  const [master, setMaster] = useState(82);
  const [bgmLinks, setBgmLinks] = useState<BgmLink[]>([]);
  const [bgmAssetId, setBgmAssetId] = useState<string | null>(null);
  const [bgmVolume, setBgmVolume] = useState(45);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmLinksOpen, setBgmLinksOpen] = useState(false);
  const [ytMonitorVisible, setYtMonitorVisible] = useState(false);
  const [ytTrackTitle, setYtTrackTitle] = useState('');
  const bgmAudio = useRef<HTMLAudioElement | null>(null);
  const bgmUrl = useRef<string | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const bgmLinksRef = useRef<BgmLink[]>(bgmLinks);
  bgmLinksRef.current = bgmLinks;
  const bgmVolumeRef = useRef<number>(bgmVolume);
  bgmVolumeRef.current = bgmVolume;
  const [projectName, setProjectName] = useState('Untitled session');
  const [ownerName, setOwnerName] = useState('Main user');
  const [activeSetId, setActiveSetId] = useState<string | null>(null);
  const [savedSets, setSavedSets] = useState<SavedSetMeta[]>([]);
  const [setsOpen, setSetsOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [remoteSession, setRemoteSession] = useState<RemoteSessionInfo | null>(() => {
    try {
      const raw = window.localStorage.getItem('axdeck.remoteSession');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<RemoteSessionInfo>;
      if (
        typeof parsed.roomId === 'string' &&
        typeof parsed.hostToken === 'string' &&
        typeof parsed.phoneToken === 'string'
      ) {
        return {
          roomId: parsed.roomId,
          hostToken: parsed.hostToken,
          phoneToken: parsed.phoneToken,
          lanOrigins: Array.isArray(parsed.lanOrigins) ? parsed.lanOrigins : [],
        };
      }
    } catch {
      /* ignore corrupt stored session */
    }
    return null;
  });
  const [remoteWsConnected, setRemoteWsConnected] = useState(false);
  const [connectedPhones, setConnectedPhones] = useState(0);
  const [remoteError, setRemoteError] = useState('');
  const remoteWsRef = useRef<WebSocket | null>(null);
  const remoteSessionRef = useRef<RemoteSessionInfo | null>(null);
  remoteSessionRef.current = remoteSession;
  const [capturingPad, setCapturingPad] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const hydratedRef = useRef(false);
  hydratedRef.current = hydrated;
  const [introPhase, setIntroPhase] = useState<'show' | 'blur' | 'done'>(() => {
    try {
      return window.sessionStorage.getItem('axdeck.introSeen') === '1'
        ? 'done'
        : 'show';
    } catch {
      return 'show';
    }
  });

  useEffect(() => {
    if (introPhase === 'done') return;
    try {
      window.sessionStorage.setItem('axdeck.introSeen', '1');
    } catch {
      /* ignore sessionStorage errors */
    }
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const holdMs = reduceMotion ? 260 : 620;
    const fadeMs = reduceMotion ? 180 : 380;
    const blurTimer = window.setTimeout(() => setIntroPhase('blur'), holdMs);
    const doneTimer = window.setTimeout(
      () => setIntroPhase('done'),
      holdMs + fadeMs
    );
    return () => {
      window.clearTimeout(blurTimer);
      window.clearTimeout(doneTimer);
    };
  }, [introPhase]);
  const [notice, setNotice] = useState('');
  const [playingPreview, setPlayingPreview] = useState(false);
  const [previewPlayback, setPreviewPlayback] =
    useState<PreviewPlaybackState | null>(null);
  const [decodedWaveform, setDecodedWaveform] =
    useState<DecodedWaveform | null>(null);
  const [performanceEditorOpen, setPerformanceEditorOpen] = useState(false);
  const [dragOverPad, setDragOverPad] = useState<number | null>(null);
  const [draggingPadId, setDraggingPadId] = useState<number | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [movingSourcePad, setMovingSourcePad] = useState<number | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const buffers = useRef<Map<string, AudioBuffer>>(new Map());
  const decodingRef = useRef<Map<string, Promise<AudioBuffer>>>(new Map());
  const voices = useRef<Map<number, AudioBufferSourceNode[]>>(new Map());
  const masterGain = useRef<GainNode | null>(null);
  const previewRef = useRef<AudioBufferSourceNode | null>(null);
  const scrubRef = useRef<AudioBufferSourceNode | null>(null);
  const assetsRef = useRef<Asset[]>(assets);
  assetsRef.current = assets;

  const selectedPad = pads.find(p => p.id === selected) ?? null;
  const selectedAsset = assets.find(a => a.id === selectedPad?.assetId) ?? null;
  const activeBgmLink = useMemo(
    () => bgmLinks.find(link => link.id === bgmAssetId) ?? null,
    [bgmLinks, bgmAssetId]
  );
  const isYouTubeBgm = activeBgmLink?.kind === 'youtube';
  const isYouTubePlaylist = Boolean(isYouTubeBgm && activeBgmLink?.playlistId);

  const ensureAudioContext = useCallback(() => {
    if (!audioRef.current) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      const gain = ctx.createGain();
      gain.gain.value = master / 100;
      gain.connect(ctx.destination);
      audioRef.current = ctx;
      masterGain.current = gain;
    }
    if (audioRef.current.state === 'running') {
      setReady(true);
    }
    return audioRef.current;
  }, [master]);

  const initAudio = useCallback(async () => {
    const ctx = ensureAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    setReady(true);
    return ctx;
  }, [ensureAudioContext]);

  const saveTimerRef = useRef<number | null>(null);

  const applyProjectToState = useCallback(
    (setId: string, project: Project) => {
      buffers.current.clear();
      decodingRef.current.clear();
      setActiveSetId(setId);
      setPages({
        A: (project.pads ?? makePads(15)).slice(0, 15),
        B: (project.padsB ?? makePads(15)).slice(0, 15),
        C: (project.padsC ?? makePads(15)).slice(0, 15),
      });
      setActivePage(project.activePage ?? 'A');
      setAssets(project.assets ?? []);
      setSamples(project.samples ?? []);
      setBgmLinks(project.bgmLinks ?? []);
      setMaster(project.master ?? 82);
      setBgmAssetId(project.bgmAssetId ?? null);
      setBgmVolume(project.bgmVolume ?? 45);
      setYtTrackTitle('');
      setProjectName(project.projectName || 'Untitled session');
      setOwnerName(project.ownerName || 'Main user');
      if (project.theme === 'terracotta' || project.theme === 'charcoal') {
        setTheme(project.theme);
      }
      setSelected(null);
      setPerformanceEditorOpen(false);
      setSaved(true);
    },
    []
  );

  useEffect(() => {
    initUserSets(theme)
      .then(({ sets, activeSet }) => {
        setSavedSets(sets);
        applyProjectToState(activeSet.id, activeSet.project);
      })
      .finally(() => setHydrated(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyProjectToState]);

  useEffect(() => {
    if (masterGain.current) {
      masterGain.current.gain.setTargetAtTime(
        master / 100,
        audioRef.current?.currentTime ?? 0,
        0.015
      );
    }
  }, [master]);

  const buildCurrentProject = useCallback(
    (): Project => ({
      pads: pages.A,
      padsB: pages.B,
      padsC: pages.C,
      activePage,
      assets,
      samples,
      bgmLinks,
      master,
      projectName,
      ownerName,
      theme,
      bgmAssetId,
      bgmVolume,
    }),
    [
      pages,
      activePage,
      assets,
      samples,
      bgmLinks,
      master,
      projectName,
      ownerName,
      theme,
      bgmAssetId,
      bgmVolume,
    ]
  );

  const currentProjectRef = useRef<{ setId: string | null; project: Project }>({
    setId: activeSetId,
    project: buildCurrentProject(),
  });
  currentProjectRef.current = {
    setId: activeSetId,
    project: buildCurrentProject(),
  };

  const flushSaveCurrentSet = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const { setId, project } = currentProjectRef.current;
    if (!setId) return;
    const nextSets = await saveUserSet(setId, project);
    setSavedSets(nextSets);
    setSaved(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !activeSetId) return;
    setSaved(false);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    const snapshotProject = buildCurrentProject();
    const targetId = activeSetId;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveUserSet(targetId, snapshotProject)
        .then(nextSets => {
          setSavedSets(nextSets);
          setSaved(true);
        })
        .catch(() =>
          setNotice('Could not save locally. Browser storage may be full.')
        );
    }, 400);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [hydrated, activeSetId, buildCurrentProject]);

  useEffect(() => {
    const handleFlushOnLeave = () => {
      const { setId, project } = currentProjectRef.current;
      if (hydrated && setId) {
        void saveUserSet(setId, project);
      }
    };
    window.addEventListener('pagehide', handleFlushOnLeave);
    return () => window.removeEventListener('pagehide', handleFlushOnLeave);
  }, [hydrated]);

  useEffect(() => {
    let cancelled = false;

    if (bgmUrl.current) URL.revokeObjectURL(bgmUrl.current);
    bgmUrl.current = null;
    bgmAudio.current?.pause();
    bgmAudio.current = null;
    setBgmPlaying(false);
    setYtTrackTitle('');

    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.destroy();
      } catch {
        /* ignore destroy error */
      }
      ytPlayerRef.current = null;
    }
    if (ytMountRef.current) {
      ytMountRef.current.innerHTML = '';
    }

    if (!bgmAssetId) return;

    const localTrack = assetsRef.current.find(asset => asset.id === bgmAssetId);
    if (localTrack) {
      const url = URL.createObjectURL(
        new Blob([localTrack.data], { type: localTrack.type || 'audio/mpeg' })
      );
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.loop = true;
      audio.volume = bgmVolumeRef.current / 100;
      audio.addEventListener('play', () => setBgmPlaying(true));
      audio.addEventListener('pause', () => setBgmPlaying(false));
      audio.addEventListener('ended', () => setBgmPlaying(false));
      bgmUrl.current = url;
      bgmAudio.current = audio;
      return () => {
        audio.pause();
        URL.revokeObjectURL(url);
        if (bgmAudio.current === audio) bgmAudio.current = null;
      };
    }

    const onlineLink = bgmLinksRef.current.find(link => link.id === bgmAssetId);
    if (!onlineLink) return;

    if (onlineLink.kind === 'url') {
      const audio = new Audio(onlineLink.url);
      audio.loop = true;
      audio.volume = bgmVolumeRef.current / 100;
      audio.addEventListener('play', () => setBgmPlaying(true));
      audio.addEventListener('pause', () => setBgmPlaying(false));
      audio.addEventListener('ended', () => setBgmPlaying(false));
      audio.addEventListener('error', () => {
        setBgmPlaying(false);
        setNotice(
          'Could not stream that audio URL. Check the link or try a YouTube link.'
        );
      });
      bgmAudio.current = audio;
      return () => {
        audio.pause();
        if (bgmAudio.current === audio) bgmAudio.current = null;
      };
    }

    if (onlineLink.kind === 'youtube') {
      void loadYouTubeIframeApi()
        .then(YT => {
          if (cancelled || !ytMountRef.current) return;
          const hostEl = document.createElement('div');
          ytMountRef.current.innerHTML = '';
          ytMountRef.current.appendChild(hostEl);

          const playerVars: Record<string, string | number> = {
            autoplay: 0,
            controls: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            enablejsapi: 1,
          };
          if (onlineLink.playlistId) {
            playerVars.listType = 'playlist';
            playerVars.list = onlineLink.playlistId;
          }

          const player = new YT.Player(hostEl, {
            width: '100%',
            height: '100%',
            videoId: onlineLink.playlistId ? undefined : onlineLink.videoId,
            playerVars,
            events: {
              onReady: event => {
                if (cancelled) return;
                try {
                  event.target.setVolume(bgmVolumeRef.current);
                  if (onlineLink.playlistId) {
                    event.target.setLoop(true);
                  }
                  const title = event.target.getVideoData?.()?.title?.trim();
                  if (title) setYtTrackTitle(title);
                } catch {
                  /* ignore */
                }
              },
              onStateChange: event => {
                if (cancelled) return;
                const st = event.data;
                if (st === YT.PlayerState.PLAYING) {
                  setBgmPlaying(true);
                  const title = event.target.getVideoData?.()?.title?.trim();
                  if (title) setYtTrackTitle(title);
                } else if (st === YT.PlayerState.PAUSED) {
                  setBgmPlaying(false);
                } else if (st === YT.PlayerState.ENDED) {
                  if (!onlineLink.playlistId) {
                    try {
                      event.target.seekTo(0, true);
                      event.target.playVideo();
                    } catch {
                      setBgmPlaying(false);
                    }
                  } else {
                    setBgmPlaying(false);
                  }
                }
              },
              onError: event => {
                if (cancelled) return;
                setBgmPlaying(false);
                if (event.data === 101 || event.data === 150) {
                  setNotice(
                    'This YouTube owner disabled embedded playback. Try another YouTube link or playlist.'
                  );
                } else if (event.data === 100) {
                  setNotice('That YouTube video or playlist is private or unavailable.');
                } else {
                  setNotice('YouTube player could not load this link.');
                }
              },
            },
          });

          ytPlayerRef.current = player;
        })
        .catch(err => {
          if (!cancelled) {
            setNotice(
              err instanceof Error
                ? err.message
                : 'Could not initialize YouTube player.'
            );
          }
        });

      return () => {
        cancelled = true;
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            /* ignore */
          }
          ytPlayerRef.current = null;
        }
        if (ytMountRef.current) {
          ytMountRef.current.innerHTML = '';
        }
      };
    }

    return () => {
      cancelled = true;
    };
  }, [bgmAssetId, activeSetId]);

  useEffect(() => {
    if (bgmAudio.current) bgmAudio.current.volume = bgmVolume / 100;
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(bgmVolume);
      } catch {
        /* ignore while initializing */
      }
    }
  }, [bgmVolume, bgmAssetId]);

  const toggleBgm = async () => {
    if (isYouTubeBgm) {
      const player = ytPlayerRef.current;
      if (!player) {
        setNotice('YouTube player is still loading. Try again in a second.');
        return;
      }
      try {
        const state = player.getPlayerState();
        if (state === 1 || state === 3) {
          player.pauseVideo();
        } else {
          player.playVideo();
        }
      } catch {
        setNotice(
          'Open the YouTube mini view and tap Play once if the browser paused playback.'
        );
      }
      return;
    }

    const audio = bgmAudio.current;
    if (!audio) {
      setNotice('Choose a background track or add a YouTube link first.');
      return;
    }
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setNotice(
          'Browser could not start the background track. Press Play again.'
        );
      }
    } else {
      audio.pause();
    }
  };

  const stopBgm = () => {
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.stopVideo();
      } catch {
        /* ignore */
      }
    }
    if (bgmAudio.current) {
      bgmAudio.current.pause();
      bgmAudio.current.currentTime = 0;
    }
    setBgmPlaying(false);
  };

  const prevBgmTrack = () => {
    if (!isYouTubePlaylist || !ytPlayerRef.current) return;
    try {
      ytPlayerRef.current.previousVideo();
    } catch {
      /* ignore */
    }
  };

  const nextBgmTrack = () => {
    if (!isYouTubePlaylist || !ytPlayerRef.current) return;
    try {
      ytPlayerRef.current.nextVideo();
    } catch {
      /* ignore */
    }
  };

  const getBuffer = useCallback(
    async (asset: Asset) => {
      const cached = buffers.current.get(asset.id);
      if (cached) return cached;
      const inFlight = decodingRef.current.get(asset.id);
      if (inFlight) return inFlight;

      const ctx = ensureAudioContext();
      const decodeTask = ctx
        .decodeAudioData(asset.data.slice(0))
        .then(decoded => {
          buffers.current.set(asset.id, decoded);
          decodingRef.current.delete(asset.id);
          return decoded;
        })
        .catch(err => {
          decodingRef.current.delete(asset.id);
          throw err;
        });
      decodingRef.current.set(asset.id, decodeTask);
      return decodeTask;
    },
    [ensureAudioContext]
  );

  // Pre-decode loaded pad sounds immediately after refresh/set load so first tap has 0ms decode lag
  useEffect(() => {
    if (!hydrated || !assets.length) return;
    let cancelled = false;

    const prioritizedIds: string[] = [];
    const seen = new Set<string>();
    const pushAssetId = (id: string | null | undefined) => {
      if (!id || seen.has(id) || buffers.current.has(id)) return;
      seen.add(id);
      prioritizedIds.push(id);
    };

    for (const p of pages[activePage]) pushAssetId(p.assetId);
    for (const key of ['A', 'B', 'C'] as const) {
      if (key === activePage) continue;
      for (const p of pages[key]) pushAssetId(p.assetId);
    }
    for (const a of assets) pushAssetId(a.id);

    if (!prioritizedIds.length) return;

    const prewarm = async () => {
      for (const id of prioritizedIds) {
        if (cancelled) return;
        const asset = assetsRef.current.find(a => a.id === id);
        if (!asset || buffers.current.has(id)) continue;
        try {
          await getBuffer(asset);
        } catch {
          /* ignore unsupported pre-decode; trigger() surfaces error if clicked */
        }
      }
    };

    void prewarm();
    return () => {
      cancelled = true;
    };
  }, [hydrated, activeSetId, assets, pages, activePage, getBuffer]);

  const stopPad = (id: number) => {
    (voices.current.get(id) ?? []).forEach(source => {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    });
    voices.current.delete(id);
    setActive(current => current.filter(x => x !== id));
  };

  const stopPreviewAudio = () => {
    if (previewRef.current) {
      const prev = previewRef.current;
      previewRef.current = null;
      try {
        prev.stop();
      } catch {
        /* already stopped */
      }
    }
    if (scrubRef.current) {
      const prevScrub = scrubRef.current;
      scrubRef.current = null;
      try {
        prevScrub.stop();
      } catch {
        /* already stopped */
      }
    }
    setPlayingPreview(false);
    setPreviewPlayback(null);
  };

  const stopAll = () => {
    voices.current.forEach(sources =>
      sources.forEach(source => {
        try {
          source.stop();
        } catch {
          /* already stopped */
        }
      })
    );
    voices.current.clear();
    setActive([]);
    stopPreviewAudio();
  };

  const trigger = async (pad: Pad) => {
    if (!pad.assetId) {
      if (lockMode) return;
      setSelected(pad.id);
      setLibraryOpen(true);
      return;
    }
    if (pad.mode === 'toggle' && active.includes(pad.id)) {
      stopPad(pad.id);
      return;
    }
    if (pad.mode === 'loop' && active.includes(pad.id)) stopPad(pad.id);
    if (pad.mode === 'one-shot') stopPad(pad.id);
    try {
      const asset = assets.find(a => a.id === pad.assetId);
      if (!asset) return;

      const warmCtx = audioRef.current;
      const warmBuffer = buffers.current.get(asset.id);
      const ctx =
        warmCtx && warmCtx.state === 'running' ? warmCtx : await initAudio();
      const buffer = warmBuffer ?? (await getBuffer(asset));

      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = pad.speed;
      const start = Math.max(0, Math.min(pad.start, buffer.duration));
      const end = Math.max(
        start + 0.01,
        Math.min(pad.end || buffer.duration, buffer.duration)
      );
      source.loop = pad.mode !== 'one-shot';
      source.loopStart = start;
      source.loopEnd = end;
      gain.gain.value = pad.volume / 100;
      source.connect(gain);
      gain.connect(masterGain.current!);
      const list = voices.current.get(pad.id) ?? [];
      list.push(source);
      voices.current.set(pad.id, list);
      setActive(current =>
        current.includes(pad.id) ? current : [...current, pad.id]
      );
      source.onended = () => {
        const remaining = (voices.current.get(pad.id) ?? []).filter(
          v => v !== source
        );
        if (remaining.length) voices.current.set(pad.id, remaining);
        else {
          voices.current.delete(pad.id);
          setActive(current => current.filter(x => x !== pad.id));
        }
      };
      if (pad.mode === 'one-shot') source.start(0, start, end - start);
      else source.start(0, start);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to play this audio file.'
      );
    }
  };

  const assignSample = (padId: number, sample: SavedSample) => {
    const asset = assets.find(a => a.id === sample.assetId);
    if (!asset) {
      setNotice('That sample audio file is no longer in this set.');
      return;
    }
    const safeStart = Math.max(
      0,
      Math.min(sample.start, Math.max(0, asset.duration - 0.01))
    );
    const safeEnd = Math.max(
      safeStart + 0.01,
      Math.min(sample.end > 0 ? sample.end : asset.duration, asset.duration)
    );
    updatePad(padId, {
      assetId: asset.id,
      name: sample.name || asset.name,
      start: safeStart,
      end: safeEnd,
      volume: sample.volume,
      mode: sample.mode,
      speed: sample.speed,
    });
    setSelected(padId);
    setLibraryOpen(false);
    setPerformanceEditorOpen(lockMode);
    setNotice(
      `Sample "${sample.name || asset.name}" assigned to pad ${String(padId).padStart(2, '0')} with exact cut.`
    );
  };

  const saveSampleFromPad = (pad: Pad) => {
    if (!pad.assetId) return;
    const asset = assets.find(a => a.id === pad.assetId);
    if (!asset) return;
    const start = Math.max(
      0,
      Math.min(pad.start, Math.max(0, asset.duration - 0.01))
    );
    const end = Math.max(
      start + 0.01,
      Math.min(pad.end > 0 ? pad.end : asset.duration, asset.duration)
    );
    const cleanName =
      pad.name && pad.name !== 'Empty pad' ? pad.name.trim() : asset.name;
    const nextSample: SavedSample = {
      id: crypto.randomUUID(),
      name: cleanName,
      assetId: asset.id,
      start,
      end,
      volume: pad.volume,
      mode: pad.mode,
      speed: pad.speed,
    };
    setSamples(current => {
      const exists = current.some(
        item =>
          item.assetId === nextSample.assetId &&
          item.name.trim().toLowerCase() ===
            nextSample.name.trim().toLowerCase() &&
          Math.abs(item.start - nextSample.start) < 0.01 &&
          Math.abs(item.end - nextSample.end) < 0.01 &&
          item.mode === nextSample.mode &&
          Math.abs(item.speed - nextSample.speed) < 0.01 &&
          item.volume === nextSample.volume
      );
      if (exists) return current;
      return [nextSample, ...current];
    });
    setNotice(`Saved "${cleanName}" (${start.toFixed(2)}s–${end.toFixed(2)}s) to Library samples.`);
  };

  const deleteSample = (sampleId: string) => {
    setSamples(current => current.filter(item => item.id !== sampleId));
  };

  const importFiles = async (files: FileList | File[], targetPadId?: number) => {
    const accepted = Array.from(files).filter(
      file =>
        /\.(wav|mp3|ogg|oga)$/i.test(file.name) ||
        ['audio/wav', 'audio/mpeg', 'audio/ogg'].includes(file.type)
    );
    if (!accepted.length) {
      setNotice('Choose a WAV, MP3, or OGG audio file.');
      return;
    }
    const ctx = await initAudio();
    let importTarget: number | null | undefined = targetPadId ?? selected;
    for (const file of accepted) {
      try {
        const data = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(data.slice(0));
        const asset: Asset = {
          id: crypto.randomUUID(),
          name: file.name.replace(/\.[^.]+$/, ''),
          data,
          duration: decoded.duration,
          type: file.type || 'audio/unknown',
        };
        buffers.current.set(asset.id, decoded);
        setAssets(current => [...current, asset]);
        setPads(current => {
          const targetId =
            importTarget ??
            current.find(p => !p.assetId)?.id ??
            current[0].id;
          importTarget = null;
          return current.map(p =>
            p.id === targetId
              ? {
                  ...p,
                  name: asset.name,
                  assetId: asset.id,
                  start: 0,
                  end: decoded.duration,
                }
              : p
          );
        });
      } catch {
        setNotice(`${file.name} could not be decoded by this browser.`);
      }
    }
    setLibraryOpen(false);
    setPerformanceEditorOpen(lockMode);
    setNotice(
      `${accepted.length} sound${accepted.length > 1 ? 's' : ''} imported.`
    );
  };

  const updatePad = (id: number, patch: Partial<Pad>) =>
    setPads(current =>
      current.map(p => (p.id === id ? { ...p, ...patch } : p))
    );

  const assign = (padId: number, asset: Asset) => {
    updatePad(padId, {
      assetId: asset.id,
      name: asset.name,
      start: 0,
      end: asset.duration,
    });
    setSelected(padId);
    setLibraryOpen(false);
    setPerformanceEditorOpen(lockMode);
  };

  const swapPads = (sourceId: number, targetId: number) => {
    if (sourceId === targetId) return;
    stopPad(sourceId);
    stopPad(targetId);
    setPages(currentPages => {
      const list = currentPages[activePage];
      const sourcePad = list.find(p => p.id === sourceId);
      const targetPad = list.find(p => p.id === targetId);
      if (!sourcePad || !targetPad) return currentPages;
      const payload = (p: Pad) => ({
        name: p.name,
        assetId: p.assetId,
        volume: p.volume,
        start: p.start,
        end: p.end,
        mode: p.mode,
        speed: p.speed,
      });
      const sourcePayload = payload(sourcePad);
      const targetPayload = payload(targetPad);
      return {
        ...currentPages,
        [activePage]: list.map(p => {
          if (p.id === sourceId) return { ...p, ...targetPayload };
          if (p.id === targetId) return { ...p, ...sourcePayload };
          return p;
        }),
      };
    });
    setSelected(current => {
      if (current === sourceId) return targetId;
      if (current === targetId) return sourceId;
      return current;
    });
    const targetPadAfter = pads.find(p => p.id === targetId);
    setNotice(
      targetPadAfter?.assetId
        ? `Swapped pad ${String(sourceId).padStart(2, '0')} and pad ${String(targetId).padStart(2, '0')}.`
        : `Moved pad ${String(sourceId).padStart(2, '0')} to pad ${String(targetId).padStart(2, '0')}.`
    );
  };

  const previewSelection = async (fromTime?: number) => {
    if (!selectedAsset || !selectedPad) return;
    stopPreviewAudio();
    const ctx = await initAudio();
    const buffer = await getBuffer(selectedAsset);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = selectedPad.speed;
    gain.gain.value = selectedPad.volume / 100;
    source.connect(gain);
    gain.connect(masterGain.current!);

    const trimStart = Math.max(0, Math.min(selectedPad.start, buffer.duration));
    const trimEnd = Math.max(
      trimStart + 0.01,
      Math.min(selectedPad.end || buffer.duration, buffer.duration)
    );
    const start =
      fromTime !== undefined
        ? Math.max(0, Math.min(fromTime, Math.max(0, buffer.duration - 0.01)))
        : trimStart;
    const end =
      fromTime !== undefined && fromTime >= trimEnd ? buffer.duration : trimEnd;

    const startTime = ctx.currentTime;
    source.start(startTime, start, Math.max(0.01, end - start));
    previewRef.current = source;
    setPlayingPreview(true);
    setPreviewPlayback({
      padId: selectedPad.id,
      startOffset: start,
      endOffset: end,
      startedAtCtxTime: startTime,
      speed: selectedPad.speed,
    });
    source.onended = () => {
      if (previewRef.current === source) {
        previewRef.current = null;
        setPlayingPreview(false);
        setPreviewPlayback(null);
      }
    };
  };

  const scrubSelection = async (timeSec: number, sliceSeconds = 0.16) => {
    if (!selectedAsset || !selectedPad) return;
    stopPreviewAudio();
    const ctx = await initAudio();
    const buffer = await getBuffer(selectedAsset);
    const offset = Math.max(
      0,
      Math.min(timeSec, Math.max(0, buffer.duration - 0.02))
    );
    const sliceDur = Math.min(
      sliceSeconds,
      Math.max(0.025, buffer.duration - offset)
    );
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const targetGain = Math.max(0.05, selectedPad.volume / 100);
    const now = ctx.currentTime;
    const realDur = sliceDur / Math.max(0.5, selectedPad.speed);

    source.buffer = buffer;
    source.playbackRate.value = selectedPad.speed;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(targetGain, now + 0.008);
    gain.gain.setValueAtTime(targetGain, now + Math.max(0.01, realDur - 0.015));
    gain.gain.linearRampToValueAtTime(0.001, now + realDur);

    source.connect(gain);
    gain.connect(masterGain.current!);
    source.start(now, offset, sliceDur);
    scrubRef.current = source;
    source.onended = () => {
      if (scrubRef.current === source) {
        scrubRef.current = null;
      }
    };
  };

  useEffect(() => {
    if (!selectedAsset) {
      setDecodedWaveform(null);
      return;
    }

    let cancelled = false;
    const buildEnvelope = (assetId: string, buffer: AudioBuffer): DecodedWaveform => {
      const bins = 720;
      const chCount = Math.max(1, buffer.numberOfChannels);
      const channels = Array.from({ length: chCount }, (_, c) =>
        buffer.getChannelData(c)
      );
      const totalSamples = buffer.length;
      const rawMins = new Array<number>(bins).fill(0);
      const rawMaxs = new Array<number>(bins).fill(0);
      let globalPeak = 0;

      for (let i = 0; i < bins; i++) {
        const s0 = Math.floor((i / bins) * totalSamples);
        const s1 = Math.max(
          s0 + 1,
          Math.floor(((i + 1) / bins) * totalSamples)
        );
        const stride = Math.max(1, Math.floor((s1 - s0) / 96));
        let bMin = 1;
        let bMax = -1;

        for (let s = s0; s < s1; s += stride) {
          let sum = 0;
          for (let c = 0; c < chCount; c++) {
            sum += channels[c][s] ?? 0;
          }
          const v = sum / chCount;
          if (v < bMin) bMin = v;
          if (v > bMax) bMax = v;
        }
        if (bMin > bMax) {
          bMin = 0;
          bMax = 0;
        }
        rawMins[i] = bMin;
        rawMaxs[i] = bMax;
        globalPeak = Math.max(globalPeak, Math.abs(bMin), Math.abs(bMax));
      }

      const scale =
        globalPeak > 0.015 ? Math.min(2.6, 0.92 / globalPeak) : 1;
      return {
        assetId,
        duration: buffer.duration,
        mins: rawMins.map(v => Math.max(-1, v * scale)),
        maxs: rawMaxs.map(v => Math.min(1, v * scale)),
      };
    };

    const cached = buffers.current.get(selectedAsset.id);
    if (cached) {
      setDecodedWaveform(buildEnvelope(selectedAsset.id, cached));
      return;
    }

    setDecodedWaveform(null);
    const decodeTask = async () => {
      try {
        const decoder =
          audioRef.current ??
          new OfflineAudioContext(1, 1, 44100);
        const decoded = await decoder.decodeAudioData(
          selectedAsset.data.slice(0)
        );
        buffers.current.set(selectedAsset.id, decoded);
        if (!cancelled) {
          setDecodedWaveform(buildEnvelope(selectedAsset.id, decoded));
        }
      } catch {
        if (!cancelled) setDecodedWaveform(null);
      }
    };

    void decodeTask();
    return () => {
      cancelled = true;
    };
  }, [selectedAsset]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing || event.ctrlKey || event.metaKey || event.altKey || event.repeat)
        return;
      if (capturingPad !== null) {
        event.preventDefault();
        if (event.key === 'Escape') {
          setCapturingPad(null);
          return;
        }
        const key =
          event.code === 'Space'
            ? 'Space'
            : event.key.length === 1
              ? event.key.toUpperCase()
              : event.key;
        if (key.length > 12) return;
        setPads(current =>
          current.map(p => ({
            ...p,
            hotkey:
              p.id === capturingPad
                ? key
                : p.hotkey === key
                  ? undefined
                  : p.hotkey,
          }))
        );
        setCapturingPad(null);
        setNotice(`Shortcut ${key} assigned.`);
        return;
      }
      const key =
        event.code === 'Space'
          ? 'Space'
          : event.key.length === 1
            ? event.key.toUpperCase()
            : event.key;
      const pad = pads.find(p => p.hotkey === key && p.assetId);
      if (pad) {
        event.preventDefault();
        void trigger(pad);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pads, capturingPad, active, assets, master, setPads]);

  const switchPage = (page: PageKey) => {
    if (page === activePage) return;
    stopAll();
    setActivePage(page);
    setSelected(null);
    setMovingSourcePad(null);
    setLibraryOpen(false);
    setSettingsOpen(false);
  };

  const toggleLockMode = async () => {
    if (lockMode) {
      setLockMode(false);
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
      } catch {
        /* orientation lock is optional */
      }
      if (document.fullscreenElement)
        await document.exitFullscreen().catch(() => undefined);
      return;
    }
    setSelected(null);
    setMoveMode(false);
    setMovingSourcePad(null);
    setLibraryOpen(false);
    setSettingsOpen(false);
    setLockMode(true);
    const root = document.documentElement;
    if (root.requestFullscreen) {
      try {
        await root.requestFullscreen();
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (value: string) => Promise<void>;
          };
          if (orientation.lock) await orientation.lock('landscape');
          else
            setNotice(
              'Landscape auto-rotation is not supported by this browser. Rotate your device manually.'
            );
        } catch {
          setNotice(
            'Fullscreen is active, but this browser or device does not allow forced landscape. Rotate your device manually.'
          );
        }
      } catch {
        setNotice(
          'Fullscreen is unavailable in this browser. Landscape lock may also be unavailable.'
        );
      }
    } else {
      setNotice(
        'Fullscreen is unavailable in this browser. Rotate your device manually.'
      );
    }
  };

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) {
        setLockMode(false);
        try {
          (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
        } catch {
          /* ignore unsupported orientation unlock */
        }
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () =>
      document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    if (theme === 'terracotta') {
      document.documentElement.dataset.theme = 'terracotta';
    } else {
      delete document.documentElement.dataset.theme;
    }
    const metaTheme = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (metaTheme) {
      metaTheme.content = theme === 'terracotta' ? '#ece5d8' : '#1c1d20';
    }
    try {
      window.localStorage.setItem('axdeck.theme', theme);
    } catch {
      /* ignore storage errors */
    }
  }, [theme]);

  const buildRemoteSnapshot = useCallback((): RemoteDeckState => {
    const mapPage = (list: Pad[]) =>
      list.slice(0, 15).map(p => ({
        id: p.id,
        name: p.name,
        hasAudio: Boolean(p.assetId),
        mode: p.mode,
        volume: p.volume,
        hotkey: p.hotkey,
      }));
    return {
      projectName,
      theme,
      activePage,
      pages: {
        A: mapPage(pages.A),
        B: mapPage(pages.B),
        C: mapPage(pages.C),
      },
      activePadIds: active,
      masterVolume: master,
      bgmVolume,
      bgmPlaying,
      bgmAssetId,
      bgmIsPlaylist: isYouTubePlaylist,
      bgmTrackTitle: ytTrackTitle || activeBgmLink?.name || undefined,
      tracks: [
        ...assets.map(a => ({ id: a.id, name: a.name, kind: 'local' as const })),
        ...bgmLinks.map(link => ({
          id: link.id,
          name: link.name,
          kind: link.kind,
          isPlaylist: Boolean(link.playlistId),
        })),
      ],
      audioReady: ready,
      updatedAt: Date.now(),
    };
  }, [
    projectName,
    theme,
    activePage,
    pages,
    active,
    master,
    bgmVolume,
    bgmPlaying,
    bgmAssetId,
    isYouTubePlaylist,
    ytTrackTitle,
    activeBgmLink,
    assets,
    bgmLinks,
    ready,
  ]);

  const snapshotRef = useRef<RemoteDeckState>(buildRemoteSnapshot());
  snapshotRef.current = buildRemoteSnapshot();

  const commandHandlersRef = useRef({
    pages,
    activePage,
    trigger,
    stopPad,
    stopAll,
    switchPage,
    toggleBgm,
    stopBgm,
    prevBgmTrack,
    nextBgmTrack,
    setMaster,
    setBgmVolume,
    setBgmAssetId,
  });
  commandHandlersRef.current = {
    pages,
    activePage,
    trigger,
    stopPad,
    stopAll,
    switchPage,
    toggleBgm,
    stopBgm,
    prevBgmTrack,
    nextBgmTrack,
    setMaster,
    setBgmVolume,
    setBgmAssetId,
  };

  useEffect(() => {
    if (ready) return;
    const unlockOnGesture = () => {
      void initAudio().catch(() => undefined);
    };
    window.addEventListener('pointerdown', unlockOnGesture, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [ready, initAudio]);

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;
    let connecting = false;
    let retryCount = 0;

    const persistSession = (session: RemoteSessionInfo) => {
      try {
        window.localStorage.setItem(
          'axdeck.remoteSession',
          JSON.stringify({
            roomId: session.roomId,
            hostToken: session.hostToken,
            phoneToken: session.phoneToken,
            lanOrigins: session.lanOrigins,
          })
        );
      } catch {
        /* ignore storage quota errors */
      }
    };

    const scheduleReconnect = (delayMs: number) => {
      if (cancelled) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        void connectHost();
      }, delayMs);
    };

    const connectHost = async () => {
      if (cancelled || connecting) return;
      const existingWs = remoteWsRef.current;
      if (
        existingWs &&
        (existingWs.readyState === WebSocket.OPEN ||
          existingWs.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      connecting = true;
      try {
        const current = remoteSessionRef.current;
        const res = await fetch(remoteHttp('/api/remote/session'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            current
              ? {
                  roomId: current.roomId,
                  hostToken: current.hostToken,
                  phoneToken: current.phoneToken,
                }
              : {}
          ),
        });
        if (!res.ok) throw new Error('Sync server unavailable');
        const session = (await res.json()) as RemoteSessionInfo;
        if (cancelled) return;
        remoteSessionRef.current = session;
        setRemoteSession(session);
        persistSession(session);
        setRemoteError('');

        const ws = new WebSocket(
          `${remoteWs('/ws/remote')}?role=host&room=${encodeURIComponent(
            session.roomId
          )}&token=${encodeURIComponent(session.hostToken)}`
        );
        remoteWsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          retryCount = 0;
          setRemoteWsConnected(true);
          setRemoteError('');
          if (hydratedRef.current) {
            ws.send(
              JSON.stringify({
                type: 'state:sync',
                state: snapshotRef.current,
              })
            );
          }
        };

        ws.onmessage = event => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(event.data as string) as {
              type?: string;
              presence?: RemotePresence;
              command?: RemoteCommand;
            };
            if (msg.type === 'presence' && msg.presence) {
              setConnectedPhones(msg.presence.connectedPhones);
              return;
            }
            if (msg.type === 'remote:command' && msg.command) {
              const h = commandHandlersRef.current;
              const cmd = msg.command;
              switch (cmd.type) {
                case 'pad:trigger': {
                  const targetPage = cmd.page ?? h.activePage;
                  const targetPad = h.pages[targetPage].find(
                    p => p.id === cmd.padId
                  );
                  if (targetPad?.assetId) {
                    void h.trigger(targetPad).then(() => {
                      if (audioRef.current?.state === 'suspended') {
                        setNotice(
                          'Click anywhere on the PC deck once to enable audio for phone remote triggers.'
                        );
                        ws.send(
                          JSON.stringify({
                            type: 'host:notice',
                            message:
                              'Browser blocked audio on PC. Click anywhere on the PC deck once.',
                          })
                        );
                      }
                    });
                  }
                  break;
                }
                case 'pad:stop':
                  h.stopPad(cmd.padId);
                  break;
                case 'transport:stopAll':
                  h.stopAll();
                  break;
                case 'page:set':
                  h.switchPage(cmd.page);
                  break;
                case 'volume:master':
                  h.setMaster(cmd.value);
                  break;
                case 'volume:bgm':
                  h.setBgmVolume(cmd.value);
                  break;
                case 'bgm:toggle':
                  void h.toggleBgm();
                  break;
                case 'bgm:stop':
                  h.stopBgm();
                  break;
                case 'bgm:next':
                  h.nextBgmTrack();
                  break;
                case 'bgm:prev':
                  h.prevBgmTrack();
                  break;
                case 'bgm:select':
                  h.stopBgm();
                  if (
                    cmd.assetId === null ||
                    assetsRef.current.some(a => a.id === cmd.assetId) ||
                    bgmLinksRef.current.some(l => l.id === cmd.assetId)
                  ) {
                    h.setBgmAssetId(cmd.assetId);
                  }
                  break;
              }
            }
          } catch {
            /* ignore malformed remote frame */
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          if (remoteWsRef.current === ws) remoteWsRef.current = null;
          setRemoteWsConnected(false);
          setConnectedPhones(0);
          const delay = Math.min(2500, 600 * 2 ** Math.min(retryCount, 3));
          retryCount += 1;
          scheduleReconnect(delay);
        };

        ws.onerror = () => {
          /* handled on close */
        };
      } catch {
        if (cancelled) return;
        setRemoteWsConnected(false);
        setRemoteError('Sync server unreachable. Retrying…');
        const delay = Math.min(2500, 800 * 2 ** Math.min(retryCount, 3));
        retryCount += 1;
        scheduleReconnect(delay);
      } finally {
        connecting = false;
      }
    };

    const handleWakeReconnect = () => {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') return;
      const ws = remoteWsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        retryCount = 0;
        scheduleReconnect(0);
      }
    };

    window.addEventListener('online', handleWakeReconnect);
    window.addEventListener('pageshow', handleWakeReconnect);
    document.addEventListener('visibilitychange', handleWakeReconnect);
    void connectHost();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleWakeReconnect);
      window.removeEventListener('pageshow', handleWakeReconnect);
      document.removeEventListener('visibilitychange', handleWakeReconnect);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      remoteWsRef.current?.close();
      remoteWsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const ws = remoteWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'state:sync',
        state: buildRemoteSnapshot(),
      })
    );
  }, [hydrated, buildRemoteSnapshot, remoteWsConnected]);

  const rotateRemotePairing = async () => {
    const current = remoteSessionRef.current;
    if (!current) return;
    try {
      const res = await fetch(remoteHttp('/api/remote/rotate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: current.roomId,
          hostToken: current.hostToken,
        }),
      });
      if (!res.ok) throw new Error('Could not rotate pairing link');
      const data = (await res.json()) as { phoneToken: string };
      const updatedSession = { ...current, phoneToken: data.phoneToken };
      remoteSessionRef.current = updatedSession;
      setRemoteSession(updatedSession);
      try {
        window.localStorage.setItem(
          'axdeck.remoteSession',
          JSON.stringify(updatedSession)
        );
      } catch {
        /* ignore storage quota errors */
      }
      setConnectedPhones(0);
      setNotice('New pairing code generated. Previous phone links reset.');
    } catch {
      setNotice('Could not reset pairing code right now.');
    }
  };

  const handleSwitchSet = async (targetSetId: string) => {
    if (targetSetId === activeSetId) return;
    try {
      stopAll();
      stopBgm();
      await flushSaveCurrentSet();
      const loaded = await loadUserSet(targetSetId);
      if (!loaded) {
        setNotice('Could not load that saved set.');
        return;
      }
      applyProjectToState(loaded.id, loaded.project);
      setSetsOpen(false);
      setNotice(`Loaded set "${loaded.project.projectName}".`);
    } catch {
      setNotice('Could not switch sets right now.');
    }
  };

  const handleCreateSet = async (nextName: string, nextOwner: string) => {
    try {
      stopAll();
      stopBgm();
      await flushSaveCurrentSet();
      const blank = createEmptyProject(nextName, nextOwner, theme);
      const { sets, createdSet } = await createNewUserSet(blank);
      setSavedSets(sets);
      applyProjectToState(createdSet.id, createdSet.project);
      setSetsOpen(false);
      setNotice(`Created new set "${createdSet.project.projectName}".`);
    } catch {
      setNotice('Could not create a new set. Browser storage may be full.');
    }
  };

  const handleDuplicateSet = async () => {
    try {
      stopAll();
      stopBgm();
      await flushSaveCurrentSet();
      const copy = cloneProject(buildCurrentProject(), {
        projectName: `${projectName.trim() || 'Untitled session'} (Copy)`,
        ownerName,
      });
      const { sets, createdSet } = await createNewUserSet(copy);
      setSavedSets(sets);
      applyProjectToState(createdSet.id, createdSet.project);
      setNotice(`Saved copy "${createdSet.project.projectName}".`);
    } catch {
      setNotice('Could not duplicate set. Browser storage may be full.');
    }
  };

  const handleDeleteSet = async (targetSetId: string) => {
    if (savedSets.length <= 1) return;
    try {
      if (targetSetId === activeSetId) {
        stopAll();
        stopBgm();
      } else {
        await flushSaveCurrentSet();
      }
      const { sets, nextActiveId } = await deleteUserSet(targetSetId);
      setSavedSets(sets);
      if (targetSetId === activeSetId && nextActiveId) {
        const nextLoaded = await loadUserSet(nextActiveId);
        if (nextLoaded) applyProjectToState(nextLoaded.id, nextLoaded.project);
      }
      setNotice('Saved set removed from this browser.');
    } catch {
      setNotice('Could not remove saved set.');
    }
  };

  const handleExportSet = async (targetSetId?: string) => {
    try {
      await flushSaveCurrentSet();
      let targetProject = buildCurrentProject();
      if (targetSetId && targetSetId !== activeSetId) {
        const loaded = await loadUserSet(targetSetId);
        if (!loaded) {
          setNotice('Could not find that set to export.');
          return;
        }
        targetProject = loaded.project;
        if (activeSetId) await loadUserSet(activeSetId);
      }
      const payload = exportSetBundle(targetProject);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const safeName = (targetProject.projectName || 'axdeck-set')
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${safeName || 'axdeck-set'}.axdeck`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Exported "${targetProject.projectName}" (.axdeck).`);
    } catch {
      setNotice('Could not export set file.');
    }
  };

  const handleImportSetFile = async (file: File) => {
    try {
      stopAll();
      stopBgm();
      await flushSaveCurrentSet();
      const raw = await file.text();
      const importedProject = importSetBundle(raw);
      const { sets, createdSet } = await createNewUserSet(importedProject);
      setSavedSets(sets);
      applyProjectToState(createdSet.id, createdSet.project);
      setSetsOpen(false);
      setNotice(
        `Imported "${createdSet.project.projectName}" (${createdSet.project.assets.length} audio files).`
      );
    } catch {
      setNotice('Could not import file. Please choose a valid .axdeck file.');
    }
  };

  const faderBay = (
    <div className="hw-fader-bay" aria-label="SFX and BGM mixer">
      <div className="hw-faders-pair">
        <div className="hw-fader-channel" aria-label="Sound effects master volume">
          <div className="hw-fader-head">
            <span className="hw-fader-tag">SFX</span>
            <Volume2 size={15} />
            <strong className="hw-fader-value">{master}%</strong>
            <span className="hw-fader-bound">MAX</span>
          </div>
          <div className="hw-fader-track-wrap">
            <input
              className="hw-fader-slider"
              aria-label="Sound effects master volume"
              type="range"
              min="0"
              max="100"
              value={master}
              onChange={e => setMaster(Number(e.target.value))}
            />
          </div>
          <span className="hw-fader-bound">MIN</span>
        </div>

        <div className="hw-fader-channel" aria-label="Background music volume">
          <div className="hw-fader-head">
            <span className="hw-fader-tag">BGM</span>
            <AudioLines size={15} />
            <strong className="hw-fader-value">{bgmVolume}%</strong>
            <span className="hw-fader-bound">MAX</span>
          </div>
          <div className="hw-fader-track-wrap">
            <input
              className="hw-fader-slider"
              aria-label="Background music volume"
              type="range"
              min="0"
              max="100"
              value={bgmVolume}
              onChange={e => setBgmVolume(Number(e.target.value))}
            />
          </div>
          <span className="hw-fader-bound">MIN</span>
        </div>
      </div>

      {!lockMode && (
        <div className="hw-sfx-stop-dock">
          <div className="hw-sfx-status" aria-live="polite">
            <span
              className={'live-dot' + (active.length > 0 ? ' is-playing' : '')}
            />
            <strong>{active.length.toString().padStart(2, '0')}</strong>
            <span>SFX LIVE</span>
          </div>
          <button
            type="button"
            className="stop-button hw-stop-sfx-btn"
            onClick={stopAll}
            title="Stop all active sound effects"
          >
            <Square size={12} fill="currentColor" /> STOP ALL SFX
          </button>
        </div>
      )}

      <div className="hw-bgm-dock">
        <div className="hw-bgm-transport">
          {isYouTubePlaylist && (
            <button
              type="button"
              onClick={prevBgmTrack}
              aria-label="Previous playlist track"
              title="Previous track"
            >
              <SkipBack size={12} />
            </button>
          )}
          <button
            type="button"
            className={bgmPlaying ? 'active' : ''}
            onClick={() => void toggleBgm()}
            aria-label={
              bgmPlaying ? 'Pause background music' : 'Play background music'
            }
            disabled={!bgmAssetId}
          >
            {bgmPlaying ? (
              <Pause size={13} />
            ) : (
              <Play size={13} fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            onClick={stopBgm}
            aria-label="Stop background music"
            disabled={!bgmAssetId}
          >
            <Square size={11} fill="currentColor" />
          </button>
          {isYouTubePlaylist && (
            <button
              type="button"
              onClick={nextBgmTrack}
              aria-label="Next playlist track"
              title="Next track"
            >
              <SkipForward size={12} />
            </button>
          )}
        </div>
        <div className="hw-bgm-select-row">
          <select
            className="hw-track-select"
            aria-label="Background music track"
            value={bgmAssetId ?? ''}
            onChange={e => {
              stopBgm();
              setBgmAssetId(e.target.value || null);
            }}
          >
            <option value="">SELECT TRACK</option>
            {assets.length > 0 && (
              <optgroup label="LOCAL AUDIO">
                {assets.map(asset => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </optgroup>
            )}
            {bgmLinks.length > 0 && (
              <optgroup label="YOUTUBE &amp; ONLINE">
                {bgmLinks.map(link => (
                  <option key={link.id} value={link.id}>
                    {link.playlistId ? `[YT PL] ${link.name}` : link.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            className="hw-bgm-link-btn"
            onClick={() => setBgmLinksOpen(true)}
            title="Add YouTube video, playlist, or audio link"
            aria-label="Add YouTube or audio link"
          >
            <Link2 size={13} />
          </button>
          {isYouTubeBgm && (
            <button
              type="button"
              className={'hw-bgm-link-btn ' + (ytMonitorVisible ? 'active' : '')}
              onClick={() => setYtMonitorVisible(v => !v)}
              title={
                ytMonitorVisible
                  ? 'Hide YouTube mini preview'
                  : 'Show YouTube mini preview'
              }
              aria-label="Toggle YouTube mini preview"
            >
              <Tv size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <main className={'shell' + (lockMode ? ' lock-mode' : '')}>
      {!lockMode && (
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark">
              <AudioLines size={19} />
            </div>
            <div>
              <div className="brand-name">
                AX<span>DECK</span>
              </div>
              <div className="brand-caption">SOUND EFFECTS CONSOLE</div>
            </div>
          </div>

          <div className="project">
            <div className="project-meta-row">
              <span className="eyebrow">SET · {ownerName.toUpperCase()}</span>
              <span className={'save-state ' + (saved ? '' : 'unsaved')}>
                <i />
                {saved ? 'Saved' : 'Saving…'}
              </span>
            </div>
            <input
              aria-label="Project name"
              value={projectName}
              onChange={e => {
                setProjectName(e.target.value);
                setSaved(false);
              }}
            />
          </div>

          <div className="top-actions" aria-label="Console header actions">
            <button
              type="button"
              className="hw-btn hw-btn-dark"
              onClick={() => setSetsOpen(true)}
              title="Switch user sets or export/import .axdeck backups"
            >
              <Layers size={14} /> Sets{' '}
              <span className="count">{savedSets.length || 1}</span>
            </button>
            <button
              type="button"
              className="hw-btn hw-btn-dark"
              onClick={() => setLibraryOpen(!libraryOpen)}
            >
              <Library size={14} /> Library{' '}
              <span className="count">{assets.length}</span>
            </button>
            <label className="hw-btn hw-btn-cream">
              <Plus size={15} /> Add sound
              <input
                type="file"
                accept=".wav,.mp3,.ogg,audio/*"
                multiple
                hidden
                onChange={e => e.target.files && importFiles(e.target.files)}
              />
            </label>
            <button
              type="button"
              className="hw-btn hw-btn-slate"
              onClick={toggleLockMode}
              title="Enter full screen performance mode"
            >
              <Maximize2 size={14} /> Full screen
            </button>
            <ThemeSwitch theme={theme} onChange={setTheme} size="sm" />
            <button
              type="button"
              className="icon-button utility-icon-btn"
              title="Open complete field guide"
              aria-label="Open field guide"
              onClick={() => setAboutOpen(true)}
            >
              <CircleHelp size={16} />
            </button>
            <button
              type="button"
              className={
                'icon-button utility-icon-btn' +
                (connectedPhones > 0 ? ' has-live' : '')
              }
              title={
                connectedPhones > 0
                  ? `Settings (${connectedPhones} phone connected live)`
                  : 'Settings, Phone Remote QR & Keyboard Shortcuts'
              }
              aria-label="Open settings"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 size={16} />
              {connectedPhones > 0 && <i className="utility-live-dot" />}
            </button>
          </div>
        </header>
      )}

      <section className="workspace">
        {!lockMode && (
          <div className="section-heading">
            <div className="section-title-group">
              <span className="eyebrow">
                {moveMode
                  ? movingSourcePad
                    ? `MOVE MODE · TAP DESTINATION FOR PAD ${String(movingSourcePad).padStart(2, '0')}`
                    : 'MOVE MODE · TAP SOURCE PAD THEN DESTINATION'
                  : 'PERFORMANCE · 15-PAD CONSOLE'}
              </span>
              <h1>
                Sound pads <span>／</span>{' '}
                <small>{pads.filter(p => p.assetId).length} loaded</small>
              </h1>
              <div className="mobile-set-line">
                {projectName} · {ownerName}
              </div>
            </div>
            <div className="grid-tools">
              <div className="page-switch" aria-label="Mixpad page">
                {(['A', 'B', 'C'] as const).map(page => (
                  <button
                    type="button"
                    key={page}
                    className={activePage === page ? 'active' : ''}
                    onClick={() => switchPage(page)}
                  >
                    {page}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={'hw-btn hw-btn-dark tool-toggle-btn' + (moveMode ? ' is-active' : '')}
                aria-pressed={moveMode}
                title="Tap two pads to move or swap without re-editing"
                onClick={() => {
                  setMoveMode(current => !current);
                  setMovingSourcePad(null);
                }}
              >
                <ArrowLeftRight size={14} />{' '}
                <span>{moveMode ? 'Done moving' : 'Move'}</span>
              </button>
              <button
                type="button"
                className="icon-button"
                title="Configure keyboard shortcuts"
                aria-label="Keyboard shortcuts"
                onClick={() => setShortcutsOpen(true)}
              >
                <Keyboard size={16} />
              </button>
            </div>
          </div>
        )}

        <div className="pad-stage">
          {lockMode ? (
            <aside className="performance-rail" aria-label="Performance controls">
              <div className="performance-actions">
                <button
                  type="button"
                  className="keycap-stop"
                  onClick={stopAll}
                >
                  <span className="keycap-vertical">
                    <Square size={12} fill="currentColor" />
                    <span>STOP</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="keycap-settings"
                  onClick={() => setSettingsOpen(true)}
                >
                  <span className="keycap-vertical">
                    <Settings size={13} />
                    <span>SETTINGS</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="keycap-exit"
                  onClick={toggleLockMode}
                >
                  <span className="keycap-vertical">
                    <X size={13} />
                    <span>EXIT FULL</span>
                  </span>
                </button>
              </div>

              {faderBay}

              <div className="performance-pages" aria-label="Mixpad page">
                <span>PAGE</span>
                {(['A', 'B', 'C'] as const).map(page => (
                  <button
                    key={page}
                    type="button"
                    className={activePage === page ? 'active' : ''}
                    onClick={() => switchPage(page)}
                  >
                    {page}
                  </button>
                ))}
              </div>
            </aside>
          ) : (
            <aside className="normal-control-column" aria-label="Audio controls">
              {faderBay}
            </aside>
          )}

          <div className="pad-grid">
            {pads.slice(0, 15).map((pad, index) => {
              const showEditChip = !lockMode && !moveMode && Boolean(pad.assetId);
              return (
                <div
                  className={
                    'pad-well' +
                    (movingSourcePad === pad.id ? ' moving-source' : '') +
                    (moveMode ? ' move-mode-well' : '') +
                    (showEditChip ? ' has-edit-chip' : '')
                  }
                  key={pad.id}
                >
                  <button
                    type="button"
                    draggable={!lockMode && !moveMode && Boolean(pad.assetId)}
                    className={
                      'pad ' +
                      (!pad.assetId ? 'empty' : '') +
                      (active.includes(pad.id) ? ' playing' : '') +
                      (selected === pad.id ? ' selected' : '') +
                      (draggingPadId === pad.id ? ' dragging' : '') +
                      (dragOverPad === pad.id ? ' drag-over' : '') +
                      (movingSourcePad === pad.id ? ' moving-pickup' : '')
                    }
                    onDragStart={event => {
                      if (lockMode || moveMode || !pad.assetId) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData(
                        'application/x-sfx-pad-slot',
                        String(pad.id)
                      );
                      setDraggingPadId(pad.id);
                    }}
                    onDragEnd={() => {
                      setDraggingPadId(null);
                      setDragOverPad(null);
                    }}
                    onDragEnter={event => {
                      const hasAudioFile = event.dataTransfer.types.includes('Files');
                      const hasLibraryAsset = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-asset'
                      );
                      const hasLibrarySample = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-sample'
                      );
                      const hasPadSlot = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-slot'
                      );
                      if (
                        hasAudioFile ||
                        hasLibraryAsset ||
                        hasLibrarySample ||
                        hasPadSlot
                      ) {
                        event.preventDefault();
                        setDragOverPad(pad.id);
                      }
                    }}
                    onDragOver={event => {
                      const hasAudioFile = event.dataTransfer.types.includes('Files');
                      const hasLibraryAsset = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-asset'
                      );
                      const hasLibrarySample = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-sample'
                      );
                      const hasPadSlot = event.dataTransfer.types.includes(
                        'application/x-sfx-pad-slot'
                      );
                      if (
                        hasAudioFile ||
                        hasLibraryAsset ||
                        hasLibrarySample ||
                        hasPadSlot
                      ) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect =
                          hasAudioFile || hasLibrarySample ? 'copy' : 'move';
                        setDragOverPad(pad.id);
                      }
                    }}
                    onDragLeave={() =>
                      setDragOverPad(current =>
                        current === pad.id ? null : current
                      )
                    }
                    onDrop={event => {
                      event.preventDefault();
                      event.stopPropagation();
                      setDragOverPad(null);
                      setDraggingPadId(null);
                      const draggedPadRaw = event.dataTransfer.getData(
                        'application/x-sfx-pad-slot'
                      );
                      if (draggedPadRaw) {
                        const sourceId = Number(draggedPadRaw);
                        if (Number.isInteger(sourceId) && sourceId !== pad.id) {
                          swapPads(sourceId, pad.id);
                        }
                        return;
                      }
                      const sampleRaw = event.dataTransfer.getData(
                        'application/x-sfx-pad-sample'
                      );
                      if (sampleRaw) {
                        try {
                          const parsedSample = JSON.parse(sampleRaw) as SavedSample;
                          if (parsedSample && parsedSample.assetId) {
                            assignSample(pad.id, parsedSample);
                          }
                        } catch {
                          /* ignore invalid sample drag payload */
                        }
                        return;
                      }
                      const libraryAssetId = event.dataTransfer.getData(
                        'application/x-sfx-pad-asset'
                      );
                      if (libraryAssetId) {
                        const libraryAsset = assets.find(
                          asset => asset.id === libraryAssetId
                        );
                        if (libraryAsset) {
                          assign(pad.id, libraryAsset);
                          setNotice(
                            `${libraryAsset.name} assigned to pad ${String(pad.id).padStart(2, '0')}.`
                          );
                        }
                      } else if (event.dataTransfer.files.length) {
                        void importFiles(event.dataTransfer.files, pad.id);
                      }
                    }}
                    onPointerDown={event => {
                      if (
                        !lockMode ||
                        (event.pointerType === 'mouse' && event.button !== 0)
                      )
                        return;
                      longPressTriggered.current = false;
                      if (longPressTimer.current !== null)
                        window.clearTimeout(longPressTimer.current);
                      longPressTimer.current = window.setTimeout(() => {
                        longPressTriggered.current = true;
                        setSelected(pad.id);
                        setLibraryOpen(true);
                      }, 520);
                    }}
                    onPointerUp={() => {
                      if (longPressTimer.current !== null)
                        window.clearTimeout(longPressTimer.current);
                      longPressTimer.current = null;
                    }}
                    onPointerLeave={() => {
                      if (longPressTimer.current !== null)
                        window.clearTimeout(longPressTimer.current);
                      longPressTimer.current = null;
                    }}
                    onPointerCancel={() => {
                      if (longPressTimer.current !== null)
                        window.clearTimeout(longPressTimer.current);
                      longPressTimer.current = null;
                    }}
                    onClick={() => {
                      if (longPressTriggered.current) {
                        longPressTriggered.current = false;
                        return;
                      }
                      if (moveMode && !lockMode) {
                        if (movingSourcePad === null) {
                          if (!pad.assetId) {
                            setNotice('Tap a loaded pad first to move it.');
                            return;
                          }
                          setMovingSourcePad(pad.id);
                          setNotice(
                            `Moving pad ${String(pad.id).padStart(2, '0')}. Tap destination slot.`
                          );
                        } else if (movingSourcePad === pad.id) {
                          setMovingSourcePad(null);
                        } else {
                          swapPads(movingSourcePad, pad.id);
                          setMovingSourcePad(null);
                        }
                        return;
                      }
                      void trigger(pad);
                    }}
                    onContextMenu={e => {
                      e.preventDefault();
                      setSelected(pad.id);
                      if (lockMode) setPerformanceEditorOpen(true);
                    }}
                  >
                    <span className="pad-top">
                      <span className="pad-top-left">
                        <span className="pad-number">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        {pad.hotkey && (
                          <span className="pad-hotkey">{pad.hotkey}</span>
                        )}
                        {pad.assetId && (
                          <span className="pad-state">
                            {active.includes(pad.id) ? (
                              <span className="pulse" />
                            ) : (
                              <AudioWaveform size={12} />
                            )}
                          </span>
                        )}
                      </span>
                      {!pad.assetId && (
                        <span className="pad-state">
                          <Plus size={14} />
                        </span>
                      )}
                    </span>
                    <span className="pad-body">
                      <span className="pad-label">
                        {pad.name !== 'Empty pad'
                          ? pad.name
                          : pad.assetId
                            ? pad.name
                            : 'ADD SOUND'}
                      </span>
                    </span>
                    <span className="pad-bottom">
                      <span>
                        {pad.assetId
                          ? pad.mode === 'one-shot'
                            ? 'ONE SHOT'
                            : pad.mode.toUpperCase()
                          : 'EMPTY SLOT'}
                      </span>
                      <span>{pad.assetId ? pad.volume + '%' : '—'}</span>
                    </span>
                  </button>
                  {showEditChip && (
                    <button
                      type="button"
                      className={
                        'pad-edit-chip' + (selected === pad.id ? ' active' : '')
                      }
                      aria-label={`Edit and trim pad ${index + 1}`}
                      title="Open waveform cutter & sound settings"
                      onClick={event => {
                        event.stopPropagation();
                        setSelected(current =>
                          current === pad.id ? null : pad.id
                        );
                      }}
                    >
                      <SlidersHorizontal size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {selectedPad && (!lockMode || performanceEditorOpen) && (
        <PadEditor
          pad={selectedPad}
          asset={selectedAsset}
          lockMode={lockMode}
          playingPreview={playingPreview}
          previewPlayback={previewPlayback}
          getAudioCtxTime={() => audioRef.current?.currentTime ?? null}
          waveform={decodedWaveform}
          onClose={() => {
            stopPreviewAudio();
            setSelected(null);
            setPerformanceEditorOpen(false);
          }}
          onOpenLibrary={() => setLibraryOpen(true)}
          onStartMovePad={id => {
            stopPreviewAudio();
            setSelected(null);
            setPerformanceEditorOpen(false);
            setMoveMode(true);
            setMovingSourcePad(id);
            setNotice(
              `Moving pad ${String(id).padStart(2, '0')}. Tap any pad slot to swap.`
            );
          }}
          onUpdatePad={updatePad}
          onPreview={fromTime => void previewSelection(fromTime)}
          onScrub={(timeSec, sliceSec) => void scrubSelection(timeSec, sliceSec)}
          onStopAll={stopAll}
          onSaveSample={saveSampleFromPad}
          onClearPad={id => {
            stopPad(id);
            stopPreviewAudio();
            updatePad(id, {
              assetId: null,
              name: 'Empty pad',
              start: 0,
              end: 0,
            });
            setSelected(null);
          }}
        />
      )}

      {libraryOpen && (
        <LibraryDrawer
          assets={assets}
          samples={samples}
          pages={pages}
          pads={pads}
          selected={selected}
          search={search}
          onSearchChange={setSearch}
          onClose={() => setLibraryOpen(false)}
          onImportFiles={files => void importFiles(files)}
          onAssign={assign}
          onAssignSample={assignSample}
          onDeleteSample={deleteSample}
          onDragEnd={() => setDragOverPad(null)}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsDrawer
          pads={pads}
          capturingPad={capturingPad}
          onClose={() => {
            setShortcutsOpen(false);
            setCapturingPad(null);
          }}
          onStartCapture={setCapturingPad}
          onClearShortcut={id => updatePad(id, { hotkey: undefined })}
        />
      )}

      {settingsOpen && (
        <SettingsDrawer
          assets={assets}
          bgmLinks={bgmLinks}
          pads={pads}
          bgmAssetId={bgmAssetId}
          bgmPlaying={bgmPlaying}
          bgmIsPlaylist={isYouTubePlaylist}
          theme={theme}
          setsCount={savedSets.length || 1}
          connectedPhones={connectedPhones}
          capturingPad={capturingPad}
          onClose={() => {
            setSettingsOpen(false);
            setCapturingPad(null);
          }}
          onThemeChange={setTheme}
          onOpenSets={() => {
            setSettingsOpen(false);
            setSetsOpen(true);
          }}
          onOpenBgmLinks={() => {
            setSettingsOpen(false);
            setBgmLinksOpen(true);
          }}
          onOpenAbout={() => {
            setSettingsOpen(false);
            setAboutOpen(true);
          }}
          onOpenRemote={() => {
            setSettingsOpen(false);
            setRemoteOpen(true);
          }}
          onSelectBgm={assetId => {
            stopBgm();
            setBgmAssetId(assetId);
          }}
          onToggleBgm={() => void toggleBgm()}
          onStopBgm={stopBgm}
          onPrevBgm={prevBgmTrack}
          onNextBgm={nextBgmTrack}
          onStartCapture={setCapturingPad}
          onClearShortcut={id => updatePad(id, { hotkey: undefined })}
        />
      )}

      {bgmLinksOpen && (
        <BgmLinksModal
          links={bgmLinks}
          activeBgmId={bgmAssetId}
          ytMonitorVisible={ytMonitorVisible}
          onAddLink={(link, selectImmediately) => {
            setBgmLinks(current => [link, ...current]);
            if (selectImmediately) {
              stopBgm();
              setBgmAssetId(link.id);
              if (link.kind === 'youtube') {
                setYtMonitorVisible(true);
              }
            }
            setNotice(`Added "${link.name}" to this set's BGM list.`);
          }}
          onSelectBgm={id => {
            stopBgm();
            setBgmAssetId(id);
            setBgmLinksOpen(false);
          }}
          onDeleteLink={id => {
            if (bgmAssetId === id) {
              stopBgm();
              setBgmAssetId(null);
            }
            setBgmLinks(current => current.filter(item => item.id !== id));
          }}
          onToggleMonitor={() => setYtMonitorVisible(v => !v)}
          onClose={() => setBgmLinksOpen(false)}
        />
      )}

      {setsOpen && (
        <SetsModal
          sets={savedSets}
          activeSetId={activeSetId}
          projectName={projectName}
          ownerName={ownerName}
          onChangeProjectName={name => {
            setProjectName(name);
            setSaved(false);
          }}
          onChangeOwnerName={owner => {
            setOwnerName(owner);
            setSaved(false);
          }}
          onSwitchSet={id => void handleSwitchSet(id)}
          onCreateSet={(name, owner) => void handleCreateSet(name, owner)}
          onDuplicateSet={() => void handleDuplicateSet()}
          onDeleteSet={id => void handleDeleteSet(id)}
          onExportSet={id => void handleExportSet(id)}
          onImportSetFile={file => void handleImportSetFile(file)}
          onClose={() => setSetsOpen(false)}
        />
      )}

      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}

      {remoteOpen && (
        <RemoteModal
          session={remoteSession}
          wsConnected={remoteWsConnected}
          connectedPhones={connectedPhones}
          remoteError={remoteError}
          onRotatePairing={() => void rotateRemotePairing()}
          onClose={() => setRemoteOpen(false)}
          onNotice={setNotice}
        />
      )}

      <div
        className={
          'yt-bgm-monitor ' +
          (isYouTubeBgm && ytMonitorVisible ? 'visible' : 'hidden')
        }
        aria-hidden={!(isYouTubeBgm && ytMonitorVisible)}
      >
        <div className="yt-bgm-monitor-head">
          <span>{ytTrackTitle || activeBgmLink?.name || 'YouTube BGM'}</span>
          <div className="yt-bgm-monitor-actions">
            {isYouTubePlaylist && (
              <>
                <button
                  type="button"
                  onClick={prevBgmTrack}
                  aria-label="Previous track"
                  title="Previous track"
                >
                  <SkipBack size={12} />
                </button>
                <button
                  type="button"
                  onClick={nextBgmTrack}
                  aria-label="Next track"
                  title="Next track"
                >
                  <SkipForward size={12} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setYtMonitorVisible(false)}
              aria-label="Minimize YouTube player"
              title="Minimize (audio keeps playing)"
            >
              <Minimize2 size={12} />
            </button>
          </div>
        </div>
        <div className="yt-bgm-frame-wrap" ref={ytMountRef} />
      </div>

      {introPhase !== 'done' && (
        <div
          className={'intro-cover ' + (introPhase === 'blur' ? 'is-blurring' : '')}
          role="presentation"
          onClick={() => {
            if (introPhase === 'show') {
              setIntroPhase('blur');
              window.setTimeout(() => setIntroPhase('done'), 420);
            }
          }}
        >
          <div className="intro-lockup">
            <div className="intro-logo">
              <AudioLines size={34} />
            </div>
            <div className="intro-name">
              AX<span>DECK</span>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="toast" role="status">
          {notice}
          <button onClick={() => setNotice('')} aria-label="Dismiss notice">
            <X size={14} />
          </button>
        </div>
      )}
    </main>
  );
}
