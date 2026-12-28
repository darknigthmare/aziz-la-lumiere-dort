import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createGame, environment } from './helpers/runtime.mjs';

const context = vm.createContext({ module: undefined });
for (const file of ['data', 'atmosphere', 'shaders']) vm.runInContext(await readFile(new URL(`../src/${file}.js`, import.meta.url), 'utf8'), context);
const { AZIZ_DATA: Data, AZIZ_ATMOSPHERE: Atmosphere, AZIZ_SHADERS: Shaders } = context;
const FIELDS = ['cover', 'density', 'rain', 'dust', 'fog', 'wind', 'storm', 'wetness'];

test('Météo : déterministe, bornée et sans saut pendant toute une zone', () => {
  for (let chapter = 0; chapter < 6; chapter++) {
    let previous = Atmosphere.weatherAt(chapter, 0);
    for (let time = .5; time < 900; time += .5) {
      const state = Atmosphere.weatherAt(chapter, time);
      for (const key of FIELDS) {
        assert.ok(state[key] >= 0 && state[key] <= 1, `${key} hors bornes`);
        assert.ok(Math.abs(state[key] - previous[key]) < .06, `${key} saute au chapitre ${chapter}, ${time} s`);
      }
      previous = state;
    }
  }
  assert.deepEqual(Atmosphere.weatherAt(2, 137.25), Atmosphere.weatherAt(2, 137.25), 'Une reprise retrouve le même temps.');
  assert.ok(Number.isFinite(Atmosphere.weatherAt(NaN, NaN).cover));
});

test('Météo : le sol reste mouillé après la pluie et sèche ensuite', () => {
  assert.equal(Atmosphere.weatherAt(2, 0).rain > .5, true);
  const storm = Atmosphere.weatherAt(2, 170), after = Atmosphere.weatherAt(2, 215), dry = Atmosphere.weatherAt(2, 330);
  assert.ok(storm.wetness > .8);
  assert.ok(after.rain < .05 && after.wetness > .4);
  assert.ok(dry.wetness < after.wetness);
});

test('Éclairs : seulement par orage, au plus un par 9 s, tonnerre retardé par la distance', () => {
  for (let time = 0; time < 300; time += .25) assert.equal(Atmosphere.lightningAt(0, time).intensity, 0);
  const strikes = new Map();
  for (let time = 100; time < 190; time += .02) {
    const strike = Atmosphere.lightningAt(2, time);
    if (strike.intensity > 0 && !strikes.has(strike.id)) strikes.set(strike.id, { time, ...strike });
  }
  assert.ok(strikes.size >= 4 && strikes.size <= 11);
  for (const strike of strikes.values()) assert.ok(Math.abs(strike.thunder - strike.time - strike.distance / .34) < .05);
});

test('Brèches : visibles dès l’entrée, au-dessus de cases libres et reproductibles', () => {
  for (const level of Data.CHAPTERS) {
    const roof = Atmosphere.createRoof(level), scale = Atmosphere.ROOF_SCALE;
    assert.ok(roof.holes.length >= 5);
    assert.ok(Math.hypot(roof.holes[0].x - level.start.x, roof.holes[0].y - level.start.y) < 4.5, level.id);
    for (const hole of roof.holes) {
      assert.equal(level.grid[Math.floor(hole.y)][Math.floor(hole.x)], 0);
      const offset = (Math.floor(hole.y * scale) * roof.width + Math.floor(hole.x * scale)) * 2;
      assert.ok(roof.data[offset] > 140 && roof.data[offset + 1] > 250, 'Le centre est ouvert et exposé.');
    }
    assert.deepEqual(roof.data, Atmosphere.createRoof(level).data);
    const open = roof.data.filter((value, index) => index % 2 === 0 && value > 127).length / (roof.data.length / 2);
    assert.ok(open > .01 && open < .2, `Le temple reste majoritairement couvert : ${open}`);
  }
});

