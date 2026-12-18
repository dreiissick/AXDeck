export type PageKey = 'A' | 'B' | 'C';

export type ConsoleTheme = 'charcoal' | 'terracotta';

export type BgmLink = {
  id: string;
  name: string;
  kind: 'youtube' | 'url';
  url: string;
  videoId?: string;
  playlistId?: string;
  author?: string;
};

export type Asset = {
  id: string;
  name: string;
  data: ArrayBuffer;
  duration: number;
  type: string;
};

export type Pad = {
  id: number;
  name: string;
  assetId: string | null;
  volume: number;
  start: number;
  end: number;
  mode: 'one-shot' | 'loop' | 'toggle';
  speed: number;
  hotkey?: string;
};

export type SavedSample = {
  id: string;
  name: string;
  assetId: string;
  start: number;
  end: number;
  volume: number;
  mode: Pad['mode'];
  speed: number;
};

export type Project = {
  pads: Pad[];
  padsB?: Pad[];
  padsC?: Pad[];
  activePage?: PageKey;
  assets: Asset[];
  samples?: SavedSample[];
  bgmLinks?: BgmLink[];
  master: number;
  projectName: string;
  ownerName?: string;
  theme?: ConsoleTheme;
  bgmAssetId?: string | null;
  bgmVolume?: number;
};

export type SavedSetMeta = {
  id: string;
  projectName: string;
  ownerName: string;
  updatedAt: number;
  loadedPadCount: number;
  assetCount: number;
};

export type StoredUserSet = {
  id: string;
  updatedAt: number;
  project: Project;
};

export const makePads = (count: number): Pad[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: 'Empty pad',
    assetId: null,
    volume: 80,
    start: 0,
    end: 0,
    mode: 'one-shot',
    speed: 1,
  }));
