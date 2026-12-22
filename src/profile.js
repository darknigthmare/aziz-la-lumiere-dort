// Commandes, options, profil et collection : tout ce que les autres modules partagent.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const Data = window.AZIZ_DATA;
  if (!Data || !window.AZIZ_MECHANICS || !window.AZIZ_VISUALS || !Texts) throw new Error('Le moteur AZIZ est incomplet.');
  const { clamp } = window.AZIZ_MECHANICS;

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const clone = value => structuredClone(value);
  const STORAGE_KEY = 'aziz-v1.2.0-save';
  const PROFILE_KEY = 'aziz-v1.2.0-profile';
  const ORIENTATIONS = ['nord', 'est', 'sud', 'ouest'];
  const TOWARD = [Texts.leNord, Texts.est, Texts.leSud, Texts.ouest];
  const ACTIONS = Object.freeze({
    forward: { title: Texts.avancer, keys: ['KeyW', 'KeyZ', 'ArrowUp'] },
    backward: { title: Texts.reculer, keys: ['KeyS', 'ArrowDown'] },
    strafeLeft: { title: Texts.pasGauche, keys: ['KeyA', 'KeyQ'] },
    strafeRight: { title: Texts.pasDroite, keys: ['KeyD'] },
    turnLeft: { title: Texts.tournerGauche, keys: ['ArrowLeft'] },
    turnRight: { title: Texts.tournerDroite, keys: ['ArrowRight'] },
    run: { title: Texts.courir, keys: ['ShiftLeft', 'ShiftRight'], touch: Texts.courir2, pad: Texts.clicStickGauche },
    interact: { title: Texts.examinerActionner, keys: ['KeyE', 'Enter'], codes: ['Mouse0', 'Pad:interact', 'Touch:interact'], touch: Texts.examiner, pad: Texts.croix, mouse: Texts.clicGauche },
    call: { title: Texts.appelerAziz, keys: ['KeyF'], codes: ['Pad:call', 'Touch:call'], touch: Texts.aziz, pad: Texts.carre },
    signal: { title: Texts.changerLeProjecteur, keys: ['KeyC'], codes: ['Mouse2', 'Pad:signal', 'Touch:signal'], touch: Texts.signal, pad: Texts.rond, mouse: Texts.clicDroit },
    flash: { title: Texts.flashAuMagnesium, keys: ['Space'], codes: ['Pad:flash', 'Touch:flash'], touch: Texts.flash, pad: Texts.triangle },
    lamp: { title: Texts.allumerEteindreLaLampe, keys: ['KeyL'], codes: ['Pad:lamp', 'Touch:lamp'], touch: Texts.lampe, pad: Texts.lbL1 },
    journal: { title: Texts.ouvrirLeCarnet, keys: ['Tab', 'KeyJ'], codes: ['Pad:journal'], touch: Texts.pauseJournal, pad: Texts.viewPaveTactile },
    pause: { title: Texts.pause, keys: ['Escape'], codes: ['Escape', 'Pad:pause', 'Touch:pause'], touch: 'Ⅱ', pad: Texts.menuOptions }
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
    const names = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: Texts.texte, Space: Texts.espace, Enter: Texts.entree, Escape: Texts.echap, Tab: 'Tab', ShiftLeft: Texts.majGauche, ShiftRight: Texts.majDroite, Backspace: Texts.retourArriere, Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=' };
    return names[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, Texts.pave);
  }
  function actionLabel(profile, device, action) {
    const definition = ACTIONS[action];
    if (device === 'touch' && definition.touch) return definition.touch;
    if (device === 'gamepad' && definition.pad) return definition.pad;
    const keys = actionKeys(profile, action).map(keyLabel).join(' / ');
    return device === 'mouse' && definition.mouse ? `${keys} / ${definition.mouse}` : keys;
  }
  function remapBinding(profile, action, code) {
    if (!Object.hasOwn(ACTIONS, action) || !validBinding(code, action)) return Texts.cetteToucheEstReserveeOu;
    const bindings = normalizeBindings(profile.options.bindings);
    const conflict = Object.entries(bindings).find(([other, keys]) => other !== action && keys.includes(code));
    if (conflict) return Texts.estDejaUtiliseePourChoisissez(keyLabel(code), ACTIONS[conflict[0]].title);
    profile.options.bindings = { ...bindings, [action]: [code] };
    return '';
  }
  function controlsSummary(profile, device) {
    const label = action => actionLabel(profile, device, action);
    const move = device === 'touch' ? Texts.joystickMarcherGlisserSurLa : device === 'gamepad' ? Texts.stickGaucheMarcherStickDroit :
      Texts.avancerReculerPasDeCote(label('forward'), label('backward'), label('strafeLeft'), label('strafeRight'), label('turnLeft'), label('turnRight'));
    return Texts.courirExaminerAppelerAzizSignal(move, label('run'), label('interact'), label('call'), label('signal'), label('flash'), label('lamp'), label('journal'), label('pause'));
  }
  function collectionEntries(profile, { category = 'archives', filter = 'all', chapter = 'all' } = {}) {
    let entries;
    if (category === 'achievements') entries = Data.ACHIEVEMENTS.map(item => {
      const found = profile.achievements.includes(item.id);
      const secret = item.id === 'aube' && !found;
      return { id: item.id, found, title: secret ? Texts.succesSecret : item.title,
        text: `${found ? Texts.obtenu : Texts.accomplir} · ${secret ? Texts.decouvrezUnDenouementRare : item.description}` };
    });
    else if (category === 'endings') entries = Object.entries(Data.ENDINGS).map(([id, ending]) => {
      const found = profile.endings.includes(id);
      return { id, found, title: found ? ending.title : Texts.finNonDecouverte, text: found ? ending.text : Texts.poursuivezVotreRelationAvecAziz };
    });
    else entries = Data.ARCHIVES.filter(item => chapter === 'all' || item.chapter === Number(chapter)).map(item => {
      const found = profile.archives.includes(item.id);
      return { id: item.id, found, title: item.title, text: found ? item.text : Texts.documentNonDecouvert };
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
            Texts.orientationConstatee(ORIENTATIONS[object.targetOrientation]) : Texts.mecanismeActionneAuCoursUne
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

  window.AZIZ_PROFILE = Object.freeze({ $, $$, clone, STORAGE_KEY, PROFILE_KEY, ORIENTATIONS, TOWARD, ACTIONS, DEFAULT_BINDINGS, validBinding, normalizeBindings, actionKeys, actionCodes, keyLabel, actionLabel, remapBinding, controlsSummary, collectionEntries, notebookEntries, DEFAULT_OPTIONS, DEFAULT_PROFILE, DEFAULT_STATS, DEFAULT_CHAPTER_STATS, finite, bounded, uniqueAllowed, DIFFICULTY_ORDER, knownDifficulty, emptyCampaignEvents, connectedGamepad });
})();