test('Régulateur : dégrade sous charge, se replie en dernier recours et respecte un niveau fixe', () => {
  const slow = Atmosphere.createGovernor({ tier: 2 });
  let time = 0;
  while (!slow.state.exhausted && time < 60000) { slow.sample(3000); time += 250; }
  assert.equal(slow.state.tier, 0);
  assert.ok(slow.state.exhausted && time < 15000, `Repli en ${time} ms`);
  const fixed = Atmosphere.createGovernor({ tier: 3, automatic: false });
  for (let frame = 0; frame < 2000; frame++) fixed.sample(120);
  assert.deepEqual({ ...fixed.state }, { tier: 3, factor: 1, exhausted: false });
  const recover = Atmosphere.createGovernor({ tier: 2 });
  while (recover.state.factor === 1) recover.sample(40);
  for (let frame = 0; frame < 4000; frame++) recover.sample(16.7);
  assert.equal(recover.state.factor, 1);
  assert.equal(recover.state.tier, 2);
  const spike = Atmosphere.createGovernor({ tier: 2 });
  for (let frame = 0; frame < 600; frame++) spike.sample(frame % 120 ? 16.7 : 90);
  assert.equal(spike.state.factor, 1, 'Un pic isolé ne change rien.');
});

test('Particules : bornées, retombent, s’éteignent et restent des nombres finis', () => {
  const { SPRAY } = Atmosphere, spray = Atmosphere.createSpray(50);
  spray.emit(SPRAY.water, 2, 3, 0, 500, { limit: 20 });
  assert.equal(spray.count, 20, 'La limite du palier tient.');
  spray.emit(SPRAY.spark, 2, 3, .5, 500);
  assert.equal(spray.count, 50, 'La capacité tient.');
  let highest = 0;
  for (let frame = 0; frame < 30; frame++) {
    spray.step(1 / 60);
    for (let i = 0; i < spray.count; i++) {
      const row = spray.data.subarray(i * 8, i * 8 + 8), kind = Math.floor(row[7]);
      assert.ok(row.every(Number.isFinite) && row[7] > kind && [SPRAY.water, SPRAY.spark].includes(kind));
      highest = Math.max(highest, row[2]);
    }
  }
  assert.ok(highest > .5 && highest < 1.55, 'Les étincelles montent sans traverser le toit.');
  for (let frame = 0; frame < 120; frame++) spray.step(1 / 60);
  assert.equal(spray.count, 0);
});

test('Paliers : ombres et particules augmentent avec la qualité, absentes ou réduites sur mobile', () => {
  const { TIERS } = Atmosphere;
  assert.equal(TIERS[0].shadow, 0);
  for (let i = 1; i < TIERS.length; i++) assert.ok(TIERS[i].shadow > TIERS[i - 1].shadow && TIERS[i].spray > TIERS[i - 1].spray);
  assert.ok(TIERS.at(-1).spray <= Atmosphere.createSpray().data.length / 8);
});

test('Rendu 3D : chaque famille du contrat possède son volume', () => {
  const types = new Set(['exit', ...Data.CHAPTERS.flatMap(level => [...level.objects, ...level.enemies, ...level.decor, ...level.gates].map(entity => entity.type))]);
  for (const type of types) {
    const family = Shaders.family(type);
    assert.ok(type === family || ['door', 'exit'].includes(type), `${type} utilise un repli`);
    const source = Shaders.objectShader(family);
    assert.equal(source.split('{').length, source.split('}').length, type);
    assert.ok(source.startsWith('#version 300 es'));
  }
});

test('Bassins : le champ de rive dépasse la moitié dans l’eau, jamais au sec', () => {
  for (const level of Data.CHAPTERS) {
    const pool = Atmosphere.createPool(level), scale = pool.width / level.w;
    level.water.forEach((row, y) => row.forEach((wet, x) => {
      const value = pool.data[Math.floor((y + .5) * scale) * pool.width + Math.floor((x + .5) * scale)];
      assert.equal(value > 127, wet === 1, `${level.id} ${x},${y}`);
    }));
  }
});

test('Bassins : les plantes restent dans l’eau et ne bloquent rien', () => {
  for (const level of Data.CHAPTERS) {
    const flora = level.decor.filter(item => ['lotus', 'papyrus'].includes(item.type));
    assert.ok(flora.length >= 4, level.id);
    for (const { x, y } of flora) assert.deepEqual([level.water[Math.floor(y)][Math.floor(x)], level.grid[Math.floor(y)][Math.floor(x)]], [1, 0], level.id);
  }
});

