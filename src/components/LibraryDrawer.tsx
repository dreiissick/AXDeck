import {
  AudioWaveform,
  FolderOpen,
  Plus,
  Scissors,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { Asset, Pad, PageKey, SavedSample } from '../types';
import { formatTime } from '../utils/presets';

type LibraryDrawerProps = {
  assets: Asset[];
  samples: SavedSample[];
  pages: Record<PageKey, Pad[]>;
  pads: Pad[];
  selected: number | null;
  search: string;
  onSearchChange: (value: string) => void;
  onClose: () => void;
  onImportFiles: (files: FileList) => void;
  onAssign: (padId: number, asset: Asset) => void;
  onAssignSample: (padId: number, sample: SavedSample) => void;
  onDeleteSample: (sampleId: string) => void;
  onDragEnd: () => void;
};

type DisplaySample = SavedSample & {
  isSaved: boolean;
  badge: string;
};

export function LibraryDrawer({
  assets,
  samples,
  pages,
  pads,
  selected,
  search,
  onSearchChange,
  onClose,
  onImportFiles,
  onAssign,
  onAssignSample,
  onDeleteSample,
  onDragEnd,
}: LibraryDrawerProps) {
  const assetMap = new Map(assets.map(asset => [asset.id, asset]));
  const query = search.trim().toLowerCase();

  const filteredAssets = assets.filter(a =>
    a.name.toLowerCase().includes(query)
  );

  // Combine permanently saved samples + active uploaded pads across Pages A/B/C
  const combinedSamples: DisplaySample[] = [];
  const seenKeys = new Set<string>();

  const makeKey = (s: {
    assetId: string;
    name: string;
    start: number;
    end: number;
    mode: Pad['mode'];
    speed: number;
    volume: number;
  }) =>
    [
      s.assetId,
      s.name.trim().toLowerCase(),
      s.start.toFixed(2),
      s.end.toFixed(2),
      s.mode,
      s.speed.toFixed(2),
      s.volume,
    ].join('|');

  for (const saved of samples) {
    const asset = assetMap.get(saved.assetId);
    if (!asset) continue;
    const end = saved.end > 0 ? saved.end : asset.duration;
    const entry: DisplaySample = {
      ...saved,
      end,
      isSaved: true,
      badge: 'SAVED',
    };
    const key = makeKey(entry);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      combinedSamples.push(entry);
    }
  }

  for (const pageKey of ['A', 'B', 'C'] as const) {
    for (const pad of pages[pageKey]) {
      if (!pad.assetId) continue;
      const asset = assetMap.get(pad.assetId);
      if (!asset) continue;
      const start = Math.max(0, pad.start);
      const end = pad.end > 0 ? Math.min(asset.duration, pad.end) : asset.duration;
      const name =
        pad.name && pad.name !== 'Empty pad' ? pad.name : asset.name;
      const entry: DisplaySample = {
        id: `pad-${pageKey}-${pad.id}`,
        name,
        assetId: asset.id,
        start,
        end: Math.max(start + 0.01, end),
        volume: pad.volume,
        mode: pad.mode,
        speed: pad.speed,
        isSaved: false,
        badge: `${pageKey}${String(pad.id).padStart(2, '0')}`,
      };
      const key = makeKey(entry);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        combinedSamples.push(entry);
      }
    }
  }

  const filteredSamples = combinedSamples.filter(sample => {
    if (!query) return true;
    const asset = assetMap.get(sample.assetId);
    return (
      sample.name.toLowerCase().includes(query) ||
      (asset?.name.toLowerCase().includes(query) ?? false)
    );
  });

  const resolveTargetPadId = () =>
    selected ?? pads.find(p => !p.assetId)?.id ?? pads[0]?.id ?? 1;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <section className="library-drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">YOUR LOCAL COLLECTION</span>
            <h2>Sound library</h2>
          </div>
          <button className="icon-button" aria-label="Close library" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="library-search">
          <Search size={16} />
          <input
            placeholder="Find a sound or sample…"
            value={search}
            onChange={e => onSearchChange(e.target.value)}
          />
        </div>

        <div className="builtin-section">
          <div className="builtin-heading">
            <strong>UPLOADED SAMPLES</strong>
            <span>NAME &amp; EXACT CUT</span>
          </div>

          {filteredSamples.length > 0 ? (
            <div className="sample-grid">
              {filteredSamples.map(sample => {
                const cutLen = Math.max(0.01, sample.end - sample.start);
                return (
                  <div
                    className="sample-chip-wrap"
                    key={sample.id}
                    draggable
                    onDragStart={event => {
                      event.dataTransfer.setData(
                        'application/x-sfx-pad-sample',
                        JSON.stringify({
                          id: sample.id,
                          name: sample.name,
                          assetId: sample.assetId,
                          start: sample.start,
                          end: sample.end,
                          volume: sample.volume,
                          mode: sample.mode,
                          speed: sample.speed,
                        })
                      );
                      event.dataTransfer.effectAllowed = 'copy';
                    }}
                    onDragEnd={onDragEnd}
                    title="Click to assign or drag onto any pad with exact name and cut"
                  >
                    <button
                      type="button"
                      className="sample-chip"
                      onClick={() =>
                        onAssignSample(resolveTargetPadId(), {
                          id: sample.id,
                          name: sample.name,
                          assetId: sample.assetId,
                          start: sample.start,
                          end: sample.end,
                          volume: sample.volume,
                          mode: sample.mode,
                          speed: sample.speed,
                        })
                      }
                    >
                      <span className="sample-chip-top">
                        <Scissors size={12} />
                        <strong>{sample.name}</strong>
                        <em className="sample-chip-badge">{sample.badge}</em>
                      </span>
                      <span className="sample-chip-meta">
                        {formatTime(sample.start)} – {formatTime(sample.end)} ·{' '}
                        {cutLen.toFixed(2)}s
                        {sample.mode !== 'one-shot'
                          ? ` · ${sample.mode.toUpperCase()}`
                          : ''}
                        {sample.speed !== 1 ? ` · ${sample.speed}×` : ''}
                      </span>
                    </button>
                    {sample.isSaved && (
                      <button
                        type="button"
                        className="sample-chip-delete"
                        aria-label={`Remove saved sample ${sample.name}`}
                        title="Remove saved sample"
                        onClick={e => {
                          e.stopPropagation();
                          onDeleteSample(sample.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="builtin-note">
              {combinedSamples.length
                ? 'No uploaded samples match your search.'
                : 'No uploaded samples yet. Import an audio file below, name it, and trim its IN/OUT cut on any pad to reuse it here with its exact cut.'}
            </p>
          )}
        </div>

        <label className="upload-zone">
          <Upload size={20} />
          <strong>Import audio files</strong>
          <span>WAV · MP3 · OGG — stored on this device</span>
          <input
            type="file"
            accept=".wav,.mp3,.ogg,audio/*"
            multiple
            hidden
            onChange={e => e.target.files && onImportFiles(e.target.files)}
          />
        </label>

        <div className="library-list">
          {filteredAssets.map(asset => (
            <div
              className="library-item"
              key={asset.id}
              draggable
              onDragStart={event => {
                event.dataTransfer.setData('application/x-sfx-pad-asset', asset.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={onDragEnd}
              title="Drag this full audio file onto any pad to assign it"
            >
              <div className="asset-icon">
                <AudioWaveform size={17} />
              </div>
              <div className="asset-info">
                <strong>{asset.name}</strong>
                <span>
                  {formatTime(asset.duration)} · {asset.type.split('/')[1] || 'audio'}
                </span>
              </div>
              <button
                className="assign-button"
                onClick={() => onAssign(resolveTargetPadId(), asset)}
              >
                Assign <Plus size={13} />
              </button>
            </div>
          ))}
          {!filteredAssets.length && (
            <div className="library-empty">
              <FolderOpen size={24} />
              <span>
                {assets.length
                  ? 'No matching sounds.'
                  : 'Your library is empty. Import a sound to get started.'}
              </span>
            </div>
          )}
        </div>

        <div className="drawer-foot">
          <span>{assets.length} AUDIO FILES</span>
          <span>LOCAL STORAGE ONLY</span>
        </div>
      </section>
    </div>
  );
}
