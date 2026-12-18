// Vercel serverless port of GET /api/bgm/resolve from server.ts
const YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export default async function handler(
  req: { query: Record<string, string | string[] | undefined> },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
    json: (body: unknown) => void;
  }
) {
  const raw = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
  const rawUrl = typeof raw === 'string' ? raw.trim() : '';
  if (!rawUrl || rawUrl.length > 512) {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }
  if (
    !YT_HOSTS.has(parsed.hostname.toLowerCase()) ||
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
  ) {
    res.status(400).json({ error: 'Only YouTube URLs can be resolved' });
    return;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const upstream = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!upstream.ok) {
      res.json({ title: null, author: null });
      return;
    }
    const data = (await upstream.json()) as { title?: string; author_name?: string };
    res.json({
      title: typeof data.title === 'string' ? data.title.trim().slice(0, 120) : null,
      author: typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 80) : null,
    });
  } catch {
    res.json({ title: null, author: null });
  }
}
