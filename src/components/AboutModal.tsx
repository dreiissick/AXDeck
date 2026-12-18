import {
  ArrowLeftRight,
  AudioWaveform,
  CircleHelp,
  Keyboard,
  Layers,
  Link2,
  Maximize2,
  Scissors,
  Sliders,
  Smartphone,
  Square,
  SunMoon,
  Upload,
  X,
} from 'lucide-react';

type AboutModalProps = {
  onClose: () => void;
};

export function AboutModal({ onClose }: AboutModalProps) {
  return (
    <div className="drawer-backdrop remote-backdrop" onClick={onClose}>
      <section
        className="remote-drawer about-drawer"
        onClick={e => e.stopPropagation()}
        aria-labelledby="about-title"
      >
        <div className="drawer-head remote-heading">
          <div>
            <span className="eyebrow">AXDECK / COMPLETE FIELD GUIDE</span>
            <h2 id="about-title">How to use AXDECK</h2>
          </div>
          <button
            className="icon-button drawer-close"
            onClick={onClose}
            aria-label="Close guide"
          >
            <X size={18} />
          </button>
        </div>

        <p className="remote-intro">
          AXDECK is a browser-based sound-effects console built for live events,
          hosting, streaming, church or school programs, and podcasts. Load your
          own samples, scrub and cut audio visually, rearrange pads anytime, and
          mix background music live.
        </p>

        <div className="about-guide-grid">
          <article>
            <span>
              <Upload size={12} /> 01 / IMPORT &amp; SAMPLES
            </span>
            <strong>Upload &amp; reuse exact cuts</strong>
            <p>
              Click <b>Add sound</b> or drag WAV, MP3, or OGG files directly onto
              any pad slot. Open <b>Library</b> to reuse your uploaded clips as
              samples—preserving each pad&apos;s custom name and exact IN/OUT cut.
            </p>
          </article>

          <article>
            <span>
              <Scissors size={12} /> 02 / SCRUB &amp; CUT AUDIO
            </span>
            <strong>Swipe waveform to trim</strong>
            <p>
              Click the slider badge on a pad (or <b>right-click</b> it) to open
              settings without interrupting rapid clicks. <b>Swipe the waveform</b>{' '}
              to scrub live audio, drag <b>IN / OUT</b> handles, or tap{' '}
              <b>Save sample</b> to bookmark that exact cut.
            </p>
          </article>

          <article>
            <span>
              <ArrowLeftRight size={12} /> 03 / DRAG &amp; SWAP PADS
            </span>
            <strong>Move pads without re-cutting</strong>
            <p>
              Drag any loaded pad onto another slot (empty or occupied) to move
              or swap it with all trims, speed, mode, and volume preserved. On
              touchscreens, tap <b>Move</b> in the deck toolbar to tap-swap pads.
            </p>
          </article>

          <article>
            <span>
              <Sliders size={12} /> 04 / MIXER &amp; PLAY MODES
            </span>
            <strong>SFX fader, speed &amp; modes</strong>
            <p>
              Choose <b>One shot</b> (plays once), <b>Loop</b> (repeats the cut
              region), or <b>Toggle</b> (tap to start/stop). Adjust individual
              pad volume, playback speed (0.75×–1.5×), and the master <b>SFX</b>{' '}
              fader.
            </p>
          </article>

          <article>
            <span>
              <Link2 size={12} /> 05 / BGM &amp; YOUTUBE PLAYLISTS
            </span>
            <strong>Local or online background music</strong>
            <p>
              Pick any local song in the <b>BGM</b> dropdown or tap the{' '}
              <b>Link</b> button to paste a YouTube video, YouTube playlist,
              YouTube Music link, or direct stream URL. Playlists support{' '}
              <b>Prev / Next</b> track skipping and a toggleable mini preview.
            </p>
          </article>

          <article>
            <span>
              <Layers size={12} /> 06 / MULTI-USER SETS &amp; BACKUPS
            </span>
            <strong>Keep every user&apos;s deck safe</strong>
            <p>
              Open <b>Sets</b> to create separate profiles on the same computer
              without overwriting another host&apos;s pads—saved locally with no
              account needed. Export portable <b>.axdeck</b> files to move sets
              between devices.
            </p>
          </article>

          <article>
            <span>
              <Keyboard size={12} /> 07 / PAGES A–C &amp; SHORTCUTS
            </span>
            <strong>Up to 45 pads &amp; hotkeys</strong>
            <p>
              Switch between <b>Pages A, B, and C</b> for up to 45 pads per set.
              Open <b>Settings → Keyboard Shortcuts</b> to bind keys to any pad
              for instant hands-on triggering.
            </p>
          </article>

          <article>
            <span>
              <Maximize2 size={12} /> 08 / FULL SCREEN &amp; THEME
            </span>
            <strong>Stage mode &amp; Dark / Light</strong>
            <p>
              Tap <b>Full screen</b> for an edge-to-edge live console layout
              (long-press a pad to edit mid-show). Flip the{' '}
              <SunMoon size={11} className="inline-svg" /> slide switch anytime
              between <b>Dark mode</b> and <b>Soft Orange Light mode</b>.
            </p>
          </article>
        </div>

        <div className="about-remote-note">
          <Smartphone size={17} />
          <span>
            <b>Live Phone Remote:</b> Click the <b>Phone</b> button (or open{' '}
            <b>Settings → Connect phone</b>) and scan the QR code from any
            iPhone or Android browser. Rotate your phone to landscape for the
            full 4-column controller with live pads, A/B/C pages, BGM playlist
            controls, and SFX/BGM faders.
          </span>
        </div>

        <div className="about-note">
          <strong>
            <AudioWaveform size={12} className="inline-svg" /> Safety &amp;
            local storage tips
          </strong>
          <p>
            Use <b>STOP ALL</b> (or{' '}
            <Square size={10} className="inline-svg" /> <b>STOP</b> in Full
            Screen) to silence all sound effects immediately—BGM runs on its own
            separate transport. All audio and sets stay stored locally inside
            this browser; export a <b>.axdeck</b> backup before clearing site
            data.
          </p>
        </div>

        <div className="about-shortcuts-tip">
          <CircleHelp size={15} />
          <span>
            Click anywhere on the deck once before triggering via keyboard or
            phone remote so your browser unlocks live Web Audio playback.
          </span>
        </div>

        <footer className="about-credit">
          <span>DESIGNED &amp; BUILT BY</span>
          <strong>DREI</strong>
          <small>AXDECK · FIELD GUIDE · v2</small>
        </footer>
      </section>
    </div>
  );
}
