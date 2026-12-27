/* Ciel, météo, brèches du plafond et régulateur de qualité.
 * Fonctions pures du chapitre et du temps simulé : rien n'est ajouté aux sauvegardes. */
(function (root, factory) {
  const atmosphere = factory();
  if (typeof module === 'object' && module.exports) module.exports = atmosphere;
  root.AZIZ_ATMOSPHERE = atmosphere;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  const FIELDS = ['cover', 'density', 'rain', 'dust', 'fog', 'wind', 'storm'];
  const preset = (label, ...values) => Object.freeze({ label, ...Object.fromEntries(FIELDS.map((key, index) => [key, values[index]])) });
  //                               couverture densité pluie sable brume vent orage
  const WEATHER = Object.freeze({
    clear: preset('Nuit claire', .34, .55, 0, .05, .10, .25, 0),
    veiled: preset('Ciel voilé', .58, .65, 0, .08, .20, .35, 0),
    khamsin: preset('Vent de sable', .46, .50, 0, 1, .15, 1, 0),
    mist: preset('Brume du Nil', .50, .55, 0, .02, 1, .10, 0),
    shower: preset('Averse', .74, .90, .65, 0, .40, .55, 0),
    storm: preset('Orage', .88, 1, 1, .05, .45, .85, 1)
  });
  // Chaque chapitre possède un cycle : [temps qu'il fait, durée en secondes].
  const FORECAST = Object.freeze([
    [['clear', 110], ['veiled', 80], ['khamsin', 90], ['clear', 80]],
    [['khamsin', 100], ['veiled', 70], ['clear', 110]],
    [['shower', 90], ['storm', 110], ['veiled', 60], ['mist', 80]],
    [['mist', 120], ['veiled', 80], ['shower', 90]],
    [['storm', 120], ['shower', 70], ['clear', 90], ['khamsin', 70]],
    [['veiled', 90], ['clear', 120]]
  ]);
  const TRANSITION = 24;

  function rawWeather(chapterIndex, elapsed) {
    const cycle = FORECAST[clamp(Math.trunc(chapterIndex) || 0, 0, FORECAST.length - 1)];
    const total = cycle.reduce((sum, entry) => sum + entry[1], 0);
    let time = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0) % total, index = 0;
    while (time >= cycle[index][1]) time -= cycle[index++][1];
    const from = WEATHER[cycle[index][0]], to = WEATHER[cycle[(index + 1) % cycle.length][0]];
    const mix = smooth(cycle[index][1] - TRANSITION, cycle[index][1], time);
    const state = { label: mix > .5 ? to.label : from.label };
    for (const key of FIELDS) state[key] = from[key] + (to[key] - from[key]) * mix;
    return state;
  }

  function weatherAt(chapterIndex, elapsed) {
    const time = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
    const state = rawWeather(chapterIndex, time);
    // Le sol reste mouillé après la pluie : moyenne des 96 dernières secondes.
    let wet = 0;
    for (let step = 0; step < 12; step++) {
      const past = time - step * 8;
      if (past >= 0) wet += rawWeather(chapterIndex, past).rain * (1 - step / 13) * (step ? Math.min(1, past / 16) : 1);
    }
    state.wetness = clamp(wet / 4, 0, 1);
    return state;
  }

  // Un éclair au plus par tranche de 9 s ; le tonnerre suit à la vitesse du son.
  function lightningAt(chapterIndex, elapsed) {
    const slot = Math.floor(Math.max(0, elapsed) / 9), seed = slot + chapterIndex * 977;
    const start = slot * 9 + hash(seed, 1) * 3;
    const strike = rawWeather(chapterIndex, start).storm > .3 && hash(seed, 2) < .8;
    if (!strike) return { id: -1, intensity: 0, azimuth: 0, distance: 0, thunder: Infinity };
    const age = elapsed - start, distance = .4 + hash(seed, 3) * 1.4;
    const pulse = age < 0 ? 0 : Math.exp(-age * 9) + .7 * Math.exp(-Math.max(0, age - .38) * 6) * (age > .38 ? 1 : 0);
    return { id: seed, intensity: clamp(pulse, 0, 1.2) / (.7 + distance), azimuth: hash(seed, 4) * Math.PI * 2, distance, thunder: start + distance / .34 };
  }

  // Nuit du 18 novembre 1926 : lune presque pleine, puis aube au dernier chapitre.
  function celestial(chapterIndex) {
    const t = clamp(chapterIndex / 5, 0, 1);
    return { moonAzimuth: .42 + t * .5, moonElevation: (36 - t * 14) * Math.PI / 180,
      sunAzimuth: 2.5, sunElevation: (-32 + t * t * 29) * Math.PI / 180 };
  }

  /* Brèches du plafond. Champ R : ouverture (0,5 = bord), champ V : exposition à la
   * pluie et au sable autour de la brèche. Le Trône reste scellé jusqu'au rituel. */
  const ROOF_SCALE = 8;
  function createRoof(level) {
    const seed = (level.index || 0) * 41 + level.w * 7 + level.h, free = [];
    for (let y = 1; y < level.h - 1; y++) for (let x = 1; x < level.w - 1; x++) {
      if (level.grid[y][x] !== 0) continue;
      let room = 0;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) room += level.grid[y + dy][x + dx] === 0 ? 1 : 0;
      free.push({ x: x + .5, y: y + .5, score: room + hash(x * 13 + seed, y) * 4 + (level.water?.[y]?.[x] ? 2.5 : 0) });
    }
    free.sort((a, b) => b.score - a.score);
    const holes = [];
    const place = cell => holes.push({ x: cell.x, y: cell.y, rx: .85 + hash(cell.x, seed) * .55, ry: .8 + hash(cell.y, seed) * .5 });
    // La première brèche est visible dès l'entrée de la zone.
    const entry = free.filter(cell => level.start && Math.abs(cell.y - level.start.y) < .1)
      .sort((a, b) => Math.abs(a.x - level.start.x - 2.6) - Math.abs(b.x - level.start.x - 2.6))[0];
    if (entry) place(entry);
    for (const cell of free) {
      if (holes.length >= 9) break;
      if (holes.every(hole => Math.hypot(hole.x - cell.x, hole.y - cell.y) > 5)) place(cell);
    }
    const width = level.w * ROOF_SCALE, height = level.h * ROOF_SCALE, data = new Uint8Array(width * height * 2);
    const noise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
      const a = hash(ix + seed, iy), b = hash(ix + 1 + seed, iy), c = hash(ix + seed, iy + 1), d = hash(ix + 1 + seed, iy + 1);
      return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    };
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const x = (i + .5) / ROOF_SCALE, y = (j + .5) / ROOF_SCALE;
      let edge = -9;
      for (const hole of holes) edge = Math.max(edge, (1 - Math.hypot((x - hole.x) / hole.rx, (y - hole.y) / hole.ry)) * Math.min(hole.rx, hole.ry));
      if (edge > -3) edge += (noise(x * 2.3, y * 2.3) - .5) * .42 + (noise(x * 6, y * 6) - .5) * .16;
      const offset = (j * width + i) * 2;
      data[offset] = Math.round(clamp(.5 + edge * .8, 0, 1) * 255);
      data[offset + 1] = Math.round(smooth(-1.3, .2, edge) * 255);
    }
    return { width, height, data, holes };
  }

  /* Distance signée à la rive, en cases (0,5 = bord, positif dans l'eau). La margelle
   * occupe le bord intérieur des cases d'eau. */
  const POOL_SCALE = 8, POOL_RIM = .12;
  function createPool(level) {
    const width = level.w * POOL_SCALE, height = level.h * POOL_SCALE, data = new Uint8Array(width * height), cells = [];
    const wet = (x, y) => level.water?.[y]?.[x] === 1;
    for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) if (wet(x, y)) cells.push({ x: x + .5, y: y + .5 });
    if (cells.length) for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const x = (i + .5) / POOL_SCALE, y = (j + .5) / POOL_SCALE, cx = Math.floor(x), cy = Math.floor(y), inside = wet(cx, cy);
      let gap = 1.2;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if (wet(cx + dx, cy + dy) !== inside) {
        gap = Math.min(gap, Math.hypot(Math.max(cx + dx - x, 0, x - cx - dx - 1), Math.max(cy + dy - y, 0, y - cy - dy - 1)));
      }
      data[j * width + i] = Math.round(clamp(.5 + ((inside ? gap : -gap) - POOL_RIM) * .5, 0, 1) * 255);
    }
    return { width, height, data, cells };
  }

  // Paliers de détail. `scale` : résolution interne reconstruite par l'accumulation temporelle.
  const TIERS = Object.freeze([
    { name: 'mobile', scale: .5, steps: 7, giRays: 6, objectSteps: 36, sky: [384, 128], skySteps: 24, texture: 512, detail: 0, shadow: 0, spray: 96 },
    { name: 'standard', scale: .67, steps: 12, giRays: 10, objectSteps: 52, sky: [768, 256], skySteps: 36, texture: 1024, detail: 1, shadow: 256, spray: 256 },
    { name: 'haute', scale: .85, steps: 18, giRays: 16, objectSteps: 70, sky: [1024, 384], skySteps: 48, texture: 1024, detail: 2, shadow: 448, spray: 512 },
    { name: 'cinématique', scale: 1, steps: 28, giRays: 24, objectSteps: 90, sky: [1536, 512], skySteps: 64, texture: 2048, detail: 2, shadow: 896, spray: 768 }
  ].map(Object.freeze));

  /* Particules : décor seulement, jamais sauvegardées. Huit nombres par particule, envoyés tels quels au GPU :
   * position, taille, vitesse, genre + vie restante (0,99 au départ). */
  const SPRAY = Object.freeze({ water: 0, spark: 1, dust: 2 });
  function createSpray(capacity = 768) {
    const data = new Float32Array(capacity * 8), decay = new Float32Array(capacity);
    let count = 0, seed = 1926;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    return {
      data, get count() { return count; }, random,
      clear() { count = 0; },
      emit(kind, x, y, z, amount, { spread = .1, speed = 1, up = 1, size = .01, life = .7, limit = capacity } = {}) {
        for (let i = 0; i < amount && count < Math.min(limit, capacity); i++, count++) {
          const angle = random() * Math.PI * 2, reach = Math.sqrt(random()), out = speed * (.35 + .65 * random());
          data.set([x + Math.cos(angle) * reach * spread, y + Math.sin(angle) * reach * spread, z, size * (.6 + .8 * random()), Math.cos(angle) * out, Math.sin(angle) * out, up * (.5 + .7 * random()), kind + .99], count * 8);
          decay[count] = .99 / (life * (.7 + .6 * random()));
        }
      },
      step(dt) {
        for (let i = 0; i < count; i++) {
          const o = i * 8, kind = Math.floor(data[o + 7]), life = data[o + 7] - kind - decay[i] * dt, drag = Math.exp(-dt * [.4, 1.6, 3][kind]);
          data[o + 4] *= drag; data[o + 5] *= drag; data[o + 6] = data[o + 6] * drag - [4.2, 1.3, .03][kind] * dt;
          for (let axis = 0; axis < 3; axis++) data[o + axis] += data[o + 4 + axis] * dt;
          if (life <= .01 || data[o + 2] < (kind === 0 ? -.05 : 0)) {
            // La dernière particule prend la place libérée.
            count--; data.copyWithin(o, count * 8, count * 8 + 8); decay[i] = decay[count]; i--;
          } else data[o + 7] = kind + life;
        }
      }
    };
  }

  /* Régulateur : baisse la résolution interne puis le palier quand les images
   * dépassent le budget, et ne remonte qu'après une longue période stable. */
  function createGovernor({ tier = 1, automatic = true, target = 1000 / 60 } = {}) {
    const state = { tier, factor: 1, exhausted: false };
    let average = target, slow = 0, fast = 0, patience = 240;
    return {
      state,
      sample(milliseconds) {
        if (!automatic || state.exhausted || !(milliseconds > 0)) return false;
        milliseconds = Math.min(250, milliseconds);
        average += (milliseconds - average) * .1;
        slow = average > target * 1.3 ? slow + milliseconds : 0;
        fast = average < target * 1.08 ? fast + 1 : 0;
        if (slow > 700) {
          slow = 0; patience = Math.min(3600, patience * 2);
          if (state.factor > .7) state.factor = Math.max(.7, state.factor - .15);
          else if (state.tier > 0) { state.tier--; state.factor = 1; }
          else if (average > target * 2.4) state.exhausted = true;
          average = target;
          return true;
        }
        if (fast > patience && (state.factor < 1 || state.tier < tier)) {
          fast = 0;
          if (state.factor < 1) state.factor = Math.min(1, state.factor + .15);
          else { state.tier++; state.factor = .85; }
          return true;
        }
        return false;
      }
    };
  }

  return Object.freeze({ WEATHER, FORECAST, TIERS, ROOF_SCALE, weatherAt, lightningAt, celestial, createRoof, createPool, SPRAY, createSpray, createGovernor });
});
