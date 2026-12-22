// Sauvegardes : lecture, validation, compatibilité, import et export.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const Data = window.AZIZ_DATA;
  const Mechanics = window.AZIZ_MECHANICS;
  const { STORAGE_KEY, PROFILE_KEY, normalizeBindings, DEFAULT_OPTIONS, DEFAULT_PROFILE, DEFAULT_STATS, DEFAULT_CHAPTER_STATS, finite, bounded, uniqueAllowed, DIFFICULTY_ORDER, knownDifficulty } = window.AZIZ_PROFILE;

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
      if (!normalized) throw new Error(Texts.etatDeCampagneInvalide);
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
        throw new Error(Texts.sauvegardeAzizV120);
      }
      const profile = this.normalizeProfile(bundle.profile);
      const save = bundle.save === null ? null : this.normalizeSave(bundle.save);
      if (bundle.save !== null && !save) throw new Error(Texts.etatDeCampagneCorrompuOu);
      return { profile, save };
    }

    import(text) {
      const { profile, save } = this.prepareImport(text);
      this.write(PROFILE_KEY, JSON.stringify(profile));
      if (save) this.write(STORAGE_KEY, JSON.stringify(save));
      return { profile, save };
    }
  }

  window.AZIZ_STORAGE = Object.freeze({ Storage });
})();
