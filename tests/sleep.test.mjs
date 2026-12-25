import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const DT = 1 / 30;
const until = (game, state, limit = 200) => {
  for (let time = 0; time < limit && game.nod.state !== state; time += DT) game.update(DT);
  assert.equal(game.nod.state, state);
};
const quiet = (difficulty = 'expedition', chapter = 0) => {
  const game = createGame(environment(), chapter, difficulty);
  game.level.enemies = [];
  game.profile.onboardingComplete = true;
  return game;
};
const press = (game, code) => {
  let armed = true;
  game.input.take = (...codes) => armed && codes.includes(code) ? !(armed = false) : false;
  game.update(DT);
};

test('Sommeil : le faisceau vacille avant de s’éteindre, et le premier assoupissement vient tôt', () => {
  const game = quiet();
  game.profile.onboardingComplete = false;
  const rested = game.aziz.wake;
  for (let step = 0; step < 60 / DT; step++) game.update(DT);
  assert.equal(game.aziz.wake, rested, 'aucun appel exigé avant le premier sceau');
  assert.equal(game.nod.count, 0);
  game.completeObjective(game.level.objects.find(object => object.id === game.beam.target));
  until(game, 'drowsy', 6);
  const before = game.aziz.dim;
  for (let step = 0; step < 60; step++) game.update(DT);
  assert.ok(game.aziz.dim < before);
  until(game, 'asleep', 5);
  Object.assign(game.player, { x: game.level.start.x, y: game.level.start.y, lampOn: false });
  assert.equal(game.lightAt(game.player.x + .5, game.player.y).projector, 0);
});

test('Sommeil : appeler rallume le faisceau en sursaut et fige la menace en vue', () => {
  const game = createGame(environment(), 0);
  game.profile.onboardingComplete = true;
  until(game, 'asleep');
  const enemy = game.level.enemies.find(item => item.type === 'ushabti');
  enemy.alive = true; enemy.health = 45; enemy.stun = 0;
  Object.assign(game.player, { x: enemy.x + 1, y: enemy.y, health: 100 });
  if (game.wall(game.player.x, game.player.y)) game.player.x = enemy.x - 1;
  game.aziz.wake = 40;
  const { wake, trust } = game.aziz;
  press(game, 'KeyF');
  assert.equal(game.nod.state, 'awake');
  assert.equal(game.aziz.asleep, false);
  assert.ok(game.aziz.wake > wake + 20 && game.aziz.trust > trust);
  assert.ok(enemy.stun > 1.5);
  assert.equal(game.stats.revives, 1);
});

test('Sommeil : sans appel, Aziz se réveille seul mais le lien en souffre', () => {
  for (const difficulty of ['exploration', 'expedition', 'eclipse']) {
    const game = quiet(difficulty);
    until(game, 'asleep');
    const { trust, corruption } = game.aziz;
    until(game, 'awake', 15);
    assert.ok(game.aziz.trust < trust && game.aziz.corruption > corruption, difficulty);
  }
});

test('Sommeil : le noir met les menaces en marche, la lampe portative tient encore les ouchebtis', () => {
  const game = createGame(environment(), 0), enemy = game.level.enemies.find(item => item.type === 'ushabti');
  game.profile.onboardingComplete = true;
  game.level.enemies = [enemy];
  const at = { x: enemy.x, y: enemy.y }, moved = () => Math.hypot(enemy.x - at.x, enemy.y - at.y);
  const cell = Array.from({ length: game.level.w * game.level.h }, (_, i) => ({ x: i % game.level.w + .5, y: Math.floor(i / game.level.w) + .5 }))
    .find(p => !game.wall(p.x, p.y) && Math.hypot(p.x - enemy.x, p.y - enemy.y) > 5 && Math.hypot(p.x - enemy.x, p.y - enemy.y) < 11 && !game.hasLineOfSight(p.x, p.y, enemy.x, enemy.y));
  Object.assign(game.player, cell);
  for (let step = 0; step < 60; step++) game.updateEnemies(DT, { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 });
  assert.equal(moved(), 0);
  game.aziz.asleep = true;
  for (let step = 0; step < 60; step++) game.updateEnemies(DT, { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 });
  assert.ok(moved() > .5);
});

test('Sommeil : une sauvegarde prise dans le noir reprend avec un projecteur utilisable', () => {
  const env = environment(), game = createGame(env, 0);
  game.level.enemies = [];
  until(game, 'asleep');
  game.save(true);
  const saved = game.storage.getSave();
  assert.equal('asleep' in saved.aziz, false);
  game.loadChapter(0, saved, false);
  assert.equal(game.nod.state, 'awake');
  assert.equal(env.Mechanics.projectorState(game.aziz).online, true);
});

test('Sommeil : le signal n’atteint pas un homme endormi et ne change pas de mode', () => {
  const game = quiet();
  until(game, 'asleep');
  const { mode } = game.aziz;
  press(game, 'KeyC');
  assert.equal(game.aziz.mode, mode);
  assert.equal(game.nod.state, 'asleep');
});
