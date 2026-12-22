// Le jeu : chapitres, règles, menaces, rayon, affichage et repli Canvas.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const Data = window.AZIZ_DATA;
  const Mechanics = window.AZIZ_MECHANICS;
  const Visuals = window.AZIZ_VISUALS;
  const Atmosphere = window.AZIZ_ATMOSPHERE;
  const Renderer = window.AZIZ_RENDERER?.Renderer;
  const { clamp, angleDelta, projectorState, nextProjectorMode, canOperateObjective, tensionTarget, endingKey, formatDuration } = Mechanics;
  const { $, clone, ORIENTATIONS, TOWARD, actionKeys, actionCodes, actionLabel, DEFAULT_PROFILE, DEFAULT_STATS, DEFAULT_CHAPTER_STATS, finite, bounded, DIFFICULTY_ORDER, knownDifficulty, emptyCampaignEvents } = window.AZIZ_PROFILE;

  // Conduits du Puits (0 à 2), puis rainures du Palais (pylônes I à V) : couleur, nom, voix.
  const CONDUITS = [
    { color: '#63c9c4', name: Texts.conduitDuSouffleSaPierre, tone: 262, length: 1.5, wave: 'sine' },
    { color: '#b9a7e0', name: Texts.conduitDuSilenceSaPierre, tone: 87, length: 2.2, wave: 'sine' },
    { color: '#ffc65a', name: Texts.conduitDuSoleilSaPierre, tone: 392, length: .9, wave: 'triangle' },
    ...Visuals.PYLON_COLORS.map((color, index) => ({ color, name: Texts.rainureDuPyloneIl(['I', 'II', 'III', 'IV', 'V'][index]), tone: [196, 220, 262, 294, 330][index], length: 1.2, wave: 'triangle' }))
  ];

  // Rappels vers les menus, remplis par interface.js.
  const ui = { syncModalState() {}, updateContinueButton() {}, openPanel() {}, closePanel() {} };

  class Game {
    constructor(canvas, storage, profile, input, audio) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      this.storage = storage;
      this.profile = profile;
      this.input = input;
      this.audio = audio;
      this.mode = 'title';
      this.last = performance.now();
      this.elapsed = 0;
      this.toastTimer = 0;
      this.voiceFallbackTimer = 0;
      this.saveClock = 0;
      this.stats = clone(DEFAULT_STATS);
      this.chapterStats = clone(DEFAULT_CHAPTER_STATS);
      this.director = { pressure: .08, grace: 10, surge: 0, nextEvent: 18 };
      this.callCooldown = 0;
      this.signalCooldown = 0;
      this.lastSignal = -99;
      this.stepClock = 0;
      this.hitClock = 0;
      this.flashTime = 0;
      this.ritual = null;
      this.challenge = null;
      this.noiseEvent = null;
      this.depth = new Float32Array(0);
      this.createRenderer();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    // « Économie » garde le rendu Canvas ; les autres niveaux utilisent WebGL2 s'il existe.
    createRenderer() {
      const quality = this.profile.options.quality;
      if (this.rendererQuality === quality && !this.gpu?.failed) return;
      this.rendererQuality = quality;
      const settings = { quality, automatic: quality === 'auto', mobile: innerWidth < 760 || this.input.touchEnabled };
      if (quality === 'low' || !Renderer) { this.gpu?.dispose(); this.gpu = null; }
      else if (this.gpu && !this.gpu.failed) this.gpu.configure(settings);
      else {
        try { this.gpu = Renderer.create(settings); }
        catch (error) { console.warn('AZIZ : WebGL2 indisponible, rendu Canvas utilisé.', error); this.gpu = null; }
      }
    }

    start(index = 0, save = null) {
      this.loadChapter(index, save, true);
      $('#title-screen').classList.remove('active');
      $('#game-screen').classList.add('active');
      this.canvas.focus();
    }

    loadChapter(index, candidate = null, announce = true) {
      this.input.reset();
      const state = candidate ? this.storage.normalizeSave(candidate) : null;
      this.level = clone(Data.CHAPTERS[index]);
      this.chapterIndex = index;
      this.mode = 'playing';
      if (state?.difficulty) this.profile.difficulty = state.difficulty;
      this.campaignDifficulty = state?.campaignDifficulty || { started: this.profile.difficulty, lowest: this.profile.difficulty, fromStart: index === 0 && !candidate };
      this.campaignEvents = state?.campaignEvents || emptyCampaignEvents();
      this.trackDifficulty();
      const basePlayer = { x: this.level.start.x, y: this.level.start.y, a: this.level.start.a, health: 100, battery: 100, flashes: 3, lampOn: true, calm: 100 };
      this.player = { ...basePlayer, ...(state?.player || {}) };
      this.aziz = { wake: 100, trust: 50, corruption: 0, sync: 35, mode: 'sweep', ...(state?.aziz || {}) };
      this.stats = { ...clone(DEFAULT_STATS), ...(state?.stats || {}) };
      if (!this.stats.startedAt) this.stats.startedAt = Date.now();
      this.chapterStats = { ...clone(DEFAULT_CHAPTER_STATS), ...(state?.chapterStats || {}) };
      this.completedIds = new Set(state?.completedIds || []);
      const objectStates = state?.objectStates || {};
      for (const object of this.level.objects) {
        const saved = objectStates[object.id];
        if (saved) Object.assign(object, saved);
        object.done = object.done === true || this.completedIds.has(object.id);
        if (object.done || object.revealed) this.recordDiscovery(object, false);
      }
      const enemyStates = new Map((state?.enemyStates || []).map(enemy => [enemy.id, enemy]));
      for (const enemy of this.level.enemies) {
        const saved = enemyStates.get(enemy.id);
        if (saved) Object.assign(enemy, saved);
        enemy.alive = enemy.alive !== false && enemy.health > 0;
      }
      this.objectiveCount = this.level.objects.filter(object => object.type === this.level.kind && object.done).length;
      this.objectiveComplete = this.objectiveCount >= this.level.target;
      this.elapsed = state?.elapsed || 0;
      this.pitch = 0;
      this.wade = this.inWater(this.player.x, this.player.y) ? 1 : 0;
      this.roof = Atmosphere?.createRoof(this.level) || null;
      this.lastThunder = -1;
      // Le rayon d'Aziz entre par la première brèche et progresse de mécanisme en mécanisme jusqu'à la sortie.
      const shaft = this.roof?.holes[0] || this.level.start;
      this.beam = { ...Mechanics.planBeam(this.level, { x: Math.floor(shaft.x) + .5, y: Math.floor(shaft.y) + .5 }), front: Infinity, segments: [], target: null };
      const corners = new Map();
      for (const leg of this.beam.legs) leg.slice(1, -1).forEach((point, index) => {
        const before = leg[index], after = leg[index + 2];
        corners.set(`${point.x}:${point.y}`, { ...point, type: 'relay', facing: Math.atan2(Math.sign(before.y - point.y) + Math.sign(after.y - point.y), Math.sign(before.x - point.x) + Math.sign(after.x - point.x)) });
      });
      (this.level.decor ||= []).push(...corners.values());
      // Miroirs : là où un mauvais reflet frappe le mur, un œil gravé regarde la bonne direction.
      if (this.level.mechanic === 'align') for (const mirror of this.level.objects.filter(object => object.type === this.level.kind)) for (let heading = 0; heading < 4; heading++) {
        if (heading === mirror.targetOrientation) continue;
        const { points, turn } = Mechanics.strayBeam(this.level, this.beam.relays, mirror, heading), spot = points.at(-1);
        const facing = turn + 2 & 3, gaze = (mirror.targetOrientation - facing + 4) % 4;
        if (!this.level.decor.some(item => item.type === 'eye' && Math.hypot(item.x - spot.x, item.y - spot.y) < .1)) this.level.decor.push({ ...spot, type: 'eye', facing: facing * Math.PI / 2 - Math.PI / 2, orientation: gaze });
      }
      // Chaque conduit court jusqu'à son mécanisme, sous une enseigne visible de loin.
      const paved = new Set();
      this.level.conduits = Mechanics.planConduits(this.level, this.beam);
      for (const { id, slot, points } of this.level.conduits) {
        // Au Palais, la pointe du pylône cacherait l'enseigne : elle pend à côté, hors du rayon et de ses relais.
        const stone = this.level.objects.find(object => object.id === id), free = ([dx, dy]) => this.level.grid[Math.floor(stone.y + dy)][Math.floor(stone.x + dx)] === 0 &&
          !this.beam.legs.some(leg => leg.some((to, index) => index && Mechanics.segmentDistance(stone.x + dx, stone.y + dy, leg[index - 1], to) < .3));
        const [dx, dy] = slot > 2 && Mechanics.HEADINGS.find(free) || [0, 0];
        this.level.decor.push({ x: stone.x + dx * .7, y: stone.y + dy * .7, type: 'emblem', orientation: slot, stone: id });
        points.slice(1).forEach((to, index) => {
          const from = points[index], length = Math.hypot(to.x - from.x, to.y - from.y);
          for (let at = 0; at < length; at++) {
            const along = (at + (index || at ? .5 : .54)) / length, x = from.x + (to.x - from.x) * along, y = from.y + (to.y - from.y) * along, key = `${x.toFixed(1)}:${y.toFixed(1)}`;
            // Deux rainures sur la même dalle : la première posée reste.
            if (paved.has(key)) continue;
            paved.add(key);
            this.level.decor.push({ x, y, type: 'conduit', orientation: slot, stone: id, facing: Math.atan2(to.y - from.y, to.x - from.x) });
          }
        });
      }
      // Les herses se ferment après le calcul du trajet et de la voûte, qui lisent le plan ouvert.
      this.level.roof = this.roof;
      for (const gate of this.level.gates || []) this.level.grid[Math.floor(gate.y)][Math.floor(gate.x)] = 4;
      this.explored = new Set(state?.explored || []);
      this.exploredFrom = null;
      this.campaignElapsed = state?.campaignElapsed || 0;
      this.director = { pressure: .08 + index * .025, grace: 10, surge: 0, nextEvent: this.elapsed + 18 };
      this.ritual = null;
      this.challenge = null;
      this.noiseEvent = null;
      this.callCooldown = 0;
      this.nod = { state: 'awake', clock: 0, time: 0, burst: 0, count: 0 };
      this.nextThreatCue = 0;
      this.nextVoice = 0;
      this.wellRead = false;
      this.replyUntil = 0;
      this.shifts = {};
      this.threatCueRemaining = 0;
      this.audio.resetTimeline?.();
      this.voiceFallbackTimer = 0;
      $('#voice-fallback').classList.remove('visible');
      $('#voice-fallback').textContent = '';
      this.signalCooldown = 0;
      this.lastSignal = -99;
      this.saveClock = 0;
      this.profile.visited = [...new Set([...this.profile.visited, this.level.id])];
      this.unlock('cartographe', this.profile.visited.length === 6);
      this.storage.saveProfile(this.profile);
      if (this.gpu?.failed) this.createRenderer();
      this.resize(true);
      this.updateBeam(0);
      // Une ancienne sauvegarde peut se trouver derrière une herse encore fermée : elle repart de l'entrée.
      const { start } = this.level, home = Math.floor(this.player.x) === Math.floor(start.x) && Math.floor(this.player.y) === Math.floor(start.y);
      if (!home && !Mechanics.findGridRoute(this.level.grid, this.player, start).path.length) Object.assign(this.player, { x: start.x, y: start.y, a: start.a });
      this.explore();
      this.updateHud();
      this.checkpoint = this.snapshot();
      this.save(true);
      if (announce) this.showChapterBanner();
      this.updateTutorial();
      document.documentElement.dataset.testReady = 'true';
    }

    snapshot() {
      this.trackDifficulty();
      const objectStates = {};
      for (const object of this.level.objects) {
        objectStates[object.id] = {
          done: object.done === true,
          used: object.used === true,
          orientation: Math.trunc(object.orientation || 0),
          progress: bounded(object.progress, 0, 1, 0),
          attempts: Math.max(0, Math.trunc(object.attempts || 0)),
          revealed: object.revealed === true
        };
      }
      return {
        version: Data.VERSION,
        chapterIndex: this.chapterIndex,
        player: { ...this.player },
        aziz: { ...this.aziz },
        completedIds: [...this.completedIds],
        objectStates,
        enemyStates: this.level.enemies.map(enemy => ({
          id: enemy.id,
          x: enemy.x,
          y: enemy.y,
          health: enemy.health,
          alive: enemy.alive,
          alert: enemy.alert || 0,
          memory: enemy.memory || 0,
          eclipses: enemy.eclipses || 0,
          targetX: Number.isFinite(enemy.targetX) ? enemy.targetX : null,
          targetY: Number.isFinite(enemy.targetY) ? enemy.targetY : null,
          state: enemy.state || 'dormant'
        })),
        explored: [...(this.explored || [])],
        elapsed: this.elapsed,
        campaignElapsed: finite(this.campaignElapsed, this.elapsed),
        difficulty: this.profile.difficulty,
        campaignDifficulty: clone(this.campaignDifficulty),
        campaignEvents: clone(this.campaignEvents || emptyCampaignEvents()),
        stats: { ...this.stats },
        chapterStats: { ...this.chapterStats }
      };
    }

    transitionState(nextIndex) {
      this.trackDifficulty();
      const next = Data.CHAPTERS[nextIndex];
      return {
        version: Data.VERSION,
        chapterIndex: nextIndex,
        player: {
          x: next.start.x,
          y: next.start.y,
          a: next.start.a,
          health: clamp(this.player.health + 18, 1, 100),
          battery: clamp(this.player.battery + 24, 0, 100),
          flashes: Math.min(6, this.player.flashes + 1),
          lampOn: this.player.lampOn || this.player.battery <= 0,
          calm: clamp(this.player.calm + 25, 0, 100)
        },
        aziz: {
          ...this.aziz,
          wake: clamp(this.aziz.wake + 18, 0, 100),
          corruption: clamp(this.aziz.corruption - 1.5, 0, 100),
          sync: clamp(this.aziz.sync + 4, 0, 100)
        },
        completedIds: [],
        objectStates: {},
        enemyStates: [],
        elapsed: 0,
        campaignElapsed: finite(this.campaignElapsed, this.elapsed),
        difficulty: this.profile.difficulty,
        campaignDifficulty: clone(this.campaignDifficulty),
        campaignEvents: clone(this.campaignEvents || emptyCampaignEvents()),
        stats: { ...this.stats },
        chapterStats: clone(DEFAULT_CHAPTER_STATS)
      };
    }

    trackDifficulty() {
      const current = knownDifficulty(this.profile.difficulty) || DEFAULT_PROFILE.difficulty;
      this.campaignDifficulty ||= { started: null, lowest: current, fromStart: false };
      const previous = DIFFICULTY_ORDER.indexOf(this.campaignDifficulty.lowest);
      if (previous < 0 || DIFFICULTY_ORDER.indexOf(current) < previous) this.campaignDifficulty.lowest = current;
    }

    recordCampaignEvent(kind, id) {
      this.campaignEvents ||= emptyCampaignEvents();
      const events = this.campaignEvents[kind];
      const first = !events.includes(id);
      if (first) events.push(id);
      const counter = { objectives: 'objectives', responses: 'correctResponses', chapters: 'chaptersCompleted' }[kind];
      this.stats[counter] = events.length;
      return first;
    }

    checkpointState() {
      this.trackDifficulty();
      return {
        ...clone(this.checkpoint),
        stats: { ...this.stats },
        chapterStats: { ...this.chapterStats },
        campaignEvents: clone(this.campaignEvents || emptyCampaignEvents()),
        campaignDifficulty: clone(this.campaignDifficulty),
        difficulty: this.profile.difficulty,
        campaignElapsed: finite(this.campaignElapsed, this.elapsed)
      };
    }

    save(silent = false) {
      if (!this.level) return;
      this.storage.save(this.snapshot());
      ui.updateContinueButton();
      if (!silent) this.say(Texts.pointDeControleEnregistre, 2);
    }

    resize(force = false) {
      const quality = this.profile.options.quality;
      const scale = quality === 'low' ? .64 : quality === 'high' ? Math.min(1.25, devicePixelRatio || 1) : quality === 'ultra' ? Math.min(2, devicePixelRatio || 1) :
        (innerWidth < 760 || this.input.touchEnabled ? .72 : Math.min(1, devicePixelRatio || 1));
      const width = Math.max(160, Math.floor(innerWidth * scale));
      const height = Math.max(120, Math.floor(innerHeight * scale));
      if (force || this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
        this.depth = new Float32Array(0);
      }
    }

    wall(x, y) {
      return y < 0 || x < 0 || y >= this.level.h || x >= this.level.w || this.level.grid[Math.floor(y)]?.[Math.floor(x)] !== 0;
    }

    inWater(x, y) {
      return this.level.water?.[Math.floor(y)]?.[Math.floor(x)] === 1;
    }

    movePlayer(nextX, nextY) {
      const radius = .22;
      // Seul le côté vers lequel on avance bloque : on peut toujours s'écarter d'une colonne frôlée.
      if (!this.wall(nextX + Math.sign(nextX - this.player.x) * radius, this.player.y)) this.player.x = nextX;
      if (!this.wall(this.player.x, nextY + Math.sign(nextY - this.player.y) * radius)) this.player.y = nextY;
    }

    hasLineOfSight(fromX, fromY, toX, toY) {
      const distance = Math.hypot(toX - fromX, toY - fromY);
      const steps = Math.max(1, Math.ceil(distance / .12));
      for (let step = 1; step < steps; step++) {
        const ratio = step / steps;
        if (this.wall(fromX + (toX - fromX) * ratio, fromY + (toY - fromY) * ratio)) return false;
      }
      return true;
    }

    lightAt(x, y) {
      const dx = x - this.player.x;
      const dy = y - this.player.y;
      const distance = Math.hypot(dx, dy);
      const angle = Math.abs(angleDelta(this.player.a, Math.atan2(dy, dx)));
      const visible = this.hasLineOfSight(this.player.x, this.player.y, x, y);
      const portable = visible && this.player.lampOn && this.player.battery > 0 ? Mechanics.spotlight(angle, distance, Mechanics.LAMP) : 0;
      const projector = projectorState(this.aziz);
      const projected = visible && projector.online ? Mechanics.spotlight(angle, distance, projector) * this.steadiness(projector) * projector.power * projector.link / 100 : 0;
      return { portable, projector: projected, total: clamp(portable + projected, 0, 1.5), visible };
    }

    steadiness(projector) {
      return Mechanics.steadiness(projector.link, this.elapsed, this.profile.options?.reduceFlashes === true);
    }

    update(dt) {
      const gamepad = this.input.pollGamepad();
      if (this.mode !== 'playing') return;
      if (this.input.take(...actionCodes(this.profile, 'pause'))) {
        this.togglePause();
        return;
      }
      if (this.input.take(...actionCodes(this.profile, 'journal'))) {
        this.openJournal();
        return;
      }

      this.trackDifficulty();
      this.elapsed += dt;
      this.campaignElapsed = finite(this.campaignElapsed, 0) + dt;
      this.flashTime = Math.max(0, this.flashTime - dt * 1.68);
      this.callCooldown = Math.max(0, this.callCooldown - dt);
      this.signalCooldown = Math.max(0, this.signalCooldown - dt);
      this.hitClock = Math.max(0, this.hitClock - dt);
      this.director.grace = Math.max(0, this.director.grace - dt);
      this.director.surge = Math.max(0, this.director.surge - dt * .12);
      if (this.noiseEvent) {
        this.noiseEvent.ttl -= dt;
        if (this.noiseEvent.ttl <= 0) this.noiseEvent = null;
      }

      let forward = (this.input.down(...actionKeys(this.profile, 'forward')) ? 1 : 0) - (this.input.down(...actionKeys(this.profile, 'backward')) ? 1 : 0) - this.input.touchY - gamepad.moveY;
      let strafe = (this.input.down(...actionKeys(this.profile, 'strafeRight')) ? 1 : 0) - (this.input.down(...actionKeys(this.profile, 'strafeLeft')) ? 1 : 0) + this.input.touchX + gamepad.moveX;
      const running = this.input.down(...actionKeys(this.profile, 'run')) || gamepad.run || this.input.touchSprintActive;
      const keyboardTurn = (this.input.down(...actionKeys(this.profile, 'turnRight')) ? 1 : 0) - (this.input.down(...actionKeys(this.profile, 'turnLeft')) ? 1 : 0);
      const magnitude = Math.hypot(forward, strafe);
      if (magnitude > 1) {
        forward /= magnitude;
        strafe /= magnitude;
      }
      this.player.a += this.input.turn * this.profile.options.sensitivity + (gamepad.turn + keyboardTurn) * dt * 2.2 * this.profile.options.sensitivity;
      const look = finite(this.input.look, 0) + finite(gamepad.look, 0) * dt * 1.6;
      this.pitch = clamp(finite(this.pitch, 0) + look * this.profile.options.sensitivity, -.6, .75);
      // Sans souris, le regard revient à l'horizon pendant la marche.
      if (!look && magnitude > .08 && this.input.lastDevice !== 'mouse') this.pitch *= Math.exp(-dt * 1.4);
      // Traverser un bassin raccourcit le chemin, mais ralentit et s'entend de plus loin.
      const wading = this.inWater(this.player.x, this.player.y);
      this.wade = finite(this.wade, 0) + ((wading ? 1 : 0) - finite(this.wade, 0)) * Math.min(1, dt * 6);
      const speed = 2.08 * (running ? 1.58 : 1) * (wading ? .8 : 1) * dt;
      if (magnitude > .08) {
        this.movePlayer(
          this.player.x + (Math.cos(this.player.a) * forward + Math.cos(this.player.a + Math.PI / 2) * strafe) * speed,
          this.player.y + (Math.sin(this.player.a) * forward + Math.sin(this.player.a + Math.PI / 2) * strafe) * speed
        );
        this.stepClock -= dt;
        if (this.stepClock <= 0) {
          this.audio.step(running, wading);
          this.emitNoise((running ? 6.2 : 2.5) * (wading ? 1.4 : 1), running ? 1.1 : .45);
          this.stepClock = running ? .31 : .56;
        }
      }

      if (this.input.take(...actionCodes(this.profile, 'interact'))) this.interact();
      if (this.input.take(...actionCodes(this.profile, 'call'))) this.callAziz();
      if (this.input.take(...actionCodes(this.profile, 'signal'))) this.signalAziz();
      if (this.input.take(...actionCodes(this.profile, 'flash'))) this.flash();
      if (this.input.take(...actionCodes(this.profile, 'lamp'))) {
        if (this.player.battery <= 0) this.say(Texts.laLampePlusHuile, 1.6);
        else {
          this.player.lampOn = !this.player.lampOn;
          this.audio.tone(118, .08, 'square', .045);
        }
      }

      this.updateRitual(dt);
      this.updateChallenge(dt);
      const difficulty = Data.DIFFICULTIES[this.profile.difficulty];
      const projector = projectorState(this.aziz);
      const wakeDrain = (.43 + this.chapterIndex * .075) * difficulty.wake * Mechanics.PROJECTOR_MODES[this.aziz.mode].wakeCost;
      // Aziz ne fatigue pas avant d'avoir montré ce que coûte la lumière.
      if (!this.introStep() || this.objectiveCount) this.aziz.wake = clamp(this.aziz.wake - dt * wakeDrain, 0, 100);
      if (this.player.lampOn) {
        this.player.battery = clamp(this.player.battery - dt * .36 * difficulty.battery, 0, 100);
        if (this.player.battery <= 0) this.player.lampOn = false;
      }
      this.updateNod(dt, difficulty);
      if (this.aziz.wake <= 0 || this.aziz.asleep) {
        this.aziz.corruption = clamp(this.aziz.corruption + dt * 1.12, 0, 100);
        this.aziz.sync = clamp(this.aziz.sync - dt * .7, 0, 100);
      } else if (projector.link < 22) this.aziz.corruption = clamp(this.aziz.corruption + dt * .08, 0, 100);

      this.updateBeam(dt);
      this.updateWell();
      this.explore();
      this.updateEnemies(dt, difficulty);
      if (this.mode !== 'playing') return;
      this.updateDirector(dt, difficulty);
      this.checkExit();
      if (this.mode !== 'playing') return;
      this.updateHud();
      this.audio.update(this.elapsed, this.director.pressure, this.aziz.wake, this.aziz.corruption, this.nod.state);
      this.updateWeatherAudio();
      this.saveClock += dt;
      if (this.saveClock >= 18) {
        this.save(true);
        this.saveClock = 0;
      }
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) $('#toast').classList.remove('visible');
      }
      if (this.voiceFallbackTimer > 0) {
        this.voiceFallbackTimer -= dt;
        if (this.voiceFallbackTimer <= 0) $('#voice-fallback').classList.remove('visible');
      }
    }

    // Vent, pluie et tonnerre s'entendent surtout près des brèches. Ambiance seule : aucune menace ne les entend.
    updateWeatherAudio() {
      if (!this.roof || !this.audio.setWeather) return;
      const sealed = this.level.finale && !this.objectiveComplete;
      const distance = Math.min(...this.roof.holes.map(hole => Math.hypot(hole.x - this.player.x, hole.y - this.player.y)));
      const exposure = sealed ? .06 : clamp(1.15 - distance / 5, .16, 1);
      this.audio.setWeather(Atmosphere.weatherAt(this.chapterIndex, this.elapsed), exposure);
      const strike = Atmosphere.lightningAt(this.chapterIndex, this.elapsed);
      if (strike.id !== this.lastThunder && this.elapsed >= strike.thunder && this.elapsed < strike.thunder + 1) {
        this.lastThunder = strike.id;
        this.audio.thunder(exposure / (.6 + strike.distance));
      }
    }

    emitNoise(radius, duration = .8, x = this.player.x, y = this.player.y) {
      if (!this.noiseEvent || radius >= this.noiseEvent.radius || this.noiseEvent.ttl < .2) {
        this.noiseEvent = { x, y, radius, ttl: duration };
      }
    }

    nearestObject() {
      let best = null;
      let bestDistance = 1.35;
      for (const object of this.level.objects) {
        if (object.done && !['bell', 'door'].includes(object.type)) continue;
        const dx = object.x - this.player.x;
        const dy = object.y - this.player.y;
        const distance = Math.hypot(dx, dy);
        const angle = Math.abs(angleDelta(this.player.a, Math.atan2(dy, dx)));
        if (distance < bestDistance && angle < .9 && this.hasLineOfSight(this.player.x, this.player.y, object.x, object.y)) {
          best = object;
          bestDistance = distance;
        }
      }
      return best;
    }

    interact() {
      const object = this.nearestObject();
      if (!object) {
        this.say(Texts.rienNeRepond, 1.2);
        return;
      }
      this.audio.tone(326, .12, 'triangle', .07);
      if (object.type === this.level.kind) {
        this.handleObjective(object);
        return;
      }
      if (object.type === 'archive') {
        object.done = true;
        this.completedIds.add(object.id);
        this.profile.archives = [...new Set([...this.profile.archives, object.archive.id])];
        this.storage.saveProfile(this.profile);
        this.say(Texts.archive(object.archive.title, object.archive.text), 7, true);
        this.unlock('archiviste', this.profile.archives.length === 18);
        this.director.grace = Math.max(this.director.grace, 5);
      } else if (object.type === 'oil') {
        if (this.player.battery >= 100) { this.say(Texts.laReserveHuileEstPleine, 2); return; }
        object.done = true;
        this.completedIds.add(object.id);
        const gain = 34 * Data.DIFFICULTIES[this.profile.difficulty].resourceGain;
        this.player.battery = clamp(this.player.battery + gain, 0, 100);
        this.say(Texts.huileRecupereeLampe(Math.ceil(this.player.battery)), 1.8);
      } else if (object.type === 'flash') {
        if (this.player.flashes >= 6) { this.say(Texts.vousPortezDejaSixPlaques, 2); return; }
        object.done = true;
        this.completedIds.add(object.id);
        const recovered = Math.random() <= Data.DIFFICULTIES[this.profile.difficulty].resourceGain;
        if (recovered) this.player.flashes = Math.min(6, this.player.flashes + 1);
        this.say(recovered ? Texts.plaqueDeMagnesiumRecuperee : Texts.plaqueHumideAucuneChargeExploitable, 1.8);
      } else if (object.type === 'bell') {
        if (object.used) {
          this.say(Texts.laClocheEstFendueElle, 1.8);
          return;
        }
        object.used = true;
        object.done = true;
        this.completedIds.add(object.id);
        this.rouseAziz(24, '', this.aziz.asleep === true);
        this.aziz.sync = clamp(this.aziz.sync + 7, 0, 100);
        this.stats.revives++;
        this.unlock('veille', this.stats.revives >= 3);
        this.say(Texts.laClocheSolaireRameneAziz, 2.8, true);
        this.audio.tone(654, .8, 'sine', .17);
        this.emitNoise(8.5, 1.5);
      } else if (object.type === 'inscription') {
        object.done = true;
        this.completedIds.add(object.id);
        this.recordDiscovery(object);
        this.say(Texts.releveDeTerrain(object.text), 5, true);
      } else if (object.type === 'door') {
        if (!this.objectiveComplete) {
          const hint = Data.DIFFICULTIES[this.profile.difficulty].hints ? ` ${this.level.hint}` : '';
          this.say(Texts.leSeuilResteScelle(hint), 3.2);
          return;
        }
        if (!object.used) {
          object.used = true;
          object.done = true;
          this.completedIds.add(object.id);
          this.player.health = clamp(this.player.health + 12, 0, 100);
          this.player.calm = clamp(this.player.calm + 35, 0, 100);
          this.checkpoint = this.snapshot();
          this.save(true);
          this.say(Texts.seuilSecuriseNouveauPointDe, 2.6);
          this.director.grace = 12;
        } else this.say(Texts.leSeuilTientEncore, 1.5);
      }
      this.save(true);
    }

    handleObjective(object) {
      if (object.done) return;
      if (this.aziz.asleep) {
        this.say(Texts.azizDortAucunFaisceauAppelez(actionLabel(this.profile, this.input.lastDevice, 'call')), 2.6);
        return;
      }
      const access = canOperateObjective(this.level.kind, this.aziz);
      if (this.level.mechanic === 'align' && access.projector.id === 'sweep' && access.projector.online && access.projector.link >= access.rule.minLink) {
        object.revealed = true;
        this.recordDiscovery(object);
        this.say(Texts.laPoussiereDesignePassezEn(object.label, ORIENTATIONS[object.targetOrientation]), 3.2, true);
        this.save(true);
        return;
      }
      if (this.beam?.target && this.beam.target !== object.id) {
        this.say(Texts.leRayonAzizArrivePas, 2.8);
        return;
      }
      if (!access.ok) {
        const mode = access.rule.mode === 'focus' ? Texts.focalise : Texts.balayage;
        this.say(Texts.lienInsuffisantDemandezAzizLe(mode, actionLabel(this.profile, this.input.lastDevice, 'signal')), 3);
        return;
      }
      if (this.level.mechanic === 'channel') {
        object.progress = 0;
        this.ritual = { id: object.id, duration: access.rule.duration, remaining: access.rule.duration };
        this.say(Texts.maintenezLaPositionAzizConcentre, 2.4);
        return;
      }
      if (this.level.mechanic === 'align') {
        if (!object.revealed && !object.attempts) {
          this.chapterStats.mirrorErrors++;
          this.stats.puzzleErrors++;
        }
        // Le cuivre pivote : le rayon balaie la salle avant de se poser, et brûle ce qu'il croise.
        if (!this.profile.options?.reduceMotion) this.beam.swing = { object, from: object.orientation, clock: 0 };
        object.orientation = (object.orientation + 1) % 4;
        object.attempts = (object.attempts || 0) + 1;
        if (object.orientation === object.targetOrientation) this.completeObjective(object, Texts.aligneSur(object.label, ORIENTATIONS[object.orientation]));
        else {
          const found = this.strayFind(object, object.orientation);
          if (found.eye) { object.revealed = true; this.recordDiscovery(object); }
          this.say(Texts.rayonVers(TOWARD[object.orientation], found.text), 3.2, true);
          this.save(true);
        }
        return;
      }
      if (this.level.mechanic === 'sequence') {
        const expected = this.level.sequence[this.objectiveCount];
        if (object.sequenceSlot === expected) this.completeObjective(object, Texts.repondDansLeBonRythme(object.label));
        else this.resetSequence(object);
        return;
      }
      if (this.level.mechanic === 'response') {
        if (this.callCooldown > 0) {
          this.say(Texts.azizReprendSonSouffleAvant(this.callCooldown.toFixed(1)), 2);
          return;
        }
        if (!this.isMemoryAnchored(object)) {
          this.say(Texts.rapprochezVousEtGardezLe, 2.8, true);
          return;
        }
        this.challenge = { type: 'memory', objectId: object.id, remaining: 5 };
        this.say(Texts.apparaitGardezLeFaisceauSur(object.label, actionLabel(this.profile, this.input.lastDevice, 'call')), 4, true);
      }
    }

    completeObjective(object, message = object.label) {
      if (object.done) return;
      object.done = true;
      object.progress = 1;
      this.recordDiscovery(object);
      this.completedIds.add(object.id);
      this.objectiveCount = this.level.objects.filter(item => item.type === this.level.kind && item.done).length;
      this.objectiveComplete = this.objectiveCount >= this.level.target;
      this.stats.objectiveAttempts = finite(this.stats.objectiveAttempts, 0) + 1;
      if (this.recordCampaignEvent('objectives', object.id)) this.aziz.sync = clamp(this.aziz.sync + 4, 0, 100);
      this.director.grace = Math.max(this.director.grace, 4.5);
      this.director.surge = Math.max(0, this.director.surge - .18);
      const veiled = this.level.gates?.some(gate => gate.openedAt === undefined && this.beam?.legs[this.beam.chain.indexOf(object.id) + 1]?.some((point, index, leg) => index && Mechanics.segmentDistance(gate.x, gate.y, leg[index - 1], point) < .3));
      this.say(`${message} · ${this.objectiveCount}/${this.level.target}${veiled ? Texts.uneHerseOmbreCede : ''}${object.reply && this.objectiveComplete ? Texts.lePassageEstOuvert : ''}`, Math.max(2.4, message.length / 17));
      if (this.beam) this.audio.tone(392 + this.objectiveCount * 49, .9, 'sine', .12);
      // Le dernier souvenir garde son texte : l'annonce de sortie s'y ajoute.
      if (this.objectiveComplete && !object.reply) {
        this.say(this.level.finale ? Texts.lesQuatreContreJoursConvergent : Texts.leRayonAtteintLaPorte, 4, true);
      }
      // Chaque contre-jour fait vaciller le souverain, où qu'il soit.
      if (this.level.finale) for (const enemy of this.level.enemies) if (enemy.type === 'pharaoh' && enemy.alive) enemy.stun = Math.max(enemy.stun || 0, 2.5);
      // Chaque mécanisme éclairé devient un point de reprise.
      this.checkpoint = this.snapshot();
      this.save(true);
    }

    resetSequence(object) {
      this.stats.puzzleErrors++;
      this.director.surge = 1;
      this.aziz.trust = clamp(this.aziz.trust - 2.5, 0, 100);
      this.aziz.corruption = clamp(this.aziz.corruption + 1.4, 0, 100);
      for (const item of this.level.objects.filter(item => item.type === this.level.kind)) {
        item.done = false;
        item.progress = 0;
        this.completedIds.delete(item.id);
      }
      this.objectiveCount = 0;
      this.objectiveComplete = false;
      this.emitNoise(11, 1.6, object.x, object.y);
      this.audio.noise(.42, .2);
      this.say(Texts.mauvaisOrdreLeTempleEfface, 3, true);
      this.save(true);
    }

    updateRitual(dt) {
      const meter = $('#ritual');
      if (!this.ritual) {
        meter.classList.remove('visible');
        return;
      }
      const object = this.level.objects.find(item => item.id === this.ritual.id);
      const access = canOperateObjective(this.level.kind, this.aziz);
      const distance = object ? Math.hypot(object.x - this.player.x, object.y - this.player.y) : 99;
      if (!object || distance > 1.65 || !access.ok || this.lightAt(object.x, object.y).projector <= .02) {
        if (object) object.progress = 0;
        this.ritual = null;
        meter.classList.remove('visible');
        this.say(Texts.leFaisceauEstRompuReprenez, 2);
        return;
      }
      object.progress = clamp((object.progress || 0) + dt / this.ritual.duration, 0, 1);
      this.ritual.remaining = Math.max(0, this.ritual.remaining - dt);
      $('#ritual-meter').value = object.progress * 100;
      $('#ritual-label').textContent = Texts.focalisation(Math.ceil(object.progress * 100));
      meter.classList.add('visible');
      if (object.progress >= 1) {
        this.ritual = null;
        meter.classList.remove('visible');
        this.completeObjective(object, Texts.chargeParAziz(object.label));
      }
    }

    isMemoryAnchored(object) {
      return !!object && object.type === 'memory' && !object.done &&
        Math.hypot(object.x - this.player.x, object.y - this.player.y) <= 1.65 &&
        canOperateObjective('memory', this.aziz).ok && this.lightAt(object.x, object.y).projector > .02;
    }

    clearInactiveVeilChallenge() {
      if (this.challenge?.type === 'veil' && !this.level.enemies.some(enemy => enemy.id === this.challenge.enemyId && enemy.alive)) this.challenge = null;
    }

    updateChallenge(dt) {
      this.clearInactiveVeilChallenge();
      if (!this.challenge) return;
      if (this.challenge.type === 'memory' && !this.isMemoryAnchored(this.level.objects.find(item => item.id === this.challenge.objectId))) {
        this.challenge = null;
        this.say(Texts.leSouvenirQuitteLeFaisceau, 3, true);
        return;
      }
      this.challenge.remaining -= dt;
      if (this.challenge.remaining > 0) return;
      if (this.challenge.type === 'memory') {
        this.aziz.trust = clamp(this.aziz.trust - 3, 0, 100);
        this.aziz.corruption = clamp(this.aziz.corruption + 4, 0, 100);
        this.say(Texts.leSouvenirSeRefermeAvec, 3, true);
      } else {
        this.say(Texts.vousGardezLeSilenceLa, 3, true);
      }
      this.challenge = null;
    }

    // Ce qu'un mauvais reflet touche vraiment : une menace, un objet, une herse, sinon l'œil gravé du mur.
    strayFind(mirror, heading) {
      const { points, gate } = Mechanics.strayBeam(this.level, this.beam.relays, mirror, heading);
      const path = [mirror, ...points], touched = item => path.some((point, index) => index && Mechanics.segmentDistance(item.x, item.y, path[index - 1], point) < .6);
      const enemy = this.level.enemies.find(item => item.alive && touched(item));
      if (enemy) return { enemy, text: Texts.ilBrule(Data.THREATS[enemy.type].name) };
      const object = this.level.objects.find(item => item !== mirror && !item.done && touched(item));
      if (object) return { text: Texts.ilEclairePuisSePerd(object.label) };
      if (gate) return { text: Texts.uneHerseOmbreArreteIl };
      return { eye: true, text: Texts.surLeMurUnOeil(TOWARD[mirror.targetOrientation]) };
    }

    // Près d'un conduit, on entend sa pierre ; près de la margelle, on lit l'ordre des anneaux.
    updateWell() {
      if (!this.level.conduits?.length) return;
      const { x, y } = this.player, well = this.level.decor.find(item => item.type === 'well');
      if (well && !this.wellRead && !this.challenge && Math.hypot(well.x - x, well.y - y) < 2.7) {
        this.wellRead = true;
        this.say(Texts.lePuitsTroisBouchesDe, 6.5, true);
      }
      if (this.elapsed < finite(this.nextVoice, 0)) return;
      const heard = this.conduitNear(3);
      if (!heard) return;
      this.nextVoice = this.elapsed + 4.2;
      const stone = this.level.objects.find(object => object.id === heard.id);
      this.audio.tone(CONDUITS[heard.slot].tone, CONDUITS[heard.slot].length, CONDUITS[heard.slot].wave, .06 * (1 - heard.gap / 3), Math.sin(angleDelta(this.player.a, Math.atan2(stone.y - y, stone.x - x))));
    }

    conduitNear(reach) {
      const { x, y } = this.player;
      return (this.level.conduits || []).map(({ id, slot, points }) => ({ id, slot, gap: Math.min(...points.slice(1).map((point, index) => Mechanics.segmentDistance(x, y, points[index], point))) }))
        .filter(item => item.gap < reach).sort((a, b) => a.gap - b.gap)[0];
    }

    // Segments éclairés du rayon. Il court depuis la voûte : après un réveil, il retraverse tout le temple.
    updateBeam(dt) {
      const beam = this.beam;
      if (!beam) return;
      const chain = beam.chain.map(id => this.level.objects.find(object => object.id === id));
      const done = chain.findIndex(object => !object.done), stage = done < 0 ? chain.length : done;
      // Les suites sonores et rituelles ne se laissent pas deviner : leur rayon s'arrête au dernier mécanisme juste.
      const hidden = this.level.mechanic === 'sequence' && stage < chain.length;
      beam.target = hidden ? null : chain[stage]?.id || 'exit';
      const swing = beam.swing;
      if (swing && (swing.clock += dt / .45) >= 1) beam.swing = null;
      const turned = beam.swing ? chain.indexOf(swing.object) : stage;
      const nodes = [], legs = beam.legs.slice(0, turned + (hidden ? 0 : 1));
      legs.forEach((leg, index) => {
        nodes.push(...(index ? leg.slice(1) : leg).map(point => ({ ...point, z: .8 })));
        const object = chain[index];
        if (object) nodes.push({ x: object.x, y: object.y, z: Visuals.propMetrics(object.type).height * .72 }, { x: object.x, y: object.y, z: .8 });
      });
      if (hidden && !stage) nodes.push({ ...beam.legs[0][0], z: .8 });
      if (nodes.length) nodes.unshift({ x: nodes[0].x, y: nodes[0].y, z: 1.55 });
      const mirror = this.level.mechanic === 'align' && chain[turned], reached = nodes.length;
      if (mirror && beam.swing) {
        const angle = (swing.from + swing.clock - 1) * Math.PI / 2, dx = Math.cos(angle), dy = Math.sin(angle);
        let reach = 0;
        while (reach < 24 && !this.wall(mirror.x + dx * (reach + .1), mirror.y + dy * (reach + .1))) reach += .1;
        nodes.push({ x: mirror.x + dx * reach, y: mirror.y + dy * reach, z: .8 });
      } else if (mirror) nodes.push(...Mechanics.strayBeam(this.level, beam.relays, mirror, mirror.orientation || 0).points.map(point => ({ ...point, z: .8 })));
      beam.impact = mirror && !beam.swing ? nodes.at(-1) : null;
      const online = projectorState(this.aziz).online;
      let total = 0;
      const segments = nodes.slice(1).map((to, index) => {
        const from = nodes[index], length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), begin = total;
        total += length;
        return { from, to, length, begin };
      });
      // Pendant la rotation, le reflet garde sa portée ; ensuite il repart du miroir.
      if (beam.swing) { beam.front = Math.max(beam.front, total); swing.base = segments[reached - 1].begin; } else if (swing) beam.front = finite(swing.base, beam.front);
      beam.front = !online ? 0 : this.profile.options?.reduceMotion || beam.front === Infinity && !dt ? total : Math.min(total, beam.front + dt * 18);
      beam.segments = segments.filter(segment => segment.length > .01 && segment.begin < beam.front).map(({ from, to, length, begin }) => {
        const part = Math.min(1, (beam.front - begin) / length);
        return { from, to: { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, z: from.z + (to.z - from.z) * part } };
      });
      if (beam.front < total) beam.impact = null;
      this.openGates(!dt);
      this.aziz.inRay = this.inRay(this.player.x, this.player.y, .6);
    }

    // Le rayon traverse une herse : le passage s'ouvre pour de bon.
    openGates(silent) {
      for (const gate of this.level.gates || []) {
        if (gate.openedAt !== undefined || !this.inRay(gate.x, gate.y, .3)) continue;
        gate.openedAt = silent ? -9 : this.elapsed;
        this.level.grid[Math.floor(gate.y)][Math.floor(gate.x)] = 0;
        this.exploredFrom = null;
        if (silent) continue;
        this.audio.noise(.7, .12, 0, 'effects');
        this.audio.tone(196, 1.1, 'sine', .09);
      }
    }

    // Relevé : cases vues de près par le joueur ou touchées par le rayon.
    explore() {
      this.explored ||= new Set();
      const { w, h, grid } = this.level, from = Math.floor(this.player.y) * w + Math.floor(this.player.x);
      const lit = `${this.beam?.target}:${this.beam?.segments.length}`;
      const reveal = (px, py, radius) => {
        for (let y = Math.max(0, Math.floor(py - radius)); y <= Math.min(h - 1, py + radius); y++) for (let x = Math.max(0, Math.floor(px - radius)); x <= Math.min(w - 1, px + radius); x++) {
          if (grid[y][x] === 0 && !this.explored.has(y * w + x) && Math.hypot(x + .5 - px, y + .5 - py) <= radius && this.hasLineOfSight(px, py, x + .5, y + .5)) this.explored.add(y * w + x);
        }
      };
      if (from !== this.exploredFrom) reveal(this.player.x, this.player.y, 3.6);
      if (lit !== this.exploredLit || this.exploredFrom === null) for (const { from: a, to: b } of this.beam?.segments || []) {
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        for (let at = 0; at <= length; at++) reveal(a.x + (b.x - a.x) * at / (length || 1), a.y + (b.y - a.y) * at / (length || 1), 1.6);
      }
      this.exploredFrom = from;
      this.exploredLit = lit;
    }

    // Première rencontre : la règle se lit avant de se subir.
    noteThreat(type) {
      const id = `threat:${type}`;
      this.profile.notebook ||= [];
      if (this.profile.notebook.includes(id)) return;
      this.profile.notebook.push(id);
      this.storage.saveProfile(this.profile);
      const { name, lesson } = Data.THREATS[type];
      if (!this.challenge) this.say(Data.DIFFICULTIES[this.profile.difficulty].hints ? `${name} — ${lesson}` : Texts.consigneAuJournal(name), 5, true);
    }

    bearing(enemy) {
      const relative = angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x));
      return Math.abs(relative) > 2.45 ? Texts.derriere : relative < -.4 ? Texts.gauche : relative > .4 ? Texts.droite : Texts.devant;
    }

    beamByDistance() {
      const gap = ({ from, to }) => Mechanics.segmentDistance(this.player.x, this.player.y, from, to);
      return [...(this.beam?.segments || [])].sort((a, b) => gap(a) - gap(b));
    }

    inRay(x, y, radius) {
      return Boolean(this.beam?.segments.some(({ from, to }) => Mechanics.segmentDistance(x, y, from, to) < radius));
    }

    // Veille → assoupissement (le faisceau vacille) → sommeil (noir complet) → sursaut.
    updateNod(dt, difficulty) {
      const nod = this.nod, aziz = this.aziz;
      nod.time += dt;
      nod.burst = Math.max(0, nod.burst - dt / 1.3);
      if (nod.state === 'awake') {
        aziz.dim = 1 + nod.burst * (this.profile.options.reduceFlashes ? .25 : .8);
        // Premier contact : Aziz fait respirer le rayon pour montrer le chemin.
        if (['move', 'follow'].includes(this.introStep())) aziz.dim += (this.profile.options.reduceFlashes ? .12 : .45) * Math.max(0, Math.sin(this.elapsed * 2.1));
        // Le tout premier assoupissement vient tôt : c'est lui qui apprend la règle.
        const lesson = this.introStep() === 'wake';
        nod.clock += dt * Math.max(lesson ? .4 : 0, Mechanics.nodRate(aziz.wake) * difficulty.wake);
        if (aziz.wake <= 0 || nod.clock >= 1 && !this.challenge && this.callCooldown <= 0) {
          Object.assign(nod, { state: 'drowsy', time: 0, count: nod.count + 1 });
          this.audio.tone(196, .5, 'triangle', .05, 0, 'ambience');
        }
      } else if (nod.state === 'drowsy') {
        const span = clamp(3.2 / difficulty.wake, 2.5, 4.6), progress = nod.time / span;
        aziz.dim = Math.max(.15, 1 - progress * .6 - .2 * (this.profile.options.reduceFlashes ? 0 : .5 + .5 * Math.sin(nod.time * 11)));
        if (progress >= 1) {
          Object.assign(nod, { state: 'asleep', time: 0 });
          aziz.asleep = true;
          this.audio.tone(92, .9, 'sawtooth', .07);
          this.say(Texts.citation(Data.SLEEP.murmurs[this.chapterIndex]), 3.4, 'speech');
        }
      } else if (aziz.wake > 0 && nod.time >= 9 * difficulty.wake) {
        // Il finit par se réveiller seul : aucune partie ne reste bloquée dans le noir.
        aziz.trust = clamp(aziz.trust - 2, 0, 100);
        this.rouseAziz(12, Texts.citation(Data.SLEEP.alone), false);
      }
    }

    rouseAziz(wake, line, startled) {
      Object.assign(this.nod, { state: 'awake', clock: 0, time: 0, burst: startled ? 1 : 0 });
      this.aziz.asleep = false;
      this.aziz.wake = clamp(this.aziz.wake + wake, 0, 100);
      if (startled) {
        // Le sursaut inonde la salle : ce qui rampait vers vous est figé en pleine lumière.
        for (const enemy of this.level.enemies) {
          if (!enemy.alive || Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y) > 6.5 || !this.hasLineOfSight(this.player.x, this.player.y, enemy.x, enemy.y)) continue;
          enemy.stun = Math.max(enemy.stun || 0, enemy.type === 'pharaoh' ? .8 : 1.8);
          enemy.state = 'stunned';
        }
        this.audio.tone(330, .5, 'sine', .11);
      }
      if (line) this.say(line, 3.2, 'speech');
    }

    callAziz() {
      this.clearInactiveVeilChallenge();
      if (this.callCooldown > 0) {
        this.say(Texts.azizReprendSonSouffle(this.callCooldown.toFixed(1)), 1.2);
        return;
      }
      this.callCooldown = 5.2;
      this.stats.calls++;
      this.chapterStats.calls++;
      this.emitNoise(10, 1.3);
      if (this.challenge?.type === 'memory') {
        const object = this.level.objects.find(item => item.id === this.challenge.objectId);
        const anchored = this.challenge.remaining > 0 && this.isMemoryAnchored(object);
        this.challenge = null;
        if (anchored) {
          if (this.recordCampaignEvent('responses', `memory:${object.id}`)) {
            this.aziz.trust = clamp(this.aziz.trust + 4.5, 0, 100);
            this.aziz.sync = clamp(this.aziz.sync + 8, 0, 100);
            this.aziz.wake = clamp(this.aziz.wake + 7, 0, 100);
            this.aziz.corruption = clamp(this.aziz.corruption - 2, 0, 100);
          }
          if (this.nod.state !== 'awake') this.rouseAziz(0, '', true);
          this.completeObjective(object, Texts.citationSignee(object.reply, object.text));
          this.audio.voice(object.reply);
        } else this.say(Texts.leSouvenirQuitteLeFaisceau2, 3, true);
        return;
      }
      if (this.challenge?.type === 'veil') {
        this.challenge = null;
        this.aziz.trust = clamp(this.aziz.trust - 6, 0, 100);
        this.aziz.corruption = clamp(this.aziz.corruption + 6, 0, 100);
        this.director.surge = 1;
        this.say(Texts.vousAvezReponduAuFaux, 3, true);
        return;
      }
      if (this.nod.state !== 'awake') {
        const asleep = this.nod.state === 'asleep', lines = asleep ? Data.SLEEP.woken : Data.SLEEP.caught;
        const reply = lines[(this.nod.count - 1) % lines.length];
        // Le rattraper à temps resserre le lien ; le tirer du sommeil le sauve sans le rassurer.
        this.aziz.trust = clamp(this.aziz.trust + Mechanics.trustGain(asleep ? .4 : 1.2, this.aziz.trust), 0, 100);
        if (asleep) {
          this.stats.revives++;
          this.unlock('veille', this.stats.revives >= 3);
        }
        this.rouseAziz(asleep ? 24 : 16, Texts.azizLaLumiere(reply), asleep);
        this.audio.voice(reply, this.aziz.corruption >= 60);
        this.audio.noise(.18, .11);
        return;
      }
      const cost = Mechanics.callCost(this.aziz.wake), rested = this.aziz.wake > 72;
      this.aziz.wake = clamp(this.aziz.wake + 14, 0, 100);
      this.aziz.trust = clamp(this.aziz.trust + cost, 0, 100);
      this.aziz.sync = clamp(this.aziz.sync - 1.5, 0, 100);
      const altered = this.aziz.corruption >= 60;
      const line = altered ? Texts.jeSuisLaOuvreLe :
        rested ? Texts.jeTiensLaisseMoiEcouter :
        this.aziz.trust >= 68 ? Texts.jeTeVoisGardeLe :
        Texts.jeSuisLaLaManivelle;
      this.replyUntil = this.elapsed + 2.8;
      this.say(line, 2.8, 'speech');
      this.audio.voice(line.replace(/[«»]/g, ''), altered);
      this.audio.noise(.18, .11);
    }

    signalAziz() {
      this.clearInactiveVeilChallenge();
      if (this.signalCooldown > 0) {
        this.aziz.sync = clamp(this.aziz.sync - 3, 0, 100);
        this.aziz.trust = clamp(this.aziz.trust - .55, 0, 100);
        this.say(Texts.signalBrouilleLaissezLeSilence, 1.5);
        return;
      }
      this.signalCooldown = .72;
      this.stats.signals++;
      const interval = this.elapsed - this.lastSignal;
      const inRhythm = this.lastSignal < 0 || (interval >= 1.35 && interval <= 4.5);
      this.lastSignal = this.elapsed;
      if (this.challenge?.type === 'veil') {
        const enemy = this.level.enemies.find(item => item.id === this.challenge.enemyId);
        if (enemy) {
          enemy.stun = 4;
          enemy.state = 'stunned';
          enemy.memory = 0;
        }
        const responseId = `veil:${this.challenge.enemyId}`;
        this.challenge = null;
        if (this.recordCampaignEvent('responses', responseId)) {
          this.aziz.trust = clamp(this.aziz.trust + 3, 0, 100);
          this.aziz.sync = clamp(this.aziz.sync + 9, 0, 100);
        }
        this.say(Texts.contreSignalReconnuLaFausse, 2.8, true);
        this.audio.tone(512, .28, 'sine', .12);
        return;
      }
      if (this.aziz.asleep) {
        this.say(Texts.leSignalSePerdPersonne, 2.4);
        return;
      }
      if (inRhythm) {
        this.aziz.sync = clamp(this.aziz.sync + 6.5, 0, 100);
        this.aziz.trust = clamp(this.aziz.trust + Mechanics.trustGain(.7, this.aziz.trust), 0, 100);
      } else {
        this.aziz.sync = clamp(this.aziz.sync - 5, 0, 100);
        this.aziz.trust = clamp(this.aziz.trust - .8, 0, 100);
        this.aziz.corruption = clamp(this.aziz.corruption + .35, 0, 100);
      }
      const compromised = this.aziz.corruption > 66 && Math.random() < (this.aziz.corruption - 60) / 180;
      if (compromised) {
        this.aziz.sync = clamp(this.aziz.sync - 8, 0, 100);
        this.say(Texts.leProjecteurRepondAvantAziz, 3, true);
      } else {
        this.aziz.mode = nextProjectorMode(this.aziz.mode);
        const mode = Mechanics.PROJECTOR_MODES[this.aziz.mode];
        this.say(Texts.soleilSilenceSoleilProjecteur(mode.label), 2.1);
      }
      this.unlock('premiere_lumiere', true);
      this.unlock('miroir', this.stats.signals >= 10);
      this.unlock('confiance', this.aziz.trust >= 80);
      this.audio.tone(inRhythm ? 486 : 228, .17, inRhythm ? 'sine' : 'square', .085);
    }

    flash() {
      if (this.player.flashes <= 0) {
        this.say(Texts.plusDeMagnesium, 1.5);
        return;
      }
      this.player.flashes--;
      this.stats.flashes++;
      this.chapterStats.flashes++;
      this.flashTime = .24;
      this.audio.noise(.28, .28);
      this.emitNoise(13, 1.5);
      // Tiré dans le rayon, l'éclair court jusqu'à son dernier mur ; Aziz le voit même quand il n'entend plus.
      const surge = this.aziz.inRay === true && projectorState(this.aziz).online, dozing = this.nod.state !== 'awake';
      if (surge) this.nod.burst = 1;
      for (const enemy of this.level.enemies) {
        if (!enemy.alive) continue;
        const distance = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y);
        if ((distance > 5.4 || !this.hasLineOfSight(this.player.x, this.player.y, enemy.x, enemy.y)) && !(surge && this.inRay(enemy.x, enemy.y, .6))) continue;
        if (enemy.type === 'pharaoh' && !this.objectiveComplete) {
          enemy.stun = 1;
          continue;
        }
        enemy.health -= Data.THREATS[enemy.type].light * 1.65;
        enemy.stun = Math.max(enemy.stun || 0, 2.2);
        enemy.state = 'stunned';
        if (enemy.health <= 0) {
          enemy.health = 0;
          enemy.alive = false;
          enemy.diedAt = this.elapsed;
        }
      }
      if (dozing) {
        if (this.nod.state === 'asleep') {
          this.stats.revives++;
          this.unlock('veille', this.stats.revives >= 3);
        }
        this.rouseAziz(16, Texts.aiVuTonEclairJe, true);
      } else this.say(surge ? Texts.flashDansLeRayonEclair : Texts.flashAuMagnesium2, surge ? 1.8 : .8);
    }

    enemyPathClear(fromX, fromY, toX, toY) {
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / .12));
      for (let step = 1; step <= steps; step++) {
        const x = fromX + (toX - fromX) * step / steps;
        const y = fromY + (toY - fromY) * step / steps;
        for (const dx of [-.18, .18]) for (const dy of [-.18, .18]) {
          if (this.wall(x + dx, y + dy)) return false;
        }
      }
      return true;
    }

    moveEnemy(enemy, targetX, targetY, distance, speed, useRoute = true) {
      if (!Number.isFinite(distance) || distance < .001 || !Number.isFinite(speed) || speed <= 0) return;
      if (!useRoute || this.enemyPathClear(enemy.x, enemy.y, targetX, targetY)) {
        enemy.route = null;
      } else {
        const targetCell = `${Math.floor(targetX)}:${Math.floor(targetY)}`;
        const needsRoute = !enemy.route || !enemy.route.length || enemy.routeTarget !== targetCell;
        // Au plus deux recherches par frame, espacées de 650 ms par menace.
        // Une route valide vers la même case est réutilisée jusqu’à son terme.
        if (needsRoute && this.elapsed >= (enemy.nextRouteAt || 0) && (this.navigationBudget === undefined || this.navigationBudget > 0)) {
          if (this.navigationBudget !== undefined) this.navigationBudget--;
          enemy.route = Mechanics.findGridRoute(this.level.grid, enemy, { x: targetX, y: targetY }).path;
          enemy.routeTarget = targetCell;
          enemy.nextRouteAt = this.elapsed + .65;
        }
        while (enemy.route?.length && Math.hypot(enemy.route[0].x - enemy.x, enemy.route[0].y - enemy.y) < .03) enemy.route.shift();
        if (!enemy.route?.length) {
          enemy.state = 'search';
          return;
        }
        targetX = enemy.route[0].x;
        targetY = enemy.route[0].y;
        distance = Math.hypot(targetX - enemy.x, targetY - enemy.y);
      }
      const step = Math.min(speed, distance);
      const x = enemy.x + (targetX - enemy.x) / distance * step;
      const y = enemy.y + (targetY - enemy.y) / distance * step;
      if (this.enemyPathClear(enemy.x, enemy.y, x, y)) {
        enemy.x = x;
        enemy.y = y;
      } else {
        if (this.enemyPathClear(enemy.x, enemy.y, x, enemy.y)) enemy.x = x;
        if (this.enemyPathClear(enemy.x, enemy.y, enemy.x, y)) enemy.y = y;
      }
    }

    updateEnemies(dt, difficulty) {
      this.danger = 0;
      this.navigationBudget = 2;
      for (const enemy of this.level.enemies) {
        if (!enemy.alive) continue;
        const definition = Data.THREATS[enemy.type];
        const dx = this.player.x - enemy.x;
        const dy = this.player.y - enemy.y;
        const distance = Math.hypot(dx, dy);
        const lineOfSight = this.hasLineOfSight(enemy.x, enemy.y, this.player.x, this.player.y);
        const angle = Math.abs(angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x)));
        const watched = lineOfSight && angle < .42;
        const light = this.lightAt(enemy.x, enemy.y), aimed = light.projector;
        // Traverser le rayon brûle et retient, où que regarde le joueur.
        if (this.beam && this.inRay(enemy.x, enemy.y, .5)) {
          const beam = projectorState(this.aziz);
          light.projector = Math.max(light.projector, .95 * this.steadiness(beam) * beam.link / 100 * finite(this.aziz.dim, 1));
          light.total = Math.max(light.total, light.projector);
        }
        const noiseHeard = this.noiseEvent && Math.hypot(enemy.x - this.noiseEvent.x, enemy.y - this.noiseEvent.y) <=
          this.noiseEvent.radius * (definition.hearing / 7);
        if (lineOfSight && distance < 8 && angle < this.profile.options.fov * Math.PI / 360 && (light.total > .03 || distance < 3)) this.noteThreat(enemy.type);
        enemy.stun = Math.max(0, (enemy.stun || 0) - dt);
        enemy.memory = Math.max(0, (enemy.memory || 0) - dt);

        const pharaoh = enemy.type === 'pharaoh';
        const canBurn = !pharaoh || this.objectiveComplete;
        // L'ombre du Pharaon s'ouvre quand il traverse le rayon, manque son coup ou vacille.
        // Le rayon ne l'ouvre qu'à la traversée : au-delà de 2,5 s il se referme, jusqu'à ce qu'il en sorte.
        if (pharaoh) {
          const crossing = this.inRay(enemy.x, enemy.y, .5);
          enemy.burnt = clamp((enemy.burnt || 0) + (crossing ? dt : -dt), 0, 3.5);
          enemy.exposed = canBurn && (enemy.rest > 0 || enemy.stun > 0 || crossing && enemy.burnt < 2.5);
        }
        if (canBurn && light.projector > .04) {
          enemy.health -= definition.light * light.projector * dt * .34 * (!pharaoh ? 1 : enemy.rest > 0 || enemy.stun > 0 ? 3.2 : enemy.exposed ? 2 : .3);
          if (light.projector > .24 && !pharaoh) enemy.stun = Math.max(enemy.stun, .07);
          if (enemy.health <= 0) {
            enemy.health = 0;
            enemy.alive = false;
            enemy.diedAt = this.elapsed;
            // Défaite par le rayon de la salle, pas par le regard du joueur : c'est l'œuvre des miroirs.
            if (!pharaoh && light.projector > aimed) {
              this.stats.rayKills = finite(this.stats.rayKills, 0) + 1;
              if (!this.challenge) this.say(Texts.leRayonDefait(definition.name), 2.6);
            }
            if (enemy.type === 'pharaoh') this.say(Texts.lePharaonPerdSonOmbre, 5, true);
            continue;
          }
        }

        if (enemy.type === 'veiled') {
          enemy.mimicCooldown = Math.max(0, (enemy.mimicCooldown || 0) - dt);
          if (distance < 3.4 && lineOfSight && !this.challenge && enemy.mimicCooldown <= 0 && enemy.stun <= 0) {
            enemy.mimicCooldown = 18;
            this.challenge = { type: 'veil', enemyId: enemy.id, remaining: 4.2 };
            this.say(Texts.voixJeSuisLaEteins(this.bearing(enemy), actionLabel(this.profile, this.input.lastDevice, 'signal')), 4.2, true);
            this.audio.voice(Texts.jeSuisLaEteinsLa, true);
          }
        }

        let shouldMove = enemy.stun <= 0;
        let targetX = this.player.x;
        let targetY = this.player.y;
        let chase = false;
        let fleeing = false;
        if (enemy.type === 'ushabti') {
          chase = lineOfSight && distance < definition.sense * difficulty.enemySense;
          if (light.total > .08) shouldMove = false;
        } else if (enemy.type === 'scarabs') {
          chase = distance < definition.sense * difficulty.enemySense;
          if (distance < 2.1 && lineOfSight) {
            this.player.battery = clamp(this.player.battery - dt * 7.5 * difficulty.battery, 0, 100);
            if (this.player.battery <= 0) this.player.lampOn = false;
          }
          if (light.portable > .06) {
            fleeing = true;
            targetX = enemy.x - dx;
            targetY = enemy.y - dy;
          }
        } else if (enemy.type === 'jackal') {
          if (noiseHeard) {
            enemy.targetX = this.noiseEvent.x;
            enemy.targetY = this.noiseEvent.y;
            enemy.memory = 5.5;
            enemy.state = 'investigate';
          }
          chase = lineOfSight && distance < definition.sense * difficulty.enemySense;
          if (chase) {
            enemy.targetX = this.player.x;
            enemy.targetY = this.player.y;
            enemy.memory = 5.5;
          }
          if (!chase && enemy.memory > 0 && Number.isFinite(enemy.targetX) && Number.isFinite(enemy.targetY)) {
            targetX = enemy.targetX;
            targetY = enemy.targetY;
            chase = true;
          }
        } else if (enemy.type === 'scribe') {
          chase = lineOfSight && distance < definition.sense * difficulty.enemySense;
          if (watched) shouldMove = false;
        } else if (enemy.type === 'veiled') {
          chase = distance < definition.sense * difficulty.enemySense || this.aziz.corruption > 55;
          if (watched && light.projector > .08) shouldMove = false;
        } else if (enemy.type === 'pharaoh') {
          chase = distance < definition.sense;
          if (!this.objectiveComplete && light.projector > .05) shouldMove = true;
        }

        if (noiseHeard && enemy.type !== 'jackal') chase = true;
        // Aziz dort, le temple s'éveille : dans le noir, tout converge vers vous.
        if (this.aziz.asleep && distance < 14 && !fleeing) chase = true;
        // Avant le premier sceau, rien n'attaque : la lumière s'apprend d'abord.
        if (['move', 'follow', 'aim', 'focus', 'charge'].includes(this.introStep())) chase = false;
        if (this.updateStrike(enemy, dt, distance, lineOfSight, shouldMove && !fleeing, chase, difficulty)) {
          if (this.mode !== 'playing') return;
        } else if (chase && shouldMove) {
          enemy.state = lineOfSight ? 'chase' : 'investigate';
          const targetDistance = Math.hypot(targetX - enemy.x, targetY - enemy.y);
          const pressureBoost = .86 + this.director.pressure * .3 + (this.aziz.asleep ? .15 : 0);
          this.moveEnemy(enemy, targetX, targetY, targetDistance, definition.speed * (pharaoh && this.objectiveComplete ? 1.25 + .2 * (enemy.eclipses || 0) : 1) * difficulty.enemySpeed * pressureBoost * dt, !fleeing);
        } else if (enemy.stun > 0) enemy.state = 'stunned';
        else enemy.state = 'dormant';

        const perceived = lineOfSight ? clamp(1 - distance / 7, 0, 1) : clamp(1 - distance / 2.5, 0, .35);
        this.danger = Math.max(this.danger, perceived);
      }
    }

    // Aucun coup ne part sans geste : la menace s'arme, frappe, puis reste à découvert.
    updateStrike(enemy, dt, distance, lineOfSight, free, chase, difficulty) {
      const definition = Data.THREATS[enemy.type], { wind, from, reach, rest } = definition.strike;
      if (!free || enemy.stun > 0) {
        // La lumière, le regard ou l'éclair interrompent le geste.
        enemy.wind = enemy.cast = 0;
        enemy.rest = Math.max(0, (enemy.rest || 0) - dt);
        return false;
      }
      if (enemy.rest > 0) {
        enemy.rest -= dt;
        enemy.state = 'spent';
        return true;
      }
      if (enemy.cast > 0) {
        enemy.state = 'cast';
        // Une seconde de faisceau Focalisé suffit à briser le geste.
        if (this.aziz.mode === 'focus' && this.lightAt(enemy.x, enemy.y).projector > .2) enemy.broken = (enemy.broken || 0) + dt;
        if (enemy.broken > 1) {
          enemy.cast = 0;
          enemy.stun = 1.6;
          this.say(Texts.leFaisceauBriseEclipseLe, 3, true);
          return true;
        }
        enemy.cast -= dt;
        if (enemy.cast <= 0 && this.nod.state === 'awake') {
          this.aziz.wake = Math.min(this.aziz.wake, 18);
          this.nod.clock = 1;
          this.callCooldown = 0;
          this.say(Texts.lePharaonCouvreLeSoleil(actionLabel(this.profile, this.input.lastDevice, 'call')), 4, true);
        }
        return true;
      }
      if (enemy.wind > 0) {
        enemy.state = 'strike';
        enemy.wind -= dt;
        if (enemy.wind > 0) return true;
        enemy.wind = 0;
        enemy.rest = rest;
        if (distance < reach && lineOfSight && this.hitClock <= 0) this.strikePlayer(enemy, definition, difficulty);
        else if (enemy.type === 'pharaoh' && this.objectiveComplete) this.say(Texts.coupManqueSonOmbreEst, 2.2, true);
        return true;
      }
      // Deux fois, à un puis deux tiers de sa force perdue, il tente d'endormir Aziz.
      if (enemy.type === 'pharaoh' && this.objectiveComplete && (enemy.eclipses || 0) < 2 && enemy.health < definition.health * (enemy.eclipses ? .34 : .67)) {
        enemy.eclipses = (enemy.eclipses || 0) + 1;
        enemy.cast = 2.4;
        enemy.broken = 0;
        enemy.state = 'cast';
        this.audio.tone(49, 2.2, 'sawtooth', .09);
        this.say(Texts.lePharaonLeveLesBras, 2.4, true);
        return true;
      }
      if (!chase || distance >= from || !lineOfSight || this.hitClock > 0) return false;
      enemy.wind = wind;
      enemy.state = 'strike';
      const side = Math.sin(angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x)));
      this.audio.tone(enemy.type === 'pharaoh' ? 66 : 170, wind, 'sawtooth', .07, side, 'effects');
      if (this.profile.options.directionCues) {
        $('#threat-status').textContent = Texts.frappeReculez(definition.name, this.bearing(enemy));
        $('#threat-status').classList.add('visible');
        this.threatCueRemaining = wind;
      }
      return true;
    }

    strikePlayer(enemy, definition, difficulty) {
      this.player.health = clamp(this.player.health - definition.damage * difficulty.damage * ((this.profile.notebook || []).includes(`threat:${enemy.type}`) ? 1 : .5), 0, 100);
      this.player.calm = clamp(this.player.calm - 28, 0, 100);
      this.stats.hits++;
      this.chapterStats.hits++;
      this.hitClock = .82;
      this.director.grace = 4.5;
      this.director.surge = .4;
      this.audio.noise(.22, .2);
      this.say(Texts.vousAtteint(definition.name), 1.4);
      this.noteThreat(enemy.type);
      this.unlock('survivant', this.player.health > 0 && this.player.health < 10);
      if (this.player.health <= 0) this.gameOver();
    }

    updateThreatAudio(dt) {
      this.threatCueRemaining = Math.max(0, finite(this.threatCueRemaining, 0) - dt);
      const status = $('#threat-status');
      if (!this.profile.options.directionCues || this.threatCueRemaining <= 0) status.classList.remove('visible');
      if (this.elapsed < finite(this.nextThreatCue, 0)) return;
      const source = this.level.enemies.filter(enemy => enemy.alive && finite(enemy.stun, 0) <= 0 && ['chase', 'investigate'].includes(enemy.state))
        .map(enemy => ({ enemy, distance: Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y) }))
        .filter(item => item.distance < 5.5)
        .sort((a, b) => a.distance - b.distance)[0];
      if (!source) return;
      const { enemy, distance } = source;
      const relative = angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x));
      const visible = this.hasLineOfSight(this.player.x, this.player.y, enemy.x, enemy.y);
      const frequency = { ushabti: 82, scarabs: 630, jackal: 145, scribe: 260, veiled: 390, pharaoh: 52 }[enemy.type] || 145;
      this.audio.tone(frequency, .18, enemy.type === 'scarabs' ? 'sawtooth' : 'triangle',
        (.025 + (1 - distance / 5.5) * .06) * (visible ? 1 : .25), Math.sin(relative), 'effects');
      this.nextThreatCue = this.elapsed + 1.7;
      if (this.profile.options.directionCues) {
        status.textContent = `${Data.THREATS[enemy.type].name} · ${this.bearing(enemy)}${visible ? '' : Texts.etouffe}`;
        status.classList.add('visible');
        this.threatCueRemaining = 1.4;
      }
    }

    updateDirector(dt, difficulty) {
      const target = tensionTarget({
        chapterIndex: this.chapterIndex,
        objectiveRatio: this.objectiveCount / this.level.target,
        danger: this.danger,
        wake: this.aziz.wake,
        health: this.player.health,
        battery: this.player.battery,
        surge: this.director.surge,
        grace: this.director.grace
      }) * difficulty.director;
      this.director.pressure += (clamp(target, .03, 1) - this.director.pressure) * Math.min(1, dt * .8);
      this.player.calm = clamp(this.player.calm + dt * (this.danger < .15 ? 3 : -this.director.pressure * 5), 0, 100);
      this.updateThreatAudio(dt);
      if (this.elapsed >= this.director.nextEvent && this.director.pressure > .32) {
        this.audio.noise(.18 + this.director.pressure * .25, .035 + this.director.pressure * .04, 0, 'ambience');
        if (this.director.pressure > .72 && this.profile.options.directionCues && this.threatCueRemaining <= 0) {
          $('#threat-status').textContent = Texts.craquementDuTempleAmbiance;
          $('#threat-status').classList.add('visible');
          this.threatCueRemaining = 1.4;
        }
        this.director.nextEvent = this.elapsed + 7 + Math.random() * 8 - this.director.pressure * 3;
      }
    }

    checkExit() {
      if (!this.objectiveComplete || this.mode !== 'playing') return;
      const distance = Math.hypot(this.level.exit.x - this.player.x, this.level.exit.y - this.player.y);
      if (distance >= .72) {
        this.exitHeld = false;
        return;
      }
      if (this.level.finale) {
        const pharaoh = this.level.enemies.find(enemy => enemy.type === 'pharaoh');
        if (pharaoh?.alive) {
          // Vaincu sur le seuil, il ne doit pas emporter les archives : on part en revenant sur ses pas.
          this.exitHeld = true;
          if (!this.exitNoticeCooldown || this.elapsed > this.exitNoticeCooldown) {
            this.say(Texts.lePharaonTientEncoreLe, 2.8);
            this.exitNoticeCooldown = this.elapsed + 3;
          }
          return;
        }
        if (this.exitHeld) return;
        this.recordCampaignEvent('chapters', this.level.id);
        this.finish(endingKey(this.aziz, this.stats));
        return;
      }
      this.unlock('sans_cri', this.chapterStats.calls === 0);
      this.unlock('intouchable', this.chapterStats.hits === 0);
      this.unlock('sans_flash', this.chapterStats.flashes === 0);
      this.unlock('angle_parfait', this.level.kind === 'mirror' && this.chapterStats.mirrorErrors === 0);
      this.recordCampaignEvent('chapters', this.level.id);
      this.profile.unlocked = Math.max(this.profile.unlocked, this.chapterIndex + 2);
      this.storage.saveProfile(this.profile);
      this.loadChapter(this.chapterIndex + 1, this.transitionState(this.chapterIndex + 1), true);
    }

    gameOver() {
      if (this.mode === 'dying') return;
      this.mode = 'dying';
      this.stats.deaths++;
      this.say(Texts.laLumiereEteintLeDernier, 3, true);
      document.exitPointerLock?.();
      setTimeout(() => {
        const recovery = Data.DIFFICULTIES[this.profile.difficulty].checkpointRecovery;
        const checkpoint = this.checkpointState();
        checkpoint.player.health = Math.max(checkpoint.player.health, 28 + recovery * 22);
        checkpoint.player.battery = Math.max(checkpoint.player.battery, 16 + recovery * 20);
        this.loadChapter(checkpoint.chapterIndex, checkpoint, true);
      }, 1900);
    }

    finish(key) {
      this.trackDifficulty();
      this.mode = 'ending';
      this.input.reset();
      document.exitPointerLock?.();
      const ending = Data.ENDINGS[key];
      $('#ending-title').textContent = ending.title;
      $('#ending-text').textContent = Mechanics.epilogue(key, ending.text, this.aziz, this.stats, this.campaignEvents, this.profile.archives.length);
      $('#ending-stats').textContent = Texts.deCampagneConfianceCorruptionMort(formatDuration(finite(this.campaignElapsed, this.elapsed)), Math.round(this.aziz.trust), Math.round(this.aziz.corruption), this.stats.deaths);
      const report = Mechanics.endingReport(this.aziz, this.stats);
      $('#ending-reasons').textContent = Texts.pourAubeVeritable(report.map(item => `${item.ok ? '✓' : '✗'} ${item.label} ${item.value} (${item.rule})`).join(' · '));
      $('#ending-overlay').classList.add('open');
      const scene = $('#ending-scene'), brush = scene.getContext?.('2d');
      if (brush) Visuals.drawAziz(brush, scene.width, scene.height, Visuals.ENDING_SCENES[key]);
      $('#ending-return').focus({ preventScroll: true });
      $('.ending-card').scrollTop = 0;
      this.profile.endings = [...new Set([...this.profile.endings, key])];
      this.profile.unlocked = 6;
      this.unlock('aube', key === 'true_dawn');
      this.unlock('quatre_fins', this.profile.endings.length === 4);
      this.unlock('fin_campagne', true);
      this.unlock('eclipse', this.campaignDifficulty.fromStart && this.campaignDifficulty.started === 'eclipse' && this.campaignDifficulty.lowest === 'eclipse' && this.stats.chaptersCompleted === Data.CHAPTERS.length);
      this.storage.saveProfile(this.profile);
      this.storage.clear();
      this.audio.suspend(true);
      ui.updateContinueButton();
      ui.syncModalState();
    }

    unlock(id, condition) {
      if (!condition || this.profile.achievements.includes(id)) return;
      this.profile.achievements.push(id);
      this.storage.saveProfile(this.profile);
      const achievement = Data.ACHIEVEMENTS.find(item => item.id === id);
      if (achievement) this.say(Texts.succes(achievement.title), 2.8);
    }

    togglePause() {
      if ($('#panel').classList.contains('open')) {
        ui.closePanel();
        return;
      }
      if (this.mode === 'playing') {
        this.input.reset();
        this.mode = 'paused';
        this.audio.suspend(true);
        $('#pause-overlay').classList.add('open');
        ui.syncModalState();
        $('#pause-overlay [data-pause-action="resume"]').focus();
        document.exitPointerLock?.();
      } else if (this.mode === 'paused') {
        this.input.reset();
        this.mode = 'playing';
        this.audio.suspend(false);
        $('#pause-overlay').classList.remove('open');
        ui.syncModalState();
        this.canvas.focus();
      }
      ui.syncModalState();
    }

    openJournal() {
      this.input.reset();
      this.mode = 'paused';
      this.audio.suspend(true);
      $('#pause-overlay').classList.remove('open');
      document.exitPointerLock?.();
      ui.openPanel('journal', 'game');
    }

    recordDiscovery(object, persist = true) {
      if (object.type !== 'inscription' && object.type !== this.level.kind) return;
      if (!object.done && !object.revealed) return;
      this.profile.notebook ||= [];
      if (this.profile.notebook.includes(object.id)) return;
      this.profile.notebook.push(object.id);
      if (persist) this.storage.saveProfile(this.profile);
    }

    showVoiceFallback(text) {
      if (this.mode !== 'playing') return;
      const fallback = $('#voice-fallback');
      fallback.textContent = Texts.aziz2(text);
      fallback.classList.add('visible');
      this.voiceFallbackTimer = clamp(String(text).length / 18, 4, 8);
      // Speech fallback has its own display and lifetime. It never replaces a
      // gameplay instruction or writes an older line into the discovery notebook.
    }

    say(text, seconds = 2, kind = 'gameplay') {
      if (kind === 'speech' && this.profile.options.subtitles === false) return;
      const toast = $('#toast');
      toast.textContent = text;
      toast.classList.add('visible');
      this.toastTimer = seconds;
      if (this.level?.id && kind !== 'speech') {
        this.profile.notebookRecent = { chapterId: this.level.id, text: String(text).slice(0, 1000) };
        this.storage?.saveProfile(this.profile);
      }
      // Les indices, archives et résultats d’action restent toujours lisibles.
      // Le réglage des sous-titres s’applique seulement aux répliques parlées.
    }

    updateHud() {
      if (!this.level) return;
      const projector = projectorState(this.aziz);
      $('#chapter-name').textContent = this.level.title;
      const boss = this.level.finale && this.objectiveComplete && this.level.enemies.find(enemy => enemy.type === 'pharaoh' && enemy.alive);
      $('#objective').textContent = boss ? Texts.bannirLePharaon(Math.ceil(boss.health / Data.THREATS.pharaoh.health * 100), boss.exposed ? Texts.ombreOuverte : Texts.ombreFermee) :
        `${this.level.objective} · ${this.objectiveCount}/${this.level.target}`;
      for (const [id, value] of [['wake', this.aziz.wake], ['link', projector.link], ['health', this.player.health], ['battery', this.player.battery]]) {
        $(`#${id}-meter`).value = value;
        $(`#${id}-value`).textContent = Math.ceil(value);
      }
      $('#flash-count').textContent = this.player.flashes;
      $('#trust-value').textContent = `${Math.round(this.aziz.trust)}${this.shift('trust')}`;
      $('#corruption-value').textContent = `${Math.round(this.aziz.corruption)}${this.shift('corruption')}`;
      $('#archive-count').textContent = `${this.profile.archives.length}/18`;
      $('#projector-mode').textContent = projector.label + (this.aziz.inRay && projector.online ? Texts.rayonCapte : '');
      document.body.classList.toggle('link-critical', projector.link < 24);
      this.updateAzizView(projector);
      const object = this.nearestObject();
      const exitDistance = Math.hypot(this.level.exit.x - this.player.x, this.level.exit.y - this.player.y);
      const exitAngle = angleDelta(this.player.a, Math.atan2(this.level.exit.y - this.player.y, this.level.exit.x - this.player.x));
      const exitVisible = exitDistance < 2.8 && Math.abs(exitAngle) <= this.profile.options.fov * Math.PI / 360 &&
        this.hasLineOfSight(this.player.x, this.player.y, this.level.exit.x, this.level.exit.y);
      const prompt = $('#prompt');
      if (object) {
        const unlit = object.type === this.level.kind && !object.done && this.beam?.target && this.beam.target !== object.id;
        prompt.textContent = `[ ${actionLabel(this.profile, this.input.lastDevice, 'interact')} ] ${object.label}${unlit ? Texts.horsDuRayon : this.mirrorState(object)}`;
        prompt.classList.add('visible');
      } else if (exitVisible) {
        const pharaoh = this.level.enemies.find(enemy => enemy.type === 'pharaoh' && enemy.alive);
        const state = !this.objectiveComplete ? Texts.passageScelle : pharaoh ? Texts.seuilRetenuParLePharaon : Texts.passageOuvert;
        const destination = Data.CHAPTERS[this.chapterIndex + 1]?.title || Texts.retourLaSurface;
        const chapterArchives = Data.ARCHIVES.filter(archive => archive.chapter === this.chapterIndex);
        const found = chapterArchives.filter(archive => this.profile.archives.includes(archive.id)).length;
        prompt.textContent = Texts.mecanismesArchives(state, destination, this.objectiveCount, this.level.target, found, chapterArchives.length);
        prompt.classList.add('visible');
      } else if (this.level.gates?.some(gate => gate.openedAt === undefined && Math.hypot(gate.x - this.player.x, gate.y - this.player.y) < 1.7 && Math.abs(angleDelta(this.player.a, Math.atan2(gate.y - this.player.y, gate.x - this.player.x))) < .7)) {
        prompt.textContent = Texts.herseOmbreSeulLeRayon;
        prompt.classList.add('visible');
      } else if (this.conduitNear(.45)) {
        const { id, slot } = this.conduitNear(.45);
        prompt.textContent = Texts.est2(CONDUITS[slot].name, this.bearing(this.level.objects.find(object => object.id === id)));
        prompt.classList.add('visible');
      } else {
        prompt.textContent = '';
        prompt.classList.remove('visible');
      }
    }

    // Miroir éclairé : où part le rayon, et où le prochain geste l'enverra.
    mirrorState(object) {
      if (this.level.mechanic !== 'align' || object.done || object.id !== this.beam?.target) return '';
      const now = Texts.rayonVers2(TOWARD[object.orientation].toUpperCase());
      if (projectorState(this.aziz).id === 'sweep') return Texts.revelerLeCuivre(now);
      // Cuivre déjà lu : on sait aussi quelle menace connue attend sur le prochain reflet.
      const next = (object.orientation + 1) % 4, prey = object.revealed && next !== object.targetOrientation && this.strayFind(object, next).enemy;
      return Texts.texte2(now, TOWARD[next].toUpperCase(), prey && this.profile.notebook?.includes(`threat:${prey.type}`) ? Texts.surSonChemin(Data.THREATS[prey.type].name.toUpperCase()) : '');
    }

    // Ce qu'un choix vient de changer : la variation reste affichée deux secondes et demie.
    shift(key) {
      const value = this.aziz[key], state = (this.shifts ||= {})[key] ||= { last: value, sum: 0, until: 0 };
      const change = value - state.last;
      state.last = value;
      if (this.elapsed >= state.until) state.sum = 0;
      if (Math.abs(change) >= .3) { state.sum += change; state.until = this.elapsed + 2.5; }
      return Math.abs(state.sum) < .5 ? '' : ` ${state.sum > 0 ? '▲' : '▼'}${Math.max(1, Math.round(Math.abs(state.sum)))}`;
    }

    // Aziz reste visible : son corps annonce le noir avant la jauge.
    updateAzizView(projector) {
      const { nod, aziz } = this, view = $('#aziz-view'), call = actionLabel(this.profile, this.input.lastDevice, 'call');
      const status = nod.state === 'asleep' ? Texts.ilDort(call) : nod.state === 'drowsy' ? Texts.ilEndort(call) : this.challenge?.type === 'veil' ? Texts.ilSeTait : nod.burst > 0 ? Texts.enSursaut : this.replyUntil > this.elapsed ? Texts.ilRepond : aziz.wake < 35 ? Texts.ilFatigue : Texts.ilVeille;
      if (view.dataset.state !== nod.state) view.dataset.state = nod.state;
      document.body.classList.toggle('aziz-nods', nod.state !== 'awake');
      if ($('#aziz-status').textContent !== status) $('#aziz-status').textContent = status;
      if (this.elapsed < finite(this.nextAzizFrame, 0) && this.elapsed > finite(this.nextAzizFrame, 0) - 1) return;
      this.nextAzizFrame = this.elapsed + .08;
      const canvas = $('#aziz-canvas'), brush = canvas.getContext?.('2d');
      if (!brush) return;
      const sink = nod.state === 'asleep' ? 1 : nod.state === 'drowsy' ? clamp(nod.time / 3, 0, .85) : clamp((45 - aziz.wake) / 150, 0, .3);
      Visuals.drawAziz(brush, canvas.width, canvas.height, {
        time: this.profile.options.reduceMotion ? 0 : this.elapsed, nod: sink, tint: projector.tint,
        beam: projector.online ? projector.power / 1.42 * projector.link / 100 : 0, child: clamp((aziz.corruption - 20) / 60, 0, 1), startled: nod.burst > .2
      });
    }

    showChapterBanner() {
      $('#chapter-kicker').textContent = Texts.dossier17Gizeh1926Chapitre(this.chapterIndex + 1);
      $('#chapter-banner-title').textContent = this.level.title;
      const directive = Data.DIFFICULTIES[this.profile.difficulty].hints ? Texts.directive(this.level.hint) : '';
      $('#chapter-banner-text').textContent = `${this.level.intro}${directive}`;
      const banner = $('#chapter-banner');
      banner.classList.add('visible');
      document.body.classList.add('chapter-intro');
      setTimeout(() => {
        banner.classList.remove('visible');
        setTimeout(() => document.body.classList.remove('chapter-intro'), this.profile.options.reduceMotion ? 0 : 450);
      }, this.profile.options.reduceMotion ? 1700 : 4200);
    }

    // L'apprentissage se lit dans l'état du monde : chaque étape attend le geste, pas la lecture.
    introStep() {
      if (this.chapterIndex !== 0 || this.profile.onboardingComplete || !this.beam) return null;
      if (this.objectiveCount) return this.nod.count && this.nod.state === 'awake' ? 'lamp' : 'wake';
      const seal = this.level.objects.find(object => object.id === this.beam.target);
      const { player, level } = this;
      if (!seal || Math.hypot(seal.x - player.x, seal.y - player.y) > 2.2 || !this.hasLineOfSight(player.x, player.y, seal.x, seal.y))
        return Math.hypot(level.start.x - player.x, level.start.y - player.y) < 1 ? 'move' : 'follow';
      if (this.ritual) return 'charge';
      if (this.nearestObject()?.id !== seal.id) return 'aim';
      return canOperateObjective('seal', this.aziz).ok ? 'charge' : 'focus';
    }

    updateTutorial() {
      const tutorial = $('#tutorial-card'), step = this.introStep();
      if (this.lesson?.step !== step) this.lesson = { step, since: this.elapsed };
      const waited = this.elapsed - this.lesson.since, key = action => actionLabel(this.profile, this.input.lastDevice, action);
      if (step === 'lamp' && waited > 7) {
        this.profile.onboardingComplete = true;
        this.storage.saveProfile(this.profile);
      }
      // Le décor parle d'abord ; la touche ne s'affiche que si le geste tarde.
      const [delay, title, text] = {
        move: [2.5, Texts.marcher, ['touch', 'gamepad'].includes(this.input.lastDevice) ? Texts.unCotePourAvancerAutre :
          this.input.touchEnabled ? Texts.leJoystickOuPourAvancer(key('forward')) : Texts.pourAvancerLaSourisPour(key('forward'))],
        follow: [9, Texts.suivreLeRayon, Texts.azizFaitRespirerLaLumiere],
        aim: [2.5, Texts.viserLeSceau, Texts.approchezEtPlacezLeAu],
        focus: [1.5, Texts.resserrerLeFaisceau, Texts.transmetLeSignalAzizPasse(key('signal'))],
        charge: [1.5, Texts.charger, Texts.puisRestezPresDuSceau(key('interact'))],
        wake: [0, Texts.azizVacille, Texts.quandLeRayonBaisseAppelez(key('call'))],
        lamp: [0, Texts.menagerHuile, Texts.coupeLaLampeLeBruit(key('lamp'))]
      }[step] || [];
      const shown = !!step && !this.profile.onboardingComplete && waited >= delay;
      tutorial.classList.toggle('visible', shown);
      if (shown) tutorial.innerHTML = `<b>${title}</b><span>${text}</span>`;
    }

    loop(now) {
      const dt = Math.min(.05, Math.max(0, (now - this.last) / 1000));
      if (this.gpuActive && this.mode === 'playing') this.gpu?.governor.sample(now - this.last);
      this.last = now;
      this.resize();
      this.update(dt);
      if (this.mode === 'playing' && this.level && $('#game-screen').classList.contains('active')) this.render();
      if (this.mode === 'playing') this.updateTutorial();
      this.input.endFrame();
      requestAnimationFrame(this.loop);
    }

    drawObjectSprite(context, sprite, size) {
      Visuals.drawProp(context, sprite, size);
    }

    drawViewmodel(context, width, height, projector) {
      Visuals.drawViewmodel(context, width, height, {
        lampOn: this.player.lampOn, battery: this.player.battery, projector,
        signalActive: this.signalCooldown > 0, magnesium: this.flashTime > 0,
        veil: this.challenge?.type === 'veil', reduceFlashes: this.profile.options.reduceFlashes === true
      });
    }

    drawEnemySprite(context, sprite, pixelsPerUnit) {
      const dimensions = Visuals.enemyMetrics(sprite.type);
      const size = pixelsPerUnit * dimensions.unitScale;
      context.save();
      context.translate(0, -dimensions.bottom * size);
      // Mêmes postures qu'en 3D, appliquées depuis les pieds.
      const pose = Visuals.enemyPose(sprite, Data.THREATS[sprite.type].strike), foot = dimensions.bottom * size;
      context.translate(0, foot);
      context.transform(1 + pose.lunge * .3, 0, pose.slump * .22, 1 + pose.raise * pose.stretch - pose.slump * .3, 0, 0);
      context.translate(0, -foot);
      const color = Data.THREATS[sprite.type].color;
      context.fillStyle = '#050403';
      context.strokeStyle = color;
      context.lineWidth = Math.max(1.5, size * .018);
      if (sprite.type === 'scarabs') {
        for (let index = 0; index < 7; index++) {
          const angle = index * 2.4;
          const radius = size * (.05 + (index % 3) * .045);
          context.beginPath();
          context.ellipse(Math.cos(angle) * size * .18, Math.sin(angle) * size * .16, radius, radius * .62, angle, 0, Math.PI * 2);
          context.fill();
          context.stroke();
        }
      } else if (sprite.type === 'jackal') {
        context.beginPath();
        context.ellipse(0, size * .05, size * .3, size * .16, 0, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.beginPath();
        context.moveTo(size * .12, -size * .08);
        context.lineTo(size * .26, -size * .31);
        context.lineTo(size * .31, -size * .04);
        context.closePath();
        context.fill();
        context.stroke();
        context.fillRect(-size * .2, size * .12, size * .06, size * .3);
        context.fillRect(size * .14, size * .12, size * .06, size * .3);
      } else if (sprite.type === 'scribe') {
        context.beginPath();
        context.moveTo(0, -size * .48);
        context.lineTo(size * .22, size * .42);
        context.lineTo(-size * .22, size * .42);
        context.closePath();
        context.fill();
        context.stroke();
        context.fillStyle = color;
        context.fillRect(-size * .05, -size * .32, size * .1, size * .38);
      } else if (sprite.type === 'veiled') {
        context.beginPath();
        context.moveTo(0, -size * .46);
        context.quadraticCurveTo(size * .3, -size * .04, size * .22, size * .43);
        context.lineTo(-size * .22, size * .43);
        context.quadraticCurveTo(-size * .3, -size * .04, 0, -size * .46);
        context.fill();
        context.stroke();
        context.fillStyle = color;
        context.globalAlpha *= .55;
        context.fillRect(-size * .13, -size * .15, size * .26, size * .03);
      } else {
        context.beginPath();
        context.ellipse(0, size * .03, size * (sprite.type === 'pharaoh' ? .31 : .23), size * .45, 0, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.beginPath();
        context.arc(0, -size * .3, size * .14, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        if (sprite.type === 'pharaoh') {
          context.fillStyle = color;
          context.beginPath();
          context.moveTo(-size * .2, -size * .42);
          context.lineTo(-size * .1, -size * .6);
          context.lineTo(0, -size * .44);
          context.lineTo(size * .1, -size * .6);
          context.lineTo(size * .2, -size * .42);
          context.closePath();
          context.fill();
        }
      }
      if (sprite.type !== 'scarabs') {
        context.fillStyle = sprite.state === 'stunned' ? '#fff6cf' : '#f3a654';
        context.shadowColor = context.fillStyle;
        context.shadowBlur = 8;
        const glare = 1 + pose.raise * 1.4;
        context.fillRect(-size * .07, -size * .31, size * .035 * glare, size * .025 * glare);
        context.fillRect(size * .035, -size * .31, size * .035 * glare, size * .025 * glare);
        // Ombre ouverte : une fente claire, lisible sans couleur.
        if (sprite.exposed) context.fillRect(-size * .02, -size * .12, size * .04, size * .42);
      }
      context.restore();
    }

    // Objets et menaces projetés, du plus lointain au plus proche, pour les deux rendus.
    visibleSprites(camera) {
      const objects = this.level.objects.filter(object => !object.done || !['archive', 'oil', 'flash'].includes(object.type)).map(object => ({
        ...object,
        active: object.id === this.ritual?.id || object.id === this.challenge?.objectId || Boolean(this.beam?.impact) && object.id === this.beam.target,
        orientation: this.beam?.swing?.object.id === object.id ? this.beam.swing.from + this.beam.swing.clock : object.orientation,
        color: object.done ? '#91b9a1' : object.type === 'archive' ? '#91c4cf' :
          object.reply && canOperateObjective('memory', this.aziz).ok ? ['#efe6c4', '#d8452f', '#8fb4e6', '#ffb040'][object.sequenceSlot] :
          object.type === this.level.kind ? (canOperateObjective(this.level.kind, this.aziz).ok ? '#f4ce73' : '#86633d') : '#aa7d43',
        enemy: false
      }));
      const exitOpen = this.objectiveComplete && !(this.level.finale && this.level.enemies.some(enemy => enemy.type === 'pharaoh' && enemy.alive));
      objects.push({ ...this.level.exit, id: 'exit', type: 'exit', label: Texts.passage,
        open: exitOpen, color: exitOpen ? '#fff0b0' : '#a78b58', enemy: false });
      const gates = (this.level.gates || []).filter(gate => gate.openedAt === undefined || this.elapsed - gate.openedAt < 1.6)
        .map(gate => ({ ...gate, fade: gate.openedAt === undefined ? 0 : (this.elapsed - gate.openedAt) / 1.6 }));
      const impact = this.beam?.impact, isDone = id => this.level.objects.some(object => object.id === id && object.done);
      // Le repli Canvas garde les repères de jeu : yeux gravés, conduits et enseignes.
      const decor = [...(this.level.decor || []), ...gates].map((item, index) => ({ ...item, id: `decor-${index}`, decor: true, color: '#6b5a3c', enemy: false,
        ...(item.type === 'eye' && { color: '#ffce82', active: Boolean(impact) && Math.hypot(impact.x - item.x, impact.y - item.y) < .1 }),
        ...(item.type === 'conduit' && { bearing: this.player.a }),
        ...(item.stone && { color: CONDUITS[item.orientation].color, done: isDone(item.stone) }),
        ...(item.type === 'well' && { color: '#ffc65a', orientation: this.level.conduits.reduce((mask, { id, slot }) => mask + (isDone(id) ? 1 << slot : 0), 0) })
      })).filter(item => this.gpu || ['eye', 'conduit', 'emblem'].includes(item.type));
      return [
        ...objects, ...decor,
        // En WebGL2, une menace vaincue se défait en sable pendant 1,6 s.
        ...this.level.enemies.filter(enemy => enemy.alive || this.gpu && this.elapsed - enemy.diedAt < 1.6)
          .map(enemy => ({ ...enemy, enemy: true, fade: enemy.alive ? 0 : (this.elapsed - enemy.diedAt) / 1.6 }))
      ].map(sprite => {
        const dimensions = sprite.enemy ? Visuals.enemyMetrics(sprite.type) : Visuals.propMetrics(sprite.type);
        const projection = Visuals.projectSprite(camera, this.player, sprite, dimensions);
        return projection ? { ...sprite, ...projection, dimensions } : null;
      }).filter(Boolean)
        .sort((left, right) => right.cameraDepth - left.cameraDepth);
    }

    renderGpu(camera, projector, options, shake) {
      if (this.gpu?.governor.state.exhausted) {
        // Appareil trop lent même au palier minimal : retour définitif au rendu Canvas.
        this.gpu.dispose();
        this.gpu = null;
      }
      if (!this.gpu) return false;
      const sprites = this.visibleSprites(camera);
      for (const sprite of sprites) {
        // Occlusion : trois lignes de vue suffisent à écarter les objets entièrement masqués.
        const side = sprite.dimensions.width * .6 / Math.max(.1, sprite.distance);
        const dx = sprite.x - this.player.x, dy = sprite.y - this.player.y;
        // Un décor occupe sa case : on vise sa face visible, pas son centre.
        const near = sprite.decor && !['lotus', 'papyrus', 'relay', 'eye', 'conduit', 'emblem'].includes(sprite.type) ? Math.max(0, 1 - .74 / Math.max(.75, sprite.distance)) : 1;
        sprite.hidden = ![0, -side, side].some(offset => this.hasLineOfSight(this.player.x, this.player.y, this.player.x + (dx - dy * offset) * near, this.player.y + (dy + dx * offset) * near));
        sprite.glow = sprite.type === 'eye' && sprite.active ? 1.2 : sprite.type === 'well' ? .8 : sprite.enemy || sprite.decor ? 0 : sprite.type === 'exit' ? (sprite.open ? 1.3 : .12) : sprite.done ? .22 :
          sprite.type === this.level.kind ? (sprite.active ? 1.4 : .5) : .12;
      }
      const image = this.gpu.render({
        level: this.level, camera, sprites, options, projector,
        player: { ...this.player, a: this.player.a + shake / camera.focal },
        elapsed: this.elapsed, flashTime: this.flashTime, objectiveComplete: this.objectiveComplete,
        signalActive: this.signalCooldown > 0, veil: this.challenge?.type === 'veil',
        weather: Atmosphere.weatherAt(this.chapterIndex, this.elapsed), lightning: Atmosphere.lightningAt(this.chapterIndex, this.elapsed), dark: this.aziz.asleep === true, beam: this.beamByDistance(),
        celestial: Atmosphere.celestial(this.chapterIndex)
      });
      if (!image) return false;
      this.ctx.drawImage(image, 0, 0);
      return true;
    }

    // Repli Canvas : bassins projetés au sol avant les murs, qui les masquent ensuite.
    drawCanvasWater(context, camera, options) {
      const cosine = Math.cos(this.player.a), sine = Math.sin(this.player.a), near = .12;
      (this.level.water || []).forEach((row, y) => row.forEach((wet, x) => {
        if (!wet || Math.hypot(x + .5 - this.player.x, y + .5 - this.player.y) > 10) return;
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([dx, dy]) => {
          const px = x + dx - this.player.x, py = y + dy - this.player.y;
          return { depth: px * cosine + py * sine, side: py * cosine - px * sine };
        });
        const clipped = corners.flatMap((point, index) => {
          const next = corners[(index + 1) % 4], out = point.depth >= near ? [point] : [];
          if (point.depth >= near !== next.depth >= near) {
            const ratio = (near - point.depth) / (next.depth - point.depth);
            out.push({ depth: near, side: point.side + (next.side - point.side) * ratio });
          }
          return out;
        });
        if (clipped.length < 3) return;
        context.beginPath();
        clipped.forEach((point, index) => {
          const scale = camera.focal / point.depth, sx = camera.width / 2 + point.side * scale, sy = camera.horizon + camera.eyeHeight * scale;
          if (index) context.lineTo(sx, sy); else context.moveTo(sx, sy);
        });
        context.closePath();
        const shimmer = options.reduceMotion ? 0 : Math.sin(this.elapsed * 1.7 + x * 1.9 + y * 2.7) * .06;
        context.fillStyle = `rgba(52,108,104,${(.34 + shimmer).toFixed(3)})`;
        context.fill();
      }));
    }

    // Repli Canvas : le rayon est découpé en petits traits, chacun masqué par le mur qui le précède.
    drawCanvasBeam(context, camera, projector) {
      const cos = Math.cos(this.player.a), sin = Math.sin(this.player.a), { width, focal, horizon, eyeHeight } = camera;
      const project = point => {
        const dx = point.x - this.player.x, dy = point.y - this.player.y, depth = dx * cos + dy * sin;
        if (depth < .15) return null;
        const x = width / 2 + (dy * cos - dx * sin) / depth * focal;
        const wall = this.depth[Math.floor(x / width * this.depth.length)];
        return wall === undefined || wall + .06 < depth ? null : { x, y: horizon + (eyeHeight - point.z) / depth * focal, depth };
      };
      context.save();
      context.globalCompositeOperation = 'lighter';
      context.strokeStyle = '#ffce82';
      for (const { from, to } of this.beam?.segments || []) {
        const pieces = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / .25));
        for (let index = 0, last = null; index <= pieces; index++) {
          const at = index / pieces, next = project({ x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at, z: from.z + (to.z - from.z) * at });
          if (last && next) for (const [size, alpha] of [[.12, .16], [.03, .6]]) {
            context.globalAlpha = alpha * clamp(projector.link / 100 * finite(this.aziz.dim, 1), 0, 1) * clamp(1.2 - next.depth / 16, .1, 1);
            context.lineWidth = Math.min(40, size * focal / next.depth);
            context.beginPath(); context.moveTo(last.x, last.y); context.lineTo(next.x, next.y); context.stroke();
          }
          last = next;
        }
      }
      context.restore();
    }

    drawCanvasWorld(context, camera, projector, options) {
      const { width, height, horizon } = camera;
      const portableOn = this.player.lampOn && this.player.battery > 0;
      context.fillStyle = '#050405';
      context.fillRect(-3, 0, width + 6, horizon);
      const floor = context.createLinearGradient(0, horizon, 0, horizon + height / 2);
      floor.addColorStop(0, '#24170f');
      floor.addColorStop(.32, '#100b08');
      floor.addColorStop(1, '#020202');
      context.fillStyle = floor;
      context.fillRect(-3, horizon, width + 6, height - horizon);
      context.strokeStyle = 'rgba(170,120,65,.06)';
      for (let row = 1; row < 9; row++) {
        const y = horizon + (height / 2) * (row / 9) ** 1.7;
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }

      this.drawCanvasWater(context, camera, options);
      const steady = this.steadiness(projector);
      const rays = Math.max(220, Math.min(width, this.profile.options.quality === 'low' ? 300 : Math.floor(500 * Math.min(1, width / 1000))));
      if (this.depth.length !== rays) this.depth = new Float32Array(rays);
      for (let index = 0; index < rays; index++) {
        // Même plan de projection pour les colonnes des murs et les objets.
        const rayOffset = Math.atan(((index + .5) * width / rays - width / 2) / camera.focal);
        const rayAngle = this.player.a + rayOffset;
        const stepX = Math.cos(rayAngle), stepY = Math.sin(rayAngle);
        let distance = .04;
        for (; distance < 19; distance += .04) {
          const x = this.player.x + stepX * distance;
          const y = this.player.y + stepY * distance;
          if (this.wall(x, y)) break;
        }
        distance *= Math.cos(rayOffset);
        this.depth[index] = distance;
        const wallScale = camera.focal / Math.max(camera.nearPlane, distance);
        const sliceHeight = camera.wallHeight * wallScale;
        const wallTop = camera.horizon + (camera.eyeHeight - camera.wallHeight) * wallScale;
        // Cœur : la zone qui brûle et révèle. Le halo, huit fois plus faible, ne fait qu'adoucir le bord.
        const relative = Math.abs(rayOffset), glow = beam => Mechanics.spotlight(relative, distance / Math.cos(rayOffset), beam) || .12 * Mechanics.spotlight(relative, distance, { cone: beam.cone * 1.5, range: beam.range });
        const portable = portableOn ? glow(Mechanics.LAMP) : 0;
        const projected = projector.online ? glow(projector) * steady * projector.link / 100 * projector.power : 0;
        const light = clamp(.07 + portable * .8 + projected * .9, .05, 1.25);
        const base = Math.round(13 + light * 112);
        const hitX = this.player.x + stepX * (distance / Math.cos(rayOffset) + .02), hitY = this.player.y + stepY * (distance / Math.cos(rayOffset) + .02);
        // Repli Canvas : une herse fermée se lit comme une grille violette.
        const shroud = this.level.grid[Math.floor(hitY)]?.[Math.floor(hitX)] === 4;
        const mouth = this.level.kind === 'echo' && this.level.conduits?.length && this.level.grid[Math.floor(hitY)]?.[Math.floor(hitX)] === 3;
        context.fillStyle = mouth ? `rgb(${Math.round(base * .5)},${Math.round(base * .95)},${Math.round(base * .8)})` : shroud ? (Math.floor((hitX + hitY) * 7) % 2 ? '#0d0714' : `rgb(${Math.round(base * .62)},${Math.round(base * .34)},${Math.round(base * .9)})`) : `rgb(${base},${Math.round(base * .68)},${Math.round(base * .37)})`;
        context.fillRect(index * width / rays, wallTop, width / rays + 1, sliceHeight);
        if (index % 9 === 0) {
          context.fillStyle = 'rgba(18,10,6,.18)';
          context.fillRect(index * width / rays, wallTop, 1, sliceHeight);
        }
      }

      this.drawCanvasBeam(context, camera, projector);
      const sprites = this.visibleSprites(camera);
      for (const sprite of sprites) {
        const padding = Math.max(8, sprite.scale * .02);
        const firstRay = Math.max(0, Math.floor((sprite.left - padding) / width * rays));
        const lastRay = Math.min(rays - 1, Math.ceil((sprite.right + padding) / width * rays));
        context.save();
        context.beginPath();
        let visible = false;
        let runStart = -1;
        for (let ray = firstRay; ray <= lastRay + 1; ray++) {
          const clear = ray <= lastRay && this.depth[ray] + .04 >= sprite.cameraDepth;
          if (clear && runStart < 0) runStart = ray;
          if (!clear && runStart >= 0) {
            context.rect(runStart * width / rays, 0, (ray - runStart) * width / rays, height);
            visible = true;
            runStart = -1;
          }
        }
        if (!visible) { context.restore(); continue; }
        context.clip();
        context.globalAlpha = clamp(1 - sprite.distance / 19, .16, 1);
        context.translate(sprite.screenX, sprite.baseY);
        if (sprite.enemy) this.drawEnemySprite(context, sprite, sprite.scale);
        else this.drawObjectSprite(context, sprite, sprite.scale);
        context.restore();
      }

      const fog = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * .08, width / 2, height / 2, Math.max(width, height) * .7);
      fog.addColorStop(0, 'rgba(0,0,0,0)');
      fog.addColorStop(.56, `rgba(0,0,0,${portableOn ? .18 : .38})`);
      fog.addColorStop(1, `rgba(0,0,0,${portableOn ? .72 : .91})`);
      context.fillStyle = fog;
      context.fillRect(-3, 0, width + 6, height);
    }

    render() {
      const context = this.ctx;
      const width = this.canvas.width;
      const height = this.canvas.height;
      const options = this.profile.options;
      const camera = Visuals.createCamera(width, height, options.fov * Math.PI / 180, this.pitch);
      camera.eyeHeight -= finite(this.wade, 0) * .11;
      const projector = projectorState(this.aziz);
      const shake = options.reduceMotion ? 0 : (100 - this.player.calm) / 100 * Math.sin(this.elapsed * 19) * 1.8;
      const gpu = this.gpuActive = this.renderGpu(camera, projector, options, shake);
      context.save();
      if (!gpu) {
        context.filter = Visuals.sceneFilter(options);
        context.translate(shake, 0);
        this.drawCanvasWorld(context, camera, projector, options);
      }
      if (!options.reduceFlashes && projector.link < 24 && Math.floor(this.elapsed * 12) % 7 === 0) {
        context.fillStyle = `rgba(0,0,0,${(24 - projector.link) / 42})`;
        context.fillRect(-3, 0, width + 6, height);
      }
      if (!options.reduceFlashes && this.flashTime > 0) {
        context.fillStyle = `rgba(255,239,197,${clamp(this.flashTime * 3.8, 0, 1) * (gpu ? .45 : 1)})`;
        context.fillRect(-3, 0, width + 6, height);
      }
      if (this.player.health < 38) {
        context.fillStyle = `rgba(105,0,0,${(38 - this.player.health) / 145})`;
        context.fillRect(-3, 0, width + 6, height);
      }
      if (!options.reduceFlashes && this.challenge?.type === 'veil') {
        context.fillStyle = `rgba(215,210,190,${.025 + (options.reduceMotion ? 0 : Math.sin(this.elapsed * 26) * .018)})`;
        context.fillRect(-3, 0, width + 6, height);
      }
      context.restore();
      if (gpu) return;
      // Le matériel tenu suit le viewport et reste indépendant du FOV et du tremblement.
      context.save();
      context.filter = Visuals.sceneFilter(options);
      this.drawViewmodel(context, width, height, projector);
      context.restore();
    }
  }

  window.AZIZ_GAME = Object.freeze({ Game, ui });
})();
