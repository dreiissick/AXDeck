import {
  type Asset,
  type BgmLink,
  type ConsoleTheme,
  makePads,
  type Pad,
  type Project,
  type SavedSample,
  type SavedSetMeta,
  type StoredUserSet,
} from '../types';

const DB_NAME = 'sfx-pad-local';
const STORE = 'workspace';
const INDEX_KEY = 'sets:index';
const ACTIVE_KEY = 'sets:activeId';
const LEGACY_PROJECT_KEY = 'project';
const SET_PREFIX = 'set:';
const ACTIVE_LOCAL_STORAGE_KEY = 'axdeck.activeSetId';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const request = db
      .transaction(STORE, 'readonly')
      .objectStore(STORE)
      .get(key);
    request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function idbPut(
  db: IDBDatabase,
  entries: Array<{ key: string; value: unknown }>
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const entry of entries) {
      store.put(entry.value, entry.key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(db: IDBDatabase, key: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function makeSetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePads(pads?: Pad[]): Pad[] {
  const base = makePads(15);
  if (!Array.isArray(pads)) return base;
  return base.map((fallback, idx) => {
    const p = pads[idx];
    if (!p) return fallback;
    return {
      ...fallback,
      ...p,
      id: idx + 1,
    };
  });
}

function normalizeBgmLinks(links?: BgmLink[]): BgmLink[] {
  if (!Array.isArray(links)) return [];
  return links
    .filter(
      item =>
        item &&
        typeof item.id === 'string' &&
        typeof item.url === 'string' &&
        (item.kind === 'youtube' || item.kind === 'url')
    )
    .map(item => ({
      id: item.id,
      name: item.name?.trim() || 'Online BGM',
      kind: item.kind,
      url: item.url.trim(),
      videoId: typeof item.videoId === 'string' ? item.videoId : undefined,
      playlistId:
        typeof item.playlistId === 'string' ? item.playlistId : undefined,
      author: typeof item.author === 'string' ? item.author : undefined,
    }));
}

function normalizeSamples(samples?: SavedSample[]): SavedSample[] {
  if (!Array.isArray(samples)) return [];
  return samples
    .filter(
      item =>
        item &&
        typeof item.id === 'string' &&
        typeof item.assetId === 'string' &&
        item.assetId.length > 0
    )
    .map(item => ({
      id: item.id,
      name: item.name?.trim() || 'Sample',
      assetId: item.assetId,
      start: typeof item.start === 'number' && Number.isFinite(item.start) ? Math.max(0, item.start) : 0,
      end: typeof item.end === 'number' && Number.isFinite(item.end) ? Math.max(0, item.end) : 0,
      volume:
        typeof item.volume === 'number' && Number.isFinite(item.volume)
          ? Math.max(0, Math.min(100, item.volume))
          : 80,
      mode:
        item.mode === 'loop' || item.mode === 'toggle' ? item.mode : 'one-shot',
      speed:
        typeof item.speed === 'number' && Number.isFinite(item.speed)
          ? Math.max(0.5, Math.min(2, item.speed))
          : 1,
    }));
}

function normalizeProject(project: Project): Project {
  return {
    pads: normalizePads(project.pads),
    padsB: normalizePads(project.padsB),
    padsC: normalizePads(project.padsC),
    activePage:
      project.activePage === 'B' || project.activePage === 'C'
        ? project.activePage
        : 'A',
    assets: Array.isArray(project.assets) ? project.assets : [],
    samples: normalizeSamples(project.samples),
    bgmLinks: normalizeBgmLinks(project.bgmLinks),
    master:
      typeof project.master === 'number'
        ? Math.max(0, Math.min(100, project.master))
        : 82,
    projectName: project.projectName?.trim() || 'Untitled session',
    ownerName: project.ownerName?.trim() || 'Main user',
    theme: project.theme === 'terracotta' ? 'terracotta' : 'charcoal',
    bgmAssetId: project.bgmAssetId ?? null,
    bgmVolume:
      typeof project.bgmVolume === 'number'
        ? Math.max(0, Math.min(100, project.bgmVolume))
        : 45,
  };
}

function buildMeta(id: string, project: Project, updatedAt: number): SavedSetMeta {
  const allPads = [
    ...normalizePads(project.pads),
    ...normalizePads(project.padsB),
    ...normalizePads(project.padsC),
  ];
  const loadedPadCount = allPads.filter(p => Boolean(p.assetId)).length;
  return {
    id,
    projectName: project.projectName?.trim() || 'Untitled session',
    ownerName: project.ownerName?.trim() || 'Main user',
    updatedAt,
    loadedPadCount,
    assetCount: Array.isArray(project.assets) ? project.assets.length : 0,
  };
}

function setLocalActiveId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_LOCAL_STORAGE_KEY, id);
  } catch {
    /* ignore storage errors */
  }
}

