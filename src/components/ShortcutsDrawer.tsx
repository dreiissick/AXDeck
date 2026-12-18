import { X } from 'lucide-react';
import type { Pad } from '../types';

type ShortcutsDrawerProps = {
  pads: Pad[];
  capturingPad: number | null;
  onClose: () => void;
  onStartCapture: (padId: number) => void;
  onClearShortcut: (padId: number) => void;
};

export function ShortcutsDrawer({
  pads,
  capturingPad,
  onClose,
  onStartCapture,
  onClearShortcut,
}: ShortcutsDrawerProps) {
  const loadedPads = pads.filter(p => p.assetId);

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <section className="settings-drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">AXDECK / KEY MAPPING</span>
            <h2>Keyboard shortcuts</h2>
          </div>
          <button
            className="icon-button drawer-close"
            aria-label="Close shortcuts"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <p className="settings-description">
          Assign a keyboard key to each loaded pad. Shortcuts trigger sounds while this browser tab is active.
        </p>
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
              Import or add a built-in sound before assigning shortcuts.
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
