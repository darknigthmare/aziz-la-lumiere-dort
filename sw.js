'use strict';

// BEGIN GENERATED RELEASE
const RELEASE = {
  "version": "1.2.0",
  "revision": "r6-cba7db737835",
  "fingerprint": "cba7db737835e77912456b1afe528004c36cadc0a03e5b0ded7ab7dec64fe491",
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
      "sha256": "f5cee42d95cb8dec5693ce7781830dcbea8084749c0d613d851dc0a5b307189c"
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
      "sha256": "99e4348b09e13c647948e4c7f245ed91f0f77058b72a234be76e65d3d6098eb1"
    },
    {
      "url": "/src/game.js",
      "sha256": "53140b316dee24c3562b02f1b23aca7e6ce31d198ca4cd1b1cac9f54b47ebb21"
    },
    {
      "url": "/src/mechanics.js",
      "sha256": "f7f1d5e9486dde8a0930859c9b7f36bc10e0ccefe541d88bc2ab9cf385dae7c1"
    },
    {
      "url": "/src/release.js",
      "sha256": "85467c2289e9bb4dc8260fde79679555b12f351df220185cbc3532c603a091de"
    },
    {
      "url": "/src/renderer.js",
      "sha256": "4266aa7b1bb58213ef580c3d90f40843ed51c9b2ac6fe3a0beadac48813dc7b9"
    },
    {
      "url": "/src/shaders.js",
      "sha256": "452a67c43ee0c28bfd01620f8e83131101c7cde77a8f81dea49055799dac2685"
    },
    {
      "url": "/src/styles.css",
      "sha256": "dbe101caa5ff17c7d6fcf14ab2082fc50c0f159a614be38eef72f0be451e5086"
    },
    {
      "url": "/src/visuals.js",
      "sha256": "5700953f010e6685099276645b0d0e01e06c7be5077fdf4e187f68879b190fd5"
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
