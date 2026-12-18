import { type FormEvent, useState } from 'react';
import {
  Check,
  ExternalLink,
  Link2,
  ListMusic,
  Play,
  Plus,
  Radio,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type { BgmLink } from '../types';
import {
  createBgmLinkFromParsed,
  parseBgmUrl,
  resolveBgmMetadata,
} from '../utils/bgmLinks';

type BgmLinksModalProps = {
  links: BgmLink[];
  activeBgmId: string | null;
  ytMonitorVisible: boolean;
  onAddLink: (link: BgmLink, selectImmediately: boolean) => void;
  onSelectBgm: (id: string) => void;
  onDeleteLink: (id: string) => void;
  onToggleMonitor: () => void;
  onClose: () => void;
};

export function BgmLinksModal({
  links,
  activeBgmId,
  ytMonitorVisible,
  onAddLink,
  onSelectBgm,
  onDeleteLink,
  onToggleMonitor,
  onClose,
}: BgmLinksModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [error, setError] = useState('');
  const [infoNote, setInfoNote] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setInfoNote('');

    let parsed;
    try {
      parsed = parseBgmUrl(urlInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid BGM link.');
      return;
    }

    setLoading(true);
    try {
      const meta = await resolveBgmMetadata(parsed);
      const finalName = nameInput.trim() || meta.title || parsed.fallbackName;
      const newLink = createBgmLinkFromParsed(parsed, finalName, meta.author);
      onAddLink(newLink, true);
      setUrlInput('');
      setNameInput('');
      if (parsed.isPersonalMix) {
        setInfoNote(
          'Added the track! Personalized YouTube "Mix" (RD...) lists cannot embed as full playlists, so it was added as a single video.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="drawer-backdrop remote-backdrop" onClick={onClose}>
      <section
        className="remote-drawer bgm-links-modal"
        aria-label="Online BGM and YouTube playlists"
        onClick={e => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div>
            <span className="eyebrow">ONLINE BGM STREAMING</span>
            <h2>YouTube &amp; Playlist Links</h2>
          </div>
          <button
            className="icon-button drawer-close"
            aria-label="Close online BGM links"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <p className="remote-intro">
          No time to download MP3s? Paste any public <strong>YouTube video</strong>,{' '}
          <strong>YouTube playlist</strong>, <strong>YouTube Music</strong> link,
          or a <strong>direct audio URL</strong> (MP3, WAV, OGG, or radio
          stream). It plays right through the BGM deck and obeys the BGM volume
          fader.
        </p>

        <form className="bgm-link-form" onSubmit={e => void handleSubmit(e)}>
          <div className="bgm-link-fields">
            <label>
              <span>YOUTUBE VIDEO / PLAYLIST OR AUDIO URL</span>
              <input
                type="url"
                value={urlInput}
                onChange={e => {
                  setUrlInput(e.target.value);
                  setError('');
                }}
                placeholder="https://www.youtube.com/playlist?list=... or https://youtu.be/..."
                required
              />
            </label>
            <label>
              <span>DISPLAY NAME (OPTIONAL)</span>
              <input
                type="text"
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                placeholder="Auto-fetched for YouTube links"
              />
            </label>
          </div>

          {error && <div className="bgm-link-feedback error">{error}</div>}
          {infoNote && <div className="bgm-link-feedback info">{infoNote}</div>}

          <div className="bgm-link-form-actions">
            <button
              type="submit"
              className="hw-btn hw-btn-cream"
              disabled={loading || !urlInput.trim()}
            >
              <Plus size={14} />{' '}
              {loading ? 'Resolving link…' : 'Add & select as BGM'}
            </button>
            <button
              type="button"
              className="hw-btn hw-btn-dark"
              onClick={onToggleMonitor}
              title="Show or hide the YouTube mini video preview on screen"
            >
              <Tv size={14} />{' '}
              {ytMonitorVisible ? 'Hide YouTube mini view' : 'Show YouTube mini view'}
            </button>
          </div>
        </form>

        <div className="remote-section-heading">
          <span>SAVED ONLINE BGM LINKS ({links.length})</span>
          <small>Saved inside your active user set</small>
        </div>

        <div className="sets-list">
          {links.map(link => {
            const isActive = link.id === activeBgmId;
            const isPlaylist = Boolean(link.playlistId);
            return (
              <div
                key={link.id}
                className={'sets-row ' + (isActive ? 'active' : '')}
              >
                <div className="sets-row-icon">
                  {link.kind === 'youtube' ? (
                    isPlaylist ? (
                      <ListMusic size={16} />
                    ) : (
                      <Play size={15} fill="currentColor" />
                    )
                  ) : (
                    <Radio size={16} />
                  )}
                </div>
                <div className="sets-row-meta">
                  <div className="sets-row-title">
                    <strong>{link.name}</strong>
                    {isActive && <span className="sets-active-tag">SELECTED</span>}
                  </div>
                  <div className="sets-row-sub">
                    <span>
                      <Link2 size={11} />{' '}
                      {link.kind === 'youtube'
                        ? isPlaylist
                          ? 'YouTube Playlist'
                          : 'YouTube Video'
                        : 'Audio Stream URL'}
                    </span>
                    {link.author && <span>{link.author}</span>}
                  </div>
                </div>
                <div className="sets-row-actions">
                  {!isActive && (
                    <button
                      type="button"
                      className="hw-btn hw-btn-cream sets-row-btn"
                      onClick={() => onSelectBgm(link.id)}
                    >
                      <Check size={13} /> Use
                    </button>
                  )}
                  <a
                    className="icon-button sets-row-icon-btn"
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open source link in new tab"
                    aria-label={`Open ${link.name}`}
                  >
                    <ExternalLink size={14} />
                  </a>
                  <button
                    type="button"
                    className="icon-button sets-row-icon-btn danger"
                    title="Remove link from this set"
                    aria-label={`Remove ${link.name}`}
                    onClick={() => onDeleteLink(link.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          {!links.length && (
            <div className="library-empty">
              No YouTube or streaming links saved in this set yet. Paste a link
              above to add one.
            </div>
          )}
        </div>

        <p className="remote-footnote">
          <strong>Heads up:</strong> Public embeddable YouTube videos and
          playlists work directly via the official YouTube player (some record
          labels disable embedding on specific songs). Spotify &amp; Apple Music
          links are DRM-locked, so use YouTube or direct audio stream links for
          instant browser playback.
        </p>
      </section>
    </div>
  );
}
