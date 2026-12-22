import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGame, environment, faceObject } from './helpers/runtime.mjs';
import { network } from '../scripts-network.mjs';

const DT = 1 / 30, NORMAL = { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 };
const steps = game => [...game.beam.chain.map(id => game.level.objects.find(object => object.id === id)), game.level.exit];
const cell = point => `${Math.floor(point.x)}:${Math.floor(point.y)}`;
function reachable(game) {
  const queue = [game.level.start], seen = new Set();
  while (queue.length) {
    const { x, y } = queue.pop();
    if (seen.has(cell({ x, y })) || game.wall(x, y)) continue;
    seen.add(cell({ x, y }));
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return seen;
}

test('Herses : à chaque étape, le mécanisme éclairé est accessible et la suite ne se contourne pas', () => {
  const env = environment();
  env.Data.CHAPTERS.forEach((chapter, index) => {
    const game = createGame(env, index), stops = steps(game), closed = () => game.level.gates.filter(gate => gate.openedAt === undefined);
    assert.ok(closed().length > 0, chapter.id);
    const sequence = game.level.mechanic === 'sequence';
    if (index !== 5) assert.equal(reachable(game).has(cell(game.level.exit)), false, `${chapter.id} : sortie déjà ouverte`);
    stops.forEach((stop, step) => {
      assert.ok(reachable(game).has(cell(stop)), `${chapter.id}, étape ${step + 1}`);
      // Hors séquences libres, au moins un mécanisme suivant reste derrière une herse tant qu'il en existe une fermée.
      if (closed().length && !sequence) assert.ok(stops.slice(step + 1).some(next => !reachable(game).has(cell(next))), `${chapter.id}, étape ${step + 1} contournable`);
      if (stop.id) { game.completeObjective(stop); game.updateBeam(DT); game.beam.front = Infinity; game.updateBeam(DT); }
    });
    assert.equal(closed().length, 0, chapter.id);
    for (const item of [...game.level.objects, ...game.level.enemies]) assert.ok(reachable(game).has(cell(item)), item.id);
    for (const gate of game.level.gates) assert.equal(game.level.decor.some(item => item.type === 'relay' && cell(item) === cell(gate)), false, 'relais dans une herse');
  });
});

test('Reprise : avant et après chaque mécanisme, herses, orientations et accès sont restaurés', () => {
  const env = environment();
  env.Data.CHAPTERS.forEach((chapter, index) => {
    const game = createGame(env, index);
    steps(game).forEach((stop, step) => {
      if (stop.id) Object.assign(game.player, { x: game.level.start.x, y: game.level.start.y });
      const expected = game.level.gates.map(gate => gate.openedAt !== undefined);
      const save = JSON.parse(JSON.stringify(game.snapshot())), again = createGame(env, index);
      again.loadChapter(index, save, false);
      const where = `${chapter.id}, étape ${step + 1}`;
      assert.equal(again.objectiveCount, step, where);
      assert.equal(again.beam.target, game.beam.target, where);
      assert.deepEqual(Array.from(again.level.gates, gate => gate.openedAt !== undefined), Array.from(expected), where);
      assert.deepEqual(Array.from(again.level.objects, object => object.orientation || 0), Array.from(game.level.objects, object => object.orientation || 0), where);
      assert.deepEqual([...again.explored].sort(), [...game.explored].sort(), where);
      assert.ok(reachable(again).has(cell(stop)), `${where} : insoluble après reprise`);
      if (stop.id) { game.completeObjective(stop); game.beam.front = Infinity; game.updateBeam(0); game.explore(); }
    });
  });
});

test('Reprise : une ancienne position derrière une herse fermée revient à l’entrée', () => {
  const env = environment(), game = createGame(env, 0), save = structuredClone(game.snapshot());
  Object.assign(save.player, { x: 20.5, y: 20.5 });
  game.loadChapter(0, save, false);
  assert.deepEqual([game.player.x, game.player.y], [game.level.start.x, game.level.start.y]);
});

test('Menaces : les six familles sont présentées dans leur salle avant tout coup plein', () => {
  const env = environment(), met = new Set();
  env.Data.CHAPTERS.forEach((_, index) => {
    for (const type of new Set(createGame(env, index).level.enemies.map(enemy => enemy.type))) {
      const game = createGame(env, index), enemy = game.level.enemies.find(item => item.type === type), lines = [];
      game.profile = { ...game.profile, notebook: [] };
      game.level.enemies = [enemy];
      game.say = text => lines.push(text);
      faceObject(game, enemy);
      game.updateEnemies(DT, NORMAL);
      assert.ok(game.profile.notebook.includes(`threat:${type}`), type);
      if (type !== 'veiled') assert.ok(lines.some(line => line.includes(env.Data.THREATS[type].lesson)), type);
      met.add(type);
      // Pris par surprise : le premier coup d'une famille inconnue est réduit de moitié.
      const hit = known => {
        game.profile.notebook = known ? [`threat:${type}`] : [];
        Object.assign(enemy, { x: game.player.x + .3, y: game.player.y, stun: 0, alive: true, health: 99 });
        Object.assign(game.player, { health: 100, a: Math.PI, lampOn: false });
        game.aziz.asleep = true; game.hitClock = 0; game.updateEnemies(0, NORMAL);
        return 100 - game.player.health;
      };
      assert.equal(hit(false) * 2, hit(true), type);
    }
  });
  assert.equal(met.size, 6);
});

test('Fausse voix : la vignette montre qu’Aziz se tait, puis qu’il répond vraiment', () => {
  const env = environment();
  const game = createGame(env, 3), projector = env.Mechanics.projectorState(game.aziz);
  game.challenge = { type: 'veil', enemyId: 'dormeurs-veiled-2', remaining: 4 };
  game.updateAzizView(projector);
  assert.equal(env.node('#aziz-status').textContent, 'IL SE TAIT');
  game.challenge = null;
  game.callAziz();
  game.updateAzizView(projector);
  assert.equal(env.node('#aziz-status').textContent, 'IL RÉPOND');
});

test('Souvenirs : chacun révèle son texte, allège la corruption et reste au carnet', () => {
  const env = environment(), game = createGame(env, 3), memory = steps(game)[0], lines = [];
  game.say = text => lines.push(text);
  faceObject(game, memory);
  game.aziz.corruption = 20;
  game.handleObjective(memory);
  game.callAziz();
  assert.equal(memory.done, true);
  assert.equal(game.aziz.corruption, 18);
  assert.ok(lines.some(line => line.includes(memory.text)));
  assert.equal(new Set(game.level.objects.filter(object => object.type === 'memory').map(object => object.text)).size, 4);
});

test('Fins : les quatre se jouent au seuil du trône et le bilan montre les conditions', () => {
  const env = environment(), cases = {
    true_dawn: [{ trust: 72, corruption: 33 }, { correctResponses: 2, puzzleErrors: 7 }],
    guardian: [{ trust: 72, corruption: 34 }, { correctResponses: 2, puzzleErrors: 0 }],
    false_light: [{ trust: 37, corruption: 77 }, {}],
    eternal_sleep: [{ trust: 37, corruption: 78 }, {}]
  };
  for (const [key, [aziz, stats]] of Object.entries(cases)) {
    const game = createGame(env, 5);
    for (const stop of steps(game).slice(0, -1)) game.completeObjective(stop);
    game.level.enemies.find(enemy => enemy.type === 'pharaoh').alive = false;
    Object.assign(game.aziz, aziz); Object.assign(game.stats, stats);
    Object.assign(game.player, { x: game.level.exit.x, y: game.level.exit.y });
    game.checkExit();
    assert.equal(game.mode, 'ending');
    assert.equal(env.node('#ending-title').textContent, env.Data.ENDINGS[key].title);
    assert.equal(env.node('#ending-reasons').textContent.includes('✗'), key !== 'true_dawn', key);
  }
});

test('HUD : un choix affiche ce qu’il change, puis la variation s’efface', () => {
  const game = createGame(environment(), 0);
  assert.equal(game.shift('trust'), '');
  game.aziz.trust += 3;
  assert.equal(game.shift('trust'), ' ▲3');
  game.elapsed += 3;
  assert.equal(game.shift('trust'), '');
});

test('Relevé : il ne montre que ce qui a été vu ou éclairé', () => {
  const game = createGame(environment(), 1), { level } = game, key = point => Math.floor(point.y) * level.w + Math.floor(point.x);
  assert.ok(game.explored.has(key(steps(game)[0])), 'le rayon montre le premier miroir');
  assert.equal(game.explored.has(key(level.exit)), false);
});

test('Documentation : la carte des réseaux correspond aux plans du jeu', async () => {
  assert.equal(await readFile(new URL('../docs/RESEAUX_LUMINEUX.md', import.meta.url), 'utf8'), await network(), 'Lancez node scripts-network.mjs');
});
