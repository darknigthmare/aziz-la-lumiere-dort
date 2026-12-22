import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const DT = 1 / 30;
const awake = game => Object.assign(game.aziz, { wake: 95, trust: 80, sync: 90, corruption: 0, mode: 'focus' });
const settle = game => { for (let step = 0; step < 300; step++) game.updateBeam(DT); };
const target = game => game.level.objects.find(object => object.id === game.beam.target);
const difficulty = { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1, wake: 1 };

test('Miroirs : cinq menaces attendent exactement sur un mauvais reflet, jamais sur l’orientation de départ', () => {
  const env = environment();
  let ambushes = 0;
  for (const chapter of [1, 5]) {
    const { level, beam } = createGame(env, chapter);
    for (const mirror of level.objects.filter(object => object.type === level.kind)) for (let heading = 0; heading < 4; heading++) {
      if (heading === mirror.targetOrientation) continue;
      const path = [mirror, ...env.Mechanics.strayBeam(level, beam.relays, mirror, heading).points];
      const caught = level.enemies.some(enemy => path.some((point, index) => index && env.Mechanics.segmentDistance(enemy.x, enemy.y, path[index - 1], point) < .3));
      if (caught) { ambushes++; assert.notEqual(heading, mirror.orientation, `${mirror.label} : victoire offerte`); }
    }
  }
  assert.equal(ambushes, 5);
});

test('Miroirs : le cuivre lu annonce la menace connue sur le prochain reflet, puis le rayon la défait', () => {
  const env = environment(), game = createGame(env, 1), mirror = target(game), prey = game.level.enemies.find(enemy => enemy.type === 'scarabs');
  game.level.enemies = [prey];
  mirror.orientation = 0; // le prochain geste vise l'est, où dorment les scarabées
  awake(game);
  settle(game);
  assert.doesNotMatch(game.mirrorState(mirror), /SUR SON CHEMIN/, 'rien avant d’avoir lu le cuivre');
  mirror.revealed = true;
  assert.doesNotMatch(game.mirrorState(mirror), /SUR SON CHEMIN/, 'ni avant d’avoir croisé la menace');
  game.profile.notebook = ['threat:scarabs'];
  assert.match(game.mirrorState(mirror), /VERS LE NORD → L’EST · SCARABÉES DE L’ÉCLIPSE SUR SON CHEMIN/);
  const errors = game.stats.puzzleErrors;
  game.handleObjective(mirror);
  settle(game);
  for (let step = 0; step < 300 && prey.alive; step++) game.updateEnemies(DT, difficulty);
  assert.equal(prey.alive, false);
  assert.equal(game.stats.rayKills, 1);
  assert.equal(game.stats.puzzleErrors, errors, 'tourner un cuivre déjà lu n’est pas une erreur');
});

test('Magnésium : dans le rayon, l’éclair atteint une menace hors de vue ; ailleurs, non', () => {
  const env = environment();
  for (const inRay of [true, false]) {
    const game = createGame(env, 1), prey = game.level.enemies[0], { from, to } = (awake(game), settle(game), game.beam.segments.at(-1));
    game.level.enemies = [prey];
    Object.assign(prey, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    assert.ok(Math.hypot(prey.x - game.player.x, prey.y - game.player.y) > 5.4);
    game.aziz.inRay = inRay;
    const health = prey.health;
    game.flash();
    assert.equal(prey.health < health, inRay);
    assert.equal(game.player.flashes, 2);
  }
});

test('Magnésium : l’éclair réveille Aziz sans attendre la voix, mais n’achète pas sa confiance', () => {
  const game = createGame(environment(), 2);
  Object.assign(game.nod, { state: 'asleep', time: 1 });
  Object.assign(game.aziz, { asleep: true, wake: 30, trust: 50 });
  game.callCooldown = 4;
  game.flash();
  assert.equal(game.aziz.asleep, false);
  assert.equal(game.nod.state, 'awake');
  assert.equal(game.aziz.wake, 46);
  assert.equal(game.aziz.trust, 50);
  assert.equal(game.stats.revives, 1);
});

test('Confiance : déranger un Aziz reposé coûte plus que l’appeler à temps, et la confiance ne se sature plus', () => {
  const env = environment(), { callCost, trustGain } = env.Mechanics;
  assert.ok(callCost(20) > 0);
  assert.ok(callCost(45) < 0 && callCost(45) > -.6);
  assert.ok(callCost(95) < -1.8);
  assert.equal(trustGain(.7, 50), .7);
  assert.ok(trustGain(.7, 85) < .25);
  assert.equal(trustGain(.7, 100), 0);
  const game = createGame(env, 0);
  Object.assign(game.aziz, { wake: 95, trust: 60 });
  game.callAziz();
  assert.ok(game.aziz.trust < 58.3);
  assert.match(env.node('#toast').textContent, /Laisse-moi écouter/);
});

test('Palais : une rainure de cuivre par pylône suit exactement le futur rayon, sous une enseigne à son rang', () => {
  const env = environment(), game = createGame(env, 4), { level, beam } = game;
  assert.deepEqual(Array.from(level.conduits, item => item.slot - 2), [1, 3, 5, 2, 4]);
  level.conduits.forEach(({ id, slot, points }, index) => {
    const pylon = level.objects.find(object => object.id === id);
    assert.equal(slot, 3 + pylon.sequenceSlot);
    assert.deepEqual([points.at(-1).x, points.at(-1).y], [pylon.x, pylon.y]);
    assert.equal(points, beam.legs[index]);
    const sign = level.decor.find(item => item.type === 'emblem' && item.stone === id);
    assert.equal(sign.orientation, slot);
    assert.ok(Math.hypot(sign.x - pylon.x, sign.y - pylon.y) > .6, 'l’enseigne ne se cache pas derrière la pointe');
    assert.ok(level.decor.every(item => item.type !== 'relay' || Math.hypot(sign.x - item.x, sign.y - item.y) > .6), 'ni derrière un relais');
    assert.ok(level.decor.filter(item => item.type === 'conduit' && item.stone === id).length >= 3, `${pylon.label} : rainure visible`);
  });
  const slabs = level.decor.filter(item => item.type === 'conduit').map(item => `${item.x.toFixed(1)}:${item.y.toFixed(1)}`);
  assert.equal(new Set(slabs).size, slabs.length);
  game.updateWell(); // sans margelle, aucune lecture de puits
});

test('Épilogue : les menaces défaites par le rayon sont racontées, et l’ancienne sauvegarde sans ce compte reste lisible', () => {
  const env = environment(), { Mechanics } = env, tell = stats => Mechanics.epilogue('guardian', 'Fin.', {}, stats, {}, 0);
  assert.match(tell({ rayKills: 3 }), /Trois fois, le rayon a défait/);
  assert.doesNotMatch(tell({}), /a défait/);
  const game = createGame(env, 1), save = game.snapshot();
  delete save.stats.rayKills;
  assert.equal(game.storage.normalizeSave(save).stats.rayKills, 0);
});
