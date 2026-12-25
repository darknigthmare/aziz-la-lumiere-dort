(function(root, factory) {
  const mechanics = factory();
  if (typeof module === 'object' && module.exports) module.exports = mechanics;
  if (root) root.AZIZ_MECHANICS = mechanics;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
  const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

  const PROJECTOR_MODES = Object.freeze({
    sweep: Object.freeze({
      id: 'sweep',
      label: 'Balayage',
      description: 'Repère les glyphes et couvre les couloirs.',
      cone: 0.72,
      range: 10.5,
      power: 0.72,
      wakeCost: 0.84,
      tint: '#d8aa62'
    }),
    focus: Object.freeze({
      id: 'focus',
      label: 'Focalisé',
      description: 'Charge les sceaux et brûle les présences.',
      cone: 0.30,
      range: 12.5,
      power: 1.42,
      wakeCost: 1.16,
      tint: '#ffe0a0'
    }),
    shelter: Object.freeze({
      id: 'shelter',
      label: 'Rempart',
      description: 'Protège à courte portée, au prix de la vigilance.',
      cone: 1.08,
      range: 5.4,
      power: 0.48,
      wakeCost: 1.34,
      tint: '#c88d52'
    })
  });
  const PROJECTOR_ORDER = Object.freeze(['sweep', 'focus', 'shelter']);

  function normalizeMode(mode) {
    return typeof mode === 'string' && PROJECTOR_ORDER.includes(mode) ? mode : 'sweep';
  }

  function nextProjectorMode(mode) {
    const index = PROJECTOR_ORDER.indexOf(normalizeMode(mode));
    return PROJECTOR_ORDER[(index + 1) % PROJECTOR_ORDER.length];
  }

  function projectorLink(aziz = {}) {
    const wake = clamp(finite(aziz.wake, 0), 0, 100);
    const trust = clamp(finite(aziz.trust, 50), 0, 100);
    const corruption = clamp(finite(aziz.corruption, 0), 0, 100);
    const sync = clamp(finite(aziz.sync, 30), 0, 100);
    return clamp(wake * 0.54 + trust * 0.24 + sync * 0.28 - corruption * 0.34, 0, 100);
  }

  function projectorState(aziz = {}) {
    const mode = PROJECTOR_MODES[normalizeMode(aziz.mode)];
    const link = projectorLink(aziz);
    return Object.freeze({
      ...mode,
      // Aziz qui pique du nez laisse faiblir le faisceau ; réveillé en sursaut, il le pousse trop fort.
      // Dans le rayon, le joueur en renvoie une part plus vive devant lui.
      power: mode.power * clamp(finite(aziz.dim, 1), 0, 2) * (aziz.inRay === true ? 1.35 : 1),
      link,
      online: finite(aziz.wake, 0) > 0 && link >= 8 && aziz.asleep !== true,
      stable: link >= 34,
      compromised: finite(aziz.corruption, 0) >= 62
    });
  }

  // Part d'assoupissement accumulée par seconde : rare quand il est frais, pressante quand il est épuisé.
  function nodRate(wake) {
    return 1 / 95 + clamp((80 - finite(wake, 0)) / 80, 0, 1) / 16;
  }

  function objectiveRule(kind) {
    const rules = {
      seal: { mode: 'focus', minLink: 30, duration: 2.4, type: 'channel' },
      mirror: { mode: 'focus', minLink: 24, duration: 0, type: 'align' },
      echo: { mode: 'sweep', minLink: 18, duration: 0, type: 'sequence' },
      memory: { mode: 'sweep', minLink: 28, duration: 0, type: 'response' },
      pylon: { mode: 'focus', minLink: 34, duration: 0, type: 'sequence' },
      finalMirror: { mode: 'focus', minLink: 42, duration: 0, type: 'align' }
    };
    return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(rules, kind)
      ? rules[kind]
      : { mode: 'sweep', minLink: 0, duration: 0, type: 'instant' };
  }

  function canOperateObjective(kind, aziz = {}) {
    const rule = objectiveRule(kind);
    const projector = projectorState(aziz);
    return {
      ok: projector.online && projector.link >= rule.minLink && projector.id === rule.mode,
      rule,
      projector
    };
  }

  function tensionTarget(state = {}) {
    const chapter = clamp(finite(state.chapterIndex, 0) / 5, 0, 1);
    const progress = clamp(finite(state.objectiveRatio, 0), 0, 1);
    const danger = clamp(finite(state.danger, 0), 0, 1);
    const wakeLoss = 1 - clamp(finite(state.wake, 100) / 100, 0, 1);
    const healthLoss = 1 - clamp(finite(state.health, 100) / 100, 0, 1);
    const resourceLoss = 1 - clamp(finite(state.battery, 100) / 100, 0, 1);
    const surge = clamp(finite(state.surge, 0), 0, 1);
    const grace = clamp(finite(state.grace, 0) / 12, 0, 1);
    const raw = 0.08 + chapter * 0.14 + progress * 0.18 + danger * 0.36 + wakeLoss * 0.17 + healthLoss * 0.14 + resourceLoss * 0.08 + surge * 0.2;
    return clamp(raw * (1 - grace * 0.62), 0.03, 1);
  }

  function endingKey(aziz = {}, campaign = {}) {
    const trust = clamp(finite(aziz.trust, 0), 0, 100);
    const corruption = clamp(finite(aziz.corruption, 100), 0, 100);
    const responses = Math.max(0, finite(campaign.correctResponses, 0));
    const errors = Math.max(0, finite(campaign.puzzleErrors, 0));
    if (trust >= 72 && corruption < 34 && responses >= 2 && errors <= 7) return 'true_dawn';
    if (trust >= 52 && corruption < 68) return 'guardian';
    if (corruption < 78 || trust >= 38) return 'false_light';
    return 'eternal_sleep';
  }

  // Seuils de l'Aube véritable, montrés dans le bilan : une fin ne doit jamais sembler arbitraire.
  function endingReport(aziz = {}, campaign = {}) {
    return [
      { label: 'confiance', value: Math.floor(finite(aziz.trust, 0)), rule: 'au moins 72', ok: finite(aziz.trust, 0) >= 72 },
      { label: 'corruption', value: Math.ceil(finite(aziz.corruption, 100)), rule: 'moins de 34', ok: finite(aziz.corruption, 100) < 34 },
      { label: 'réponses justes', value: finite(campaign.correctResponses, 0), rule: 'au moins 2', ok: finite(campaign.correctResponses, 0) >= 2 },
      { label: 'erreurs d’énigme', value: finite(campaign.puzzleErrors, 0), rule: '7 au plus', ok: finite(campaign.puzzleErrors, 0) <= 7 }
    ];
  }

  // Une seule définition de la lumière : les deux rendus dessinent exactement ce qui brûle et révèle.
  const LAMP = Object.freeze({ cone: .31, range: 5.8 });
  function spotlight(angle, distance, { cone, range }) {
    return angle < cone && distance < range ? clamp(1 - distance / (range + .4), 0, 1) : 0;
  }

  // Lien faible : le projecteur se coupe par à-coups. Sans flashs, la perte moyenne remplace les coupures.
  function steadiness(link, elapsed, still = false) {
    return link >= 28 ? 1 : still ? .8 : Math.floor(elapsed * 9) % 5 === 0 ? 0 : 1;
  }

  // Recherche cardinale bornée : les centres de cases évitent les diagonales
  // coupant les coins. Le moteur conserve la route entre deux perceptions.
  function findGridRoute(grid, from, to, maxVisited = 768) {
    const h = grid?.length || 0, w = grid?.[0]?.length || 0;
    const result = { path: [], visited: 0 };
    if (!w || !h || w * h > 4096 || ![from?.x, from?.y, to?.x, to?.y].every(Number.isFinite)) return result;
    const sx = Math.floor(from.x), sy = Math.floor(from.y), tx = Math.floor(to.x), ty = Math.floor(to.y);
    const walkable = (x, y) => x >= 0 && y >= 0 && x < w && y < h && grid[y]?.[x] === 0;
    if (!walkable(sx, sy) || !walkable(tx, ty)) return result;
    const limit = Math.trunc(clamp(finite(maxVisited, 768), 1, 768));
    const origin = sy * w + sx, target = ty * w + tx;
    const previous = new Int32Array(w * h).fill(-1), queue = new Int32Array(w * h);
    previous[origin] = origin;
    queue[0] = origin;
    let head = 0, tail = 1, found = false;
    while (head < tail && result.visited < limit) {
      const current = queue[head++];
      result.visited++;
      if (current === target) { found = true; break; }
      const x = current % w, y = Math.floor(current / w);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const nx = x + dx, ny = y + dy, next = ny * w + nx;
        if (!walkable(nx, ny) || previous[next] !== -1) continue;
        previous[next] = current;
        queue[tail++] = next;
      }
    }
    if (!found) return result;
    let current = target;
    while (true) {
      result.path.push({ x: current % w + .5, y: Math.floor(current / w) + .5 });
      if (current === origin) break;
      current = previous[current];
    }
    result.path.reverse();
    return result;
  }

  // Nord, est, sud, ouest : même ordre que l'orientation des miroirs.
  const HEADINGS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);

  // Trajet du rayon entre deux points : couloirs droits préférés, un relais par virage.
  // « heading » impose la direction de départ, celle que donne un miroir bien orienté.
  function traceBeam(level, from, to, heading = -1) {
    const { grid, w, h } = level, cell = point => Math.floor(point.y) * w + Math.floor(point.x);
    const busy = new Set([level.start, level.exit, ...level.objects].map(cell));
    const origin = cell(from), target = cell(to);
    const cost = new Float64Array(w * h * 4).fill(Infinity), previous = new Int32Array(w * h * 4).fill(-1), open = [];
    for (let side = 0; side < 4; side++) if (heading < 0 || side === heading) { cost[origin * 4 + side] = 0; open.push(origin * 4 + side); }
    let last = -1;
    while (open.length) {
      let best = 0;
      for (let index = 1; index < open.length; index++) if (cost[open[index]] < cost[open[best]]) best = index;
      const state = open.splice(best, 1)[0], at = state >> 2, side = state & 3;
      if (at === target) { last = state; break; }
      for (let turn = 0; turn < 4; turn++) {
        // Ni demi-tour, ni virage au-dessus d'un objet.
        if (turn !== side && (at === origin || (turn + 2) % 4 === side || busy.has(at))) continue;
        const x = at % w + HEADINGS[turn][0], y = Math.floor(at / w) + HEADINGS[turn][1];
        if (grid[y]?.[x] !== 0) continue;
        const next = (y * w + x) * 4 + turn, price = cost[state] + 1 + (turn !== side ? 9 : 0) + (busy.has(next >> 2) && next >> 2 !== target ? 12 : 0);
        if (price >= cost[next]) continue;
        if (cost[next] === Infinity) open.push(next);
        cost[next] = price; previous[next] = state;
      }
    }
    if (last < 0) return [];
    const points = [{ x: to.x, y: to.y }];
    for (let state = last; previous[state] >= 0; state = previous[state]) {
      const before = previous[state];
      if ((before & 3) !== (state & 3) || (before >> 2) === origin) points.push({ x: (before >> 2) % w + .5, y: Math.floor((before >> 2) / w) + .5 });
    }
    return points.reverse();
  }

  // Le réseau d'un chapitre : de la voûte au premier mécanisme, puis de l'un à l'autre, puis jusqu'à la sortie.
  function planBeam(level, source) {
    const steps = level.objects.filter(object => object.type === level.kind);
    const chain = level.sequence ? level.sequence.map(slot => steps.find(object => object.sequenceSlot === slot)) : steps;
    const stops = [source, ...chain, level.exit];
    const relays = {};
    const legs = stops.slice(1).map((stop, index) => traceBeam(level, stops[index], stop, index && level.mechanic === 'align' ? chain[index - 1].targetOrientation : -1));
    // Un relais de cuivre a deux faces : la lumière prise par l'une repart par l'autre.
    const side = (a, b) => HEADINGS.findIndex(([dx, dy]) => dx === Math.sign(b.x - a.x) && dy === Math.sign(b.y - a.y));
    for (const leg of legs) for (let index = 1; index < leg.length - 1; index++) relays[Math.floor(leg[index].y) * level.w + Math.floor(leg[index].x)] = [side(leg[index], leg[index - 1]), side(leg[index], leg[index + 1])];
    return { chain: chain.map(object => object.id), legs, relays };
  }

  // Rayon dévié : il file droit, tourne aux relais, repart des autres miroirs et meurt sur un mur ou une herse fermée.
  function strayBeam(level, relays, object, heading) {
    const mirrors = level.objects.filter(item => item !== object && item.type === object.type);
    let x = Math.floor(object.x), y = Math.floor(object.y), turn = heading;
    const points = [], seen = new Set();
    for (;;) {
      const [dx, dy] = HEADINGS[turn], cell = level.grid[y + dy]?.[x + dx];
      if (cell !== 0 || seen.has((y * level.w + x) * 4 + turn)) {
        points.push({ x: x + .5 + dx * .47, y: y + .5 + dy * .47 });
        return { points, turn, gate: cell === 4 };
      }
      seen.add((y * level.w + x) * 4 + turn);
      x += dx; y += dy;
      const mirror = mirrors.find(item => Math.floor(item.x) === x && Math.floor(item.y) === y), sides = relays[y * level.w + x], face = sides ? sides.indexOf((turn + 2) % 4) : -1;
      const next = mirror ? mirror.orientation : face < 0 ? turn : sides[1 - face];
      if (next !== turn) { points.push({ x: x + .5, y: y + .5 }); turn = next; }
    }
  }

  // Conduits de cuivre. Puits : un par pierre, depuis la margelle. Palais : une rainure mène d'un pylône au suivant, sous le futur rayon.
  function planConduits(level, beam) {
    if (level.kind === 'pylon') return beam.chain.map((id, index) => ({ id, slot: 3 + level.sequence[index], points: beam.legs[index] }));
    const well = level.decor.find(item => item.type === 'well');
    return !well ? [] : level.objects.filter(item => item.type === level.kind).map((stone, slot) => ({ id: stone.id, slot, points: traceBeam(level, well, stone, [1, 3, 2][slot]) }));
  }

  // Un appel coûte d'autant plus de confiance qu'Aziz tenait bien ; la rassurer rapporte de moins en moins.
  const callCost = wake => wake < 28 ? .9 : -clamp((finite(wake, 0) - 28) / 36, .2, 2);
  const trustGain = (amount, trust) => amount * clamp((100 - finite(trust, 0)) / 50, 0, 1);

  const COUNTS = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
  const times = count => `${COUNTS[count] || count} fois`;
  const capital = text => text[0].toUpperCase() + text.slice(1);

  // L'épilogue ne raconte que ce qui a été joué ; il lit la fin choisie par endingKey et ne la change jamais.
  function epilogue(key, closing, aziz = {}, campaign = {}, events = {}, archives = 0) {
    const count = name => Math.max(0, Math.floor(finite(campaign[name], 0)));
    const errors = count('puzzleErrors'), wakes = count('revives'), deaths = count('deaths'), burnt = count('rayKills');
    const responses = events.responses || [], veils = responses.filter(id => id.startsWith('veil:')).length;
    const memories = ['le jasmin', 'le cerf-volant', 'la berceuse', 'la lampe'].filter((name, index) => responses.some(id => id.startsWith('memory:') && id.endsWith(`-${index + 1}`)));
    const failed = endingReport(aziz, campaign).find(item => !item.ok)?.label;
    const cause = {
      confiance: 'Mais Aziz ne reconnaît plus tout à fait votre code.',
      corruption: 'Mais quelque chose tourne la manivelle avec Aziz.',
      'réponses justes': 'Mais trop de voix sont restées sans réponse.',
      'erreurs d’énigme': 'Mais trop de salles se sont réveillées sur votre passage.'
    }[failed];
    return [
      [
        !errors ? 'Pas un miroir forcé, pas une pierre touchée avant son heure : le temple ne vous a pas entendu venir.' : `${capital(times(errors))}, vous avez forcé le cuivre ou brisé le rythme, et le temple a compté.`,
        memories.length ? `Dans la chambre des dormeurs, vous avez rendu à Aziz ${memories.length > 1 ? `${memories.slice(0, -1).join(', ')} et ${memories.at(-1)}` : memories[0]}.` : '',
        veils ? `${capital(times(veils))}, une voix a pris la sienne ; vous avez répondu par le signal, jamais par son nom.` : 'Votre signal n’a démasqué aucune fausse voix.'
      ],
      [
        !wakes ? 'Vous n’avez jamais eu à le tirer du sommeil.' : `${capital(times(wakes))}, un appel ou une cloche l’a rendu à la manivelle.`,
        burnt ? `${capital(times(burnt))}, le rayon a défait ce qui vous attendait dans l’ombre.` : '',
        !deaths ? 'Le noir ne vous a pas pris.' : `${capital(times(deaths))}, le noir vous a pris, et le rayon vous a rendu au dernier seuil éclairé.`,
        archives ? `Votre carnet garde ${archives > 1 ? `${archives} archives` : 'une archive'} de ceux qui n’avaient personne là-haut.` : 'Votre carnet ne garde aucune archive de ceux qui vous ont précédé.'
      ],
      ['Quatre contre-jours se sont croisés sur le souverain sans ombre, et il s’est ouvert.', key === 'true_dawn' ? '' : cause || '', closing]
    ].map(part => part.filter(Boolean).join(' ')).join('\n');
  }

  function segmentDistance(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, along = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(a.x + dx * along - x, a.y + dy * along - y);
  }

  function angleDelta(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(finite(seconds, 0)));
    const minutes = Math.floor(total / 60);
    return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  return Object.freeze({
    PROJECTOR_MODES,
    PROJECTOR_ORDER,
    clamp,
    normalizeMode,
    nextProjectorMode,
    projectorLink,
    projectorState,
    nodRate,
    objectiveRule,
    canOperateObjective,
    tensionTarget,
    endingKey,
    findGridRoute,
    endingReport,
    HEADINGS,
    planBeam,
    strayBeam,
    planConduits,
    callCost,
    trustGain,
    epilogue,
    LAMP,
    spotlight,
    steadiness,
    segmentDistance,
    angleDelta,
    formatDuration
  });
});
