# AXDECK — Sound Effects Console

Browser-based sound effects deck with multi-page pads, waveform trimming, BGM transport and lock mode.

## Run locally
```
npm install
npm run dev
```

## Deploy to Vercel
Import the repo in Vercel (framework preset: Vite). No environment variables are needed.
`vercel.json` and `api/bgm/resolve.ts` (YouTube title lookup) are already set up.

## Phone remote (Vercel frontend + separate Node server)
Vercel can't hold WebSocket connections, so the remote runs as a tiny Node server (`server.ts`) on another host.

1. Deploy this repo to Render (or Railway/Fly) as a Node web service: build `npm install`, start `npm run start:remote`
   (`render.yaml` does this for you). Set `ALLOWED_ORIGINS=https://your-app.vercel.app`.
2. In Vercel > Project > Settings > Environment Variables add `VITE_REMOTE_URL=https://your-remote-service.onrender.com`, then redeploy.
3. Open Remote in the app and scan the QR code with your phone.

Free Render services sleep when idle; the first connection can take ~30s to wake up.
