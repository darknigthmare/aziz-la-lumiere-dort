import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const DT = 1 / 30;
const awake = game => Object.assign(game.aziz, { wake: 95, trust: 80, sync: 90, corruption: 0, mode: 'focus' });
const settle = game => { for (let step = 0; step < 200; step++) game.updateBeam(DT); };
const target = game => game.level.objects.find(object => object.id === game.beam.target);
const cell = point => `${Math.floor(point.x)}:${Math.floor(point.y)}`;

test('Miroirs : les quatre orientations envoient le rayon en quatre lieux, sans traverser un mur ni ouvrir une herse', () => {
  const env = environment();
  for (const chapter of [1, 5]) {
    const count = createGame(env, chapter).beam.chain.length;
    for (let stage = 0; stage < count; stage++) {
      const game = createGame(env, chapter), { grid } = game.level;
      awake(game);
      for (let done = 0; done < stage; done++) { game.completeObjective(target(game)); settle(game); }
      const mirror = target(game), opened = game.level.gates.filter(gate => gate.openedAt !== undefined).length, ends = new Set();
      for (let heading = 0; heading < 4; heading++) {
        mirror.orientation = heading;
        settle(game);
        const { from, to } = game.beam.segments.at(-1);
        if (heading !== mirror.targetOrientation) ends.add(cell(to));
        for (const { from: a, to: b } of game.beam.segments) for (let at = 0; at <= 40; at++) {
          assert.equal(grid[Math.floor(a.y + (b.y - a.y) * at / 40)][Math.floor(a.x + (b.x - a.x) * at / 40)], 0, `${mirror.label} vers ${heading}`);
        }
        assert.ok(Math.hypot(to.x - from.x, to.y - from.y) > .2);
      }
      assert.equal(ends.size, 3, `${mirror.label} : trois mauvais reflets distincts`);
      assert.equal(game.level.gates.filter(gate => gate.openedAt !== undefined).length, opened, 'un reflet perdu n’ouvre rien');
    }
  }
});

test('Miroirs : un mauvais reflet allume un œil qui regarde la bonne direction, ou nomme ce qu’il touche', () => {
  const env = environment();
  let eyes = 0;
  for (const chapter of [1, 5]) {
    const game = createGame(env, chapter), mirror = target(game), names = ['nord', 'est', 'sud', 'ouest'];
    awake(game);
    game.level.enemies = [];
    game.profile.options.reduceMotion = true;
    for (let turn = 0; turn < 4 && !mirror.done; turn++) {
      game.handleObjective(mirror);
      settle(game);
      if (mirror.done) break;
      const text = env.node('#toast').textContent;
      const lit = game.visibleSprites({ width: 640, height: 360, focal: 400, horizon: 180, eyeHeight: .65, nearPlane: .06, viewDistance: 40 }).filter(sprite => sprite.type === 'eye' && sprite.active);
      assert.ok(lit.length <= 1);
      if (/œil/.test(text)) { eyes++; assert.match(text, new RegExp(`${names[mirror.targetOrientation]}\\.$`)); assert.equal(mirror.revealed, true); }
    }
    assert.ok(mirror.done);
  }
  assert.ok(eyes > 0);
});

test('Miroirs : pendant la rotation le rayon balaie la salle, puis repart du miroir vers le suivant', () => {
  const game = createGame(environment(), 1), mirror = target(game);
  awake(game);
  mirror.orientation = (mirror.targetOrientation + 3) % 4;
  settle(game);
  game.handleObjective(mirror);
  assert.ok(mirror.done);
  const angles = new Set();
  for (let step = 0; step < 10; step++) {
    game.updateBeam(DT);
    const { from, to } = game.beam.segments.at(-1);
    angles.add(Math.atan2(to.y - from.y, to.x - from.x).toFixed(2));
  }
  assert.ok(angles.size > 6, 'le reflet tourne image par image');
  settle(game);
  assert.equal(game.beam.swing, null);
  const next = target(game);
  assert.ok(game.inRay(next.x, next.y, .3));
});