function getLocalActiveId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_LOCAL_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function createEmptyProject(
  projectName = 'Untitled session',
  ownerName = 'Main user',
  theme: ConsoleTheme = 'charcoal'
): Project {
  return {
    pads: makePads(15),
    padsB: makePads(15),
    padsC: makePads(15),
    activePage: 'A',
    assets: [],
    samples: [],
    bgmLinks: [],
    master: 82,
    projectName: projectName.trim() || 'Untitled session',
    ownerName: ownerName.trim() || 'Main user',
    theme,
    bgmAssetId: null,
    bgmVolume: 45,
  };
}

export function cloneProject(
  project: Project,
  overrides?: { projectName?: string; ownerName?: string }
): Project {
  const norm = normalizeProject(project);
  return {
    ...norm,
    projectName: overrides?.projectName?.trim() || norm.projectName,
    ownerName: overrides?.ownerName?.trim() || norm.ownerName,
    pads: norm.pads.map(p => ({ ...p })),
    padsB: norm.padsB?.map(p => ({ ...p })) ?? makePads(15),
    padsC: norm.padsC?.map(p => ({ ...p })) ?? makePads(15),
    samples: (norm.samples ?? []).map(sample => ({ ...sample })),
    bgmLinks: (norm.bgmLinks ?? []).map(link => ({ ...link })),
    assets: norm.assets.map(a => ({
      ...a,
      data: a.data.slice(0),
    })),
  };
}

export async function initUserSets(
  fallbackTheme: ConsoleTheme = 'charcoal'
): Promise<{
  sets: SavedSetMeta[];
  activeSet: StoredUserSet;
}> {
  try {
    const db = await openDB();
    let index = await idbGet<SavedSetMeta[]>(db, INDEX_KEY);
    let activeId =
      (await idbGet<string>(db, ACTIVE_KEY)) || getLocalActiveId();

    if (!index || !Array.isArray(index) || index.length === 0) {
      const legacy = await idbGet<Project>(db, LEGACY_PROJECT_KEY);
      const id = makeSetId();
      const now = Date.now();
      const initialProject = legacy
        ? normalizeProject({
            ...legacy,
            theme: legacy.theme ?? fallbackTheme,
          })
        : createEmptyProject('Untitled session', 'Main user', fallbackTheme);
      const meta = buildMeta(id, initialProject, now);
      const record: StoredUserSet = {
        id,
        updatedAt: now,
        project: initialProject,
      };
      index = [meta];
      activeId = id;
      await idbPut(db, [
        { key: INDEX_KEY, value: index },
        { key: ACTIVE_KEY, value: activeId },
        { key: SET_PREFIX + id, value: record },
      ]);
      setLocalActiveId(id);
      return { sets: index, activeSet: record };
    }

    const chosenId =
      activeId && index.some(item => item.id === activeId)
        ? activeId
        : index[0].id;

    let activeRecord = await idbGet<StoredUserSet>(db, SET_PREFIX + chosenId);
    if (!activeRecord) {
      const fallbackProject = createEmptyProject(
        index[0].projectName,
        index[0].ownerName,
        fallbackTheme
      );
      activeRecord = {
        id: chosenId,
        updatedAt: Date.now(),
        project: fallbackProject,
      };
      await idbPut(db, [{ key: SET_PREFIX + chosenId, value: activeRecord }]);
    }

    const normalized: StoredUserSet = {
      id: activeRecord.id,
      updatedAt: activeRecord.updatedAt,
      project: normalizeProject(activeRecord.project),
    };
    await idbPut(db, [{ key: ACTIVE_KEY, value: chosenId }]);
    setLocalActiveId(chosenId);

    const sortedSets = [...index].sort((a, b) => b.updatedAt - a.updatedAt);
    return { sets: sortedSets, activeSet: normalized };
  } catch {
    const id = makeSetId();
    const fallback = createEmptyProject('Untitled session', 'Main user', fallbackTheme);
    return {
      sets: [buildMeta(id, fallback, Date.now())],
      activeSet: { id, updatedAt: Date.now(), project: fallback },
    };
  }
}

export async function saveUserSet(
  setId: string,
  project: Project
): Promise<SavedSetMeta[]> {
  const db = await openDB();
  const now = Date.now();
  const normalized = normalizeProject(project);
  const record: StoredUserSet = {
    id: setId,
    updatedAt: now,
    project: normalized,
  };
  const existingIndex = (await idbGet<SavedSetMeta[]>(db, INDEX_KEY)) ?? [];
  const meta = buildMeta(setId, normalized, now);
  const nextIndex = [
    meta,
    ...existingIndex.filter(item => item.id !== setId),
  ].sort((a, b) => b.updatedAt - a.updatedAt);

  await idbPut(db, [
    { key: SET_PREFIX + setId, value: record },
    { key: INDEX_KEY, value: nextIndex },
    { key: ACTIVE_KEY, value: setId },
  ]);
  setLocalActiveId(setId);
  return nextIndex;
}

