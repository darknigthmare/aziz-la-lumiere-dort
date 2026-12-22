import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const env = environment(), chapters = env.Data.CHAPTERS, level = chapters[4];
const cell = point => `${Math.floor(point.x)}:${Math.floor(point.y)}`;
function distances(chapter, start, blocked = () => false) {
  const queue = [{ ...start, steps: 0 }], seen = new Map();
  for (let index = 0; index < queue.length; index++) {
    const point = queue[index], x = Math.floor(point.x), y = Math.floor(point.y), key = cell(point);
    if (seen.has(key) || chapter.grid[y]?.[x] !== 0 || blocked(x, y)) continue;
    seen.set(key, point.steps);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) queue.push({ x: x + dx, y: y + dy, steps: point.steps + 1 });
  }
  return seen;
}
const distance = (start, end) => distances(level, start).get(cell(end)) ?? Infinity;

test('WD-006 : la sequence du palais suit une boucle courte sans traverser plusieurs fois toute la carte', () => {
  const pylons = level.sequence.map(slot => level.objects.find(object => object.type === 'pylon' && object.sequenceSlot === slot));
  const route = [level.start, ...pylons, level.exit];
  const segments = route.slice(1).map((point, index) => distance(route[index], point));
  assert.ok(segments.reduce((sum, value) => sum + value, 0) <= 65, `Trajet encore trop long : ${segments}`);
  assert.ok(segments.slice(0, -1).every(value => value <= 12), `Longue traversee entre deux pylones : ${segments}`);
  assert.ok(distance(pylons.at(-1), pylons[0]) <= 12, 'retour au premier pylone apres erreur');
  assert.deepEqual(Array.from(level.sequence), [0, 2, 4, 1, 3]);
});

test('WD-006 : objets, ennemis, entree et sortie ne se superposent dans aucun chapitre', () => {
  for (const chapter of chapters) {
    const entities = [...chapter.objects, ...chapter.enemies, chapter.start, chapter.exit];
    assert.equal(new Set(entities.map(cell)).size, entities.length, chapter.id);
    for (const entity of entities) {
      assert.equal(chapter.grid[Math.floor(entity.y)][Math.floor(entity.x)], 0);
      assert.equal(chapter.water[Math.floor(entity.y)][Math.floor(entity.x)], 0, 'rien ne flotte dans un bassin');
    }
  }
  assert.deepEqual(Array.from(level.objects.filter(object => object.type === 'pylon'), object => object.id).sort(),
    ['palais-objective-1', 'palais-objective-2', 'palais-objective-3', 'palais-objective-4', 'palais-objective-5']);
});

test('les plans gardent les dimensions, entrees et sorties des sauvegardes existantes', () => {
  assert.deepEqual(Array.from(chapters, c => [c.w, c.h].join('x')), ['23x23', '25x25', '27x23', '23x25', '25x23', '27x25']);
  for (const c of chapters) assert.deepEqual([c.start.x, c.start.y, c.exit.x, c.exit.y], [1.5, 1.5, c.w - 2.5, c.h - 1.5]);
});

test('chaque chapitre est explorable a pied sec, sans poche isolee, avec plusieurs itineraires', () => {
  for (const chapter of chapters) {
    const all = distances(chapter, chapter.start), dry = distances(chapter, chapter.start, (x, y) => chapter.water[y][x] === 1);
    const free = chapter.grid.flat().filter(value => value === 0).length;
    assert.equal(all.size, free, `${chapter.id} : poche inaccessible`);
    for (const thing of [...chapter.objects, chapter.exit]) assert.ok(dry.has(cell(thing)), `${chapter.id} : ${thing.id} exige de traverser l’eau`);
    assert.ok(chapter.water.flat().some(Boolean), `${chapter.id} : bassin absent`);
    // Un graphe avec davantage d’arêtes que de cases possède des boucles : la fuite reste possible.
    let edges = 0;
    chapter.grid.forEach((row, y) => row.forEach((value, x) => { if (value === 0) edges += (row[x + 1] === 0) + (chapter.grid[y + 1]?.[x] === 0); }));
    assert.ok(edges - free > 40, `${chapter.id} : trop peu de boucles`);
  }
});

test('le depart laisse le temps de lire la zone et un indice precede les objectifs', () => {
  for (const chapter of chapters) {
    const from = distances(chapter, chapter.start);
    for (const enemy of chapter.enemies) assert.ok(from.get(cell(enemy)) >= 12, `${enemy.id} trop proche du départ`);
    const clue = Math.min(...chapter.objects.filter(object => object.type === 'inscription').map(object => from.get(cell(object))));
    const objective = Math.min(...chapter.objects.filter(object => object.type === chapter.kind).map(object => from.get(cell(object))));
    assert.ok(clue < objective, `${chapter.id} : indice après l’énigme`);
  }
});

test('l’eau ralentit et rend les pas plus bruyants', () => {
  const walk = wet => {
    const game = createGame(env);
    game.level.enemies = [];
    game.level.water = game.level.water.map(row => row.map(() => wet ? 1 : 0));
    game.input.down = (...codes) => codes.includes('KeyW');
    game.update(.1);
    return { moved: game.player.x - game.level.start.x, noise: game.noiseEvent.radius };
  };
  const dry = walk(false), wet = walk(true);
  assert.ok(wet.moved > 0 && wet.moved < dry.moved);
  assert.ok(wet.noise > dry.noise);
});

test('une position sauvegardee devenue un mur rejoint la case libre la plus proche', () => {
  const game = createGame(env, 2), save = structuredClone(game.snapshot());
  Object.assign(save.player, { x: 9.5, y: 1.5 });
  const { player } = game.storage.normalizeSave(save);
  assert.equal(chapters[2].grid[Math.floor(player.y)][Math.floor(player.x)], 0);
  assert.ok(Math.hypot(player.x - 9.5, player.y - 1.5) <= 1.01, `${player.x},${player.y}`);
});
