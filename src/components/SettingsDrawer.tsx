import {
  CircleHelp,
  Keyboard,
  Layers,
  Link2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Smartphone,
  Square,
  X,
} from 'lucide-react';
import type { Asset, BgmLink, ConsoleTheme, Pad } from '../types';
import { ThemeSwitch } from './ThemeSwitch';

type SettingsDrawerProps = {
  assets: Asset[];
  bgmLinks: BgmLink[];
  pads: Pad[];
  bgmAssetId: string | null;
  bgmPlaying: boolean;
  bgmIsPlaylist: boolean;
  theme: ConsoleTheme;
  setsCount: number;
  connectedPhones: number;
  capturingPad: number | null;
  onClose: () => void;
  onThemeChange: (theme: ConsoleTheme) => void;
  onOpenSets: () => void;
  onOpenBgmLinks: () => void;
  onOpenAbout: () => void;
  onOpenRemote: () => void;
  onSelectBgm: (assetId: string | null) => void;
  onToggleBgm: () => void;
  onStopBgm: () => void;
  onPrevBgm: () => void;
  onNextBgm: () => void;
  onStartCapture: (padId: number) => void;
  onClearShortcut: (padId: number) => void;
};

export function SettingsDrawer({
  assets,
  bgmLinks,
  pads,
  bgmAssetId,
  bgmPlaying,
  bgmIsPlaylist,
  theme,
  setsCount,
  connectedPhones,
  capturingPad,
  onClose,
  onThemeChange,
  onOpenSets,
  onOpenBgmLinks,
  onOpenAbout,
  onOpenRemote,
  onSelectBgm,
  onToggleBgm,
  onStopBgm,
  onPrevBgm,
  onNextBgm,
  onStartCapture,
  onClearShortcut,
}: SettingsDrawerProps) {
  const loadedPads = pads.filter(p => p.assetId);
  const isLight = theme === 'terracotta';

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <section className="settings-drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">PERFORMANCE SETUP</span>
            <h2>Settings</h2>
          </div>
          <button
            className="icon-button drawer-close"
            aria-label="Close settings"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <p className="settings-description">
          Customize AXDECK and open its tools. Changes are saved with this project.
        </p>
        <div className="settings-theme-card">
          <div className="settings-theme-row">
            <div className="settings-theme-copy">
              <strong>APPEARANCE</strong>
              <span>{isLight ? 'Light mode (Orange)' : 'Dark mode'}</span>
            </div>
            <ThemeSwitch theme={theme} onChange={onThemeChange} size="md" />
          </div>
        </div>

        <div className="performance-bgm-settings">
          <div className="background-settings-heading">
            <div>
              <strong>BACKGROUND MUSIC</strong>
              <span>Local files, YouTube playlists, or audio links</span>
            </div>
          </div>
          <select
            aria-label="Performance background music track"
            value={bgmAssetId ?? ''}
            onChange={e => onSelectBgm(e.target.value || null)}
          >
            <option value="">No background track</option>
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
              <optgroup label="YOUTUBE &amp; ONLINE LINKS">
                {bgmLinks.map(link => (
                  <option key={link.id} value={link.id}>
                    {link.playlistId ? `[YT Playlist] ${link.name}` : link.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <div className="performance-bgm-settings-actions">
            {bgmIsPlaylist && (
              <button
                type="button"
                onClick={onPrevBgm}
                aria-label="Previous playlist track"
                title="Previous track"
              >
                <SkipBack size={13} />
              </button>
            )}
            <button type="button" onClick={onToggleBgm} disabled={!bgmAssetId}>
              {bgmPlaying ? (
                <Pause size={14} />
              ) : (
                <Play size={14} fill="currentColor" />
              )}{' '}
              {bgmPlaying ? 'PAUSE' : 'PLAY'}
            </button>
            <button type="button" onClick={onStopBgm} disabled={!bgmAssetId}>
              <Square size={12} fill="currentColor" /> STOP
            </button>
            {bgmIsPlaylist && (
              <button
                type="button"
                onClick={onNextBgm}
                aria-label="Next playlist track"
                title="Next track"
              >
                <SkipForward size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="performance-bgm-link-btn"
            onClick={onOpenBgmLinks}
          >
            <Link2 size={14} /> Add YouTube link / playlist ({bgmLinks.length})
          </button>
        </div>

        <div className="settings-section-heading">
          <span>PROFILES &amp; TOOLS</span>
        </div>

        <div className="settings-quick-actions">
          <button type="button" onClick={onOpenSets}>
            <Layers size={17} />
            <span>
              <strong>User Sets &amp; Backups</strong>
              <small>
                {setsCount} local {setsCount === 1 ? 'set' : 'sets'} · switch
                or export .axdeck
              </small>
            </span>
          </button>
          <button type="button" onClick={onOpenRemote}>
            <Smartphone size={17} />
            <span>
              <strong>Connect phone</strong>
              <small>
                {connectedPhones > 0
                  ? `${connectedPhones} phone connected live`
                  : 'Pair iPhone or Android via live QR'}
              </small>
            </span>
          </button>
          <button type="button" onClick={onOpenAbout}>
            <CircleHelp size={17} />
            <span>
              <strong>About / Guide</strong>
              <small>How AXDECK works and quick instructions</small>
            </span>
          </button>
        </div>

        <div className="settings-shortcut-heading">
          <Keyboard size={15} />
          <strong>KEYBOARD SHORTCUTS</strong>
        </div>

        <div className="shortcut-list">
          {loadedPads.map(pad => (
            <div className="shortcut-row" key={pad.id}>
              <div className="shortcut-pad">
                <span>PAD {String(pad.id).padStart(2, '0')}</span>
                <strong>{pad.name}</strong>
              </div>
              <button
                className={
                  'shortcut-key ' + (capturingPad === pad.id ? 'capturing' : '')
                }
                onClick={() => onStartCapture(pad.id)}
              >
                {capturingPad === pad.id ? 'PRESS A KEY…' : pad.hotkey || 'Set key'}
              </button>
              {pad.hotkey && (
                <button
                  className="shortcut-clear"
                  onClick={() => onClearShortcut(pad.id)}
                  aria-label="Clear shortcut"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
          {!loadedPads.length && (
            <div className="library-empty">
              Import or assign an uploaded sound before setting shortcuts.
            </div>
          )}
        </div>

        <div className="settings-foot">
          <span>ESC CANCELS KEY CAPTURE</span>
          <span>SHORTCUTS WORK WHILE THIS TAB IS ACTIVE</span>
        </div>
      </section>
    </div>
  );
}