export async function createNewUserSet(
  project: Project
): Promise<{ sets: SavedSetMeta[]; createdSet: StoredUserSet }> {
  const id = makeSetId();
  const sets = await saveUserSet(id, project);
  return {
    sets,
    createdSet: {
      id,
      updatedAt: Date.now(),
      project: normalizeProject(project),
    },
  };
}

export async function loadUserSet(setId: string): Promise<StoredUserSet | null> {
  try {
    const db = await openDB();
    const record = await idbGet<StoredUserSet>(db, SET_PREFIX + setId);
    if (!record) return null;
    await idbPut(db, [{ key: ACTIVE_KEY, value: setId }]);
    setLocalActiveId(setId);
    return {
      id: record.id,
      updatedAt: record.updatedAt,
      project: normalizeProject(record.project),
    };
  } catch {
    return null;
  }
}

export async function deleteUserSet(
  setId: string
): Promise<{ sets: SavedSetMeta[]; nextActiveId: string | null }> {
  const db = await openDB();
  const existingIndex = (await idbGet<SavedSetMeta[]>(db, INDEX_KEY)) ?? [];
  if (existingIndex.length <= 1) {
    return { sets: existingIndex, nextActiveId: existingIndex[0]?.id ?? null };
  }
  const nextIndex = existingIndex
    .filter(item => item.id !== setId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  await idbDelete(db, SET_PREFIX + setId);
  const currentActive = await idbGet<string>(db, ACTIVE_KEY);
  const nextActiveId =
    currentActive === setId ? (nextIndex[0]?.id ?? null) : currentActive;

  await idbPut(db, [
    { key: INDEX_KEY, value: nextIndex },
    ...(nextActiveId ? [{ key: ACTIVE_KEY, value: nextActiveId }] : []),
  ]);
  if (nextActiveId) setLocalActiveId(nextActiveId);
  return { sets: nextIndex, nextActiveId };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

type PortableAsset = {
  id: string;
  name: string;
  duration: number;
  type: string;
  dataBase64: string;
};

type PortableBundle = {
  format: 'axdeck-set';
  version: 1;
  exportedAt: string;
  project: {
    projectName: string;
    ownerName: string;
    theme: ConsoleTheme;
    activePage: 'A' | 'B' | 'C';
    master: number;
    bgmAssetId: string | null;
    bgmVolume: number;
    pads: Pad[];
    padsB: Pad[];
    padsC: Pad[];
    samples?: SavedSample[];
    bgmLinks?: BgmLink[];
    assets: PortableAsset[];
  };
};

export function exportSetBundle(project: Project): string {
  const norm = normalizeProject(project);
  const bundle: PortableBundle = {
    format: 'axdeck-set',
    version: 1,
    exportedAt: new Date().toISOString(),
    project: {
      projectName: norm.projectName,
      ownerName: norm.ownerName ?? 'Main user',
      theme: norm.theme ?? 'charcoal',
      activePage: norm.activePage ?? 'A',
      master: norm.master,
      bgmAssetId: norm.bgmAssetId ?? null,
      bgmVolume: norm.bgmVolume ?? 45,
      pads: norm.pads,
      padsB: norm.padsB ?? makePads(15),
      padsC: norm.padsC ?? makePads(15),
      samples: norm.samples ?? [],
      bgmLinks: norm.bgmLinks ?? [],
      assets: norm.assets.map(asset => ({
        id: asset.id,
        name: asset.name,
        duration: asset.duration,
        type: asset.type,
        dataBase64: arrayBufferToBase64(asset.data),
      })),
    },
  };
  return JSON.stringify(bundle);
}

export function importSetBundle(rawJson: string): Project {
  const parsed = JSON.parse(rawJson) as Partial<PortableBundle>;
  if (
    !parsed ||
    parsed.format !== 'axdeck-set' ||
    parsed.version !== 1 ||
    !parsed.project
  ) {
    throw new Error('Invalid AXDECK set file.');
  }

  const p = parsed.project;
  const assets: Asset[] = Array.isArray(p.assets)
    ? p.assets.map(item => ({
        id: String(item.id),
        name: String(item.name || 'Sound'),
        duration: Number(item.duration) || 0,
        type: String(item.type || 'audio/wav'),
        data: base64ToArrayBuffer(String(item.dataBase64 || '')),
      }))
    : [];

  return normalizeProject({
    projectName: p.projectName || 'Imported set',
    ownerName: p.ownerName || 'Imported user',
    theme: p.theme === 'terracotta' ? 'terracotta' : 'charcoal',
    activePage: p.activePage,
    master: p.master,
    bgmAssetId: p.bgmAssetId ?? null,
    bgmVolume: p.bgmVolume,
    pads: p.pads,
    padsB: p.padsB,
    padsC: p.padsC,
    samples: Array.isArray(p.samples) ? p.samples : [],
    bgmLinks: Array.isArray(p.bgmLinks) ? p.bgmLinks : [],
    assets,
  });
}
