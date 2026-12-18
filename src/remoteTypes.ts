export type RemotePageKey = 'A' | 'B' | 'C';

export type RemoteTheme = 'charcoal' | 'terracotta';

export type RemotePadSnapshot = {
  id: number;
  name: string;
  hasAudio: boolean;
  mode: 'one-shot' | 'loop' | 'toggle';
  volume: number;
  hotkey?: string;
};

export type RemoteTrackSnapshot = {
  id: string;
  name: string;
  kind?: 'local' | 'youtube' | 'url';
  isPlaylist?: boolean;
};

export type RemoteDeckState = {
  projectName: string;
  theme?: RemoteTheme;
  activePage: RemotePageKey;
  pages: Record<RemotePageKey, RemotePadSnapshot[]>;
  activePadIds: number[];
  masterVolume: number;
  bgmVolume: number;
  bgmPlaying: boolean;
  bgmAssetId: string | null;
  bgmIsPlaylist?: boolean;
  bgmTrackTitle?: string;
  tracks: RemoteTrackSnapshot[];
  audioReady: boolean;
  updatedAt: number;
};

export type RemoteCommand =
  | { type: 'pad:trigger'; padId: number; page?: RemotePageKey }
  | { type: 'pad:stop'; padId: number }
  | { type: 'transport:stopAll' }
  | { type: 'page:set'; page: RemotePageKey }
  | { type: 'volume:master'; value: number }
  | { type: 'volume:bgm'; value: number }
  | { type: 'bgm:toggle' }
  | { type: 'bgm:stop' }
  | { type: 'bgm:next' }
  | { type: 'bgm:prev' }
  | { type: 'bgm:select'; assetId: string | null };

export type RemoteSessionInfo = {
  roomId: string;
  hostToken: string;
  phoneToken: string;
  lanOrigins: string[];
};

export type RemotePresence = {
  hostOnline: boolean;
  connectedPhones: number;
};
