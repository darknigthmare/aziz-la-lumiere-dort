'use strict';

// BEGIN GENERATED RELEASE
const RELEASE = {
  "version": "1.2.0",
  "revision": "r6-b4508c97e2df",
  "fingerprint": "b4508c97e2df0d3f0dc167ea50857bdc5a5c52a6031038884f08d1dfc9ab5a24",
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
      "sha256": "2982f566b8b741356f96f359db4872f62ab3e244ea6ff511ca2d3ee177ecccc0"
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
      "sha256": "ab08badea2720176d75cb0048cfcde168410f86bcf0a1c9ba2b57b14003f7f45"
    },
    {
      "url": "/src/game.js",
      "sha256": "82685cd6fd4cc9d10cff3649c128fe5c0cfdca1030a2704e86f6e58b58237690"
    },
    {
      "url": "/src/mechanics.js",
      "sha256": "7e7301f5d99ce9be51a94660b97063c0681cc347d5feb34d7a5bc2955c88b024"
    },
    {
      "url": "/src/release.js",
      "sha256": "5dcf953e725e890249e120ad21da1048a14a662db20a1e0cbe7e7c3fd3b34c3b"
    },
    {
      "url": "/src/renderer.js",
      "sha256": "9da5cc90c14ef377e4020a1a1126babd5512396b8461a4c5cef26bc7039a22e8"
    },
    {
      "url": "/src/shaders.js",
      "sha256": "318eb293daa3bab1cd2850f4db49a03a2176d368c30a0c83e152c116cc3b2125"
    },
    {
      "url": "/src/styles.css",
      "sha256": "60a447e20fa8fb5677334da0698efa22fe2ed5e333d9348128001bf6105f99d3"
    },
    {
      "url": "/src/visuals.js",
      "sha256": "8e00c96478251ebd09885900c27142d9d9729922e8bb12c2a71ade559396d267"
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