test('Miroirs : tourner le cuivre vers une menace la brûle', () => {
  const game = createGame(environment(), 1), mirror = target(game), enemy = game.level.enemies[0];
  awake(game);
  mirror.orientation = (mirror.targetOrientation + 1) % 4;
  settle(game);
  const { from, to } = game.beam.segments.at(-1);
  Object.assign(enemy, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  game.level.enemies = [enemy];
  assert.match(game.strayFind(mirror, mirror.orientation).text, /brûle/);
  const health = enemy.health;
  game.updateEnemies(DT, { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 });
  assert.ok(enemy.health < health);
});

test('Puits : trois conduits distincts partent de la margelle, chacun jusqu’à sa pierre et son enseigne', () => {
  const env = environment(), game = createGame(env, 2), { level } = game;
  const well = level.decor.find(item => item.type === 'well');
  assert.equal(level.conduits.length, 3);
  assert.equal(new Set(level.conduits.map(({ points }) => `${Math.sign(points[1].x - points[0].x)}:${Math.sign(points[1].y - points[0].y)}`)).size, 3);
  for (const { id, slot, points } of level.conduits) {
    const stone = level.objects.find(object => object.id === id);
    assert.deepEqual([points[0].x, points[0].y, points.at(-1).x, points.at(-1).y], [well.x, well.y, stone.x, stone.y]);
    assert.ok(level.decor.some(item => item.type === 'emblem' && item.stone === id && item.orientation === slot));
    Object.assign(game.player, { x: (points[0].x + 2 * points[1].x) / 3, y: (points[0].y + 2 * points[1].y) / 3 });
    assert.equal(game.conduitNear(1).id, id);
  }
  // Visible depuis au moins deux accès : la vue porte jusqu'au bord de la margelle.
  const seen = [[8.5, 11.5], [16.5, 11.5], [12.5, 15.5], [12.5, 6.5]].filter(([x, y]) => {
    const d = Math.hypot(well.x - x, well.y - y), k = 1 - .74 / d;
    return level.grid[Math.floor(y)][Math.floor(x)] === 0 && game.hasLineOfSight(x, y, x + (well.x - x) * k, y + (well.y - y) * k);
  });
  assert.ok(seen.length >= 2);
});

test('Puits : la margelle donne l’ordre avant tout essai', () => {
  const env = environment(), game = createGame(env, 2), well = game.level.decor.find(item => item.type === 'well');
  Object.assign(game.player, { x: well.x - 2, y: well.y });
  game.updateWell();
  assert.match(env.node('#toast').textContent, /un anneau sous le disque, deux sous la plume, trois sous les lèvres/);
  const { objectiveLabels, sequence } = game.level;
  assert.deepEqual(Array.from(sequence, slot => objectiveLabels[slot]), ['Pierre du soleil', 'Pierre du souffle', 'Pierre du silence']);
  assert.equal(game.stats.puzzleErrors, 0);
});

test('Lumière : ce qui brûle s’arrête exactement où s’arrête le cœur dessiné', () => {
  const env = environment(), { Mechanics } = env, game = createGame(env, 0);
  awake(game);
  game.hasLineOfSight = () => true;
  Object.assign(game.player, { x: 5, y: 5, a: 0, lampOn: true, battery: 80 });
  const at = (angle, distance) => game.lightAt(5 + Math.cos(angle) * distance, 5 + Math.sin(angle) * distance);
  const { cone, range } = Mechanics.LAMP;
  assert.ok(at(cone - .01, 3).portable > 0); assert.equal(at(cone + .01, 3).portable, 0);
  assert.ok(at(0, range - .05).portable > 0); assert.equal(at(0, range + .05).portable, 0);
  for (const mode of ['focus', 'sweep', 'shelter']) {
    game.aziz.mode = mode;
    const beam = Mechanics.projectorState(game.aziz);
    assert.ok(at(beam.cone - .01, 3).projector > 0, mode); assert.equal(at(beam.cone + .01, 3).projector, 0, mode);
    assert.ok(at(0, beam.range - .05).projector > 0, mode); assert.equal(at(0, beam.range + .05).projector, 0, mode);
  }
  // Sans flashs, un lien faible baisse sans clignoter, à l'écran comme dans les effets.
  const values = still => new Set(Array.from({ length: 90 }, (_, step) => Mechanics.steadiness(20, step / 30, still)));
  assert.deepEqual([...values(false)].sort(), [0, 1]);
  assert.deepEqual([...values(true)], [.8]);
});

test('Épilogue : chaque fin raconte la partie jouée, avec Aziz à la surface, sans changer la fin obtenue', () => {
  const { Mechanics, Data } = environment();
  const memories = [1, 2, 3, 4].map(index => `memory:dormeurs-objective-${index}`);
  const tell = (key, aziz, stats, responses = memories, archives = 0) => Mechanics.epilogue(key, Data.ENDINGS[key].text, aziz, stats, { responses }, archives);
  const perfect = tell('true_dawn', { trust: 90, corruption: 5 }, { correctResponses: 5, puzzleErrors: 0, deaths: 0, revives: 0 }, [...memories, 'veil:a'], 18);
  const hard = tell('guardian', { trust: 60, corruption: 50 }, { correctResponses: 4, puzzleErrors: 9, deaths: 3, revives: 2 });
  for (const word of ['jasmin', 'Une fois, une voix', '18 archives', 'jamais eu à le tirer']) assert.ok(perfect.includes(word), word);
  for (const word of ['9 fois', 'Trois fois, le noir', 'Deux fois, un appel', 'aucune fausse voix', 'ne reconnaît plus']) assert.ok(hard.includes(word === '9 fois' ? 'Neuf fois' : word), word);
  for (const [key, ending] of Object.entries(Data.ENDINGS)) {
    assert.ok(tell(key, {}, {}).endsWith(ending.text), key);
    assert.doesNotMatch(ending.text, /Aziz remonte|Vous choisissez/);
  }
});
