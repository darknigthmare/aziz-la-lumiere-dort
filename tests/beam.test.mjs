import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const DT = 1 / 30, NORMAL = { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 };
const next = game => game.level.objects.find(object => object.id === game.beam.target);

test('Rayon : dans les six temples, il relie la voûte, chaque mécanisme et la sortie sans traverser un mur', () => {
  const env = environment();
  env.Data.CHAPTERS.forEach(({ grid }, index) => {
    const game = createGame(env, index), { level, beam } = game;
    assert.equal(beam.legs.length, level.target + 1);
    const stops = [...beam.chain.map(id => level.objects.find(object => object.id === id)), level.exit];
    beam.legs.forEach((leg, step) => {
      const where = `${level.id}, étape ${step + 1}`;
      assert.ok(leg.length >= 2, where);
      assert.deepEqual([leg.at(-1).x, leg.at(-1).y], [stops[step].x, stops[step].y], where);
      for (let i = 1; i < leg.length; i++) {
        const a = leg[i - 1], b = leg[i], length = Math.hypot(b.x - a.x, b.y - a.y);
        assert.ok(a.x === b.x || a.y === b.y, where);
        for (let at = 0; at <= length; at += .25) assert.equal(grid[Math.floor(a.y + (b.y - a.y) * at / length)][Math.floor(a.x + (b.x - a.x) * at / length)], 0, where);
      }
      // Un miroir bien orienté renvoie réellement le rayon dans la direction annoncée.
      if (step && level.mechanic === 'align') {
        const [dx, dy] = env.Mechanics.HEADINGS[stops[step - 1].targetOrientation];
        assert.deepEqual([Math.sign(leg[1].x - leg[0].x), Math.sign(leg[1].y - leg[0].y)], [dx, dy], where);
      }
    });
  });
});

test('Rayon : un mécanisme hors du rayon ne répond pas, le suivant s’éclaire quand le premier est accompli', () => {
  const game = createGame(environment(), 0), [first, second] = game.beam.chain.map(id => game.level.objects.find(object => object.id === id));
  Object.assign(game.aziz, { wake: 90, trust: 75, sync: 80, mode: 'focus' });
  game.handleObjective(second);
  assert.equal(game.ritual, null);
  game.handleObjective(first);
  assert.equal(game.ritual.id, first.id);
  game.completeObjective(first);
  game.updateBeam(DT);
  assert.equal(next(game).id, second.id);
  game.completeObjective(second);
  game.updateBeam(DT);
  assert.equal(game.beam.target, 'exit');
});

test('Rayon : les séquences ne révèlent pas leur ordre', () => {
  for (const chapter of [2, 4]) {
    const game = createGame(environment(), chapter);
    assert.equal(game.beam.target, null);
    for (const id of game.beam.chain) {
      const { x, y } = game.level.objects.find(object => object.id === id);
      assert.equal(game.inRay(x, y, .3), false);
    }
  }
});

test('Rayon : il s’éteint quand Aziz dort puis retraverse le temple à son réveil', () => {
  const game = createGame(environment(), 0), { x, y } = next(game);
  assert.equal(game.inRay(x, y, .3), true);
  game.aziz.asleep = true;
  game.updateBeam(DT);
  assert.equal(game.beam.segments.length, 0);
  game.aziz.asleep = false;
  game.updateBeam(DT);
  assert.equal(game.inRay(x, y, .3), false);
  for (let step = 0; step < 120; step++) game.updateBeam(DT);
  assert.equal(game.inRay(x, y, .3), true);
});

test('Rayon : une menace qui le traverse brûle et meurt, sauf le Pharaon avant la convergence', () => {
  for (const [chapter, type, dies] of [[0, 'ushabti', true], [5, 'pharaoh', false]]) {
    const game = createGame(environment(), chapter), enemy = game.level.enemies.find(item => item.type === type);
    const { from, to } = game.beam.segments.find(segment => Math.hypot(segment.to.x - segment.from.x, segment.to.y - segment.from.y) > 2);
    game.level.enemies = [enemy];
    Object.assign(game.aziz, { wake: 90, trust: 75, sync: 80 });
    Object.assign(game.player, { x: game.level.exit.x, y: game.level.exit.y, a: 0 });
    for (let step = 0; step < 30 * 15 && enemy.alive; step++) {
      Object.assign(enemy, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
      game.updateEnemies(DT, NORMAL);
    }
    assert.equal(enemy.alive, !dies, type);
  }
});

test('Rayon : s’y placer renforce le faisceau que le joueur renvoie', () => {
  const env = environment(), game = createGame(env, 0), { x, y } = game.beam.legs[0][0];
  const power = () => { game.updateBeam(DT); return env.Mechanics.projectorState(game.aziz).power; };
  const away = power();
  Object.assign(game.player, { x, y });
  assert.ok(power() > away * 1.3);
});
