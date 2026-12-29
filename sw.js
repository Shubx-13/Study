/* ==========================================================================
   IIM Indore 2027 — Permanent Offline Media Cache Service Worker (v24)
   - App Shell (.html/.css/.js): Network-First with cache fallback (always fresh!)
   - Versioned Media (.m4s/init.mp4/.m3u8/.mp3/.webp/.jpg/.png/.mp4/.ico):
       Cache-First inside study-media-v24 -> 0 ms playback, ZERO repeat downloads!
   - Full Safari/iOS HTTP Range (206 Partial Content) support for MP4 & MP3!
   - Never caches 206 responses; safely handles QuotaExceededError.
   ========================================================================== */

const SHELL_CACHE = "study-shell-v31";
const MEDIA_CACHE = "study-media-v24"; // Immutable media cache preserved across shell updates!
const VALID_CACHES = new Set([SHELL_CACHE, MEDIA_CACHE]);

const MEDIA_EXT_RE = /\.(m4s|m3u8|mp4|mp3|webp|jpe?g|png|ico|avif|woff2?)$/i;
const SHELL_EXT_RE = /\.(html|css|js)$/i;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => (k.startsWith("study-shell-") || k.startsWith("study-media-")) && !VALID_CACHES.has(k))
          .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function guessContentType(pathname, fallback) {
  if (fallback) return fallback;
  const p = pathname.toLowerCase();
  if (p.endsWith(".mp4") || p.endsWith(".m4s")) return "video/mp4";
  if (p.endsWith(".mp3")) return "audio/mpeg";
  if (p.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
  if (p.endsWith(".webp")) return "image/webp";
  if (p.endsWith(".png")) return "image/png";
  if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}

async function buildRangeResponse(request, fullResponse, pathname) {
  const rangeHdr = request.headers.get("range") || "";
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHdr.trim());
  if (!match) return fullResponse;

  const buf = await fullResponse.arrayBuffer();
  const total = buf.byteLength;
  let start = 0;
  let end = total - 1;

  if (match[1] === "" && match[2] !== "") {
    const suffix = parseInt(match[2], 10);
    if (!Number.isFinite(suffix) || suffix <= 0) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    }
    start = Math.max(0, total - suffix);
  } else {
    if (match[1] !== "") start = parseInt(match[1], 10);
    if (match[2] !== "") end = parseInt(match[2], 10);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  end = Math.min(end, total - 1);
  const chunk = buf.slice(start, end + 1);
  const contentType = guessContentType(pathname, fullResponse.headers.get("Content-Type"));

  return new Response(chunk, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": contentType,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(chunk.byteLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable"
    }
  });
}

async function handleMediaRequest(request, url) {
  const cache = await caches.open(MEDIA_CACHE);
  const cleanUrl = url.origin + url.pathname;
  const hasRange = request.headers.has("range");

  // Look up clean path first, then exact request with ignoreSearch
  let cached = await cache.match(cleanUrl);
  if (!cached) cached = await cache.match(request, { ignoreSearch: true });

  if (cached) {
    if (hasRange) {
      try { return await buildRangeResponse(request, cached.clone(), url.pathname); }
      catch { return fetch(request); }
    }
    return cached;
  }

  // If browser sends a Range request for an uncached file, pass straight through
  // so Safari/Chrome gets native 206 without buffering the entire file in RAM.
  if (hasRange) return fetch(request);

  try {
    const netRes = await fetch(request);
    if (netRes && netRes.ok && netRes.status === 200 && netRes.type === "basic") {
      try { await cache.put(cleanUrl, netRes.clone()); } catch {}
    }
    return netRes;
  } catch (err) {
    throw err;
  }
}

async function handleShellRequest(request, url) {
  const cache = await caches.open(SHELL_CACHE);
  const isNav = request.mode === "navigate";
  const cacheKey = isNav ? (url.origin + url.pathname) : request;

  // Serve pre-cached engine JS (e.g., hls.min.js) straight from MEDIA_CACHE at 0 ms!
  if (/\/assets\/hls\.min\.js$/i.test(url.pathname)) {
    try {
      const mCache = await caches.open(MEDIA_CACHE);
      const mHit = await mCache.match(url.origin + url.pathname);
      if (mHit) return mHit;
    } catch {}
  }

  // Network-first with fast fallback to cached shell for offline reliability
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const netRes = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (netRes && netRes.ok && netRes.status === 200 && netRes.type === "basic") {
      try { await cache.put(cacheKey, netRes.clone()); } catch {}
    }
    return netRes;
  } catch {
    clearTimeout(timer);
    const hit = (await cache.match(cacheKey)) || (await cache.match(request, { ignoreSearch: true }));
    if (hit) return hit;
    throw new Error("Offline and uncached");
  }
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;

  // Never intercept media-manifest.json with stale cache
  if (url.pathname.endsWith("/media-manifest.json")) {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  if (MEDIA_EXT_RE.test(url.pathname)) {
    event.respondWith(handleMediaRequest(req, url));
    return;
  }

  if (req.mode === "navigate" || url.pathname.endsWith("/") || SHELL_EXT_RE.test(url.pathname)) {
    event.respondWith(handleShellRequest(req, url));
  }
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
