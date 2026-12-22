(() => {
  'use strict';

  const Data = window.AZIZ_DATA;
  const Mechanics = window.AZIZ_MECHANICS;
  const Visuals = window.AZIZ_VISUALS;
  const Atmosphere = window.AZIZ_ATMOSPHERE;
  const Renderer = window.AZIZ_RENDERER?.Renderer;
  if (!Data || !Mechanics || !Visuals) throw new Error('Le moteur AZIZ est incomplet.');

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const clone = value => structuredClone(value);
  const { clamp, angleDelta, projectorState, nextProjectorMode, canOperateObjective, tensionTarget, endingKey, formatDuration } = Mechanics;
  const STORAGE_KEY = 'aziz-v1.2.0-save';
  const PROFILE_KEY = 'aziz-v1.2.0-profile';
  const ORIENTATIONS = ['nord', 'est', 'sud', 'ouest'];
  const TOWARD = ['le nord', 'l’est', 'le sud', 'l’ouest'];
  // Conduits du Puits (0 à 2), puis rainures du Palais (pylônes I à V) : couleur, nom, voix.
  const CONDUITS = [
    { color: '#63c9c4', name: 'CONDUIT DU SOUFFLE · SA PIERRE', tone: 262, length: 1.5, wave: 'sine' },
    { color: '#b9a7e0', name: 'CONDUIT DU SILENCE · SA PIERRE', tone: 87, length: 2.2, wave: 'sine' },
    { color: '#ffc65a', name: 'CONDUIT DU SOLEIL · SA PIERRE', tone: 392, length: .9, wave: 'triangle' },
    ...Visuals.PYLON_COLORS.map((color, index) => ({ color, name: `RAINURE DU PYLÔNE ${['I', 'II', 'III', 'IV', 'V'][index]} · IL`, tone: [196, 220, 262, 294, 330][index], length: 1.2, wave: 'triangle' }))
  ];
  const ACTIONS = Object.freeze({
    forward: { title: 'Avancer', keys: ['KeyW', 'KeyZ', 'ArrowUp'] },
    backward: { title: 'Reculer', keys: ['KeyS', 'ArrowDown'] },
    strafeLeft: { title: 'Pas à gauche', keys: ['KeyA', 'KeyQ'] },
    strafeRight: { title: 'Pas à droite', keys: ['KeyD'] },
    turnLeft: { title: 'Tourner à gauche', keys: ['ArrowLeft'] },
    turnRight: { title: 'Tourner à droite', keys: ['ArrowRight'] },
    run: { title: 'Courir', keys: ['ShiftLeft', 'ShiftRight'], touch: 'COURIR', pad: 'Clic stick gauche' },
    interact: { title: 'Examiner / actionner', keys: ['KeyE', 'Enter'], codes: ['Mouse0', 'Pad:interact', 'Touch:interact'], touch: 'EXAMINER', pad: 'A / Croix', mouse: 'clic gauche' },
    call: { title: 'Appeler Aziz', keys: ['KeyF'], codes: ['Pad:call', 'Touch:call'], touch: 'AZIZ', pad: 'X / Carré' },
    signal: { title: 'Changer le projecteur', keys: ['KeyC'], codes: ['Mouse2', 'Pad:signal', 'Touch:signal'], touch: 'SIGNAL', pad: 'B / Rond', mouse: 'clic droit' },
    flash: { title: 'Flash au magnésium', keys: ['Space'], codes: ['Pad:flash', 'Touch:flash'], touch: 'FLASH', pad: 'Y / Triangle' },
    lamp: { title: 'Allumer / éteindre la lampe', keys: ['KeyL'], codes: ['Pad:lamp', 'Touch:lamp'], touch: 'LAMPE', pad: 'LB / L1' },
    journal: { title: 'Ouvrir le carnet', keys: ['Tab', 'KeyJ'], codes: ['Pad:journal'], touch: 'Pause → Journal', pad: 'View / Pavé tactile' },
    pause: { title: 'Pause', keys: ['Escape'], codes: ['Escape', 'Pad:pause', 'Touch:pause'], touch: 'Ⅱ', pad: 'Menu / Options' }
  });
  const DEFAULT_BINDINGS = Object.freeze(Object.fromEntries(Object.entries(ACTIONS).map(([key, action]) => [key, Object.freeze([...action.keys])])));
  const validBinding = (code, action) => typeof code === 'string' &&
    (/^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right)|Space|Enter|Shift(Left|Right)|Backspace|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Backslash|Minus|Equal)$/.test(code) || code === 'Escape' && action === 'pause' || code === 'Tab' && action === 'journal');
  function normalizeBindings(candidate) {
    const result = {};
    const used = new Set();
    for (const [action, defaults] of Object.entries(DEFAULT_BINDINGS)) {
      const raw = candidate?.[action];
      const keys = Array.isArray(raw) && raw.length > 0 && raw.length <= 3 && raw.every(code => validBinding(code, action)) ? [...new Set(raw)] : [...defaults];
      if (keys.some(code => used.has(code))) return clone(DEFAULT_BINDINGS);
      keys.forEach(code => used.add(code));
      result[action] = keys;
    }
    return result;
  }
  const actionKeys = (profile, action) => profile?.options?.bindings?.[action] || DEFAULT_BINDINGS[action];
  const actionCodes = (profile, action) => [...actionKeys(profile, action), ...(ACTIONS[action].codes || [])];
  function keyLabel(code) {
    const names = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espace', Enter: 'Entrée', Escape: 'Échap', Tab: 'Tab', ShiftLeft: 'Maj gauche', ShiftRight: 'Maj droite', Backspace: 'Retour arrière', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=' };
    return names[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Pavé ');
  }
  function actionLabel(profile, device, action) {
    const definition = ACTIONS[action];
    if (device === 'touch' && definition.touch) return definition.touch;
    if (device === 'gamepad' && definition.pad) return definition.pad;
    const keys = actionKeys(profile, action).map(keyLabel).join(' / ');
    return device === 'mouse' && definition.mouse ? `${keys} / ${definition.mouse}` : keys;
  }
  function remapBinding(profile, action, code) {
    if (!Object.hasOwn(ACTIONS, action) || !validBinding(code, action)) return 'Cette touche est réservée ou indisponible. Choisissez une touche simple.';
    const bindings = normalizeBindings(profile.options.bindings);
    const conflict = Object.entries(bindings).find(([other, keys]) => other !== action && keys.includes(code));
    if (conflict) return `${keyLabel(code)} est déjà utilisée pour « ${ACTIONS[conflict[0]].title} ». Choisissez une autre touche.`;
    profile.options.bindings = { ...bindings, [action]: [code] };
    return '';
  }
  function controlsSummary(profile, device) {
    const label = action => actionLabel(profile, device, action);
    const move = device === 'touch' ? 'Joystick : marcher · glisser sur la vue : regarder' : device === 'gamepad' ? 'Stick gauche : marcher · stick droit : regarder' :
      `${label('forward')} / ${label('backward')} : avancer / reculer · ${label('strafeLeft')} / ${label('strafeRight')} : pas de côté · ${label('turnLeft')} / ${label('turnRight')} : tourner · souris : regarder`;
    return `${move} · ${label('run')} : courir · ${label('interact')} : examiner · ${label('call')} : appeler Aziz · ${label('signal')} : signal · ${label('flash')} : flash · ${label('lamp')} : lampe · ${label('journal')} : carnet · ${label('pause')} : pause.`;
  }
  function collectionEntries(profile, { category = 'archives', filter = 'all', chapter = 'all' } = {}) {
    let entries;
    if (category === 'achievements') entries = Data.ACHIEVEMENTS.map(item => {
      const found = profile.achievements.includes(item.id);
      const secret = item.id === 'aube' && !found;
      return { id: item.id, found, title: secret ? 'Succès secret' : item.title,
        text: `${found ? 'Obtenu' : 'À accomplir'} · ${secret ? 'Découvrez un dénouement rare.' : item.description}` };
    });
    else if (category === 'endings') entries = Object.entries(Data.ENDINGS).map(([id, ending]) => {
      const found = profile.endings.includes(id);
      return { id, found, title: found ? ending.title : 'Fin non découverte', text: found ? ending.text : 'Poursuivez votre relation avec Aziz pour découvrir un autre dénouement.' };
    });
    else entries = Data.ARCHIVES.filter(item => chapter === 'all' || item.chapter === Number(chapter)).map(item => {
      const found = profile.archives.includes(item.id);
      return { id: item.id, found, title: item.title, text: found ? item.text : 'Document non découvert.' };
    });
    return entries.filter(entry => filter === 'all' || (filter === 'found' ? entry.found : !entry.found));
  }
  function notebookEntries(profile) {
    const discovered = new Set(profile.notebook || []);
    return Data.CHAPTERS.map(chapter => ({
      id: chapter.id, title: chapter.title,
      entries: [
        ...chapter.objects.filter(object => discovered.has(object.id)).map(object => ({
          title: object.label,
          text: object.text ? object.text : chapter.mechanic === 'align' ?
            `Orientation constatée : ${ORIENTATIONS[object.targetOrientation]}.` : 'Mécanisme actionné au cours d’une expédition.'
        })),
        ...Data.ARCHIVES.filter(archive => archive.chapter === chapter.index && profile.archives.includes(archive.id)).map(archive => ({ title: archive.title, text: archive.text }))
      ]
    })).filter(chapter => chapter.entries.length);
  }
  const DEFAULT_OPTIONS = Object.freeze({
    volume: .68,
    effectsVolume: 1,
    ambienceVolume: .8,
    voiceVolume: 1,
    reduceDynamicRange: false,
    brightness: 1,
    reduceFlashes: false,
    sensitivity: .9,
    fov: 66,
    quality: 'auto',
    subtitles: true,
    voices: false,
    reduceMotion: false,
    largeText: false,
    highContrast: false,
    directionCues: true,
    bindings: DEFAULT_BINDINGS,
    touchScale: 1,
    touchSide: 'right',
    touchSprint: 'toggle'
  });
  const DEFAULT_PROFILE = Object.freeze({
    difficulty: 'expedition',
    unlocked: 1,
    archives: [],
    achievements: [],
    endings: [],
    visited: [],
    notebook: [],
    notebookRecent: null,
    onboardingComplete: false,
    options: DEFAULT_OPTIONS
  });
  const DEFAULT_STATS = Object.freeze({
    calls: 0,
    flashes: 0,
    hits: 0,
    signals: 0,
    revives: 0,
    deaths: 0,
    puzzleErrors: 0,
    correctResponses: 0,
    objectives: 0,
    objectiveAttempts: 0,
    chaptersCompleted: 0,
    rayKills: 0,
    startedAt: 0
  });
  const DEFAULT_CHAPTER_STATS = Object.freeze({ calls: 0, flashes: 0, hits: 0, mirrorErrors: 0 });

  const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const bounded = (value, minimum, maximum, fallback = minimum) => clamp(finite(value, fallback), minimum, maximum);
  const uniqueAllowed = (values, allowed) => [...new Set((Array.isArray(values) ? values : []).filter(value => allowed.has(value)))];
  const DIFFICULTY_ORDER = ['exploration', 'expedition', 'eclipse'];
  const knownDifficulty = value => DIFFICULTY_ORDER.includes(value) ? value : null;
  const emptyCampaignEvents = () => ({ objectives: [], responses: [], chapters: [] });
  const connectedGamepad = () => Array.from(navigator.getGamepads?.() || []).find(pad => pad && pad.connected !== false);

  class Storage {
    constructor() {
      this.memory = new Map();
      this.degraded = false;
      this.onDegraded = null;
    }

    markDegraded() {
      if (this.degraded) return;
      this.degraded = true;
      queueMicrotask(() => this.onDegraded?.());
    }

    read(key) {
      if (this.degraded && this.memory.has(key)) return this.memory.get(key);
      try {
        const value = localStorage.getItem(key);
        this.memory.set(key, value);
        return value;
      } catch {
        this.markDegraded();
        return this.memory.get(key) ?? null;
      }
    }

    write(key, value) {
      this.memory.set(key, value);
      try {
        localStorage.setItem(key, value);
        return true;
      } catch {
        this.markDegraded();
        return false;
      }
    }

    remove(key) {
      this.memory.set(key, null);
      try {
        localStorage.removeItem(key);
        return true;
      } catch {
        this.markDegraded();
        return false;
      }
    }

    normalizeProfile(candidate) {
      const raw = candidate && typeof candidate === 'object' ? candidate : {};
      const rawOptions = raw.options && typeof raw.options === 'object' ? raw.options : {};
      const difficulty = typeof raw.difficulty === 'string' && Object.hasOwn(Data.DIFFICULTIES, raw.difficulty) ? raw.difficulty : DEFAULT_PROFILE.difficulty;
      const archiveIds = new Set(Data.ARCHIVES.map(item => item.id));
      const achievementIds = new Set(Data.ACHIEVEMENTS.map(item => item.id));
      const endingIds = new Set(Object.keys(Data.ENDINGS));
      const chapterIds = new Set(Data.CHAPTERS.map(item => item.id));
      const noteIds = new Set(Data.CHAPTERS.flatMap(chapter => chapter.objects.filter(object => object.type === 'inscription' || object.type === chapter.kind).map(object => object.id)));
      for (const type of Object.keys(Data.THREATS)) noteIds.add(`threat:${type}`);
      const recent = raw.notebookRecent;
      const quality = ['auto', 'low', 'high', 'ultra'].includes(rawOptions.quality) ? rawOptions.quality : DEFAULT_OPTIONS.quality;
      return {
        difficulty,
        unlocked: Math.trunc(bounded(raw.unlocked, 1, 6, 1)),
        archives: uniqueAllowed(raw.archives, archiveIds),
        achievements: uniqueAllowed(raw.achievements, achievementIds),
        endings: uniqueAllowed(raw.endings, endingIds),
        visited: uniqueAllowed(raw.visited, chapterIds),
        notebook: uniqueAllowed(raw.notebook, noteIds),
        notebookRecent: recent && chapterIds.has(recent.chapterId) && typeof recent.text === 'string' ? { chapterId: recent.chapterId, text: recent.text.trim().slice(0, 1000) } : null,
        onboardingComplete: raw.onboardingComplete === true,
        options: {
          volume: bounded(rawOptions.volume, 0, 1, DEFAULT_OPTIONS.volume),
          effectsVolume: bounded(rawOptions.effectsVolume, 0, 1, DEFAULT_OPTIONS.effectsVolume),
          ambienceVolume: bounded(rawOptions.ambienceVolume, 0, 1, DEFAULT_OPTIONS.ambienceVolume),
          voiceVolume: bounded(rawOptions.voiceVolume, 0, 1, DEFAULT_OPTIONS.voiceVolume),
          reduceDynamicRange: rawOptions.reduceDynamicRange === true,
          brightness: bounded(rawOptions.brightness, .7, 1.6, DEFAULT_OPTIONS.brightness),
          reduceFlashes: rawOptions.reduceFlashes === true,
          sensitivity: bounded(rawOptions.sensitivity, .3, 2, DEFAULT_OPTIONS.sensitivity),
          fov: bounded(rawOptions.fov, 55, 85, DEFAULT_OPTIONS.fov),
          quality,
          subtitles: rawOptions.subtitles !== false,
          voices: rawOptions.voices === true,
          reduceMotion: rawOptions.reduceMotion === true,
          largeText: rawOptions.largeText === true,
          highContrast: rawOptions.highContrast === true,
          directionCues: rawOptions.directionCues !== false,
          bindings: normalizeBindings(rawOptions.bindings),
          touchScale: bounded(rawOptions.touchScale, .85, 1.25, 1),
          touchSide: rawOptions.touchSide === 'left' ? 'left' : 'right',
          touchSprint: rawOptions.touchSprint === 'hold' ? 'hold' : 'toggle'
        }
      };
    }

    validProfile(candidate) {
      return !!candidate && typeof candidate === 'object' &&
        Array.isArray(candidate.archives) && Array.isArray(candidate.achievements) && Array.isArray(candidate.endings);
    }

    normalizeSave(candidate) {
      if (!candidate || candidate.version !== Data.VERSION || !Number.isInteger(candidate.chapterIndex)) return null;
      const chapterIndex = candidate.chapterIndex;
      const level = Data.CHAPTERS[chapterIndex];
      if (!level || !candidate.player || typeof candidate.player !== 'object') return null;
      const walkable = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= 1 && y >= 1 &&
        x < level.w - 1 && y < level.h - 1 && level.grid[Math.floor(y)]?.[Math.floor(x)] === 0;
      // Les plans ont été redessinés : une ancienne position murée rejoint la case libre la plus proche.
      const nearestFree = (x, y) => {
        let best = level.start, gap = Infinity;
        if (x >= 1 && y >= 1 && x < level.w - 1 && y < level.h - 1) level.grid.forEach((row, cy) => row.forEach((value, cx) => {
          const distance = Math.hypot(cx + .5 - x, cy + .5 - y);
          if (value === 0 && distance < gap) { gap = distance; best = { x: cx + .5, y: cy + .5 }; }
        }));
        return best;
      };
      const { x: playerX, y: playerY } = walkable(candidate.player.x, candidate.player.y) ? candidate.player : nearestFree(candidate.player.x, candidate.player.y);
      const objectIds = new Set(level.objects.map(item => item.id));
      const completedIds = uniqueAllowed(candidate.completedIds, objectIds);
      const rawObjectStates = candidate.objectStates && typeof candidate.objectStates === 'object' ? candidate.objectStates : {};
      const objectStates = {};
      for (const object of level.objects) {
        const state = rawObjectStates[object.id];
        if (!state || typeof state !== 'object') continue;
        objectStates[object.id] = {
          done: state.done === true,
          used: state.used === true,
          orientation: Math.trunc(bounded(state.orientation, 0, 3, object.orientation || 0)),
          progress: bounded(state.progress, 0, 1, 0),
          attempts: Math.trunc(bounded(state.attempts, 0, 99, 0)),
          revealed: state.revealed === true
        };
      }
      const rawEnemies = new Map((Array.isArray(candidate.enemyStates) ? candidate.enemyStates : []).map(item => [item?.id, item]));
      const deadEnemies = new Set(Array.isArray(candidate.deadEnemies) ? candidate.deadEnemies : []);
      const enemyStates = level.enemies.map(enemy => {
        const raw = rawEnemies.get(enemy.id) || {};
        const x = walkable(raw.x, raw.y) ? raw.x : enemy.x;
        const y = walkable(raw.x, raw.y) ? raw.y : enemy.y;
        return {
          id: enemy.id,
          x,
          y,
          health: bounded(raw.health, 0, Data.THREATS[enemy.type].health, enemy.health),
          alive: deadEnemies.has(enemy.id) ? false : raw.alive !== false,
          alert: bounded(raw.alert, 0, 1, 0),
          memory: bounded(raw.memory, 0, 20, 0),
          targetX: walkable(raw.targetX, raw.targetY) ? raw.targetX : null,
          targetY: walkable(raw.targetX, raw.targetY) ? raw.targetY : null,
          state: ['dormant', 'investigate', 'chase', 'search', 'stunned'].includes(raw.state) ? raw.state : 'dormant',
          eclipses: bounded(raw.eclipses, 0, 2, 0)
        };
      });
      const rawAziz = candidate.aziz && typeof candidate.aziz === 'object' ? candidate.aziz : {};
      const rawStats = candidate.stats && typeof candidate.stats === 'object' ? candidate.stats : {};
      const rawChapterStats = candidate.chapterStats && typeof candidate.chapterStats === 'object' ? candidate.chapterStats : {};
      const stats = {};
      for (const key of Object.keys(DEFAULT_STATS)) stats[key] = Math.max(0, finite(rawStats[key], DEFAULT_STATS[key]));
      // Les actions cumulées restent distinctes des événements validés une fois.
      // Une ancienne sauvegarde ne permet de reconstruire que les étapes prouvées.
      const reached = Data.CHAPTERS.slice(0, chapterIndex + 1);
      const objectiveIds = new Set(reached.flatMap(chapter => chapter.objects.filter(object => object.type === chapter.kind).map(object => object.id)));
      const responseIds = new Set(reached.flatMap(chapter => [
        ...chapter.objects.filter(object => object.type === 'memory').map(object => `memory:${object.id}`),
        ...chapter.enemies.filter(enemy => enemy.type === 'veiled').map(enemy => `veil:${enemy.id}`)
      ]));
      const rawEvents = candidate.campaignEvents;
      const legacyCompleted = !rawEvents && stats.chaptersCompleted >= chapterIndex ? reached.slice(0, chapterIndex) : [];
      const knownObjectives = [
        ...legacyCompleted.flatMap(chapter => chapter.objects.filter(object => object.type === chapter.kind)),
        ...level.objects.filter(object => object.type === level.kind && (completedIds.includes(object.id) || objectStates[object.id]?.done))
      ];
      const objectiveEvents = uniqueAllowed([...(Array.isArray(rawEvents?.objectives) ? rawEvents.objectives : []), ...knownObjectives.map(object => object.id)], objectiveIds);
      const provenResponses = objectiveEvents.map(id => `memory:${id}`).filter(id => responseIds.has(id));
      const campaignEvents = {
        objectives: objectiveEvents,
        responses: uniqueAllowed([...(Array.isArray(rawEvents?.responses) ? rawEvents.responses : []), ...provenResponses], responseIds),
        chapters: uniqueAllowed(rawEvents ? rawEvents.chapters : legacyCompleted.map(chapter => chapter.id), new Set(reached.map(chapter => chapter.id)))
      };
      stats.objectiveAttempts = Math.max(stats.objectiveAttempts, stats.objectives, campaignEvents.objectives.length);
      stats.objectives = campaignEvents.objectives.length;
      stats.correctResponses = campaignEvents.responses.length;
      stats.chaptersCompleted = campaignEvents.chapters.length;
      const difficulty = knownDifficulty(candidate.difficulty);
      const rawDifficulty = candidate.campaignDifficulty || {};
      const started = knownDifficulty(rawDifficulty.started);
      const played = [started, knownDifficulty(rawDifficulty.lowest), difficulty].filter(Boolean);
      const campaignDifficulty = {
        started,
        lowest: played.length ? DIFFICULTY_ORDER[Math.min(...played.map(value => DIFFICULTY_ORDER.indexOf(value)))] : null,
        fromStart: rawDifficulty.fromStart === true && !!started
      };
      const chapterStats = {};
      for (const key of Object.keys(DEFAULT_CHAPTER_STATS)) chapterStats[key] = Math.max(0, finite(rawChapterStats[key], DEFAULT_CHAPTER_STATS[key]));
      return {
        version: Data.VERSION,
        chapterIndex,
        player: {
          x: playerX,
          y: playerY,
          a: finite(candidate.player.a, level.start.a),
          health: bounded(candidate.player.health, 0.1, 100, 100),
          battery: bounded(candidate.player.battery, 0, 100, 100),
          flashes: Math.trunc(bounded(candidate.player.flashes, 0, 6, 3)),
          lampOn: candidate.player.lampOn !== false,
          calm: bounded(candidate.player.calm, 0, 100, 100)
        },
        aziz: {
          wake: bounded(rawAziz.wake, 0, 100, 100),
          trust: bounded(rawAziz.trust, 0, 100, 50),
          corruption: bounded(rawAziz.corruption, 0, 100, 0),
          sync: bounded(rawAziz.sync, 0, 100, 35),
          mode: Mechanics.normalizeMode(rawAziz.mode)
        },
        completedIds,
        objectStates,
        enemyStates,
        explored: [...new Set(Array.isArray(candidate.explored) ? candidate.explored : [])].filter(key => Number.isInteger(key) && key >= 0 && level.grid[Math.floor(key / level.w)]?.[key % level.w] === 0),
        elapsed: Math.max(0, finite(candidate.elapsed, 0)),
        campaignElapsed: Math.max(0, finite(candidate.campaignElapsed, finite(candidate.elapsed, 0))),
        difficulty,
        campaignDifficulty,
        campaignEvents,
        stats,
        chapterStats,
        savedAt: typeof candidate.savedAt === 'string' ? candidate.savedAt : null
      };
    }

    getProfile() {
      try { return this.normalizeProfile(JSON.parse(this.read(PROFILE_KEY))); }
      catch { return this.normalizeProfile(null); }
    }

    saveProfile(profile) {
      this.write(PROFILE_KEY, JSON.stringify(this.normalizeProfile(profile)));
    }

    getSave() {
      try { return this.normalizeSave(JSON.parse(this.read(STORAGE_KEY))); }
      catch { return null; }
    }

    save(snapshot) {
      const normalized = this.normalizeSave({ ...snapshot, version: Data.VERSION });
      if (!normalized) throw new Error('État de campagne invalide.');
      normalized.savedAt = new Date().toISOString();
      this.write(STORAGE_KEY, JSON.stringify(normalized));
      return normalized;
    }

    clear() {
      this.remove(STORAGE_KEY);
    }

    export() {
      return JSON.stringify({
        schema: 'aziz-save',
        version: Data.VERSION,
        exportedAt: new Date().toISOString(),
        buildRevision: window.AZIZ_RELEASE?.revision || 'local',
        save: this.getSave(),
        profile: this.getProfile()
      }, null, 2);
    }

    prepareImport(text) {
      const bundle = JSON.parse(text);
      if (!bundle || bundle.schema !== 'aziz-save' || bundle.version !== Data.VERSION || !this.validProfile(bundle.profile)) {
        throw new Error('Sauvegarde AZIZ v1.2.0 invalide.');
      }
      const profile = this.normalizeProfile(bundle.profile);
      const save = bundle.save === null ? null : this.normalizeSave(bundle.save);
      if (bundle.save !== null && !save) throw new Error('État de campagne corrompu ou incompatible.');
      return { profile, save };
    }

    import(text) {
      const { profile, save } = this.prepareImport(text);
      this.write(PROFILE_KEY, JSON.stringify(profile));
      if (save) this.write(STORAGE_KEY, JSON.stringify(save));
      return { profile, save };
    }
  }

  class AudioEngine {
    constructor(profile) {
      this.profile = profile;
      this.ctx = null;
      this.master = null;
      this.buses = null;
      this.compressor = null;
      this.suspended = true;
      this.voiceToken = 0;
      this.previewToken = 0;
      this.previewActive = false;
      this.voiceActive = false;
      this.drone = null;
      this.pulse = null;
      this.nextBeat = 0;
      this.nextCreak = 0;
      this.nextCrank = 0;
      this.nextNote = 0;
      this.noteIndex = 0;
      this.lastNod = 'awake';
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this.applyMix();
        return true;
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      try {
        this.ctx = new AudioContextClass();
        this.master = this.ctx.createGain();
        this.buses = { effects: this.ctx.createGain(), ambience: this.ctx.createGain() };
        this.buses.effects.connect(this.master);
        this.buses.ambience.connect(this.master);
        this.compressor = this.ctx.createDynamicsCompressor?.();
        if (this.compressor) this.master.connect(this.compressor).connect(this.ctx.destination);
        else this.master.connect(this.ctx.destination);
        // Résonance de pierre : réponse impulsionnelle calculée, sans fichier.
        if (this.ctx.createConvolver) {
          const rate = this.ctx.sampleRate, size = Math.ceil(rate * 2.4), impulse = this.ctx.createBuffer(2, size, rate);
          for (let side = 0; side < 2; side++) {
            const channel = impulse.getChannelData(side);
            for (let index = 0, low = 0; index < size; index++) {
              const time = index / rate;
              low += (Math.random() * 2 - 1 - low) * (.55 * Math.exp(-time * 1.4) + .05);
              channel[index] = low * Math.exp(-time * 2.6) * (index < rate * .012 ? 0 : 1);
            }
          }
          const hall = this.ctx.createConvolver(), wet = this.ctx.createGain();
          hall.buffer = impulse;
          wet.gain.value = .5;
          this.buses.effects.connect(hall).connect(wet).connect(this.master);
        }
        this.applyMix();
        const oscillator = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = 39;
        gain.gain.value = .026;
        oscillator.connect(gain).connect(this.buses.ambience);
        oscillator.start();
        this.drone = { oscillator, gain };
        return true;
      } catch {
        this.ctx = null;
        return false;
      }
    }

    applyMix() {
      const options = this.profile.options;
      if (this.master) this.master.gain.value = options.volume * .24;
      if (this.buses) {
        this.buses.effects.gain.value = finite(options.effectsVolume, 1);
        this.buses.ambience.gain.value = finite(options.ambienceVolume, .8);
      }
      if (this.compressor) {
        this.compressor.threshold.value = options.reduceDynamicRange ? -24 : 0;
        this.compressor.knee.value = options.reduceDynamicRange ? 18 : 0;
        this.compressor.ratio.value = options.reduceDynamicRange ? 4 : 1;
        this.compressor.attack.value = .01;
        this.compressor.release.value = .2;
      }
      if (this.voiceActive && (!options.voices || options.volume <= 0 || options.voiceVolume <= 0)) this.cancelSpeech();
    }

    cancelSpeech() {
      this.voiceToken++;
      this.voiceActive = false;
      window.speechSynthesis?.cancel();
    }

    localVoice() {
      try {
        return window.speechSynthesis?.getVoices?.().filter(voice => voice.localService === true && /^fr(?:-|_|$)/i.test(voice.lang))
          .sort((a, b) => Number(b.lang === 'fr-FR') - Number(a.lang === 'fr-FR') || String(a.name).localeCompare(String(b.name)))[0] || null;
      } catch { return null; }
    }

    preview(category) {
      const restorePause = this.previewActive ? this.previewRestorePause : this.suspended;
      this.previewRestorePause = restorePause;
      this.previewActive = true;
      const token = ++this.previewToken;
      this.suspended = false;
      if (!this.ensure()) { this.suspended = restorePause; this.previewActive = false; return false; }
      if (category === 'voice') this.voice('Je tiens la lumière.');
      else this.tone(category === 'ambience' ? 96 : 486, .4, 'sine', .12, 0, category);
      setTimeout(() => {
        if (this.previewToken !== token) return;
        this.previewActive = false;
        if (restorePause) this.suspend(true);
      }, category === 'voice' ? 2600 : 650);
      return true;
    }

    tone(frequency = 180, duration = .16, type = 'sine', volume = .12, pan = 0, category = 'effects') {
      if (!this.ensure()) return;
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), now);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, frequency * .66), now + duration);
      gain.gain.setValueAtTime(Math.max(.001, volume), now);
      gain.gain.exponentialRampToValueAtTime(.001, now + duration);
      oscillator.connect(gain);
      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = clamp(pan, -1, 1);
        gain.connect(panner).connect(this.buses[category] || this.buses.effects);
      } else gain.connect(this.buses[category] || this.buses.effects);
      oscillator.start(now);
      oscillator.stop(now + duration);
    }

    // Note tenue, sans glissement : berceuse et phrases du temple.
    pluck(frequency, duration, volume) {
      if (!this.ensure()) return;
      const now = this.ctx.currentTime, oscillator = this.ctx.createOscillator(), gain = this.ctx.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(.0005, now + duration);
      oscillator.connect(gain).connect(this.buses.ambience);
      oscillator.start(now);
      oscillator.stop(now + duration);
    }

    noise(duration = .2, volume = .1, pan = 0, category = 'effects') {
      if (!this.ensure()) return;
      const size = Math.ceil(this.ctx.sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < size; index++) channel[index] = (Math.random() * 2 - 1) * (1 - index / size);
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain);
      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = clamp(pan, -1, 1);
        gain.connect(panner).connect(this.buses[category] || this.buses.effects);
      } else gain.connect(this.buses[category] || this.buses.effects);
      source.start();
    }

    // Deux boucles de bruit filtré : souffle du vent (grave) et pluie (aigu).
    setWeather(weather, exposure) {
      if (!this.ctx?.createBiquadFilter) return;
      if (!this.weatherLayers) {
        const size = this.ctx.sampleRate * 3, buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate), channel = buffer.getChannelData(0);
        for (let index = 0; index < size; index++) channel[index] = Math.random() * 2 - 1;
        const layer = (type, frequency) => {
          const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
          source.buffer = buffer; source.loop = true;
          filter.type = type; filter.frequency.value = frequency; gain.gain.value = 0;
          source.connect(filter).connect(gain).connect(this.buses.ambience);
          source.start();
          return { filter, gain };
        };
        this.weatherLayers = { wind: layer('bandpass', 260), rain: layer('highpass', 1900) };
      }
      const now = this.ctx.currentTime, { wind, rain } = this.weatherLayers;
      const gust = .7 + .3 * Math.sin(now * .53) * Math.sin(now * .31 + 1);
      wind.gain.gain.setTargetAtTime(weather.wind * exposure * gust * .20, now, .4);
      wind.filter.frequency.setTargetAtTime(170 + weather.wind * gust * 330, now, .5);
      rain.gain.gain.setTargetAtTime(weather.rain * exposure * .13, now, .4);
    }

    thunder(strength) {
      if (!this.ctx?.createBiquadFilter) return;
      const duration = 3.4, size = Math.ceil(this.ctx.sampleRate * duration), buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate), channel = buffer.getChannelData(0);
      for (let index = 0; index < size; index++) {
        const time = index / this.ctx.sampleRate;
        channel[index] = (Math.random() * 2 - 1) * Math.min(1, time * 14) * Math.exp(-time * 1.35) * (.65 + .35 * Math.sin(time * 11 + Math.sin(time * 5) * 2));
      }
      const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
      source.buffer = buffer; filter.type = 'lowpass'; filter.frequency.value = 150 + strength * 260; gain.gain.value = clamp(strength, .1, 1) * .9;
      source.connect(filter).connect(gain).connect(this.buses.ambience);
      source.start();
    }

    step(running, wading = false) {
      if (wading) {
        this.noise(.26, running ? .085 : .055, Math.random() * .4 - .2);
        this.tone(running ? 420 : 330, .11, 'sine', .022, Math.random() * .3 - .15);
        return;
      }
      this.tone(running ? 88 : 72, .055, 'triangle', running ? .045 : .026, Math.random() * .3 - .15);
      this.noise(.035, running ? .028 : .014);
    }

    voice(text, altered = false) {
      const options = this.profile.options;
      if (this.suspended || !options.voices || options.volume <= 0 || options.voiceVolume <= 0) {
        if (this.voiceActive) this.cancelSpeech();
        return false;
      }
      // A newer request supersedes an older utterance even if its local voice
      // disappeared between calls and it must immediately fall back to text.
      this.cancelSpeech();
      const localVoice = this.localVoice();
      if (!localVoice || typeof window.SpeechSynthesisUtterance !== 'function') {
        this.onVoiceFallback?.(text);
        return false;
      }
      const token = this.voiceToken;
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.voice = localVoice;
      utterance.lang = localVoice.lang;
      utterance.rate = altered ? .68 : .82;
      utterance.pitch = altered ? .42 : .75;
      utterance.volume = options.volume * finite(options.voiceVolume, 1) * .62;
      let failed = false;
      const fallback = () => {
        if (!failed && token === this.voiceToken && !this.suspended) {
          failed = true;
          this.voiceActive = false;
          this.onVoiceFallback?.(text);
        }
      };
      utterance.onerror = event => { if (!['canceled', 'interrupted'].includes(event.error)) fallback(); };
      utterance.onend = () => { if (token === this.voiceToken) this.voiceActive = false; };
      try {
        this.voiceActive = true;
        window.speechSynthesis.speak(utterance);
        return true;
      } catch { fallback(); return false; }
    }

    // La manivelle dit l'état d'Aziz : elle ralentit, se tait, puis la berceuse prend sa place.
    updateAziz(time, tension, wake, nod) {
      if (nod !== 'asleep' && time >= this.nextCrank) {
        this.tone(nod === 'drowsy' ? 118 : 164, .045, 'square', .05, .15, 'ambience');
        this.noise(.03, .05, .15, 'ambience');
        this.nextCrank = time + (nod === 'drowsy' ? .95 : .36 + (100 - wake) * .0028);
      }
      if (nod !== 'awake') {
        if (this.lastNod === 'awake') { this.noteIndex = 0; this.nextNote = time; }
        this.lastNod = nod;
        if (time < this.nextNote) return;
        const lullaby = [293.7, 349.2, 329.6, 293.7, 233.1, 277.2, 293.7, 0];
        const note = lullaby[this.noteIndex++ % lullaby.length];
        if (note) this.pluck(note, 1.5, .11);
        if (nod === 'asleep' && this.noteIndex % 4 === 0) this.noise(.9, .05, .15, 'ambience');
        this.nextNote = time + .62;
      } else {
        // Réveil : la mélodie s'interrompt net, comme le dit l'archive « La berceuse sans bouche ».
        if (this.lastNod !== 'awake') { this.noteIndex = 0; this.nextNote = time + 9; }
        if (time >= this.nextNote && tension < .5) {
          const scale = [110, 116.5, 138.6, 146.8, 164.8, 174.6, 196, 220];
          this.noteIndex = clamp(this.noteIndex + Math.floor(Math.random() * 5) - 2, 0, scale.length - 1);
          this.pluck(scale[this.noteIndex], 3.2, .075);
          this.nextNote = time + (Math.random() < .3 ? 11 + Math.random() * 8 : .7 + Math.random() * .8);
        }
      }
      this.lastNod = nod;
    }

    update(time, tension, wake, corruption, nod = 'awake') {
      if (!this.ctx || !this.master) return;
      this.applyMix();
      this.updateAziz(time, tension, wake, nod);
      this.drone.gain.gain.value = .018 + tension * .058 + (100 - wake) / 4300 + corruption / 6000;
      if (time > this.nextBeat && tension > .26) {
        this.tone(48 + tension * 14, .095, 'sine', .045 + tension * .075, 0, 'ambience');
        this.nextBeat = time + .96 - tension * .5;
      }
      if (time > this.nextCreak && tension > .44) {
        this.tone(112 + Math.random() * 60, .42, 'sawtooth', .018, 0, 'ambience');
        this.nextCreak = time + 5 + Math.random() * 7;
      }
    }

    suspend(suspended) {
      this.suspended = suspended;
      this.previewToken++;
      this.previewActive = false;
      if (suspended) this.cancelSpeech();
      if (!this.ctx) return;
      const action = suspended ? this.ctx.suspend() : this.ctx.resume();
      action?.catch?.(() => {});
    }

    resetTimeline() {
      this.nextBeat = 0;
      this.nextCreak = 0;
      this.nextCrank = 0;
      this.nextNote = 0;
      this.noteIndex = 0;
      this.lastNod = 'awake';
      this.cancelSpeech();
    }
  }

  class Input {
    constructor(canvas, getGame, getProfile = () => getGame()?.profile) {
      this.canvas = canvas;
      this.getGame = getGame;
      this.getProfile = getProfile;
      this.keys = new Set();
      this.pressed = new Set();
      this.gamepadHeld = new Map();
      this.turn = 0;
      this.look = 0;
      this.touchX = 0;
      this.touchY = 0;
      this.touchSprintActive = false;
      this.touchSprintPointers = new Set();
      this.lastDevice = 'keyboard';
      this.touchEnabled = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      addEventListener('keydown', event => {
        if (event.repeat) return;
        this.setDevice('keyboard');
        if (this.getGame()?.mode !== 'playing' || event.target?.matches?.('input, select, textarea')) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (!this.keys.has(event.code)) this.pressed.add(event.code);
        this.keys.add(event.code);
        if (Object.keys(ACTIONS).some(action => actionCodes(this.getProfile(), action).includes(event.code))) event.preventDefault();
      });
      addEventListener('keyup', event => this.keys.delete(event.code));
      addEventListener('blur', () => {
        this.reset();
        if (this.getGame()?.mode === 'playing') this.getGame().togglePause();
      });
      addEventListener('mousemove', event => {
        if (document.pointerLockElement === this.canvas && (event.movementX || event.movementY)) {
          this.turn += (event.movementX || 0) * .0025;
          this.look -= (event.movementY || 0) * .0025;
          this.setDevice('mouse');
        }
      });
      addEventListener('pointerdown', event => this.setDevice(event.pointerType === 'touch' ? 'touch' : 'mouse'));
      this.canvas.addEventListener('pointerdown', event => {
        const game = this.getGame();
        if (game?.mode !== 'playing' || event.pointerType === 'touch') return;
        if (event.button === 0) {
          if (document.pointerLockElement === this.canvas) this.pressed.add('Mouse0');
          else {
            try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* Le clavier reste disponible. */ }
          }
        }
        if (event.button === 2) this.pressed.add('Mouse2');
        this.setDevice('mouse');
      });
      this.bindTouch();
    }

    bindTouch() {
      const stick = $('#touch-stick');
      const knob = stick.querySelector('i');
      let active = null;
      let center = { x: 0, y: 0 };
      let radius = 45;
      const move = event => {
        if (active === null) return;
        const point = [...(event.changedTouches || [])].find(touch => touch.identifier === active);
        if (!point) return;
        let dx = point.clientX - center.x;
        let dy = point.clientY - center.y;
        const distance = Math.hypot(dx, dy) || 1;
        const magnitude = Math.min(radius, distance);
        dx = dx / distance * magnitude;
        dy = dy / distance * magnitude;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        this.touchX = dx / radius;
        this.touchY = dy / radius;
        this.setDevice('touch');
      };
      const start = event => {
        if (active !== null || this.getGame()?.mode !== 'playing') return;
        const point = event.changedTouches[0];
        if (!point) return;
        active = point.identifier;
        const rect = stick.getBoundingClientRect();
        radius = Math.max(20, rect.width * .32);
        center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        move(event);
        event.preventDefault();
      };
      const end = event => {
        if (event.changedTouches && ![...event.changedTouches].some(touch => touch.identifier === active)) return;
        active = null;
        this.touchX = 0;
        this.touchY = 0;
        knob.style.transform = '';
        event.preventDefault();
      };
      stick.addEventListener('touchstart', start, { passive: false });
      stick.addEventListener('touchmove', move, { passive: false });
      stick.addEventListener('touchend', end, { passive: false });
      stick.addEventListener('touchcancel', end, { passive: false });
      $$('#touch-controls button').forEach(button => button.addEventListener('pointerdown', event => {
        if (this.getGame()?.mode !== 'playing') return;
        if (button.dataset.action === 'run') {
          if (this.getProfile()?.options.touchSprint === 'hold') {
            this.touchSprintPointers.add(event.pointerId);
            this.touchSprintActive = true;
            button.setPointerCapture?.(event.pointerId);
          } else this.touchSprintActive = !this.touchSprintActive;
          this.updateSprintButton();
        } else this.pressed.add(`Touch:${button.dataset.action}`);
        this.setDevice('touch');
        event.preventDefault();
      }));
      const releaseSprint = event => {
        if (!this.touchSprintPointers.delete(event.pointerId)) return;
        this.touchSprintActive = this.touchSprintPointers.size > 0;
        this.updateSprintButton();
      };
      addEventListener('pointerup', releaseSprint);
      addEventListener('pointercancel', releaseSprint);
      let lookId = null;
      let lastX = 0;
      let lastY = 0;
      this.canvas.addEventListener('touchstart', event => {
        if (lookId !== null || this.getGame()?.mode !== 'playing') return;
        const touch = [...event.changedTouches][0];
        if (touch) {
          lookId = touch.identifier;
          lastX = touch.clientX;
          lastY = touch.clientY || 0;
        }
      }, { passive: true });
      this.canvas.addEventListener('touchmove', event => {
        const touch = [...event.changedTouches].find(item => item.identifier === lookId);
        if (touch) {
          this.turn += (touch.clientX - lastX) * .009;
          this.look -= ((touch.clientY || 0) - lastY) * .006;
          lastX = touch.clientX;
          lastY = touch.clientY || 0;
          this.setDevice('touch');
        }
      }, { passive: true });
      const clearLook = event => {
        if ([...event.changedTouches].some(item => item.identifier === lookId)) lookId = null;
      };
      this.canvas.addEventListener('touchend', clearLook, { passive: true });
      this.canvas.addEventListener('touchcancel', clearLook, { passive: true });
      this.resetTouch = () => { active = null; lookId = null; knob.style.transform = ''; };
    }

    setDevice(device) {
      if (this.lastDevice === device) return;
      this.lastDevice = device;
      this.onDeviceChange?.();
    }

    observeGamepad(pad) {
      if (!pad) { this.gamepadObservation = null; return; }
      const previous = this.gamepadObservation;
      const active = pad.buttons.some((button, index) => button.pressed && !previous?.buttons[index]) ||
        pad.axes.some((axis, index) => Math.abs(axis) > .18 && Math.abs(axis - (previous?.axes[index] || 0)) > .04);
      this.gamepadObservation = { buttons: pad.buttons.map(button => button.pressed), axes: [...pad.axes] };
      if (active) this.setDevice('gamepad');
    }

    updateSprintButton() {
      const button = $('#touch-controls [data-action="run"]');
      button?.setAttribute?.('aria-pressed', String(this.touchSprintActive));
      if (button) button.textContent = this.touchSprintActive ? 'COURSE ✓' : 'COURIR';
    }

    down(...codes) {
      return codes.some(code => this.keys.has(code));
    }

    reset() {
      this.keys.clear();
      this.pressed.clear();
      this.turn = 0;
      this.look = 0;
      this.touchX = 0;
      this.touchY = 0;
      this.touchSprintActive = false;
      this.touchSprintPointers?.clear();
      this.resetTouch?.();
      this.updateSprintButton();
      const knob = $('#touch-stick i');
      if (knob) knob.style.transform = '';
      const pad = connectedGamepad();
      this.gamepadHeld.clear();
      for (const index of [0, 1, 2, 3, 4, 8, 9]) this.gamepadHeld.set(index, pad?.buttons[index]?.pressed === true);
    }

    take(...codes) {
      const hit = codes.some(code => this.pressed.has(code));
      codes.forEach(code => this.pressed.delete(code));
      return hit;
    }

    pollGamepad() {
      const gamepad = connectedGamepad();
      this.observeGamepad(gamepad);
      if (!gamepad) {
        this.gamepadHeld.clear();
        return { moveX: 0, moveY: 0, turn: 0, look: 0, run: false };
      }
      const mapping = new Map([[0, 'Pad:interact'], [1, 'Pad:signal'], [2, 'Pad:call'], [3, 'Pad:flash'], [4, 'Pad:lamp'], [8, 'Pad:journal'], [9, 'Pad:pause']]);
      for (const [index, code] of mapping) {
        const held = gamepad.buttons[index]?.pressed === true;
        if (held && !this.gamepadHeld.get(index) && this.getGame()?.mode === 'playing') this.pressed.add(code);
        this.gamepadHeld.set(index, held);
      }
      return {
        moveX: Math.abs(gamepad.axes[0] || 0) > .18 ? gamepad.axes[0] : 0,
        moveY: Math.abs(gamepad.axes[1] || 0) > .18 ? gamepad.axes[1] : 0,
        turn: Math.abs(gamepad.axes[2] || 0) > .18 ? gamepad.axes[2] : 0,
        look: Math.abs(gamepad.axes[3] || 0) > .18 ? -gamepad.axes[3] : 0,
        run: gamepad.buttons[10]?.pressed === true
      };
    }

    endFrame() {
      this.pressed.clear();
      this.turn = 0;
      this.look = 0;
    }
  }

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
      updateContinueButton();
      if (!silent) this.say('Point de contrôle enregistré.', 2);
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
        if (this.player.battery <= 0) this.say('La lampe n’a plus d’huile.', 1.6);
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
        this.say('Rien ne répond.', 1.2);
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
        this.say(`ARCHIVE — ${object.archive.title}: ${object.archive.text}`, 7, true);
        this.unlock('archiviste', this.profile.archives.length === 18);
        this.director.grace = Math.max(this.director.grace, 5);
      } else if (object.type === 'oil') {
        if (this.player.battery >= 100) { this.say('La réserve d’huile est pleine. Le bidon reste ici.', 2); return; }
        object.done = true;
        this.completedIds.add(object.id);
        const gain = 34 * Data.DIFFICULTIES[this.profile.difficulty].resourceGain;
        this.player.battery = clamp(this.player.battery + gain, 0, 100);
        this.say(`Huile récupérée · lampe ${Math.ceil(this.player.battery)}%`, 1.8);
      } else if (object.type === 'flash') {
        if (this.player.flashes >= 6) { this.say('Vous portez déjà six plaques. Celle-ci reste ici.', 2); return; }
        object.done = true;
        this.completedIds.add(object.id);
        const recovered = Math.random() <= Data.DIFFICULTIES[this.profile.difficulty].resourceGain;
        if (recovered) this.player.flashes = Math.min(6, this.player.flashes + 1);
        this.say(recovered ? 'Plaque de magnésium récupérée.' : 'Plaque humide · aucune charge exploitable.', 1.8);
      } else if (object.type === 'bell') {
        if (object.used) {
          this.say('La cloche est fendue. Elle ne sonnera plus.', 1.8);
          return;
        }
        object.used = true;
        object.done = true;
        this.completedIds.add(object.id);
        this.rouseAziz(24, '', this.aziz.asleep === true);
        this.aziz.sync = clamp(this.aziz.sync + 7, 0, 100);
        this.stats.revives++;
        this.unlock('veille', this.stats.revives >= 3);
        this.say('La cloche solaire ramène Aziz à la manivelle.', 2.8, true);
        this.audio.tone(654, .8, 'sine', .17);
        this.emitNoise(8.5, 1.5);
      } else if (object.type === 'inscription') {
        object.done = true;
        this.completedIds.add(object.id);
        this.recordDiscovery(object);
        this.say(`RELEVÉ DE TERRAIN — « ${object.text} »`, 5, true);
      } else if (object.type === 'door') {
        if (!this.objectiveComplete) {
          const hint = Data.DIFFICULTIES[this.profile.difficulty].hints ? ` ${this.level.hint}` : '';
          this.say(`Le seuil reste scellé.${hint}`, 3.2);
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
          this.say('Seuil sécurisé · nouveau point de contrôle.', 2.6);
          this.director.grace = 12;
        } else this.say('Le seuil tient encore.', 1.5);
      }
      this.save(true);
    }

    handleObjective(object) {
      if (object.done) return;
      if (this.aziz.asleep) {
        this.say(`Aziz dort : aucun faisceau. Appelez-le avec ${actionLabel(this.profile, this.input.lastDevice, 'call')}.`, 2.6);
        return;
      }
      const access = canOperateObjective(this.level.kind, this.aziz);
      if (this.level.mechanic === 'align' && access.projector.id === 'sweep' && access.projector.online && access.projector.link >= access.rule.minLink) {
        object.revealed = true;
        this.recordDiscovery(object);
        this.say(`${object.label}: la poussière désigne ${ORIENTATIONS[object.targetOrientation]}. Passez en Focalisé.`, 3.2, true);
        this.save(true);
        return;
      }
      if (this.beam?.target && this.beam.target !== object.id) {
        this.say('Le rayon d’Aziz n’arrive pas encore jusqu’ici. Suivez-le et prolongez-le.', 2.8);
        return;
      }
      if (!access.ok) {
        const mode = access.rule.mode === 'focus' ? 'Focalisé' : 'Balayage';
        this.say(`Lien insuffisant: demandez à Aziz le mode ${mode} (${actionLabel(this.profile, this.input.lastDevice, 'signal')}).`, 3);
        return;
      }
      if (this.level.mechanic === 'channel') {
        object.progress = 0;
        this.ritual = { id: object.id, duration: access.rule.duration, remaining: access.rule.duration };
        this.say('Maintenez la position. Aziz concentre le projecteur…', 2.4);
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
        if (object.orientation === object.targetOrientation) this.completeObjective(object, `${object.label} aligné sur ${ORIENTATIONS[object.orientation]}`);
        else {
          const found = this.strayFind(object, object.orientation);
          if (found.eye) { object.revealed = true; this.recordDiscovery(object); }
          this.say(`Rayon vers ${TOWARD[object.orientation]} : ${found.text}`, 3.2, true);
          this.save(true);
        }
        return;
      }
      if (this.level.mechanic === 'sequence') {
        const expected = this.level.sequence[this.objectiveCount];
        if (object.sequenceSlot === expected) this.completeObjective(object, `${object.label} répond dans le bon rythme`);
        else this.resetSequence(object);
        return;
      }
      if (this.level.mechanic === 'response') {
        if (this.callCooldown > 0) {
          this.say(`Aziz reprend son souffle · ${this.callCooldown.toFixed(1)} s avant de révéler le souvenir.`, 2);
          return;
        }
        if (!this.isMemoryAnchored(object)) {
          this.say('Rapprochez-vous et gardez le souvenir dans le faisceau Balayage.', 2.8, true);
          return;
        }
        this.challenge = { type: 'memory', objectId: object.id, remaining: 5 };
        this.say(`${object.label} apparaît. Gardez le faisceau sur lui et appelez Aziz [${actionLabel(this.profile, this.input.lastDevice, 'call')}].`, 4, true);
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
      this.say(`${message} · ${this.objectiveCount}/${this.level.target}${veiled ? ' · Une herse d’ombre cède' : ''}${object.reply && this.objectiveComplete ? ' · Le passage est ouvert.' : ''}`, Math.max(2.4, message.length / 17));
      if (this.beam) this.audio.tone(392 + this.objectiveCount * 49, .9, 'sine', .12);
      // Le dernier souvenir garde son texte : l'annonce de sortie s'y ajoute.
      if (this.objectiveComplete && !object.reply) {
        this.say(this.level.finale ? 'Les quatre contre-jours convergent. Attirez le Pharaon dans le rayon : son ombre s’y ouvre.' : 'Le rayon atteint la porte. Le passage est ouvert.', 4, true);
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
      this.say('Mauvais ordre. Le temple efface la séquence.', 3, true);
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
        this.say('Le faisceau s’est rompu. Reprenez la position.', 2);
        return;
      }
      object.progress = clamp((object.progress || 0) + dt / this.ritual.duration, 0, 1);
      this.ritual.remaining = Math.max(0, this.ritual.remaining - dt);
      $('#ritual-meter').value = object.progress * 100;
      $('#ritual-label').textContent = `FOCALISATION ${Math.ceil(object.progress * 100)}%`;
      meter.classList.add('visible');
      if (object.progress >= 1) {
        this.ritual = null;
        meter.classList.remove('visible');
        this.completeObjective(object, `${object.label} chargé par Aziz`);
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
        this.say('Le souvenir a quitté le faisceau. Rapprochez-vous pour le révéler à nouveau.', 3, true);
        return;
      }
      this.challenge.remaining -= dt;
      if (this.challenge.remaining > 0) return;
      if (this.challenge.type === 'memory') {
        this.aziz.trust = clamp(this.aziz.trust - 3, 0, 100);
        this.aziz.corruption = clamp(this.aziz.corruption + 4, 0, 100);
        this.say('Le souvenir se referme avec une voix qui n’est pas la sienne.', 3, true);
      } else {
        this.say('Vous gardez le silence. La fausse voix s’éteint sans réponse.', 3, true);
      }
      this.challenge = null;
    }

    // Ce qu'un mauvais reflet touche vraiment : une menace, un objet, une herse, sinon l'œil gravé du mur.
    strayFind(mirror, heading) {
      const { points, gate } = Mechanics.strayBeam(this.level, this.beam.relays, mirror, heading);
      const path = [mirror, ...points], touched = item => path.some((point, index) => index && Mechanics.segmentDistance(item.x, item.y, path[index - 1], point) < .6);
      const enemy = this.level.enemies.find(item => item.alive && touched(item));
      if (enemy) return { enemy, text: `il brûle ${Data.THREATS[enemy.type].name}.` };
      const object = this.level.objects.find(item => item !== mirror && !item.done && touched(item));
      if (object) return { text: `il éclaire ${object.label}, puis se perd.` };
      if (gate) return { text: 'une herse d’ombre l’arrête. Il lui faut le bon chemin.' };
      return { eye: true, text: `sur le mur, un œil gravé s’allume. Il regarde ${TOWARD[mirror.targetOrientation]}.` };
    }

    // Près d'un conduit, on entend sa pierre ; près de la margelle, on lit l'ordre des anneaux.
    updateWell() {
      if (!this.level.conduits?.length) return;
      const { x, y } = this.player, well = this.level.decor.find(item => item.type === 'well');
      if (well && !this.wellRead && !this.challenge && Math.hypot(well.x - x, well.y - y) < 2.7) {
        this.wellRead = true;
        this.say('LE PUITS — Trois bouches de cuivre : un anneau sous le disque, deux sous la plume, trois sous les lèvres closes. Chacune souffle dans son conduit.', 6.5, true);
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
      if (!this.challenge) this.say(Data.DIFFICULTIES[this.profile.difficulty].hints ? `${name} — ${lesson}` : `${name} · consigné au journal.`, 5, true);
    }

    bearing(enemy) {
      const relative = angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x));
      return Math.abs(relative) > 2.45 ? 'DERRIÈRE' : relative < -.4 ? 'À GAUCHE' : relative > .4 ? 'À DROITE' : 'DEVANT';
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
          this.say(`« ${Data.SLEEP.murmurs[this.chapterIndex]} »`, 3.4, 'speech');
        }
      } else if (aziz.wake > 0 && nod.time >= 9 * difficulty.wake) {
        // Il finit par se réveiller seul : aucune partie ne reste bloquée dans le noir.
        aziz.trust = clamp(aziz.trust - 2, 0, 100);
        this.rouseAziz(12, `« ${Data.SLEEP.alone} »`, false);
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
        this.say(`Aziz reprend son souffle · ${this.callCooldown.toFixed(1)} s`, 1.2);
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
          this.completeObjective(object, `« ${object.reply} » — ${object.text}`);
          this.audio.voice(object.reply);
        } else this.say('Le souvenir a quitté le faisceau. Révélez-le à nouveau avant d’appeler.', 3, true);
        return;
      }
      if (this.challenge?.type === 'veil') {
        this.challenge = null;
        this.aziz.trust = clamp(this.aziz.trust - 6, 0, 100);
        this.aziz.corruption = clamp(this.aziz.corruption + 6, 0, 100);
        this.director.surge = 1;
        this.say('Vous avez répondu au faux Aziz. Le lien vacille.', 3, true);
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
        this.rouseAziz(asleep ? 24 : 16, `« Aziz ! La lumière ! » — « ${reply} »`, asleep);
        this.audio.voice(reply, this.aziz.corruption >= 60);
        this.audio.noise(.18, .11);
        return;
      }
      const cost = Mechanics.callCost(this.aziz.wake), rested = this.aziz.wake > 72;
      this.aziz.wake = clamp(this.aziz.wake + 14, 0, 100);
      this.aziz.trust = clamp(this.aziz.trust + cost, 0, 100);
      this.aziz.sync = clamp(this.aziz.sync - 1.5, 0, 100);
      const altered = this.aziz.corruption >= 60;
      const line = altered ? '« Je suis là… ouvre le contre-jour. »' :
        rested ? '« Je tiens. Laisse-moi écouter le puits. »' :
        this.aziz.trust >= 68 ? '« Je te vois. Garde le rythme, je tiens la lumière. »' :
        '« Je suis là… la manivelle résiste. »';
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
        this.say('Signal brouillé — laissez le silence revenir.', 1.5);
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
        this.say('Contre-signal reconnu. La fausse voix recule.', 2.8, true);
        this.audio.tone(512, .28, 'sine', .12);
        return;
      }
      if (this.aziz.asleep) {
        this.say('Le signal se perd : personne ne tourne la manivelle. Appelez Aziz.', 2.4);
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
        this.say('Le projecteur répond avant Aziz. Quelque chose connaît le code.', 3, true);
      } else {
        this.aziz.mode = nextProjectorMode(this.aziz.mode);
        const mode = Mechanics.PROJECTOR_MODES[this.aziz.mode];
        this.say(`Soleil — Silence — Soleil · projecteur: ${mode.label}`, 2.1);
      }
      this.unlock('premiere_lumiere', true);
      this.unlock('miroir', this.stats.signals >= 10);
      this.unlock('confiance', this.aziz.trust >= 80);
      this.audio.tone(inRhythm ? 486 : 228, .17, inRhythm ? 'sine' : 'square', .085);
    }

    flash() {
      if (this.player.flashes <= 0) {
        this.say('Plus de magnésium.', 1.5);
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
        this.rouseAziz(16, '« J’ai vu ton éclair ! Je tourne, je tourne. »', true);
      } else this.say(surge ? 'FLASH DANS LE RAYON · L’ÉCLAIR COURT JUSQU’AU MUR' : 'FLASH AU MAGNÉSIUM', surge ? 1.8 : .8);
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
              if (!this.challenge) this.say(`Le rayon défait ${definition.name}.`, 2.6);
            }
            if (enemy.type === 'pharaoh') this.say('Le Pharaon perd son ombre. Le passage est libre : franchissez le seuil quand vous serez prêt.', 5, true);
            continue;
          }
        }

        if (enemy.type === 'veiled') {
          enemy.mimicCooldown = Math.max(0, (enemy.mimicCooldown || 0) - dt);
          if (distance < 3.4 && lineOfSight && !this.challenge && enemy.mimicCooldown <= 0 && enemy.stun <= 0) {
            enemy.mimicCooldown = 18;
            this.challenge = { type: 'veil', enemyId: enemy.id, remaining: 4.2 };
            this.say(`VOIX ${this.bearing(enemy)} · « Je suis là. Éteins la lampe. » — Gardez le silence ou transmettez le contre-signal [${actionLabel(this.profile, this.input.lastDevice, 'signal')}].`, 4.2, true);
            this.audio.voice('Je suis là. Éteins la lampe.', true);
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
          this.say('Le faisceau brise l’éclipse. Le Pharaon vacille.', 3, true);
          return true;
        }
        enemy.cast -= dt;
        if (enemy.cast <= 0 && this.nod.state === 'awake') {
          this.aziz.wake = Math.min(this.aziz.wake, 18);
          this.nod.clock = 1;
          this.callCooldown = 0;
          this.say(`Le Pharaon couvre le soleil. Réveillez Aziz [${actionLabel(this.profile, this.input.lastDevice, 'call')}].`, 4, true);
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
        else if (enemy.type === 'pharaoh' && this.objectiveComplete) this.say('Coup manqué. Son ombre est ouverte : brûlez-le.', 2.2, true);
        return true;
      }
      // Deux fois, à un puis deux tiers de sa force perdue, il tente d'endormir Aziz.
      if (enemy.type === 'pharaoh' && this.objectiveComplete && (enemy.eclipses || 0) < 2 && enemy.health < definition.health * (enemy.eclipses ? .34 : .67)) {
        enemy.eclipses = (enemy.eclipses || 0) + 1;
        enemy.cast = 2.4;
        enemy.broken = 0;
        enemy.state = 'cast';
        this.audio.tone(49, 2.2, 'sawtooth', .09);
        this.say('Le Pharaon lève les bras vers le soleil. Faisceau Focalisé ou éclair pour l’arrêter.', 2.4, true);
        return true;
      }
      if (!chase || distance >= from || !lineOfSight || this.hitClock > 0) return false;
      enemy.wind = wind;
      enemy.state = 'strike';
      const side = Math.sin(angleDelta(this.player.a, Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x)));
      this.audio.tone(enemy.type === 'pharaoh' ? 66 : 170, wind, 'sawtooth', .07, side, 'effects');
      if (this.profile.options.directionCues) {
        $('#threat-status').textContent = `${definition.name} · FRAPPE ${this.bearing(enemy)} · RECULEZ`;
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
      this.say(`${definition.name} vous atteint.`, 1.4);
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
        status.textContent = `${Data.THREATS[enemy.type].name} · ${this.bearing(enemy)}${visible ? '' : ' · ÉTOUFFÉ'}`;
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
          $('#threat-status').textContent = 'CRAQUEMENT DU TEMPLE · AMBIANCE';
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
            this.say('Le Pharaon tient encore le seuil. Maintenez-le dans le faisceau.', 2.8);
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
      this.say('La lumière s’éteint. Le dernier seuil vous rappelle…', 3, true);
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
      $('#ending-stats').textContent = `${formatDuration(finite(this.campaignElapsed, this.elapsed))} de campagne · confiance ${Math.round(this.aziz.trust)} · corruption ${Math.round(this.aziz.corruption)} · ${this.stats.deaths} mort(s)`;
      const report = Mechanics.endingReport(this.aziz, this.stats);
      $('#ending-reasons').textContent = `Pour l’Aube véritable — ${report.map(item => `${item.ok ? '✓' : '✗'} ${item.label} ${item.value} (${item.rule})`).join(' · ')}`;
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
      updateContinueButton();
      syncModalState();
    }

    unlock(id, condition) {
      if (!condition || this.profile.achievements.includes(id)) return;
      this.profile.achievements.push(id);
      this.storage.saveProfile(this.profile);
      const achievement = Data.ACHIEVEMENTS.find(item => item.id === id);
      if (achievement) this.say(`SUCCÈS — ${achievement.title}`, 2.8);
    }

    togglePause() {
      if ($('#panel').classList.contains('open')) {
        closePanel();
        return;
      }
      if (this.mode === 'playing') {
        this.input.reset();
        this.mode = 'paused';
        this.audio.suspend(true);
        $('#pause-overlay').classList.add('open');
        syncModalState();
        $('#pause-overlay [data-pause-action="resume"]').focus();
        document.exitPointerLock?.();
      } else if (this.mode === 'paused') {
        this.input.reset();
        this.mode = 'playing';
        this.audio.suspend(false);
        $('#pause-overlay').classList.remove('open');
        syncModalState();
        this.canvas.focus();
      }
      syncModalState();
    }

    openJournal() {
      this.input.reset();
      this.mode = 'paused';
      this.audio.suspend(true);
      $('#pause-overlay').classList.remove('open');
      document.exitPointerLock?.();
      openPanel('journal', 'game');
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
      fallback.textContent = `AZIZ · ${text}`;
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
      $('#objective').textContent = boss ? `Bannir le Pharaon · ${Math.ceil(boss.health / Data.THREATS.pharaoh.health * 100)} % · ${boss.exposed ? 'OMBRE OUVERTE' : 'OMBRE FERMÉE'}` :
        `${this.level.objective} · ${this.objectiveCount}/${this.level.target}`;
      for (const [id, value] of [['wake', this.aziz.wake], ['link', projector.link], ['health', this.player.health], ['battery', this.player.battery]]) {
        $(`#${id}-meter`).value = value;
        $(`#${id}-value`).textContent = Math.ceil(value);
      }
      $('#flash-count').textContent = this.player.flashes;
      $('#trust-value').textContent = `${Math.round(this.aziz.trust)}${this.shift('trust')}`;
      $('#corruption-value').textContent = `${Math.round(this.aziz.corruption)}${this.shift('corruption')}`;
      $('#archive-count').textContent = `${this.profile.archives.length}/18`;
      $('#projector-mode').textContent = projector.label + (this.aziz.inRay && projector.online ? ' · RAYON CAPTÉ' : '');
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
        prompt.textContent = `[ ${actionLabel(this.profile, this.input.lastDevice, 'interact')} ] ${object.label}${unlit ? ' · HORS DU RAYON' : this.mirrorState(object)}`;
        prompt.classList.add('visible');
      } else if (exitVisible) {
        const pharaoh = this.level.enemies.find(enemy => enemy.type === 'pharaoh' && enemy.alive);
        const state = !this.objectiveComplete ? 'PASSAGE SCELLÉ' : pharaoh ? 'SEUIL RETENU PAR LE PHARAON' : 'PASSAGE OUVERT';
        const destination = Data.CHAPTERS[this.chapterIndex + 1]?.title || 'Retour à la surface';
        const chapterArchives = Data.ARCHIVES.filter(archive => archive.chapter === this.chapterIndex);
        const found = chapterArchives.filter(archive => this.profile.archives.includes(archive.id)).length;
        prompt.textContent = `${state} · ${destination} · ${this.objectiveCount}/${this.level.target} mécanismes · ${found}/${chapterArchives.length} archives`;
        prompt.classList.add('visible');
      } else if (this.level.gates?.some(gate => gate.openedAt === undefined && Math.hypot(gate.x - this.player.x, gate.y - this.player.y) < 1.7 && Math.abs(angleDelta(this.player.a, Math.atan2(gate.y - this.player.y, gate.x - this.player.x))) < .7)) {
        prompt.textContent = 'HERSE D’OMBRE · SEUL LE RAYON D’AZIZ L’OUVRE';
        prompt.classList.add('visible');
      } else if (this.conduitNear(.45)) {
        const { id, slot } = this.conduitNear(.45);
        prompt.textContent = `${CONDUITS[slot].name} EST ${this.bearing(this.level.objects.find(object => object.id === id))}`;
        prompt.classList.add('visible');
      } else {
        prompt.textContent = '';
        prompt.classList.remove('visible');
      }
    }

    // Miroir éclairé : où part le rayon, et où le prochain geste l'enverra.
    mirrorState(object) {
      if (this.level.mechanic !== 'align' || object.done || object.id !== this.beam?.target) return '';
      const now = `RAYON VERS ${TOWARD[object.orientation].toUpperCase()}`;
      if (projectorState(this.aziz).id === 'sweep') return ` · ${now} · RÉVÉLER LE CUIVRE`;
      // Cuivre déjà lu : on sait aussi quelle menace connue attend sur le prochain reflet.
      const next = (object.orientation + 1) % 4, prey = object.revealed && next !== object.targetOrientation && this.strayFind(object, next).enemy;
      return ` · ${now} → ${TOWARD[next].toUpperCase()}${prey && this.profile.notebook?.includes(`threat:${prey.type}`) ? ` · ${Data.THREATS[prey.type].name.toUpperCase()} SUR SON CHEMIN` : ''}`;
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
      const status = nod.state === 'asleep' ? `IL DORT · ${call}` : nod.state === 'drowsy' ? `IL S’ENDORT · ${call}` : this.challenge?.type === 'veil' ? 'IL SE TAIT' : nod.burst > 0 ? 'EN SURSAUT' : this.replyUntil > this.elapsed ? 'IL RÉPOND' : aziz.wake < 35 ? 'IL FATIGUE' : 'IL VEILLE';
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
      $('#chapter-kicker').textContent = `DOSSIER 17 · GIZEH 1926 · CHAPITRE ${this.chapterIndex + 1}/6`;
      $('#chapter-banner-title').textContent = this.level.title;
      const directive = Data.DIFFICULTIES[this.profile.difficulty].hints ? ` Directive: ${this.level.hint}` : '';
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
        move: [2.5, 'MARCHER', ['touch', 'gamepad'].includes(this.input.lastDevice) ? 'Un côté pour avancer, l’autre pour regarder.' :
          this.input.touchEnabled ? `Le joystick ou ${key('forward')} pour avancer ; glissez pour regarder.` : `${key('forward')} pour avancer, la souris pour regarder.`],
        follow: [9, 'SUIVRE LE RAYON', 'Aziz fait respirer la lumière. Marchez dans son sens.'],
        aim: [2.5, 'VISER LE SCEAU', 'Approchez et placez-le au centre du regard.'],
        focus: [1.5, 'RESSERRER LE FAISCEAU', `${key('signal')} transmet le signal : Aziz passe en Focalisé.`],
        charge: [1.5, 'CHARGER', `${key('interact')}, puis restez près du sceau dans la lumière.`],
        wake: [0, 'AZIZ VACILLE', `Quand le rayon baisse, ${key('call')} : appelez-le avant le noir.`],
        lamp: [0, 'MÉNAGER L’HUILE', `${key('lamp')} coupe la lampe. Le bruit et l’obscurité attirent les menaces.`]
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
      objects.push({ ...this.level.exit, id: 'exit', type: 'exit', label: 'Passage',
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

  const storage = new Storage();
  const profile = storage.getProfile();
  const canvas = $('#game-canvas');
  const audio = new AudioEngine(profile);
  let game = null;
  const input = new Input(canvas, () => game, () => profile);
  const runtime = { storage, profile, input, audio, get game() { return game; } };
  audio.onVoiceFallback = text => {
    if (game?.mode === 'playing') game.showVoiceFallback(text);
    const status = $('#audio-preview-status');
    if (status) status.textContent = `Réplique écrite : ${text}`;
  };
  window.AZIZ = { Data, Mechanics, runtime, Storage, Game };
  let lastFocused = null;
  let deferredInstall = null;
  let pendingConfirmation = null;
  let confirmationFocus = null;
  let optionsSection = 'display';
  let remappingAction = null;
  let expeditionDifficulty = profile.difficulty;
  const collectionView = { category: 'archives', filter: 'all', chapter: 'all', page: 0 };
  storage.onDegraded = () => {
    $('#storage-warning').hidden = false;
    if (game && ['playing', 'paused'].includes(game.mode)) {
      game.say('Stockage persistant indisponible · sauvegarde limitée à cette session.', 5, true);
    }
  };
  if (storage.degraded) queueMicrotask(storage.onDegraded);

  function syncModalState() {
    const overlays = $$('.overlay.open');
    const active = overlays.at(-1);
    $('#title-screen').inert = !!active;
    $('#game-screen').inert = !!active;
    $$('.overlay').forEach(overlay => { overlay.inert = !!active && overlay !== active; });
  }

  function requestConfirmation(title, text, action, callback) {
    pendingConfirmation = callback;
    confirmationFocus = document.activeElement;
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-accept').textContent = action;
    $('#confirm-overlay').classList.add('open');
    input.reset();
    syncModalState();
    $('#confirm-cancel').focus();
  }

  function closeConfirmation(accepted = false) {
    const callback = pendingConfirmation;
    pendingConfirmation = null;
    $('#confirm-overlay').classList.remove('open');
    syncModalState();
    input.reset();
    if (accepted) callback?.();
    else confirmationFocus?.focus?.();
  }

  function formatSaveSummary(save) {
    if (!save) return 'Votre prochaine expédition commence dans la Chambre des noms.';
    const chapter = Data.CHAPTERS[save.chapterIndex];
    const completed = chapter.objects.filter(object => object.type === chapter.kind &&
      (save.completedIds.includes(object.id) || save.objectStates[object.id]?.done)).length;
    const date = save.savedAt ? new Date(save.savedAt) : null;
    const time = date && Number.isFinite(date.getTime()) ? ` · ${new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date)}` : '';
    const difficulty = Object.hasOwn(Data.DIFFICULTIES, save.difficulty) ? save.difficulty : profile.difficulty;
    return `${chapter.title} · ${Data.DIFFICULTIES[difficulty].name} · ${completed}/${chapter.target} objectifs · ${formatDuration(finite(save.campaignElapsed, save.elapsed))} de campagne${time}`;
  }

  function applyOptions() {
    document.documentElement.classList.toggle('large-text', profile.options.largeText);
    document.body.classList.toggle('reduce-motion', profile.options.reduceMotion);
    document.body.classList.toggle('reduce-flashes', profile.options.reduceFlashes);
    document.body.classList.toggle('large-text', profile.options.largeText);
    document.body.classList.toggle('high-contrast', profile.options.highContrast);
    document.body.classList.toggle('direction-cues', profile.options.directionCues);
    document.documentElement.style.setProperty('--calibration-brightness', String(profile.options.brightness));
    audio.applyMix();
    document.body.classList.toggle('touch-left', profile.options.touchSide === 'left');
    document.documentElement.style.setProperty('--touch-scale', profile.options.touchScale);
    refreshActionHints();
    if (game) {
      game.createRenderer();
      game.resize();
      if (game.level && game.mode === 'paused') game.render();
    }
  }

  function updateContinueButton() {
    const button = $('[data-menu="continue"]');
    const save = storage.getSave();
    button.disabled = !save;
    button.textContent = save ? `Continuer · chapitre ${save.chapterIndex + 1}` : 'Continuer';
    $('#campaign-summary').textContent = formatSaveSummary(save);
  }

  function showTitle() {
    if (game?.level && ['playing', 'paused'].includes(game.mode)) game.save(true);
    if (game) game.mode = 'title';
    audio.suspend(true);
    $('#game-screen').classList.remove('active');
    $('#title-screen').classList.add('active');
    $$('.overlay').forEach(overlay => overlay.classList.remove('open'));
    input.reset();
    syncModalState();
    document.exitPointerLock?.();
    updateContinueButton();
    $(`[data-menu="${storage.getSave() ? 'continue' : 'campaign'}"]`).focus();
  }

  function begin(index = 0, save = null) {
    audio.ensure();
    $$('.overlay').forEach(overlay => overlay.classList.remove('open'));
    input.reset();
    syncModalState();
    game ||= new Game(canvas, storage, profile, input, audio);
    game.start(index, save);
    audio.suspend(false);
  }

  function showPrologue(preserveChoice = false) {
    lastFocused = document.activeElement;
    $('#panel').classList.remove('open');
    const currentSave = storage.getSave();
    $('#new-campaign-warning').hidden = !currentSave;
    if (currentSave) $('#new-campaign-warning').textContent = `Expédition en cours : ${formatSaveSummary(currentSave)}. Descendre dans le temple remplacera cette progression. Vos archives, succès et fins seront conservés.`;
    if (!preserveChoice) expeditionDifficulty = profile.difficulty;
    const choices = $('#expedition-difficulties');
    choices.replaceChildren();
    for (const [key, difficulty] of Object.entries(Data.DIFFICULTIES)) {
      const label = document.createElement('label');
      label.className = 'difficulty-choice';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'expedition-difficulty';
      radio.value = key;
      radio.checked = key === expeditionDifficulty;
      radio.onchange = () => { if (radio.checked) expeditionDifficulty = key; };
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = difficulty.name;
      const description = document.createElement('span');
      const percent = value => `${Math.round(value * 100)} %`;
      description.textContent = `${difficulty.description} Dégâts reçus : ${percent(difficulty.damage)} · consommation de lampe : ${percent(difficulty.battery)} du mode Expédition. ${difficulty.hints ? 'Directives de chapitre affichées.' : 'Aucune directive : seuls vos relevés découverts restent consultables.'}`;
      text.append(title, description);
      label.append(radio, text);
      choices.append(label);
    }
    refreshActionHints();
    $('#prologue-overlay').classList.add('open');
    input.reset();
    syncModalState();
    choices.querySelector('input:checked').focus();
  }

  function refreshActionHints() {
    $$('[data-action-hint]').forEach(node => { node.textContent = actionLabel(profile, input.lastDevice, node.dataset.actionHint); });
    $$('[data-controls-help]').forEach(node => { node.textContent = controlsSummary(profile, input.lastDevice); });
  }
  input.onDeviceChange = refreshActionHints;

  function cancelRemapping(message = 'Modification annulée.') {
    if (!remappingAction) return;
    const button = $(`[data-remap="${remappingAction}"]`);
    if (button) button.textContent = actionKeys(profile, remappingAction).map(keyLabel).join(' / ');
    remappingAction = null;
    const status = $('#binding-status');
    if (status) status.textContent = message;
  }

  function bindRemapping(box) {
    box.querySelectorAll('[data-remap]').forEach(button => {
      button.onclick = () => {
        cancelRemapping();
        remappingAction = button.dataset.remap;
        button.textContent = 'Appuyez sur une touche…';
        $('#binding-status').textContent = `${ACTIONS[remappingAction].title} : appuyez sur une touche simple. Échap ou Tab pour annuler.`;
      };
    });
    $('#reset-bindings').onclick = () => {
      cancelRemapping();
      profile.options.bindings = clone(DEFAULT_BINDINGS);
      storage.saveProfile(profile);
      box.querySelectorAll('[data-remap]').forEach(button => { button.textContent = actionKeys(profile, button.dataset.remap).map(keyLabel).join(' / '); });
      $('#binding-status').textContent = 'Commandes d’origine rétablies.';
      input.reset();
      refreshActionHints();
    };
  }

  function cardMarkup(title, text, locked = false, action = '') {
    return `<article class="panel-item ${locked ? 'locked' : ''}" ${action}><h3></h3><p></p></article>`;
  }

  function appendCard(container, title, text, locked = false) {
    const article = document.createElement('article');
    article.className = `panel-item ${locked ? 'locked' : ''}`;
    const heading = document.createElement('h3');
    const paragraph = document.createElement('p');
    heading.textContent = title;
    paragraph.textContent = text;
    article.append(heading, paragraph);
    container.append(article);
    return article;
  }

  function renderCollection(box) {
    const totals = { archives: Data.ARCHIVES.length, achievements: Data.ACHIEVEMENTS.length, endings: Object.keys(Data.ENDINGS).length };
    const names = { archives: 'Archives', achievements: 'Succès', endings: 'Fins' };
    box.innerHTML = `<nav class="options-tabs collection-tabs" role="tablist" aria-label="Catégories de la collection">${Object.entries(names).map(([key, label]) => `<button type="button" role="tab" id="collection-tab-${key}" data-collection-tab="${key}" aria-controls="collection-results">${label} ${profile[key].length}/${totals[key]}</button>`).join('')}</nav>
      <div class="collection-filters"><label>Afficher<select id="collection-filter"><option value="all">Tout</option><option value="found">Découverts / obtenus</option><option value="missing">À découvrir / accomplir</option></select></label><label id="collection-chapter-label">Chapitre<select id="collection-chapter"><option value="all">Tous les chapitres</option>${Data.CHAPTERS.map((chapter, index) => `<option value="${index}">${chapter.title}</option>`).join('')}</select></label></div>
      <p id="collection-progress" class="option-help"></p><p id="collection-count" role="status"></p>
      <section id="collection-results" role="tabpanel" tabindex="0"><div id="collection-grid" class="panel-grid"></div></section>
      <div class="collection-pager"><button id="collection-previous" type="button">Précédent</button><span id="collection-page"></span><button id="collection-next" type="button">Suivant</button></div>`;
    $('#collection-filter').value = collectionView.filter;
    $('#collection-chapter').value = collectionView.chapter;
    const render = () => {
      box.querySelectorAll('[data-collection-tab]').forEach(button => {
        const selected = button.dataset.collectionTab === collectionView.category;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      });
      $('#collection-results').setAttribute('aria-labelledby', `collection-tab-${collectionView.category}`);
      $('#collection-chapter-label').hidden = collectionView.category !== 'archives';
      const progress = $('#collection-progress');
      progress.hidden = collectionView.category !== 'archives';
      progress.textContent = Data.CHAPTERS.map((chapter, index) => `Chapitre ${index + 1} : ${Data.ARCHIVES.filter(item => item.chapter === index && profile.archives.includes(item.id)).length}/3 archives · ${profile.visited.includes(chapter.id) ? 'visité' : 'non visité'}`).join(' | ');
      const entries = collectionEntries(profile, collectionView);
      const pages = Math.max(1, Math.ceil(entries.length / 6));
      collectionView.page = clamp(collectionView.page, 0, pages - 1);
      $('#collection-count').textContent = `${names[collectionView.category]} · ${entries.length} élément(s) pour ces filtres.`;
      const grid = $('#collection-grid');
      grid.replaceChildren();
      entries.slice(collectionView.page * 6, collectionView.page * 6 + 6).forEach(entry => appendCard(grid, entry.title, entry.text, !entry.found));
      if (!entries.length) appendCard(grid, 'Aucun résultat', 'Choisissez un autre filtre pour parcourir votre collection.');
      $('#collection-page').textContent = `${collectionView.page + 1} / ${pages}`;
      $('#collection-previous').disabled = collectionView.page === 0;
      $('#collection-next').disabled = collectionView.page >= pages - 1;
    };
    box.querySelectorAll('[data-collection-tab]').forEach(button => {
      button.onclick = () => { collectionView.category = button.dataset.collectionTab; collectionView.page = 0; render(); };
      button.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const tabs = [...box.querySelectorAll('[data-collection-tab]')];
        const index = tabs.indexOf(button);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
        tabs[next].click(); tabs[next].focus();
      });
    });
    $('#collection-filter').onchange = event => { collectionView.filter = event.target.value; collectionView.page = 0; render(); };
    $('#collection-chapter').onchange = event => { collectionView.chapter = event.target.value; collectionView.page = 0; render(); };
    $('#collection-previous').onclick = () => { collectionView.page--; render(); $('#collection-results').focus(); };
    $('#collection-next').onclick = () => { collectionView.page++; render(); $('#collection-results').focus(); };
    render();
  }

  function renderNotebook(box) {
    const heading = document.createElement('h3');
    heading.textContent = 'Carnet des découvertes';
    box.append(heading);
    const chapters = notebookEntries(profile);
    if (!chapters.length) appendCard(box, 'Aucun relevé pour le moment', 'Examinez une inscription, révélez un mécanisme ou retrouvez une archive pour l’ajouter à ce carnet.');
    for (const chapter of chapters) {
      const section = document.createElement('section');
      section.className = 'notebook-chapter';
      const title = document.createElement('h4');
      title.textContent = chapter.title;
      const grid = document.createElement('div');
      grid.className = 'panel-grid';
      chapter.entries.forEach(entry => appendCard(grid, entry.title, entry.text));
      section.append(title, grid);
      box.append(section);
    }
    if (game?.level) {
      const known = game.level.objects.filter(object => object.type === game.level.kind && (object.done || object.revealed));
      if (known.length) {
        const states = document.createElement('div');
        states.className = 'panel-grid';
        for (const object of known) appendCard(states, object.label, object.done ? 'État actuel : activé.' : `État actuel : orientation ${ORIENTATIONS[object.orientation]} · cible relevée ${ORIENTATIONS[object.targetOrientation]}.`);
        const title = document.createElement('h3');
        title.textContent = 'Mécanismes connus dans ce chapitre';
        box.append(title, states);
      }
    }
    if (profile.notebookRecent) {
      const chapter = Data.CHAPTERS.find(item => item.id === profile.notebookRecent.chapterId);
      appendCard(box, `Dernier message · ${chapter?.title || ''}`, profile.notebookRecent.text);
    }
  }

  function openPanel(kind, returnTo = 'title') {
    cancelRemapping();
    const panel = $('#panel');
    const title = $('#panel-title');
    const box = $('#panel-content');
    lastFocused = document.activeElement;
    panel.dataset.returnTo = returnTo;
    panel.dataset.kind = kind;
    panel.dataset.parent = kind === 'chapters' ? 'campaign' : '';
    panel.classList.add('open');
    box.replaceChildren();
    input.reset();
    if (returnTo === 'pause' || returnTo === 'game') {
      if (game) game.mode = 'paused';
      audio.suspend(true);
      $('#pause-overlay').classList.remove('open');
    }

    if (kind === 'campaign') {
      title.textContent = 'Campagne';
      const summary = document.createElement('p');
      summary.className = 'journal-lead';
      summary.textContent = formatSaveSummary(storage.getSave());
      const actions = document.createElement('div');
      actions.className = 'campaign-actions';
      actions.innerHTML = '<button data-campaign="new" class="primary">Nouvelle expédition</button><button data-campaign="chapters">Rejouer un chapitre</button>';
      box.append(summary, actions);
      $('[data-campaign="new"]').onclick = () => showPrologue();
      $('[data-campaign="chapters"]').onclick = () => openPanel('chapters');
    } else if (kind === 'chapters') {
      title.textContent = 'Chapitres';
      const grid = document.createElement('div');
      grid.className = 'panel-grid';
      Data.CHAPTERS.forEach((chapter, index) => {
        const button = document.createElement('button');
        button.className = 'panel-item chapter-card';
        button.disabled = index >= profile.unlocked;
        const heading = document.createElement('strong');
        const paragraph = document.createElement('span');
        heading.textContent = chapter.title;
        paragraph.textContent = button.disabled ? 'Verrouillé' : chapter.intro;
        button.append(heading, paragraph);
        button.addEventListener('click', () => {
          const launch = () => { closePanel(false); begin(index); };
          if (storage.getSave()) requestConfirmation('Rejouer ce chapitre ?',
            `Expédition en cours : ${formatSaveSummary(storage.getSave())}. Rejouer ${chapter.title} remplacera cette progression. Votre collection reste conservée. Vous pouvez exporter la campagne depuis Sauvegardes.`,
            'Rejouer le chapitre', launch);
          else launch();
        });
        grid.append(button);
      });
      box.append(grid);
    } else if (kind === 'archives') {
      title.textContent = 'Collection';
      renderCollection(box);
    } else if (kind === 'options') {
      title.textContent = 'Options';
      box.innerHTML = `
        <nav class="options-tabs" role="tablist" aria-label="Catégories des options">${[['display', 'Image'], ['audio', 'Son'], ['access', 'Accessibilité'], ['controls', 'Jeu et commandes']].map(([key, label]) => `<button type="button" id="tab-${key}" role="tab" data-options-tab="${key}" aria-controls="options-${key}">${label}</button>`).join('')}</nav>
        <section id="options-display" role="tabpanel" aria-labelledby="tab-display" data-options-section="display">
          <label class="option-row"><span>Luminosité<output id="value-brightness" for="opt-brightness"></output></span><input id="opt-brightness" type="range" min=".7" max="1.6" step=".05" value="${profile.options.brightness}"></label>
          <div class="calibration-preview" role="img" aria-label="Mire de luminosité : trois soleils de plus en plus clairs"><span>☼</span><span>☼</span><span>☼</span></div>
          <p class="option-help">Réglez votre écran et la luminosité pour distinguer à peine le soleil central. Celui de droite doit rester visible. En pause, le temple reflète votre réglage ; la portée des lampes reste identique.</p>
          <label class="option-row"><span>Champ de vision<output id="value-fov" for="opt-fov"></output></span><input id="opt-fov" type="range" min="55" max="85" value="${profile.options.fov}"></label>
          <label class="option-row">Qualité du rendu<select id="opt-quality"><option value="auto">Automatique</option><option value="low">Économie · rendu Canvas</option><option value="high">Haute</option><option value="ultra">Cinématique</option></select></label>
          <p class="option-help">Automatique adapte la résolution interne et le niveau de détail à votre appareil. Haute et Cinématique restent fixes et demandent une carte graphique récente.</p>
        </section>
        <section id="options-audio" role="tabpanel" aria-labelledby="tab-audio" data-options-section="audio">
          <label class="option-row"><span>Volume<output id="value-volume" for="opt-volume"></output></span><input id="opt-volume" type="range" min="0" max="1" step=".05" value="${profile.options.volume}"></label>
          ${[['effectsVolume', 'Effets et signaux'], ['ambienceVolume', 'Ambiance'], ['voiceVolume', 'Voix d’Aziz']].map(([key, label]) => `<label class="option-row"><span>${label}<output id="value-${key}" for="opt-${key}"></output></span><input id="opt-${key}" type="range" min="0" max="1" step=".05" value="${profile.options[key]}"></label>`).join('')}
          ${[['subtitles', 'Sous-titres des voix'], ['voices', 'Voix françaises locales'], ['reduceDynamicRange', 'Réduire la dynamique des sons']].map(([key, label]) => `<label class="option-row">${label}<input id="opt-${key}" type="checkbox" ${profile.options[key] ? 'checked' : ''}></label>`).join('')}
          <p id="voice-availability" class="option-help"></p>
          <div class="save-actions"><button type="button" data-audio-preview="effects">Écouter les effets</button><button type="button" data-audio-preview="ambience">Écouter l’ambiance</button><button type="button" data-audio-preview="voice">Écouter Aziz</button></div>
          <p id="audio-preview-status" class="option-help" role="status"></p>
          <p class="option-help">Les indices restent lisibles sans son. Si aucune voix française locale n’est disponible, les répliques sont affichées. La préécoute conserve la partie en pause.</p>
        </section>
        <section id="options-access" role="tabpanel" aria-labelledby="tab-access" data-options-section="access">
          ${[['directionCues', 'Repères directionnels textuels'], ['reduceMotion', 'Réduction des mouvements'], ['reduceFlashes', 'Réduire les flashs lumineux'], ['largeText', 'Texte agrandi'], ['highContrast', 'Contraste renforcé']].map(([key, label]) => `<label class="option-row">${label}<input id="opt-${key}" type="checkbox" ${profile.options[key] ? 'checked' : ''}></label>`).join('')}
        </section>
        <section id="options-controls" role="tabpanel" aria-labelledby="tab-controls" data-options-section="controls">
          <label class="option-row"><span>Difficulté<small id="difficulty-description"></small></span><select id="opt-difficulty">${Object.entries(Data.DIFFICULTIES).map(([key, value]) => `<option value="${key}" ${profile.difficulty === key ? 'selected' : ''}>${value.name}</option>`).join('')}</select></label>
          <label class="option-row"><span>Sensibilité<output id="value-sensitivity" for="opt-sensitivity"></output></span><input id="opt-sensitivity" type="range" min=".3" max="2" step=".1" value="${profile.options.sensitivity}"></label>
          <p class="option-help" data-controls-help></p>
          <p class="option-help">Manette : haut / bas pour parcourir, gauche / droite pour régler une valeur, A / Croix pour valider, B / Rond pour revenir.</p>
          <h3>Commandes tactiles</h3>
          <label class="option-row"><span>Taille des commandes<output id="value-touch-scale" for="opt-touch-scale"></output></span><input id="opt-touch-scale" type="range" min=".85" max="1.25" step=".05" value="${profile.options.touchScale}"></label>
          <label class="option-row">Côté des actions<select id="opt-touch-side"><option value="right">Droite · déplacement à gauche</option><option value="left">Gauche · déplacement à droite</option></select></label>
          <label class="option-row">Course tactile<select id="opt-touch-sprint"><option value="toggle">Appuyer pour activer / arrêter</option><option value="hold">Maintenir pour courir</option></select></label>
          <p class="option-help">En mode bascule, un second appui sur COURIR arrête la course. La pause la désactive. Le déplacement, la visée et une action restent indépendants.</p>
          <h3>Touches du clavier</h3>
          <p class="option-help">Choisissez une action puis une touche simple. Les lettres correspondent aux positions physiques WASD / ZQSD. Échap reste disponible pour la pause et le retour des menus.</p>
          <div class="binding-grid">${Object.entries(ACTIONS).map(([key, action]) => `<div class="binding-row"><span id="binding-label-${key}">${action.title}</span><button type="button" data-remap="${key}" aria-labelledby="binding-label-${key} binding-key-${key}" id="binding-key-${key}">${actionKeys(profile, key).map(keyLabel).join(' / ')}</button></div>`).join('')}</div>
          <p id="binding-status" class="option-help" role="status"></p><button type="button" id="reset-bindings">Rétablir les touches d’origine</button>
        </section>`;
      $('#opt-quality').value = profile.options.quality;
      $('#opt-touch-side').value = profile.options.touchSide;
      $('#opt-touch-sprint').value = profile.options.touchSprint;
      bindRemapping(box);
      const updateDescription = () => {
        $('#difficulty-description').textContent = Data.DIFFICULTIES[$('#opt-difficulty').value].description;
        $('#value-volume').textContent = `${Math.round(profile.options.volume * 100)} %`;
        for (const key of ['effectsVolume', 'ambienceVolume', 'voiceVolume', 'brightness']) $(`#value-${key}`).textContent = `${Math.round(profile.options[key] * 100)} %`;
        const localVoice = audio.localVoice();
        $('#voice-availability').textContent = localVoice ? `Voix locale : ${localVoice.name}` : 'Voix française locale indisponible · les répliques restent écrites.';
        $('#value-fov').textContent = `${profile.options.fov}°`;
        $('#value-sensitivity').textContent = `${profile.options.sensitivity.toFixed(1)}×`;
        $('#value-touch-scale').textContent = `${Math.round(profile.options.touchScale * 100)} %`;
      };
      updateDescription();
      box.querySelectorAll('[data-audio-preview]').forEach(button => {
        button.onclick = () => {
          if (button.dataset.audioPreview === 'voice' && !profile.options.voices) {
            $('#audio-preview-status').textContent = 'Activez les voix françaises locales pour cette préécoute.';
            return;
          }
          $('#audio-preview-status').textContent = 'Préécoute · votre progression reste en pause.';
          if (!audio.preview(button.dataset.audioPreview)) $('#audio-preview-status').textContent = 'Audio indisponible sur cet appareil.';
        };
      });
      const selectSection = key => {
        cancelRemapping();
        optionsSection = key;
        box.querySelectorAll('[data-options-section]').forEach(section => { section.hidden = section.dataset.optionsSection !== key; });
        box.querySelectorAll('[data-options-tab]').forEach(button => {
          const selected = button.dataset.optionsTab === key;
          button.setAttribute('aria-selected', String(selected));
          button.tabIndex = selected ? 0 : -1;
        });
      };
      box.querySelectorAll('[data-options-tab]').forEach(button => {
        button.onclick = () => selectSection(button.dataset.optionsTab);
        button.addEventListener('keydown', event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const tabs = [...box.querySelectorAll('[data-options-tab]')];
          const index = tabs.indexOf(button);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
          selectSection(tabs[next].dataset.optionsTab);
          tabs[next].focus();
        });
      });
      selectSection(optionsSection);
      const updateOptions = () => {
        const previousDifficulty = profile.difficulty;
        profile.difficulty = $('#opt-difficulty').value;
        if (game?.level && ['playing', 'paused'].includes(game.mode) && previousDifficulty !== profile.difficulty) {
          game.trackDifficulty();
          game.save(true);
        }
        profile.options.volume = +$('#opt-volume').value;
        for (const key of ['effectsVolume', 'ambienceVolume', 'voiceVolume', 'brightness']) profile.options[key] = +$(`#opt-${key}`).value;
        profile.options.sensitivity = +$('#opt-sensitivity').value;
        profile.options.fov = +$('#opt-fov').value;
        profile.options.quality = $('#opt-quality').value;
        profile.options.touchScale = +$('#opt-touch-scale').value;
        profile.options.touchSide = $('#opt-touch-side').value;
        profile.options.touchSprint = $('#opt-touch-sprint').value;
        for (const key of ['subtitles', 'voices', 'directionCues', 'reduceMotion', 'reduceFlashes', 'reduceDynamicRange', 'largeText', 'highContrast']) profile.options[key] = $(`#opt-${key}`).checked;
        storage.saveProfile(profile);
        applyOptions();
        updateDescription();
      };
      box.querySelectorAll('input, select').forEach(element => {
        element.addEventListener('change', updateOptions);
        if (element.type === 'range') element.addEventListener('input', updateOptions);
      });
    } else if (kind === 'save') {
      title.textContent = 'Sauvegardes';
      if (game?.level && returnTo === 'pause') game.save(true);
      const explanation = document.createElement('p');
      explanation.textContent = 'Le dossier JSON conserve campagne, options, touches personnalisées, carnet, archives, succès et fins. Une collection sans campagne active peut aussi être transférée.';
      const area = document.createElement('textarea');
      area.id = 'save-json';
      area.setAttribute('aria-label', 'Dossier de sauvegarde JSON');
      area.className = 'save-area';
      area.spellcheck = false;
      area.value = storage.export();
      const actions = document.createElement('div');
      actions.className = 'save-actions';
      actions.innerHTML = '<button id="copy-save">Copier</button><button id="download-save">Télécharger</button><label class="file-button">Choisir un fichier<input id="save-file" type="file" accept="application/json,.json"></label><button id="import-save" class="primary">Importer le JSON</button>';
      const status = document.createElement('p');
      status.id = 'save-status';
      status.setAttribute('role', 'status');
      box.append(explanation, area, actions, status);
      if (storage.degraded) status.textContent = 'Stockage persistant indisponible: les données restent exportables pendant cette session.';
      $('#copy-save').onclick = async () => {
        try {
          await navigator.clipboard.writeText(area.value);
          status.textContent = 'Export copié.';
        } catch {
          area.select();
          status.textContent = 'Texte sélectionné: copiez-le manuellement.';
        }
      };
      $('#download-save').onclick = () => {
        const url = URL.createObjectURL(new Blob([area.value], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `aziz-v1.2.0-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        status.textContent = 'Dossier de sauvegarde téléchargé.';
      };
      $('#save-file').onchange = async event => {
        const file = event.target.files?.[0];
        if (file) area.value = await file.text();
      };
      $('#import-save').onclick = () => {
        try {
          const importText = area.value;
          const preview = storage.prepareImport(importText);
          const commitImport = () => {
            const imported = storage.import(importText);
            Object.assign(profile, imported.profile);
            if (!profile.achievements.includes('collection')) profile.achievements.push('collection');
            storage.saveProfile(profile);
            // Un ancien objet Game ne doit plus pouvoir réécrire la campagne importée.
            if (game) { game.mode = 'title'; game.level = null; game.ritual = null; game.challenge = null; }
            applyOptions();
            showTitle();
            openPanel('save');
            $('#save-status').textContent = imported.save ? 'Campagne importée. Le bouton Continuer est prêt.' :
              storage.getSave() ? 'Collection et options importées · campagne locale conservée.' : 'Collection et options importées.';
          };
          if (preview.save && storage.getSave()) requestConfirmation('Remplacer la campagne ?',
            `Expédition locale : ${formatSaveSummary(storage.getSave())}. Le dossier importé reprend ${Data.CHAPTERS[preview.save.chapterIndex].title} et remplacera votre progression et votre collection locales. Annulez pour exporter d’abord votre sauvegarde actuelle.`,
            'Importer ce dossier', commitImport);
          else commitImport();
        } catch (error) {
          status.textContent = error.message;
        }
      };
    } else if (kind === 'journal') {
      title.textContent = 'Journal de l’expédition';
      const chapter = game?.level;
      const projector = game ? projectorState(game.aziz) : null;
      const journalHint = Data.DIFFICULTIES[profile.difficulty].hints ? chapter?.hint : 'Le temple ne livre aucune directive dans cette difficulté.';
      box.innerHTML = `
        <div class="journal-lead"><p class="eyebrow">PLATEAU DE GIZEH · NOVEMBRE 1926 · EXPÉDITION FICTIONNELLE</p><h3>${chapter?.objective || 'Campagne'}</h3><p>${journalHint || 'Retrouvez les dix-huit relevés et gardez Aziz éveillé.'}</p></div>
        <div class="journal-stats"><span>Progression <b>${game?.objectiveCount || 0}/${chapter?.target || 0}</b></span><span>Lien <b>${Math.ceil(projector?.link || 0)}%</b></span><span>Confiance <b>${Math.round(game?.aziz?.trust || 0)}</b></span><span>Corruption <b>${Math.round(game?.aziz?.corruption || 0)}</b></span></div>
        <figure class="survey"><canvas id="survey" width="640" height="560" role="img"></canvas><figcaption id="survey-text"></figcaption></figure>
        <div id="notebook"></div>
        <h3>Doctrine de lumière</h3><p><b data-action-hint="signal"></b> : transmettre Soleil — Silence — Soleil et changer le projecteur. <b>Focalisé</b> charge et brûle; <b>Balayage</b> révèle; <b>Rempart</b> protège à courte portée. <b data-action-hint="call"></b> réveille Aziz mais produit un bruit puissant.</p>
        <h3>Menaces relevées</h3><div id="threat-notes" class="panel-grid"></div>
        <h3>Commandes</h3><p data-controls-help></p>`;
      if (chapter) {
        const seen = game.explored, target = chapter.objects.find(object => object.id === game.beam?.target);
        const objects = chapter.objects.filter(object => object.type === chapter.kind && seen.has(Math.floor(object.y) * chapter.w + Math.floor(object.x)));
        const text = `Relevé : ce que vous avez vu ou que le rayon a touché. ${target ? `Le rayon éclaire ${target.label}.` : game.beam?.target === 'exit' ? 'Le rayon atteint la sortie.' : 'Le rayon attend le prochain élément juste.'} Circuit : ${chapter.objects.filter(object => object.type === chapter.kind).map(object => `${object.label} ${object.done ? 'relié' : 'ouvert'}`).join(', ')}.`;
        $('#survey-text').textContent = `${text} Trait doré : rayon. Violet : herse d’ombre. Flèche bleue : vous.`;
        $('#survey').setAttribute('aria-label', text);
        const brush = $('#survey').getContext('2d');
        if (brush) Visuals.drawSurvey(brush, 640, 560, { level: chapter, seen, segments: game.beam?.segments || [], player: game.player, objects, target: game.beam?.target, conduits: chapter.conduits });
      } else $('.survey').hidden = true;
      renderNotebook($('#notebook'));
      const notes = $('#threat-notes');
      for (const [type, threat] of Object.entries(Data.THREATS)) {
        const known = profile.notebook.includes(`threat:${type}`);
        appendCard(notes, known ? threat.name : 'Présence inconnue', known ? threat.lesson : 'Pas encore observée.', !known);
      }
    }

    refreshActionHints();
    syncModalState();
    requestAnimationFrame(() => { if ($$('.overlay.open').at(-1) === panel) $('[data-close]').focus(); });
  }

  function closePanel(restoreFocus = true) {
    cancelRemapping();
    const panel = $('#panel');
    const returnTo = panel.dataset.returnTo;
    if (restoreFocus && panel.dataset.parent) {
      openPanel(panel.dataset.parent, returnTo);
      return;
    }
    panel.classList.remove('open');
    input.reset();
    if (returnTo === 'prologue') {
      showPrologue(true);
    } else if (returnTo === 'pause' && game) {
      game.mode = 'paused';
      $('#pause-overlay').classList.add('open');
      syncModalState();
      $('[data-pause-action="resume"]').focus();
    } else if (returnTo === 'game' && game) {
      game.mode = 'playing';
      audio.suspend(false);
      syncModalState();
      canvas.focus();
    } else if (restoreFocus) {
      syncModalState();
      if (lastFocused?.isConnected && lastFocused.getClientRects().length) lastFocused.focus();
      else $('[data-menu="campaign"]').focus();
    }
    syncModalState();
  }

  function trapFocus(event) {
    if (event.key !== 'Tab') return;
    const overlay = $$('.overlay.open').at(-1);
    if (!overlay) return;
    const focusable = [...overlay.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [href], [tabindex]:not([tabindex="-1"])')]
      .filter(element => element.tabIndex !== -1 && element.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const uiGamepadHeld = new Map();
  const uiGamepadEdge = (key, held) => {
    const edge = held && !uiGamepadHeld.get(key);
    uiGamepadHeld.set(key, held);
    return edge;
  };

  function pollUiGamepad() {
    const pad = connectedGamepad();
    input.observeGamepad(pad);
    const overlay = $$('.overlay.open').at(-1);
    const root = overlay || ($('#title-screen').classList.contains('active') ? $('#title-screen') : null);
    if (pad) {
      const up = pad.buttons[12]?.pressed || (pad.axes[1] || 0) < -.6;
      const down = pad.buttons[13]?.pressed || (pad.axes[1] || 0) > .6;
      const left = pad.buttons[14]?.pressed || (pad.axes[0] || 0) < -.6;
      const right = pad.buttons[15]?.pressed || (pad.axes[0] || 0) > .6;
      const upEdge = uiGamepadEdge('up', up);
      const downEdge = uiGamepadEdge('down', down);
      const leftEdge = uiGamepadEdge('left', left);
      const rightEdge = uiGamepadEdge('right', right);
      let moveBack = upEdge || leftEdge;
      let moveForward = downEdge || rightEdge;
      const confirm = uiGamepadEdge('confirm', pad.buttons[0]?.pressed === true);
      const cancel = uiGamepadEdge('cancel', pad.buttons[1]?.pressed === true);
      const pause = uiGamepadEdge('pause', pad.buttons[9]?.pressed === true);
      if (root) {
        const focused = document.activeElement;
        if ((leftEdge || rightEdge) && root.contains(focused)) {
          const direction = rightEdge ? 1 : -1;
          if (focused.matches('input[type="range"]')) {
            if (direction > 0) focused.stepUp();
            else focused.stepDown();
            focused.dispatchEvent(new Event('change', { bubbles: true }));
            moveBack = upEdge;
            moveForward = downEdge;
          } else if (focused.matches('select')) {
            focused.selectedIndex = clamp(focused.selectedIndex + direction, 0, focused.options.length - 1);
            focused.dispatchEvent(new Event('change', { bubbles: true }));
            moveBack = upEdge;
            moveForward = downEdge;
          } else if (focused.matches('[role="tab"]')) {
            const tabs = [...focused.parentElement.querySelectorAll('[role="tab"]')];
            const next = tabs[(tabs.indexOf(focused) + direction + tabs.length) % tabs.length];
            next.click();
            next.focus();
            moveBack = upEdge;
            moveForward = downEdge;
          }
        }
        const focusable = [...root.querySelectorAll('button:not([disabled]):not([hidden]),input:not([disabled]),select:not([disabled]),textarea,[tabindex]:not([tabindex="-1"])')]
          .filter(element => element.tabIndex !== -1 && element.getClientRects().length);
        if ((moveBack || moveForward) && focusable.length) {
          const current = focusable.indexOf(document.activeElement);
          const delta = moveBack ? -1 : 1;
          focusable[(current < 0 ? 0 : current + delta + focusable.length) % focusable.length].focus();
        }
        if (confirm && root.contains(document.activeElement)) document.activeElement.click?.();
        if (cancel || pause) {
          if ($('#confirm-overlay').classList.contains('open')) closeConfirmation();
          else if ($('#prologue-overlay').classList.contains('open')) $('#cancel-expedition').click();
          else if ($('#panel').classList.contains('open')) closePanel();
          else if ($('#pause-overlay').classList.contains('open')) game?.togglePause();
          else if ($('#ending-overlay').classList.contains('open')) showTitle();
        }
      }
    } else uiGamepadHeld.clear();
    requestAnimationFrame(pollUiGamepad);
  }

  $$('.main-menu button[data-menu]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.menu;
    if (action === 'new') showPrologue();
    else if (action === 'continue') {
      const save = storage.getSave();
      if (save) begin(save.chapterIndex, save);
    } else openPanel(action);
  }));

  $('#begin-expedition').onclick = () => {
    profile.difficulty = expeditionDifficulty;
    storage.saveProfile(profile);
    storage.clear();
    $('#prologue-overlay').classList.remove('open');
    begin(0);
  };
  $('#cancel-expedition').onclick = () => {
    $('#prologue-overlay').classList.remove('open');
    openPanel('campaign');
  };
  $('#expedition-comfort').onclick = () => {
    $('#prologue-overlay').classList.remove('open');
    optionsSection = 'access';
    openPanel('options', 'prologue');
  };
  $('#confirm-cancel').onclick = () => closeConfirmation();
  $('#confirm-accept').onclick = () => closeConfirmation(true);
  $('[data-close]').onclick = () => closePanel();
  $('#panel').addEventListener('click', event => {
    if (event.target === $('#panel')) closePanel();
  });
  $$('[data-pause-action]').forEach(button => button.onclick = () => {
    const action = button.dataset.pauseAction;
    if (action === 'resume') game.togglePause();
    if (action === 'journal') openPanel('journal', 'pause');
    if (['options', 'archives', 'save'].includes(action)) openPanel(action, 'pause');
    if (action === 'checkpoint') {
      requestConfirmation('Revenir au point de contrôle ?',
        'La progression depuis ce point de contrôle sera perdue. Votre collection reste conservée.',
        'Revenir au point de contrôle', () => {
          $('#pause-overlay').classList.remove('open');
          game.loadChapter(game.checkpoint.chapterIndex, game.checkpointState(), true);
          game.mode = 'playing';
          audio.suspend(false);
          input.reset();
          syncModalState();
          canvas.focus();
        });
    }
    if (action === 'title') showTitle();
  });
  $('#ending-return').onclick = showTitle;
  addEventListener('resize', () => {
    game?.resize(true);
    if (game?.level && game.mode === 'paused') game.render();
  });
  addEventListener('beforeunload', () => {
    if (game && ['playing', 'paused'].includes(game.mode)) game.save(true);
  });
  addEventListener('contextmenu', event => {
    if ($('#game-screen').classList.contains('active')) event.preventDefault();
  });
  addEventListener('keydown', event => {
    if (remappingAction) {
      if (event.code === 'Tab') { cancelRemapping(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.code === 'Escape') { cancelRemapping(); return; }
      const error = event.ctrlKey || event.metaKey || event.altKey ? 'Utilisez une touche simple, sans Ctrl, Alt ni commande système.' : remapBinding(profile, remappingAction, event.code);
      if (error) { $('#binding-status').textContent = error; return; }
      const title = ACTIONS[remappingAction].title;
      storage.saveProfile(profile);
      cancelRemapping(`${title} : ${keyLabel(event.code)}. Enregistré.`);
      input.reset();
      input.setDevice('keyboard');
      refreshActionHints();
      return;
    }
    if (event.repeat && (event.key === 'Escape' || actionKeys(profile, 'pause').includes(event.code))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    trapFocus(event);
    if (event.key === 'Escape' && $('#confirm-overlay').classList.contains('open')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeConfirmation();
    } else if (event.key === 'Escape' && $('#prologue-overlay').classList.contains('open')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      $('#cancel-expedition').click();
    } else if (event.key === 'Escape' && $('#panel').classList.contains('open')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closePanel();
    } else if ((event.key === 'Escape' || actionKeys(profile, 'pause').includes(event.code)) && game?.mode === 'paused' && $('#pause-overlay').classList.contains('open')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      game.togglePause();
    } else if (['ArrowUp', 'ArrowDown'].includes(event.key) && event.target?.matches?.('button')) {
      const root = $$('.overlay.open').at(-1) || ($('#title-screen').classList.contains('active') ? $('#title-screen') : null);
      if (root?.contains(event.target)) {
        const focusable = [...root.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea')]
          .filter(element => element.tabIndex !== -1 && element.getClientRects().length);
        const index = focusable.indexOf(event.target);
        const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + focusable.length) % focusable.length;
        if (focusable[next]) { event.preventDefault(); focusable[next].focus(); }
      }
    }
  }, true);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && game?.mode === 'playing' && input.lastDevice === 'mouse') game.togglePause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game?.mode === 'playing') game.togglePause();
    audio.suspend(document.hidden || (game && game.mode !== 'playing'));
  });
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstall = event;
    $('#install-game').hidden = false;
  });
  $('#install-game').onclick = async () => {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    deferredInstall = null;
    $('#install-game').hidden = true;
  };

  // À l'écran-titre aussi, Aziz s'endort si personne ne lui parle ; le moindre geste rallume le projecteur.
  let titleIdle = 0;
  const tagline = $('.tagline'), taglineText = tagline.textContent;
  setInterval(() => {
    const title = $('#title-screen');
    if (document.hidden || profile.options.reduceMotion || !title.classList.contains('active') || $$('.overlay.open').length) titleIdle = 0;
    else if (++titleIdle === 14) {
      title.classList.add('aziz-asleep');
      tagline.textContent = '« Aziz ? … Aziz ! La lumière ! »';
    }
  }, 1000);
  for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, () => {
    titleIdle = 0;
    if (!$('#title-screen').classList.contains('aziz-asleep')) return;
    $('#title-screen').classList.remove('aziz-asleep');
    tagline.textContent = taglineText;
  }, { capture: true, passive: true });

  applyOptions();
  $$('[data-build-revision]').forEach(node => { node.textContent = window.AZIZ_RELEASE?.revision || 'révision locale'; });
  updateContinueButton();
  requestAnimationFrame(pollUiGamepad);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
      const notifyUpdate = () => { if (registration.waiting && navigator.serviceWorker.controller) $('#update-ready').hidden = false; };
      notifyUpdate();
      registration.addEventListener('updatefound', () => {
        registration.installing?.addEventListener('statechange', notifyUpdate);
      });
    }).catch(() => {}));
  }
  const testMode = new URLSearchParams(location.search).get('test');
  if (testMode === 'game') begin(0);
  else {
    document.documentElement.dataset.testReady = 'true';
    $(`[data-menu="${storage.getSave() ? 'continue' : 'campaign'}"]`).focus();
  }
})();
