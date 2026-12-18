import { remoteWs } from '../utils/remoteApi';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  AudioWaveform,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  RemoteCommand,
  RemoteDeckState,
  RemotePadSnapshot,
  RemotePageKey,
  RemotePresence,
} from '../remoteTypes';

type PhoneRemoteViewProps = {
  roomId: string;
  token: string;
  onExitRemote: () => void;
};

export function PhoneRemoteView({
  roomId,
  token,
  onExitRemote,
}: PhoneRemoteViewProps) {
  const [fullScreen, setFullScreen] = useState(false);
  const [wsState, setWsState] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'unauthorized'
  >('connecting');
  const [presence, setPresence] = useState<RemotePresence>({
    hostOnline: false,
    connectedPhones: 0,
  });
  const [deckState, setDeckState] = useState<RemoteDeckState | null>(() => {
    try {
      const raw = window.localStorage.getItem(`axdeck.remoteCache.${roomId}`);
      return raw ? (JSON.parse(raw) as RemoteDeckState) : null;
    } catch {
      return null;
    }
  });
  const [notice, setNotice] = useState('');
  const [optimisticPage, setOptimisticPage] = useState<RemotePageKey | null>(null);
  const [optimisticMaster, setOptimisticMaster] = useState<number | null>(null);
  const [optimisticBgm, setOptimisticBgm] = useState<number | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const attemptsRef = useRef(0);
  const volumeThrottleRef = useRef<number | null>(null);
  const pendingCommandRef = useRef<{ command: RemoteCommand; queuedAt: number } | null>(null);
  const connectFnRef = useRef<(() => void) | null>(null);
  const clientIdRef = useRef<string>('');

  if (!clientIdRef.current) {
    try {
      const saved = window.sessionStorage.getItem('axdeck.remoteCid');
      if (saved) {
        clientIdRef.current = saved;
      } else {
        const next =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `phone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        window.sessionStorage.setItem('axdeck.remoteCid', next);
        clientIdRef.current = next;
      }
    } catch {
      clientIdRef.current = `phone-${Date.now().toString(36)}`;
    }
  }

  const triggerManualReconnect = useCallback(() => {
    if (reconnectTimer.current !== null) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    attemptsRef.current = 0;
    const current = socketRef.current;
    if (current && current.readyState !== WebSocket.CLOSED) {
      try {
        current.close();
      } catch {
        /* ignore close error */
      }
      socketRef.current = null;
    }
    setWsState('reconnecting');
    connectFnRef.current?.();
  }, []);

  const sendCommand = useCallback((command: RemoteCommand) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      pendingCommandRef.current = { command, queuedAt: Date.now() };
      setNotice('Reconnecting to PC console…');
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (reconnectTimer.current !== null) {
          window.clearTimeout(reconnectTimer.current);
          reconnectTimer.current = null;
        }
        attemptsRef.current = 0;
        connectFnRef.current?.();
      }
      return;
    }
    ws.send(JSON.stringify(command));
  }, []);

  useEffect(() => {
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const existing = socketRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN ||
          existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const url = `${remoteWs('/ws/remote')}?role=phone&room=${encodeURIComponent(
        roomId
      )}&token=${encodeURIComponent(token)}&cid=${encodeURIComponent(
        clientIdRef.current
      )}`;

      const ws = new WebSocket(url);
      socketRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attemptsRef.current = 0;
        setWsState('connected');
        const pending = pendingCommandRef.current;
        pendingCommandRef.current = null;
        if (pending && Date.now() - pending.queuedAt <= 1800) {
          ws.send(JSON.stringify(pending.command));
        }
      };

      ws.onmessage = event => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: RemoteDeckState;
            presence?: RemotePresence;
            message?: string;
          };
          if (msg.type === 'state:sync' && msg.state) {
            setDeckState(msg.state);
            try {
              window.localStorage.setItem(
                `axdeck.remoteCache.${roomId}`,
                JSON.stringify(msg.state)
              );
            } catch {
              /* ignore storage errors */
            }
            setOptimisticPage(null);
            setOptimisticMaster(null);
            setOptimisticBgm(null);
          } else if (msg.type === 'presence' && msg.presence) {
            setPresence(msg.presence);
          } else if (msg.type === 'host:notice' && msg.message) {
            setNotice(msg.message);
          }
        } catch {
          /* ignore malformed frames */
        }
      };

      ws.onclose = event => {
        if (cancelled) return;
        if (socketRef.current === ws) socketRef.current = null;
        if (event.code === 4001) {
          return;
        }
        if (event.code === 4003 || event.code === 4004 || event.code === 1008) {
          setWsState('unauthorized');
          setNotice(
            event.reason || 'Pairing link expired or room no longer exists.'
          );
          return;
        }
        setWsState('reconnecting');
        const delay = Math.min(1500, 250 * 2 ** Math.min(attemptsRef.current, 3));
        attemptsRef.current += 1;
        if (reconnectTimer.current !== null) {
          window.clearTimeout(reconnectTimer.current);
        }
        reconnectTimer.current = window.setTimeout(() => {
          reconnectTimer.current = null;
          connect();
        }, delay);
      };

      ws.onerror = () => {
        /* onclose handles reconnect */
      };
    };

    connectFnRef.current = connect;
    connect();

    const handleWakeReconnect = () => {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') return;
      const ws = socketRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer.current !== null) {
          window.clearTimeout(reconnectTimer.current);
          reconnectTimer.current = null;
        }
        attemptsRef.current = 0;
        connect();
      }
    };

    window.addEventListener('online', handleWakeReconnect);
    window.addEventListener('focus', handleWakeReconnect);
    window.addEventListener('pageshow', handleWakeReconnect);
    document.addEventListener('visibilitychange', handleWakeReconnect);

    return () => {
      cancelled = true;
      connectFnRef.current = null;
      window.removeEventListener('online', handleWakeReconnect);
      window.removeEventListener('focus', handleWakeReconnect);
      window.removeEventListener('pageshow', handleWakeReconnect);
      document.removeEventListener('visibilitychange', handleWakeReconnect);
      if (reconnectTimer.current !== null) {
        window.clearTimeout(reconnectTimer.current);
      }
      if (volumeThrottleRef.current !== null) {
        window.clearTimeout(volumeThrottleRef.current);
      }
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId, token]);

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) {
        setFullScreen(false);
        try {
          (
            screen.orientation as ScreenOrientation & { unlock?: () => void }
          )?.unlock?.();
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
    const activeTheme = deckState?.theme === 'terracotta' ? 'terracotta' : 'charcoal';
    if (activeTheme === 'terracotta') {
      document.documentElement.dataset.theme = 'terracotta';
    } else {
      delete document.documentElement.dataset.theme;
    }
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [deckState?.theme]);

  const toggleFullScreen = async () => {
    if (fullScreen) {
      setFullScreen(false);
      try {
        (
          screen.orientation as ScreenOrientation & { unlock?: () => void }
        )?.unlock?.();
      } catch {
        /* orientation lock optional */
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
      return;
    }

    setFullScreen(true);
    const root = document.documentElement;
    if (root.requestFullscreen) {
      try {
        await root.requestFullscreen();
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (value: string) => Promise<void>;
          };
          if (orientation.lock) {
            await orientation.lock('landscape');
          } else {
            setNotice('Rotate your phone to landscape for the console view.');
          }
        } catch {
          setNotice('Rotate your phone to landscape for the console view.');
        }
      } catch {
        setNotice('Rotate your phone to landscape for the console view.');
      }
    } else {
      setNotice('Rotate your phone to landscape for the console view.');
    }
  };

  const activePage = optimisticPage ?? deckState?.activePage ?? 'A';
  const masterVolume = optimisticMaster ?? deckState?.masterVolume ?? 82;
  const bgmVolume = optimisticBgm ?? deckState?.bgmVolume ?? 45;
  const pads = deckState?.pages[activePage] ?? [];
  const activeIds = deckState?.activePadIds ?? [];

  const handleSliderChange = (kind: 'master' | 'bgm', value: number) => {
    if (kind === 'master') setOptimisticMaster(value);
    else setOptimisticBgm(value);

    if (volumeThrottleRef.current !== null) {
      window.clearTimeout(volumeThrottleRef.current);
    }
    volumeThrottleRef.current = window.setTimeout(() => {
      sendCommand({
        type: kind === 'master' ? 'volume:master' : 'volume:bgm',
        value,
      });
    }, 35);
  };

  if (wsState === 'unauthorized') {
    return (
      <main className="shell phone-remote-shell">
        <section className="phone-remote-error-card">
          <WifiOff size={28} />
          <span className="eyebrow">ROOM {roomId}</span>
          <h1>Pairing link unavailable</h1>
          <p>
            {notice ||
              'This pairing link expired, was reset, or the PC host session closed. Scan the current QR code on the PC to reconnect.'}
          </p>
          <button
            type="button"
            className="hw-btn hw-btn-cream"
            onClick={onExitRemote}
          >
            Open local deck instead
          </button>
        </section>
      </main>
    );
  }

  return (
    <main
      className={
        'shell phone-remote-shell' + (fullScreen ? ' lock-mode' : '')
      }
    >
      {!fullScreen && (
        <header className="phone-remote-bar">
          <div className="phone-remote-identity">
            <span className="eyebrow">AXDECK REMOTE · ROOM {roomId}</span>
            <div className="phone-remote-status-row">
              <span
                className={
                  'phone-remote-dot ' +
                  (wsState === 'connected' && presence.hostOnline
                    ? 'live'
                    : 'offline')
                }
              />
              <strong>{deckState?.projectName ?? 'Connecting to PC…'}</strong>
              <span className="phone-remote-state-tag">
                {wsState !== 'connected'
                  ? 'SYNCING'
                  : presence.hostOnline
                    ? 'PC LIVE'
                    : 'OFFLINE'}
              </span>
            </div>
          </div>

          <div className="phone-remote-bar-actions">
            {(wsState !== 'connected' || !presence.hostOnline) && (
              <button
                type="button"
                className="hw-btn hw-btn-cream"
                onClick={triggerManualReconnect}
                title="Reconnect immediately to the PC console"
              >
                <RefreshCw size={13} /> Reconnect
              </button>
            )}
            <button
              type="button"
              className="hw-btn hw-btn-slate"
              onClick={() => void toggleFullScreen()}
              title="Enter full-screen landscape performance mode"
            >
              <Maximize2 size={14} /> Full screen
            </button>
            <button
              type="button"
              className="stop-button"
              onClick={() => sendCommand({ type: 'transport:stopAll' })}
            >
              <Square size={12} fill="currentColor" /> STOP ALL
            </button>
          </div>
        </header>
      )}

      {!fullScreen && (wsState !== 'connected' || !presence.hostOnline) && (
        <div className="phone-remote-banner" role="status">
          <WifiOff size={15} />
          <span>
            {wsState !== 'connected'
              ? 'Sync reconnecting automatically…'
              : 'Waiting for PC console (auto-reconnects if the PC refreshed).'}
          </span>
        </div>
      )}

      {!fullScreen &&
        wsState === 'connected' &&
        presence.hostOnline &&
        deckState &&
        !deckState.audioReady && (
          <div className="phone-remote-banner" role="status">
            <Wifi size={15} />
            <span>
              Click anywhere on the PC console once if browser autoplay blocks
              remote sound triggers.
            </span>
          </div>
        )}

      <section className="workspace phone-remote-workspace">
        <div className="pad-stage phone-remote-stage">
          <aside className="performance-rail" aria-label="Remote performance controls">
            <div className="performance-actions">
              <button
                type="button"
                className="keycap-stop"
                onClick={() => sendCommand({ type: 'transport:stopAll' })}
              >
                <span className="keycap-vertical">
                  <Square size={12} fill="currentColor" />
                  <span>STOP</span>
                </span>
              </button>
              <button
                type="button"
                className="keycap-settings"
                onClick={() =>
                  setNotice(
                    presence.hostOnline
                      ? `Room ${roomId} connected live to PC console.`
                      : `Room ${roomId}: waiting for PC console.`
                  )
                }
              >
                <span className="keycap-vertical">
                  {presence.hostOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
                  <span>{presence.hostOnline ? 'PC LIVE' : 'OFFLINE'}</span>
                </span>
              </button>
              <button
                type="button"
                className="keycap-exit"
                onClick={() => void toggleFullScreen()}
              >
                <span className="keycap-vertical">
                  {fullScreen ? <X size={13} /> : <Maximize2 size={12} />}
                  <span>{fullScreen ? 'EXIT FULL' : 'FULL'}</span>
                </span>
              </button>
            </div>

            <div className="hw-fader-bay" aria-label="Remote SFX and BGM mixer">
              <div className="hw-faders-pair">
                <div className="hw-fader-channel">
                  <div className="hw-fader-head">
                    <span className="hw-fader-tag">SFX</span>
                    <Volume2 size={15} />
                    <strong className="hw-fader-value">{masterVolume}%</strong>
                    <span className="hw-fader-bound">MAX</span>
                  </div>
                  <div className="hw-fader-track-wrap">
                    <input
                      className="hw-fader-slider"
                      aria-label="Remote SFX volume"
                      type="range"
                      min="0"
                      max="100"
                      value={masterVolume}
                      onChange={e =>
                        handleSliderChange('master', Number(e.target.value))
                      }
                    />
                  </div>
                  <span className="hw-fader-bound">MIN</span>
                </div>

                <div className="hw-fader-channel">
                  <div className="hw-fader-head">
                    <span className="hw-fader-tag">BGM</span>
                    <AudioLines size={15} />
                    <strong className="hw-fader-value">{bgmVolume}%</strong>
                    <span className="hw-fader-bound">MAX</span>
                  </div>
                  <div className="hw-fader-track-wrap">
                    <input
                      className="hw-fader-slider"
                      aria-label="Remote BGM volume"
                      type="range"
                      min="0"
                      max="100"
                      value={bgmVolume}
                      onChange={e =>
                        handleSliderChange('bgm', Number(e.target.value))
                      }
                    />
                  </div>
                  <span className="hw-fader-bound">MIN</span>
                </div>
              </div>

              <div className="hw-bgm-dock">
                <div className="hw-bgm-transport">
                  {deckState?.bgmIsPlaylist && (
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'bgm:prev' })}
                      aria-label="Previous playlist track"
                    >
                      <SkipBack size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={deckState?.bgmPlaying ? 'active' : ''}
                    onClick={() => sendCommand({ type: 'bgm:toggle' })}
                    aria-label={
                      deckState?.bgmPlaying
                        ? 'Pause background music'
                        : 'Play background music'
                    }
                    disabled={!deckState?.bgmAssetId}
                  >
                    {deckState?.bgmPlaying ? (
                      <Pause size={13} />
                    ) : (
                      <Play size={13} fill="currentColor" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendCommand({ type: 'bgm:stop' })}
                    aria-label="Stop background music"
                    disabled={!deckState?.bgmAssetId}
                  >
                    <Square size={11} fill="currentColor" />
                  </button>
                  {deckState?.bgmIsPlaylist && (
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'bgm:next' })}
                      aria-label="Next playlist track"
                    >
                      <SkipForward size={12} />
                    </button>
                  )}
                </div>
                <select
                  className="hw-track-select"
                  aria-label="Remote background music track"
                  value={deckState?.bgmAssetId ?? ''}
                  onChange={e =>
                    sendCommand({
                      type: 'bgm:select',
                      assetId: e.target.value || null,
                    })
                  }
                >
                  <option value="">SELECT TRACK</option>
                  {(deckState?.tracks ?? []).map(track => (
                    <option key={track.id} value={track.id}>
                      {track.kind === 'youtube'
                        ? track.isPlaylist
                          ? `[YT PL] ${track.name}`
                          : `[YT] ${track.name}`
                        : track.kind === 'url'
                          ? `[URL] ${track.name}`
                          : track.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="performance-pages" aria-label="Remote page">
              <span>PAGE</span>
              {(['A', 'B', 'C'] as const).map(page => (
                <button
                  key={page}
                  type="button"
                  className={activePage === page ? 'active' : ''}
                  onClick={() => {
                    setOptimisticPage(page);
                    sendCommand({ type: 'page:set', page });
                  }}
                >
                  {page}
                </button>
              ))}
            </div>
          </aside>

          <div className="pad-grid">
            {(pads.length
              ? pads
              : Array.from(
                  { length: 15 },
                  (_, i): RemotePadSnapshot => ({
                    id: i + 1,
                    name: 'Empty pad',
                    hasAudio: false,
                    mode: 'one-shot',
                    volume: 80,
                  })
                )
            ).map((pad, index) => {
              const isPlaying = activeIds.includes(pad.id);
              return (
                <div className="pad-well" key={pad.id}>
                  <button
                    type="button"
                    disabled={!pad.hasAudio}
                    className={
                      'pad ' +
                      (!pad.hasAudio ? 'empty remote-empty' : '') +
                      (isPlaying ? ' playing' : '')
                    }
                    onClick={() => {
                      if (!pad.hasAudio) return;
                      sendCommand({
                        type: 'pad:trigger',
                        padId: pad.id,
                        page: activePage,
                      });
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
                      </span>
                      <span className="pad-state">
                        {isPlaying ? (
                          <span className="pulse" />
                        ) : (
                          <AudioWaveform size={14} />
                        )}
                      </span>
                    </span>
                    <span className="pad-body">
                      <span className="pad-label">
                        {pad.hasAudio ? pad.name : 'EMPTY SLOT'}
                      </span>
                    </span>
                    <span className="pad-bottom">
                      <span>
                        {pad.hasAudio
                          ? pad.mode === 'one-shot'
                            ? 'ONE SHOT'
                            : pad.mode.toUpperCase()
                          : 'PC ONLY'}
                      </span>
                      <span>{pad.hasAudio ? pad.volume + '%' : '—'}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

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
