import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, environment } from './helpers/runtime.mjs';

const DT = 1 / 30, NORMAL = { enemySense: 1, enemySpeed: 1, damage: 1, battery: 1 };
const alone = (chapter, type) => {
  const env = environment(), game = createGame(env, chapter), enemy = game.level.enemies.find(item => item.type === type);
  game.profile.onboardingComplete = true;
  game.level.enemies = [enemy];
  game.player.lampOn = false;
  game.aziz.asleep = true; // aucun faisceau ne retient la menace
  return { env, game, enemy };
};
// Place le joueur à une distance donnée, du côté dégagé, en lui tournant le dos.
const stand = (game, enemy, distance) => {
  const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, y]) => !game.wall(enemy.x + x * 1.6, enemy.y + y * 1.6) && !game.wall(enemy.x + x, enemy.y + y));
  Object.assign(game.player, { x: enemy.x + dx * distance, y: enemy.y + dy * distance, a: Math.atan2(dy, dx) });
};
const step = (game, seconds) => { for (let at = 0; at < seconds; at += DT) { game.elapsed += DT; game.updateEnemies(DT, NORMAL); } };

test('Combat : chaque famille annonce son coup, et reculer suffit à l’éviter', () => {
  for (const [chapter, type] of [[0, 'ushabti'], [0, 'scarabs'], [1, 'jackal'], [2, 'scribe'], [3, 'veiled'], [5, 'pharaoh']]) {
    for (const dodge of [false, true]) {
      const { env, game, enemy } = alone(chapter, type), strike = env.Data.THREATS[type].strike;
      enemy.mimicCooldown = 99;
      stand(game, enemy, strike.from - .1);
      step(game, DT);
      assert.equal(enemy.state, 'strike', type);
      assert.equal(game.player.health, 100, `${type} : aucun dégât sans geste`);
      step(game, strike.wind - DT * 4);
      assert.equal(game.player.health, 100, type);
      if (dodge) stand(game, enemy, 1.5);
      step(game, DT * 6);
      assert.equal(game.player.health < 100, !dodge, `${type} ${dodge ? 'esquivé' : 'touché'}`);
      assert.equal(enemy.state, 'spent', `${type} reste à découvert`);
    }
  }
});

test('Combat : la lumière arrête le geste d’un ouchebti, l’étourdissement celui de tous', () => {
  const { game, enemy } = alone(0, 'ushabti');
  stand(game, enemy, .4);
  step(game, DT * 3);
  assert.ok(enemy.wind > 0);
  enemy.stun = .5;
  step(game, DT);
  assert.equal(enemy.wind, 0);
  assert.equal(game.player.health, 100);
});

test('Pharaon : vulnérable surtout à découvert, et la traversée du rayon ne l’ouvre qu’un instant', () => {
  const setup = () => {
    const { game, enemy } = alone(5, 'pharaoh');
    game.objectiveComplete = true;
    Object.assign(game.aziz, { asleep: false, wake: 100, trust: 90, corruption: 0, sync: 100, mode: 'focus', dim: 1 });
    game.lightAt = () => ({ portable: 0, projector: 1, total: 1, visible: true });
    return { game, enemy };
  };
  const loss = (change, inside) => {
    const { game, enemy } = setup();
    game.inRay = () => inside;
    Object.assign(enemy, change);
    const before = enemy.health;
    step(game, .5);
    return before - enemy.health;
  };
  const closed = loss({}, false), open = loss({ rest: 2 }, false), crossed = loss({}, true), stale = loss({ burnt: 3.4 }, true);
  assert.ok(open > closed * 8 && crossed > closed * 5, `${closed} ${crossed} ${open}`);
  assert.ok(stale < closed * 1.05, 'rester dans le rayon ne suffit pas');
});

