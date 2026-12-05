/* CookBook Service Worker.
 * Bump CACHE_VERSION whenever any file in APP_SHELL (or recipes.json) changes. */
const CACHE_VERSION = 'v76';
const CACHE_PREFIX = 'cookbook-';
const OLD_CACHE_PREFIX = 'ninjacookbook-';
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-${CACHE_VERSION}`;

// Paths are relative to the SW location, so the app works from a subpath.
const APP_SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'fonts/caveat-cyrillic.woff2',
  'fonts/caveat-latin.woff2',
  'js/theme-init.js',
  'js/app.js',
  'js/data.js',
  'js/storage.js',
  'js/theme.js',
  'js/utils.js',
  'js/measures.js',
  'js/components.js',
  'js/wakelock.js',
  'js/add-recipe.js',
  'js/contribute.js',
  'js/views/home.js',
  'js/views/recipe.js',
  'js/views/recipe-edit.js',
  'data/recipes.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/category-multicooker.svg',
  'images/recipe-placeholder.svg',
  'images/plov.jpg',
  'images/plov-fast.jpg',
  'images/bograch.jpg',
  'images/bograch-multicooker.jpg',
  'images/borshch-multicooker.jpg',
  'images/kulish.jpg',
  'images/hrybna-yushka.jpg',
  'images/kutya.jpg',
  'images/borshch.jpg',
  'images/chasnykovyi-sous.jpg',
  'images/hrin-do-myasa.jpg',
  'images/kapusta-delikatesna.jpg',
  'images/marynovani-oseledtsevi-kruchenyky.jpg',
  'images/myaso-z-medom-v-pyvi.jpg',
  'images/oladky-z-yabluk.jpg',
  'images/openky-v-smetani.jpg',
  'images/pampushky-z-dzhemom.jpg',
  'images/pasta-orso.jpg',
  'images/pechinka-po-berlinsky.jpg',
  'images/pechinkovyi-tort.jpg',
  'images/pure-kvasoli.jpg',
  'images/salat-kleopatry.jpg',
  'images/shynka-z-hrinom.jpg',
  'images/shynkovi-zavyvantsi.jpg',
  'images/yalovychyj-yazyk.jpg',
  'images/buliion-z-domashnoi-kurky.jpg',
  'images/kuriachi-krylcia.jpg',
  'images/lviv-syrnyk-v-shokoladnomu-tisti.jpg',
  'images/lviv-syrnyk-z-makom.jpg',
  'images/morozyvo.jpg',
  'images/kuriachi-kruchenyky-z-hrybamy.jpg',
  'images/oladky-z-syru.jpg',
  'images/kuriachi-lapky.jpg',
  'images/rys.jpg',
  'images/hrechka.jpg',
  'images/zavyvanky.jpg',
  'images/harbuz-pechenyj.jpg',
  'images/hariachyi-shokolad.jpg',
  'images/liker-kasis.jpg',
  'images/nalyvka-truskavkova.jpg',
  'images/hrynivka.jpg',
  'images/zhuravlynivka.jpg',
  'images/bleiz.jpg',
  'images/medovuha.jpg',
  'images/nastoyanka-na-peretynkakh-horikhiv.jpg',
  'images/oseledets-z-ananasamy.jpg',
  'images/hek-z-ovochamy.jpg',
  'images/tort-z-lososya-ta-shpynatu.jpg',
  'images/sup-z-lososem.jpg',
  'images/korop-z-fenhelem.jpg',
  'images/kartoplia-pechena-po-seliansky.jpg',
  'images/kyshka.jpg',
  'images/marynad-dlia-miasa.jpg',
  'images/krylcia-v-medovomu-marynadi.jpg',
  'images/makivnyk.jpg',
  'images/skumbriia-u-folzi.jpg',
  'images/paska-babka-pukhka.jpg',
  'images/paska-zbirna.jpg',
  'images/pampushky-iz-syrnoho-tista.jpg',
  'images/teliatyna-u-vyni.jpg',
  'images/biskvit-yabluchnyj.jpg',
  'images/yabluchnyi-pyrih.jpg',
  'images/tort-yabluchnyi-shvydkyi.jpg',
  'images/ohirky-malosolni.jpg',
  'images/vyno.jpg',
  'images/horilka-domashnya.jpg',
  'images/svynyacha-korejka.jpg',
  'images/kvasolya-multyvarka.jpg'
];

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL.map((p) => new Request(scopeUrl(p), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith(OLD_CACHE_PREFIX)
          || (k.startsWith(CACHE_PREFIX) && k !== SHELL_CACHE && k !== RUNTIME_CACHE))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function putInCache(cacheName, request, response) {
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, cacheName, fallbackUrl) {
  try {
    const response = await fetch(request);
    return await putInCache(cacheName, fallbackUrl || request, response);
  } catch {
    const cached = await caches.match(fallbackUrl || request, { ignoreSearch: true });
    if (cached) return cached;
    throw new Error('offline and not cached');
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    return await putInCache(RUNTIME_CACHE, request, response);
  } catch {
    if (request.destination === 'image') {
      const placeholder = await caches.match(scopeUrl('images/recipe-placeholder.svg'));
      if (placeholder) return placeholder;
    }
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, scopeUrl('index.html')));
    return;
  }
  if (url.pathname.endsWith('/data/recipes.json')) {
    event.respondWith(networkFirst(request, SHELL_CACHE, scopeUrl('data/recipes.json')));
    return;
  }
  event.respondWith(cacheFirst(request));
});
