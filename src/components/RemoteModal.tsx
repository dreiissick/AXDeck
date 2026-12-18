import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { RemoteSessionInfo } from '../remoteTypes';

type RemoteModalProps = {
  session: RemoteSessionInfo | null;
  wsConnected: boolean;
  connectedPhones: number;
  remoteError: string;
  onRotatePairing: () => void;
  onClose: () => void;
  onNotice: (message: string) => void;
};

export function RemoteModal({
  session,
  wsConnected,
  connectedPhones,
  remoteError,
  onRotatePairing,
  onClose,
  onNotice,
}: RemoteModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [selectedLanOrigin, setSelectedLanOrigin] = useState<string>('');

  const isLocalHost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  const baseOrigin = useMemo(() => {
    if (isLocalHost && session?.lanOrigins.length) {
      if (selectedLanOrigin && session.lanOrigins.includes(selectedLanOrigin)) {
        return selectedLanOrigin;
      }
      return session.lanOrigins[0];
    }
    return window.location.origin;
  }, [isLocalHost, selectedLanOrigin, session]);

  const pairingUrl = useMemo(() => {
    if (!session) return '';
    return `${baseOrigin}/?remote=${encodeURIComponent(session.roomId)}&t=${encodeURIComponent(session.phoneToken)}`;
  }, [baseOrigin, session]);

  useEffect(() => {
    let active = true;
    if (!pairingUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(pairingUrl, {
      margin: 2,
      width: 220,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#1c1d20',
        light: '#f2efe9',
      },
    })
      .then(url => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  const handleCopyLink = async () => {
    if (!pairingUrl) return;
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopied(true);
      onNotice('Pairing link copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotice('Clipboard unavailable in this browser');
    }
  };

  const statusTitle =
    connectedPhones > 0
      ? `PHONE CONNECTED (${connectedPhones})`
      : wsConnected && session
        ? `READY TO PAIR · ROOM ${session.roomId}`
        : 'CONNECTING TO SYNC SERVER';

  const statusCopy =
    connectedPhones > 0
      ? 'Live WebSocket control active. Taps on your phone trigger audio on this PC.'
      : remoteError
        ? remoteError
        : wsConnected && session
          ? 'Scan the QR code with your phone camera or copy the pairing link.'
          : 'Establishing real-time sync channel on port 3000...';

  const statusBadge =
    connectedPhones > 0
      ? 'LIVE'
      : wsConnected && session
        ? 'ONLINE'
        : 'SYNCING';

  return (
    <div className="drawer-backdrop remote-backdrop" onClick={onClose}>
      <section
        className="remote-drawer"
        onClick={e => e.stopPropagation()}
        aria-labelledby="remote-title"
      >
        <div className="drawer-head remote-heading">
          <div>
            <span className="eyebrow">AXDECK / LIVE REMOTE CONTROL</span>
            <h2 id="remote-title">Connect phone</h2>
          </div>
          <button
            className="icon-button drawer-close"
            onClick={onClose}
            aria-label="Close remote setup"
          >
            <X size={18} />
          </button>
        </div>

        <p className="remote-intro">
          Control pads, pages, SFX/BGM faders, and Stop All wirelessly from an
          iPhone or Android browser. Audio stays on this PC.
        </p>

        <div className="remote-status-card" role="status">
          <div className="remote-status-icon">
            {connectedPhones > 0 ? <Wifi size={19} /> : <ShieldCheck size={19} />}
          </div>
          <div className="remote-status-copy">
            <strong>{statusTitle}</strong>
            <span>{statusCopy}</span>
          </div>
          <span
            className={
              'remote-status-pill ' +
              (connectedPhones > 0 ? 'live' : wsConnected ? 'online' : '')
            }
          >
            {statusBadge}
          </span>
        </div>

        {isLocalHost && session && session.lanOrigins.length > 1 && (
          <div className="remote-lan-picker">
            <label htmlFor="lan-origin-select">NETWORK ADDRESS</label>
            <select
              id="lan-origin-select"
              value={baseOrigin}
              onChange={e => setSelectedLanOrigin(e.target.value)}
            >
              {session.lanOrigins.map(origin => (
                <option key={origin} value={origin}>
                  {origin}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="remote-pair-layout">
          <div className="remote-qr-panel">
            {qrDataUrl ? (
              <div className="remote-qr-frame">
                <img
                  src={qrDataUrl}
                  alt="Scan with phone camera to open AXDECK remote"
                />
              </div>
            ) : (
              <div className="remote-qr-placeholder">
                <QrCode size={42} />
                <span>PREPARING QR</span>
              </div>
            )}
            <strong>
              {session ? `Room ${session.roomId}` : 'Generating room'}
            </strong>
            <p>
              Point your phone camera at this QR code to open the mobile touch
              remote.
            </p>
          </div>

          <div className="remote-steps-panel">
            <div className="remote-section-heading">
              <span>WIRELESS PAIRING</span>
              <small>No phone app required</small>
            </div>
            <ol className="remote-steps">
              <li>
                <b>1</b>
                <span>
                  Keep AXDECK open on this PC and click anywhere on the deck once
                  so browser audio is unlocked.
                </span>
              </li>
              <li>
                <b>2</b>
                <span>
                  Scan the QR code with your phone camera (or share the pairing
                  link to your phone).
                </span>
              </li>
              <li>
                <b>3</b>
                <span>
                  Trigger pads, switch pages A / B / C, and slide SFX or BGM
                  levels in real time.
                </span>
              </li>
            </ol>

            <div className="remote-link-actions">
              <button
                type="button"
                className="remote-copy-button"
                onClick={() => void handleCopyLink()}
                disabled={!pairingUrl}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Copied link' : 'Copy pairing link'}
              </button>
              <button
                type="button"
                className="soft-button"
                onClick={onRotatePairing}
                disabled={!session}
                title="Invalidate current link and generate a new pairing code"
              >
                <RefreshCw size={14} /> Reset code
              </button>
            </div>
          </div>
        </div>

        <div className="remote-compatibility">
          <div>
            <Smartphone size={17} />
            <strong>iPhone · Safari</strong>
            <span>Scan with Camera · opens instantly</span>
          </div>
          <div>
            <Smartphone size={17} />
            <strong>Android · Chrome</strong>
            <span>Scan with Camera · opens instantly</span>
          </div>
        </div>

        <div className="remote-capabilities">
          <strong>LIVE REMOTE CONTROLS</strong>
          <div>
            <span>01</span> Trigger &amp; stop pads on pages A / B / C
          </div>
          <div>
            <span>02</span> Stop All emergency cutoff
          </div>
          <div>
            <span>03</span> Live SFX &amp; BGM volume faders
          </div>
          <div>
            <span>04</span> BGM play / pause / track switching
          </div>
        </div>

        <div className="remote-footnote">
          <strong>Connection note:</strong> Your Room ID and pairing link stay
          saved across browser refreshes on both PC and phone and auto-reconnect
          automatically unless you tap <b>Reset code</b>.
        </div>
      </section>
    </div>
  );
}