test('Pharaon : deux éclipses, brisées par le faisceau ou payées par le sommeil d’Aziz', () => {
  for (const broken of [true, false]) {
    const { game, enemy } = alone(5, 'pharaoh');
    game.objectiveComplete = true;
    game.inRay = () => false;
    Object.assign(game.aziz, { asleep: false, wake: 90, mode: broken ? 'focus' : 'sweep' });
    game.lightAt = () => ({ portable: 0, projector: broken ? 1 : 0, total: 0, visible: true });
    stand(game, enemy, 1.5);
    enemy.health = 150;
    step(game, DT);
    assert.equal(enemy.state, 'cast');
    step(game, broken ? 1.3 : 2.6);
    assert.equal(enemy.stun > 0, broken);
    assert.equal(game.aziz.wake <= 18, !broken);
    assert.equal(game.snapshot().enemyStates[0].eclipses, 1, 'une reprise ne rejoue pas l’éclipse');
  }
});

test('Introduction : les étapes suivent les gestes du joueur, sans menace ni appel avant le premier sceau', () => {
  const game = createGame(environment(), 0), seal = game.level.objects.find(object => object.id === game.beam.target);
  assert.equal(game.introStep(), 'move');
  game.player.x += 1.4;
  assert.equal(game.introStep(), 'follow');
  const [dx, dy] = [[-1, 0], [1, 0], [0, -1], [0, 1]].find(([x, y]) => !game.wall(seal.x + x, seal.y + y));
  Object.assign(game.player, { x: seal.x + dx, y: seal.y + dy, a: Math.atan2(dy, dx) });
  assert.equal(game.introStep(), 'aim');
  game.player.a += Math.PI;
  game.aziz.mode = 'sweep';
  assert.equal(game.introStep(), 'focus');
  Object.assign(game.aziz, { mode: 'focus', wake: 100, sync: 100, trust: 90, corruption: 0 });
  assert.equal(game.introStep(), 'charge');
  const at = game.level.enemies.map(({ x, y }) => [x, y]);
  game.aziz.asleep = true;
  step(game, 3);
  assert.deepEqual(game.level.enemies.map(({ x, y }) => [x, y]), at);
  game.completeObjective(seal);
  assert.equal(game.introStep(), 'wake');
  game.profile.onboardingComplete = true;
  assert.equal(game.introStep(), null);
});

test('Souvenirs : quatre réponses différentes d’Aziz', () => {
  const env = environment(), memories = env.Data.CHAPTERS[3].objects.filter(object => object.type === 'memory');
  assert.equal(new Set(memories.map(object => object.reply)).size, 4);
  const game = createGame(env, 3), spoken = [];
  game.audio.voice = line => spoken.push(line);
  for (const object of game.level.objects.filter(item => item.type === 'memory')) {
    game.isMemoryAnchored = () => true;
    game.callCooldown = 0;
    game.challenge = { type: 'memory', objectId: object.id, remaining: 5 };
    game.callAziz();
    assert.equal(spoken.at(-1), object.reply);
    assert.ok(env.node('#toast').textContent.includes(object.text));
  }
});

test('Déplacement : on peut toujours s’écarter d’une colonne frôlée', () => {
  const game = createGame(environment(), 5);
  Object.assign(game.player, { x: 5.05, y: 23.5 });
  game.movePlayer(4.98, 23.5);
  assert.equal(game.player.x, 5.05);
  game.movePlayer(5.12, 23.5);
  assert.equal(game.player.x, 5.12);
});

test('Pharaon : vaincu sur le seuil, il laisse le temps de chercher les dernières archives', () => {
  const { game, enemy } = alone(5, 'pharaoh'), { exit } = game.level;
  let ended = 0;
  game.finish = () => ended++;
  game.objectiveComplete = true;
  Object.assign(game.player, { x: exit.x, y: exit.y });
  game.checkExit();
  enemy.alive = false;
  game.checkExit();
  assert.equal(ended, 0);
  game.player.y -= 1;
  game.checkExit();
  game.player.y += 1;
  game.checkExit();
  assert.equal(ended, 1);
});
