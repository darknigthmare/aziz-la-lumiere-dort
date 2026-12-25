import assert from 'node:assert/strict';
import { createGame, environment } from './runtime.mjs';

// Joueur automatique : il n'agit que par les touches et le regard, comme une personne.
// Il prouve que les plans se terminent avec les vraies règles, pas que le jeu est agréable.
const DT = 1 / 30, SENSITIVITY = 1;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Styles. « prudent » surveille Aziz et rappelle tôt. « novice » court, tourne les miroirs à l'aveugle et n'appelle
// qu'une fois Aziz endormi. « économe » éteint sa lampe dans le rayon ou loin des menaces.
export function play(difficulty, { limit = 5400, style = 'prudent', from = 0, wait = 0 } = {}) {
  const env = environment(), game = createGame(env, from, difficulty), { Mechanics } = env, novice = style === 'novice', thrifty = style === 'économe';
  // Tirages reproductibles dans le contexte isolé du jeu.
  let seed = 7;
  env.Game.constructor('random', 'Math.random = random')(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  game.profile.options.sensitivity = SENSITIVITY;
  const held = new Set(), pressed = new Set(), report = [];
  Object.assign(game.input, {
    down: (...codes) => codes.some(code => held.has(code)),
    take: (...codes) => { const hit = codes.find(code => pressed.has(code)); return hit ? pressed.delete(hit) : false; }
  });
  let lows = null, chapter = -1, since = 0, time = 0, stuck = 0, closed = 0, deaths = 0, goal = null, planned = -1, path = [], tick = 0, fleeing = false, blocked = 0, cornered = 0, dodge = 'KeyA';
  const note = () => ({ chapter: game.level.id, seconds: Math.round(time - since), hits: game.chapterStats.hits, health: Math.round(game.player.health), deaths: game.stats.deaths - deaths,
    calls: game.chapterStats.calls, flashes: game.player.flashes, burnt: game.chapterStats.flashes, battery: Math.round(game.player.battery), ...lows });

  // « wait » décale le départ : le même combat, pris à un autre instant.
  for (let step = 0; step < wait; step++) game.update(DT);
  while (game.mode !== 'ending' && time < limit) {
    if (game.mode === 'dying') { env.timers.splice(0).forEach(run => run()); continue; }
    if (chapter !== game.chapterIndex) { chapter = game.chapterIndex; since = time; deaths = game.stats.deaths; lows = { lowBattery: 100, lowWake: 100, lowHealth: 100, dark: 0, asleep: 0 }; }
    const { player, aziz, level } = game, before = note(), at = { x: player.x, y: player.y };
    held.clear(); pressed.clear();
    const reach = point => Math.hypot(point.x - player.x, point.y - player.y);
    const sees = point => game.hasLineOfSight(player.x, player.y, point.x, point.y);
    let aim = null, walk = null, want = level.kind === 'echo' || level.kind === 'memory' ? 'sweep' : 'focus';

    // Le Pharaon est invulnérable avant les miroirs, mais plus lent que la marche : on le contourne.
    const hunter = level.finale && !game.objectiveComplete && level.enemies.find(enemy => enemy.type === 'pharaoh');
    // Quand il barre la route trop longtemps, on provoque son coup, on recule, puis on passe pendant qu'il est à découvert.
    if (planned !== game.chapterIndex + game.objectiveCount) blocked = 0;
    const spent = hunter && (hunter.rest > .3 || hunter.stun > .3), bait = hunter && !spent && !(hunter.wind > 0) && (blocked += DT) > 45 && Mechanics.findGridRoute(level.grid, player, hunter).path.length > 0;
    if (hunter) fleeing = !spent && !bait && reach(hunter) < (fleeing ? 5 : 2.4);
    // Franchir le seuil termine le chapitre : on le contourne tant qu'il reste autre chose à prendre.
    const exitless = level.grid.map((row, y) => row.map((cell, x) => goal !== level.exit && reach(level.exit) > .72 && x === Math.floor(level.exit.x) && y === Math.floor(level.exit.y) ? 1 : cell));
    const route = (target, grid = hunter && !spent && !bait ? level.grid.map((row, y) => row.map((cell, x) => Math.hypot(x + .5 - hunter.x, y + .5 - hunter.y) < 1.6 && reach({ x: x + .5, y: y + .5 }) > .8 ? 1 : cell)) : exitless) => Mechanics.findGridRoute(grid, player, target).path;
    const left = type => level.objects.filter(object => object.type === type && !object.done);
    // Un objet derrière un voile encore fermé n'est pas un but.
    const nearest = list => list.sort((a, b) => a.route - b.route)[0];
    const routed = list => list.map(object => Object.assign(object, { route: route(object).length || 999 })).filter(object => object.route < 999);
    if (!goal || goal.done || planned !== game.chapterIndex + game.objectiveCount || tick % 6 === 0 && !fleeing) {
    planned = game.chapterIndex + game.objectiveCount;
    if (!game.objectiveComplete && level.sequence?.length) goal = level.objects.find(object => object.type === level.kind && object.sequenceSlot === level.sequence[game.objectiveCount]);
    // Comme une personne : suivre le rayon jusqu'au mécanisme qu'il touche.
    else if (!game.objectiveComplete) goal = level.objects.find(object => object.id === game.beam.target);
    if (player.battery < 45) goal = nearest(routed(left('oil'))) || goal;
    if (game.objectiveComplete) goal = nearest(routed(left('archive'))) || level.exit;
    }
    const boss = level.finale && game.objectiveComplete && level.enemies.find(enemy => enemy.type === 'pharaoh' && enemy.alive);
    if (boss) { goal = boss; want = 'focus'; }
    if (!novice && ['mirror', 'finalMirror'].includes(goal.type) && !goal.revealed) want = 'sweep';

    if (bait) goal = hunter;
    else if (goal === hunter) goal = null;
    if (hunter && !goal) { planned = -1; goal = level.objects.find(object => object.id === game.beam.target); }
    if (hunter && fleeing) {
      const refuge = [level.start, level.exit, ...level.objects].map(({ x, y }) => ({ x, y })).filter(point => route(point, level.grid).length).map(point => ({ point, gap: Math.hypot(point.x - hunter.x, point.y - hunter.y), steps: route(point).length || 12 + route(point, level.grid).length })).filter(item => item.gap > 6).sort((a, b) => b.gap - b.steps * .5 - a.gap + a.steps * .5)[0];
      if (refuge && tick % 30 === 0 || goal.id === hunter.id) goal = refuge?.point || goal;
      held.add('ShiftLeft');
      // Acculé : le magnésium fige même le Pharaon une seconde, le temps de passer.
      if (reach(hunter) < 1 && !(hunter.stun > 0) && player.flashes > 0 && sees(hunter)) pressed.add('Space');
    }
    const threat = level.enemies.filter(enemy => enemy.alive && sees(enemy) && (enemy.type !== 'pharaoh' || game.objectiveComplete)).sort((a, b) => reach(a) - reach(b))[0];
    const waiting = goal && !fleeing && goal !== level.exit && goal !== boss && reach(goal) < 1.2 && sees(goal);
    if (threat && !fleeing && reach(threat) < 4.5 && !game.ritual && game.challenge?.type !== 'memory') {
      // Brûler la menace, reculer si elle colle, magnésium en dernier recours.
      aim = threat;
      if (reach(threat) < 1.6 && Math.abs(wrap(Math.atan2(threat.y - player.y, threat.x - player.x) - player.a)) < .4) held.add('KeyS');
      // Dos au mur, reculer ne sert plus : on se décale du côté le plus dégagé.
      if (cornered > 0) {
        const free = side => { let far = 0; while (far < 4 && !game.wall(player.x + Math.cos(player.a + side) * far, player.y + Math.sin(player.a + side) * far)) far += .2; return far; };
        if (cornered === 24) dodge = free(Math.PI / 2) > free(-Math.PI / 2) ? 'KeyD' : 'KeyA';
        held.delete('KeyS'); held.add(dodge); held.add('ShiftLeft');
      }
      if (reach(threat) < 1.1 && !(threat.stun > 0) && player.flashes > 0) pressed.add('Space');
      if (threat.type === 'pharaoh') want = 'focus';
    } else if (waiting) {
      aim = goal;
      if (Math.abs(wrap(Math.atan2(goal.y - player.y, goal.x - player.x) - player.a)) < .1) {
        const ready = goal.type !== level.kind || Mechanics.canOperateObjective(level.kind, aziz).ok || want === 'sweep' && aziz.mode === 'sweep';
        if (game.challenge?.type === 'memory') { if (game.callCooldown <= 0) pressed.add('KeyF'); }
        else if (ready && !game.ritual && tick % 8 === 0) pressed.add('KeyE');
      }
    } else {
      if (tick % 6 === 0 || !path.length) path = route(goal);
      if (!path.length) path = route(goal, level.grid);
      // La case occupée fait partie du chemin : y revenir ferait osciller.
      while (path.length && (reach(path[0]) < .15 || path.length > 1 && reach(path[1]) < 1.02 && Math.min(Math.abs(path[1].x - player.x), Math.abs(path[1].y - player.y)) < .25)) path.shift();
      walk = path[0] || goal;
      aim = walk;
    }
    if (game.challenge?.type === 'veil') { if (game.signalCooldown <= 0) pressed.add('KeyC'); }
    else if (aziz.mode !== want && !game.ritual && !game.challenge && game.elapsed - game.lastSignal > 1.5) pressed.add('KeyC');
    if (!game.challenge && (novice ? game.nod.state === 'asleep' : aziz.wake < 45 || game.nod.state !== 'awake') && game.callCooldown <= 0) pressed.add('KeyF');
    const lamp = !thrifty || !aziz.inRay && level.enemies.some(enemy => enemy.alive && reach(enemy) < 6);
    if (player.lampOn !== lamp && player.battery > 0) pressed.add('KeyL');

    const turn = wrap(Math.atan2(aim.y - player.y, aim.x - player.x) - player.a);
    game.input.turn = Math.max(-.16, Math.min(.16, turn)) / SENSITIVITY;
    if (walk && Math.abs(turn) < .35) held.add('KeyW');
    if (novice && walk) held.add('ShiftLeft');
    game.update(DT);
    time += DT; tick++;
    if (chapter === game.chapterIndex) {
      lows.lowBattery = Math.min(lows.lowBattery, Math.round(game.player.battery));
      lows.lowWake = Math.min(lows.lowWake, Math.round(game.aziz.wake));
      lows.lowHealth = Math.min(lows.lowHealth, Math.round(game.player.health));
      if (!game.player.lampOn) lows.dark += DT;
      if (game.aziz.asleep) lows.asleep += DT;
    }
    if (chapter !== game.chapterIndex || game.mode === 'ending') report.push(before);
    cornered = held.has('KeyS') && Math.hypot(game.player.x - at.x, game.player.y - at.y) < .02 ? 24 : cornered - 1;
    closed = walk && !path.length ? closed + DT : 0;
    stuck = walk && path.length && Math.hypot(game.player.x - at.x, game.player.y - at.y) < .001 ? stuck + DT : 0;
    // Sans chemin, on attend devant la herse : après un sommeil, le rayon retraverse tout le temple.
    assert.ok(stuck < 6 && closed < 20, `bloqué dans ${level.id} vers ${goal.id || 'sortie'} en ${player.x.toFixed(2)},${player.y.toFixed(2)}`);
  }
  return { game, report, time };
}
