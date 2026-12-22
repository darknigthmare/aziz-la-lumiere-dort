'use strict';

// BEGIN GENERATED RELEASE
const RELEASE = {
  "version": "1.2.0",
  "revision": "r6-315dbe3a09f1",
  "fingerprint": "315dbe3a09f1bb8c11638f581a90e83e7b3318490f96f951707a1a4e4e3ddfa4",
  "files": [
    {
      "url": "/assets/aziz-giza-1926-keyart.webp",
      "sha256": "b04f831d4c7a13ddad2324996cf1c8b8228ade9d47ff452fa38576e897446cfc"
    },
    {
      "url": "/assets/aziz-giza-1926-social.jpg",
      "sha256": "9f76ce777557a30e8aa620021efcda9dccc297286fa28e247c5f1b449dfdbec5"
    },
    {
      "url": "/assets/icon-180.png",
      "sha256": "58f738da9930ea68ca2aa8c1716c7080004f8f3c4ce6c62cb8cc1edb21a28a84"
    },
    {
      "url": "/assets/icon-192.png",
      "sha256": "5247e2141c7ebd1c822a7625104d484ef47dad169c33126c9ea244bde8f55085"
    },
    {
      "url": "/assets/icon-512.png",
      "sha256": "57af54d90f284f1a38f4526f70873a90b820b3e0a1635236c531f52d1d72d036"
    },
    {
      "url": "/assets/icon.svg",
      "sha256": "1eb6476825274db8b216a51352c5506e84d49fa9018407134f6c4b619f4842ab"
    },
    {
      "url": "/index.html",
      "sha256": "892f0ee6f4e86901435c08625a4d39e1907d8e506a4e5e0c4d9d2f6269abdb33"
    },
    {
      "url": "/manifest.webmanifest",
      "sha256": "53bcf9c6e821a8c6016aa6aa9142b15561b2f07abbc8d123b5f4ee21b42d170b"
    },
    {
      "url": "/src/atmosphere.js",
      "sha256": "acd4f68db1e26744ad1c2e5ca9cf6781ac422dc95409d100dccb8799746295dd"
    },
    {
      "url": "/src/data.js",
      "sha256": "2395343993a1c0fc4a26f6b04a19ea73a9b7fde2ce58db5ac99a502467960280"
    },
    {
      "url": "/src/game.js",
      "sha256": "be666d5a27aaaa18d9691ee2c632a55ce5f60f6611a75bac3528f9f79ddf2a28"
    },
    {
      "url": "/src/mechanics.js",
      "sha256": "da5bc7021ea49183951ed00844f917793d0214a4f71c237e1325eeabe2dc6acd"
    },
    {
      "url": "/src/release.js",
      "sha256": "622fc2dd069a1ff2fe23c76386d9d7788e9dad4429432b3ce4544317f38b7906"
    },
    {
      "url": "/src/renderer.js",
      "sha256": "b7aad78a3f16c67b0b713a747a4430c360202f784ce2cf1e4cd86b41e39ff138"
    },
    {
      "url": "/src/shaders.js",
      "sha256": "f09317e2dbfca537f57752e176803ad42e84ae472d7354269f2e3779a70086f9"
    },
    {
      "url": "/src/styles.css",
      "sha256": "4c52ff4555045392872a7d22e8cf6a1efa150920246d72d3aa59f2be5d8a0a66"
    },
    {
      "url": "/src/visuals.js",
      "sha256": "792a1023f2a03b42d7de1433e7a08a7f696a625ae03bf80d2ade1a859482530d"
    }
  ]
};
// END GENERATED RELEASE

const CACHE = `aziz-shell-v${RELEASE.version}-${RELEASE.revision}`;
const RELEASE_FILES = new Map(RELEASE.files.map(file => [file.url, file]));
const KNOWN_PATHS = new Set(RELEASE_FILES.keys());
const repairs = new Map();

async function verifiedResponse(file) {
  const request = new Request(new URL(file.url, location.origin), { cache: 'reload', credentials: 'same-origin' });
  const response = await fetch(request);
  if (!response.ok) throw new Error(`Ressource indisponible : ${file.url}`);
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== file.sha256) throw new Error(`Generation incoherente : ${file.url}`);
  return response;
}

async function installRelease() {
  try {
    // Verify the complete response set before making this generation available.
    // An origin updated during download must not produce a mixed application.
    const responses = [];
    for (const file of RELEASE.files) {
      responses.push([file.url, await verifiedResponse(file)]);
    }
    const cache = await caches.open(CACHE);
    for (const [path, response] of responses) await cache.put(path, response);
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
}

self.addEventListener('install', event => {
  event.waitUntil(installRelease());
  // Default lifecycle: the complete new worker waits for older game tabs to close.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const file of RELEASE.files) {
      if (!await cache.match(file.url)) throw new Error('Generation incomplete : activation annulee.');
    }
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('aziz-shell-') && key !== CACHE).map(key => caches.delete(key)));
  })());
});

async function repairMissing(path, cache) {
  if (!repairs.has(path)) {
    const repair = (async () => {
      try {
        // Only the bytes recorded by this active worker may repair its cache.
        // Failure leaves every other entry and every older generation untouched.
        const response = await verifiedResponse(RELEASE_FILES.get(path));
        await cache.put(path, response.clone());
        return response;
      } catch { return null; }
    })().finally(() => repairs.delete(path));
    repairs.set(path, repair);
  }
  const response = await repairs.get(path);
  return response?.clone() || null;
}

async function releaseResponse(path) {
  try {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(path);
    if (cached) return cached;
    const repaired = await repairMissing(path, cache);
    if (repaired) return repaired;
  } catch { /* Keep an explicit failure if cache access itself is refused. */ }
  return new Response('Version hors ligne incomplète. Reconnectez-vous puis rechargez pour retenter la récupération de cette version. Si une nouvelle version est disponible, fermez tous les onglets AZIZ pour laisser sa mise à jour s’installer.', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!KNOWN_PATHS.has(path)) return;
  event.respondWith(releaseResponse(path));
});
