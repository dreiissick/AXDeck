import { type ChangeEvent, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  Layers,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { SavedSetMeta } from '../types';

type SetsModalProps = {
  sets: SavedSetMeta[];
  activeSetId: string | null;
  projectName: string;
  ownerName: string;
  onChangeProjectName: (name: string) => void;
  onChangeOwnerName: (owner: string) => void;
  onSwitchSet: (setId: string) => void;
  onCreateSet: (projectName: string, ownerName: string) => void;
  onDuplicateSet: () => void;
  onDeleteSet: (setId: string) => void;
  onExportSet: (setId?: string) => void;
  onImportSetFile: (file: File) => void;
  onClose: () => void;
};

function formatUpdated(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function SetsModal({
  sets,
  activeSetId,
  projectName,
  ownerName,
  onChangeProjectName,
  onChangeOwnerName,
  onSwitchSet,
  onCreateSet,
  onDuplicateSet,
  onDeleteSet,
  onExportSet,
  onImportSetFile,
  onClose,
}: SetsModalProps) {
  const [newSetName, setNewSetName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [creating, setCreating] = useState(false);

  const handleCreate = () => {
    const cleanName = newSetName.trim() || `Session ${sets.length + 1}`;
    const cleanOwner = newOwnerName.trim() || 'Guest user';
    onCreateSet(cleanName, cleanOwner);
    setNewSetName('');
    setNewOwnerName('');
    setCreating(false);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportSetFile(file);
    }
    event.target.value = '';
  };

  return (
    <div className="drawer-backdrop remote-backdrop" onClick={onClose}>
      <section
        className="remote-drawer sets-modal"
        aria-label="User sets and portable backups"
        onClick={e => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div>
            <span className="eyebrow">MULTI-USER LOCAL PROFILES</span>
            <h2>User Sets &amp; Backups</h2>
          </div>
          <button
            className="icon-button drawer-close"
            aria-label="Close sets manager"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <p className="remote-intro">
          Every user can keep their own separate set with all pads, sounds, BGM,
          shortcuts, and palette saved locally in this browser—no server
          database required. Export a portable <code>.axdeck</code> file to
          move your set to any device or browser without losing anything.
        </p>

        <div className="sets-current-card">
          <div className="sets-current-fields">
            <label>
              <span>ACTIVE SET NAME</span>
              <input
                type="text"
                value={projectName}
                onChange={e => onChangeProjectName(e.target.value)}
                placeholder="Untitled session"
              />
            </label>
            <label>
              <span>USER / PERFORMER</span>
              <input
                type="text"
                value={ownerName}
                onChange={e => onChangeOwnerName(e.target.value)}
                placeholder="Main user"
              />
            </label>
          </div>

          <div className="sets-current-actions">
            <button
              type="button"
              className="hw-btn hw-btn-cream"
              onClick={() => onExportSet()}
            >
              <Download size={14} /> Export .axdeck
            </button>
            <button
              type="button"
              className="hw-btn hw-btn-dark"
              onClick={onDuplicateSet}
            >
              <Copy size={14} /> Save copy as new set
            </button>
            <label className="hw-btn hw-btn-slate sets-import-btn">
              <Upload size={14} /> Import .axdeck
              <input
                type="file"
                accept=".axdeck,.json,application/json"
                hidden
                onChange={handleFileChange}
              />
            </label>
            <button
              type="button"
              className="hw-btn hw-btn-dark"
              onClick={() => setCreating(v => !v)}
            >
              <FolderPlus size={14} /> New blank set
            </button>
          </div>
        </div>

        {creating && (
          <div className="sets-create-form">
            <input
              type="text"
              value={newSetName}
              onChange={e => setNewSetName(e.target.value)}
              placeholder="Set name (e.g. Friday Reception)"
            />
            <input
              type="text"
              value={newOwnerName}
              onChange={e => setNewOwnerName(e.target.value)}
              placeholder="User name (e.g. DJ Leo)"
            />
            <button
              type="button"
              className="hw-btn hw-btn-cream"
              onClick={handleCreate}
            >
              Create &amp; switch
            </button>
          </div>
        )}

        <div className="remote-section-heading">
          <span>SAVED USER SETS ON THIS DEVICE ({sets.length})</span>
          <small>Auto-saved before every switch</small>
        </div>

        <div className="sets-list">
          {sets.map(item => {
            const isActive = item.id === activeSetId;
            return (
              <div
                key={item.id}
                className={'sets-row ' + (isActive ? 'active' : '')}
              >
                <div className="sets-row-icon">
                  <Layers size={16} />
                </div>
                <div className="sets-row-meta">
                  <div className="sets-row-title">
                    <strong>{item.projectName}</strong>
                    {isActive && <span className="sets-active-tag">ACTIVE</span>}
                  </div>
                  <div className="sets-row-sub">
                    <span>
                      <User size={11} /> {item.ownerName}
                    </span>
                    <span>{item.loadedPadCount} pads</span>
                    <span>{item.assetCount} audio</span>
                    <span>{formatUpdated(item.updatedAt)}</span>
                  </div>
                </div>
                <div className="sets-row-actions">
                  {!isActive && (
                    <button
                      type="button"
                      className="hw-btn hw-btn-cream sets-row-btn"
                      onClick={() => onSwitchSet(item.id)}
                    >
                      <Check size={13} /> Load
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button sets-row-icon-btn"
                    title="Export this set as .axdeck file"
                    aria-label={`Export ${item.projectName}`}
                    onClick={() => onExportSet(item.id)}
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button sets-row-icon-btn danger"
                    title={
                      sets.length <= 1
                        ? 'Keep at least one set'
                        : 'Delete saved set'
                    }
                    aria-label={`Delete ${item.projectName}`}
                    disabled={sets.length <= 1}
                    onClick={() => onDeleteSet(item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
