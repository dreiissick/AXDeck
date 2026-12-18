// When the frontend is hosted separately (e.g. Vercel), set VITE_REMOTE_URL to the
// Node server that runs server.ts (e.g. https://axdeck-remote.onrender.com).
// Leave it unset when the same server serves both the app and the remote.
const configured = (import.meta.env.VITE_REMOTE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';

export const remoteHttp = (path: string): string => `${configured}${path}`;

export const remoteWs = (path: string): string => {
  if (configured) return configured.replace(/^http/i, 'ws') + path;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
};