test('Dissolution : une menace vaincue reste visible 1,6 s en WebGL2, jamais en Canvas ni dans la sauvegarde', () => {
  const game = createGame(environment(), 0), [enemy] = game.level.enemies;
  Object.assign(game.player, { x: enemy.x - 1, y: enemy.y, a: 0, flashes: 1 });
  enemy.health = 1;
  game.flash();
  const camera = { width: 640, height: 360, focal: 400, horizon: 180, eyeHeight: .65 };
  const seen = () => game.visibleSprites(camera).some(sprite => sprite.id === enemy.id);
  assert.equal(enemy.alive, false);
  assert.equal(seen(), false);
  game.gpu = {};
  assert.equal(seen(), true);
  assert.equal('diedAt' in game.snapshot().enemyStates[0], false);
  game.elapsed += 1.7;
  assert.equal(seen(), false);
});

function gpuGame(result) {
  const game = createGame(environment(), 0), calls = [];
  game.canvas = { width: 640, height: 360 };
  game.ctx = { drawImage: (...args) => calls.push(args), save() {}, restore() {}, translate() {}, set filter(value) { calls.push('filter'); } };
  game.gpu = { governor: { state: { exhausted: false } }, render(state) { this.state = state; return result; }, dispose() { this.disposed = true; } };
  game.drawCanvasWorld = () => calls.push('canvas');
  game.drawViewmodel = () => calls.push('viewmodel');
  return { game, calls };
}

test('Bascule : image WebGL utilisée seule, rendu Canvas complet dès qu’elle manque', () => {
  const image = {}, ready = gpuGame(image);
  const before = JSON.stringify(ready.game.snapshot());
  ready.game.render();
  assert.deepEqual(ready.calls, [[image, 0, 0]]);
  assert.equal(JSON.stringify(ready.game.snapshot()), before, 'Le rendu ne modifie pas la partie.');
  assert.ok(ready.game.gpu.state.sprites.every(sprite => typeof sprite.hidden === 'boolean' && sprite.dimensions));
  const pending = gpuGame(null);
  pending.game.render();
  assert.deepEqual(pending.calls.filter(call => call !== 'filter'), ['canvas', 'viewmodel']);
  const exhausted = gpuGame(image), gpu = exhausted.game.gpu;
  gpu.governor.state.exhausted = true;
  exhausted.game.render();
  assert.equal(gpu.disposed, true);
  assert.equal(exhausted.game.gpu, null);
  assert.ok(exhausted.calls.includes('canvas'));
});

test('Regard vertical : borné, recentré en marchant, sans effet sur la visée ni la sauvegarde', () => {
  const { game } = gpuGame({});
  game.input.lastDevice = 'touch';
  game.profile.onboardingComplete = true; // la respiration du rayon appartient à l'introduction
  const aziz = { ...game.aziz }, target = game.nearestObject()?.id, light = JSON.stringify(game.lightAt(3.5, 1.5));
  game.input.look = 9;
  game.update(.016);
  assert.equal(game.pitch, .75);
  game.input.look = 0;
  Object.assign(game.aziz, aziz);
  assert.equal(game.nearestObject()?.id, target);
  assert.equal(JSON.stringify(game.lightAt(3.5, 1.5)), light);
  assert.equal(JSON.stringify(game.snapshot()).includes('pitch'), false);
  game.input.touchY = -1;
  for (let frame = 0; frame < 120; frame++) game.update(.016);
  assert.ok(game.pitch < .1);
});

test('Options : « Cinématique » est conservée, une valeur inconnue revient à Automatique', () => {
  const env = environment(), storage = new env.Storage();
  assert.equal(storage.normalizeProfile({ options: { quality: 'ultra' } }).options.quality, 'ultra');
  assert.equal(storage.normalizeProfile({ options: { quality: 'x' } }).options.quality, 'auto');
});

test('Rendu 3D : chaque chose visible dans un temple a son programme préparé', () => {
  Data.CHAPTERS.forEach((_, index) => {
    const game = createGame(environment(), index), ready = Shaders.families(game.level);
    game.gpu = {};
    for (const item of [...game.level.objects, ...game.level.decor, ...game.level.gates, ...game.level.enemies]) {
      Object.assign(game.player, { x: item.x - .8, y: item.y, a: 0 });
      for (const sprite of game.visibleSprites({ width: 640, height: 360, focal: 400, horizon: 180, eyeHeight: .65, nearPlane: .06, viewDistance: 17 })) assert.ok(ready.includes(Shaders.family(sprite.type)), sprite.type);
    }
  });
});
