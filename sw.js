const CACHE = 'splitak-v3'; // bump on every deploy
const ASSETS = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg'];

self.addEventListener('install', e => e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async url => {
        let res = await fetch(url, { cache: 'reload' });
        if (!res.ok) throw new Error(url);
        // Cloudflare redirects index.html to /, and redirected responses can't serve navigations
        if (res.redirected) res = new Response(await res.blob(), { headers: res.headers });
        await cache.put(url, res);
    }));
    await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('splitak-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
