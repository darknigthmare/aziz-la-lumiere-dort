// Menus, options, journal, dialogues et démarrage.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const Data = window.AZIZ_DATA;
  const Mechanics = window.AZIZ_MECHANICS;
  const Visuals = window.AZIZ_VISUALS;
  const { clamp, projectorState, formatDuration } = Mechanics;
  const { $, $$, clone, ORIENTATIONS, ACTIONS, DEFAULT_BINDINGS, actionKeys, keyLabel, actionLabel, remapBinding, controlsSummary, collectionEntries, notebookEntries, finite, connectedGamepad } = window.AZIZ_PROFILE;
  const { Storage } = window.AZIZ_STORAGE;
  const { AudioEngine } = window.AZIZ_AUDIO;
  const { Input } = window.AZIZ_INPUT;
  const { Game, ui } = window.AZIZ_GAME;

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
    if (status) status.textContent = Texts.repliqueEcrite(text);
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
      game.say(Texts.stockagePersistantIndisponibleSauvegardeLimitee, 5, true);
    }
  };
  Object.assign(ui, { syncModalState, updateContinueButton, openPanel, closePanel });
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
    if (!save) return Texts.votreProchaineExpeditionCommenceDans;
    const chapter = Data.CHAPTERS[save.chapterIndex];
    const completed = chapter.objects.filter(object => object.type === chapter.kind &&
      (save.completedIds.includes(object.id) || save.objectStates[object.id]?.done)).length;
    const date = save.savedAt ? new Date(save.savedAt) : null;
    const time = date && Number.isFinite(date.getTime()) ? ` · ${new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date)}` : '';
    const difficulty = Object.hasOwn(Data.DIFFICULTIES, save.difficulty) ? save.difficulty : profile.difficulty;
    return Texts.objectifsDeCampagne(chapter.title, Data.DIFFICULTIES[difficulty].name, completed, chapter.target, formatDuration(finite(save.campaignElapsed, save.elapsed)), time);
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
    button.textContent = save ? Texts.continuerChapitre(save.chapterIndex + 1) : Texts.continuer;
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
    if (currentSave) $('#new-campaign-warning').textContent = Texts.expeditionEnCoursDescendreDans(formatSaveSummary(currentSave));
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
      description.textContent = Texts.degatsRecusConsommationDeLampe(difficulty.description, percent(difficulty.damage), percent(difficulty.battery), difficulty.hints ? Texts.directivesDeChapitreAffichees : Texts.aucuneDirectiveSeulsVosReleves);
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

  function cancelRemapping(message = Texts.modificationAnnulee) {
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
        button.textContent = Texts.appuyezSurUneTouche;
        $('#binding-status').textContent = Texts.appuyezSurUneToucheSimple(ACTIONS[remappingAction].title);
      };
    });
    $('#reset-bindings').onclick = () => {
      cancelRemapping();
      profile.options.bindings = clone(DEFAULT_BINDINGS);
      storage.saveProfile(profile);
      box.querySelectorAll('[data-remap]').forEach(button => { button.textContent = actionKeys(profile, button.dataset.remap).map(keyLabel).join(' / '); });
      $('#binding-status').textContent = Texts.commandesOrigineRetablies;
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
    const names = { archives: Texts.archives, achievements: Texts.succes2, endings: Texts.fins };
    box.innerHTML = `<nav class="options-tabs collection-tabs" role="tablist" aria-label="${Texts.categoriesDeLaCollection}">${Object.entries(names).map(([key, label]) => `<button type="button" role="tab" id="collection-tab-${key}" data-collection-tab="${key}" aria-controls="collection-results">${label} ${profile[key].length}/${totals[key]}</button>`).join('')}</nav>
      <div class="collection-filters"><label>${Texts.afficher}<select id="collection-filter"><option value="all">${Texts.tout}</option><option value="found">${Texts.decouvertsObtenus}</option><option value="missing">${Texts.decouvrirAccomplir}</option></select></label><label id="collection-chapter-label">${Texts.chapitre}<select id="collection-chapter"><option value="all">${Texts.tousLesChapitres}</option>${Data.CHAPTERS.map((chapter, index) => `<option value="${index}">${chapter.title}</option>`).join('')}</select></label></div>
      <p id="collection-progress" class="option-help"></p><p id="collection-count" role="status"></p>
      <section id="collection-results" role="tabpanel" tabindex="0"><div id="collection-grid" class="panel-grid"></div></section>
      <div class="collection-pager"><button id="collection-previous" type="button">${Texts.precedent}</button><span id="collection-page"></span><button id="collection-next" type="button">${Texts.suivant}</button></div>`;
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
      progress.textContent = Data.CHAPTERS.map((chapter, index) => Texts.chapitre3Archives(index + 1, Data.ARCHIVES.filter(item => item.chapter === index && profile.archives.includes(item.id)).length, profile.visited.includes(chapter.id) ? Texts.visite : Texts.nonVisite)).join(' | ');
      const entries = collectionEntries(profile, collectionView);
      const pages = Math.max(1, Math.ceil(entries.length / 6));
      collectionView.page = clamp(collectionView.page, 0, pages - 1);
      $('#collection-count').textContent = Texts.elementPourCesFiltres(names[collectionView.category], entries.length);
      const grid = $('#collection-grid');
      grid.replaceChildren();
      entries.slice(collectionView.page * 6, collectionView.page * 6 + 6).forEach(entry => appendCard(grid, entry.title, entry.text, !entry.found));
      if (!entries.length) appendCard(grid, Texts.aucunResultat, Texts.choisissezUnAutreFiltrePour);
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
    heading.textContent = Texts.carnetDesDecouvertes;
    box.append(heading);
    const chapters = notebookEntries(profile);
    if (!chapters.length) appendCard(box, Texts.aucunRelevePourLeMoment, Texts.examinezUneInscriptionRevelezUn);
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
        for (const object of known) appendCard(states, object.label, object.done ? Texts.etatActuelActive : Texts.etatActuelOrientationCibleRelevee(ORIENTATIONS[object.orientation], ORIENTATIONS[object.targetOrientation]));
        const title = document.createElement('h3');
        title.textContent = Texts.mecanismesConnusDansCeChapitre;
        box.append(title, states);
      }
    }
    if (profile.notebookRecent) {
      const chapter = Data.CHAPTERS.find(item => item.id === profile.notebookRecent.chapterId);
      appendCard(box, Texts.dernierMessage(chapter?.title || ''), profile.notebookRecent.text);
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
      title.textContent = Texts.campagne;
      const summary = document.createElement('p');
      summary.className = 'journal-lead';
      summary.textContent = formatSaveSummary(storage.getSave());
      const actions = document.createElement('div');
      actions.className = 'campaign-actions';
      actions.innerHTML = `<button data-campaign="new" class="primary">${Texts.nouvelleExpedition}</button><button data-campaign="chapters">${Texts.rejouerUnChapitre}</button>`;
      box.append(summary, actions);
      $('[data-campaign="new"]').onclick = () => showPrologue();
      $('[data-campaign="chapters"]').onclick = () => openPanel('chapters');
    } else if (kind === 'chapters') {
      title.textContent = Texts.chapitres;
      const grid = document.createElement('div');
      grid.className = 'panel-grid';
      Data.CHAPTERS.forEach((chapter, index) => {
        const button = document.createElement('button');
        button.className = 'panel-item chapter-card';
        button.disabled = index >= profile.unlocked;
        const heading = document.createElement('strong');
        const paragraph = document.createElement('span');
        heading.textContent = chapter.title;
        paragraph.textContent = button.disabled ? Texts.verrouille : chapter.intro;
        button.append(heading, paragraph);
        button.addEventListener('click', () => {
          const launch = () => { closePanel(false); begin(index); };
          if (storage.getSave()) requestConfirmation(Texts.rejouerCeChapitre,
            Texts.expeditionEnCoursRejouerRemplacera(formatSaveSummary(storage.getSave()), chapter.title),
            Texts.rejouerLeChapitre, launch);
          else launch();
        });
        grid.append(button);
      });
      box.append(grid);
    } else if (kind === 'archives') {
      title.textContent = Texts.collection;
      renderCollection(box);
    } else if (kind === 'options') {
      title.textContent = Texts.options;
      box.innerHTML = `
        <nav class="options-tabs" role="tablist" aria-label="${Texts.categoriesDesOptions}">${[['display', Texts.image], ['audio', Texts.son], ['access', Texts.accessibilite], ['controls', Texts.jeuEtCommandes]].map(([key, label]) => `<button type="button" id="tab-${key}" role="tab" data-options-tab="${key}" aria-controls="options-${key}">${label}</button>`).join('')}</nav>
        <section id="options-display" role="tabpanel" aria-labelledby="tab-display" data-options-section="display">
          <label class="option-row"><span>${Texts.luminosite}<output id="value-brightness" for="opt-brightness"></output></span><input id="opt-brightness" type="range" min=".7" max="1.6" step=".05" value="${profile.options.brightness}"></label>
          <div class="calibration-preview" role="img" aria-label="${Texts.mireDeLuminositeTroisSoleils}"><span>☼</span><span>☼</span><span>☼</span></div>
          <p class="option-help">${Texts.reglezVotreEcranEtLa}</p>
          <label class="option-row"><span>${Texts.champDeVision}<output id="value-fov" for="opt-fov"></output></span><input id="opt-fov" type="range" min="55" max="85" value="${profile.options.fov}"></label>
          <label class="option-row">${Texts.qualiteDuRendu}<select id="opt-quality"><option value="auto">${Texts.automatique}</option><option value="low">${Texts.economieRenduCanvas}</option><option value="high">${Texts.haute}</option><option value="ultra">${Texts.cinematique}</option></select></label>
          <p class="option-help">${Texts.automatiqueAdapteLaResolutionInterne}</p>
        </section>
        <section id="options-audio" role="tabpanel" aria-labelledby="tab-audio" data-options-section="audio">
          <label class="option-row"><span>${Texts.volume}<output id="value-volume" for="opt-volume"></output></span><input id="opt-volume" type="range" min="0" max="1" step=".05" value="${profile.options.volume}"></label>
          ${[['effectsVolume', Texts.effetsEtSignaux], ['ambienceVolume', Texts.ambiance], ['voiceVolume', Texts.voixAziz]].map(([key, label]) => `<label class="option-row"><span>${label}<output id="value-${key}" for="opt-${key}"></output></span><input id="opt-${key}" type="range" min="0" max="1" step=".05" value="${profile.options[key]}"></label>`).join('')}
          ${[['subtitles', Texts.sousTitresDesVoix], ['voices', Texts.voixFrancaisesLocales], ['reduceDynamicRange', Texts.reduireLaDynamiqueDesSons]].map(([key, label]) => `<label class="option-row">${label}<input id="opt-${key}" type="checkbox" ${profile.options[key] ? 'checked' : ''}></label>`).join('')}
          <p id="voice-availability" class="option-help"></p>
          <div class="save-actions"><button type="button" data-audio-preview="effects">${Texts.ecouterLesEffets}</button><button type="button" data-audio-preview="ambience">${Texts.ecouterAmbiance}</button><button type="button" data-audio-preview="voice">${Texts.ecouterAziz}</button></div>
          <p id="audio-preview-status" class="option-help" role="status"></p>
          <p class="option-help">${Texts.lesIndicesRestentLisiblesSans}</p>
        </section>
        <section id="options-access" role="tabpanel" aria-labelledby="tab-access" data-options-section="access">
          ${[['directionCues', Texts.reperesDirectionnelsTextuels], ['reduceMotion', Texts.reductionDesMouvements], ['reduceFlashes', Texts.reduireLesFlashsLumineux], ['largeText', Texts.texteAgrandi], ['highContrast', Texts.contrasteRenforce]].map(([key, label]) => `<label class="option-row">${label}<input id="opt-${key}" type="checkbox" ${profile.options[key] ? 'checked' : ''}></label>`).join('')}
        </section>
        <section id="options-controls" role="tabpanel" aria-labelledby="tab-controls" data-options-section="controls">
          <label class="option-row"><span>${Texts.difficulte}<small id="difficulty-description"></small></span><select id="opt-difficulty">${Object.entries(Data.DIFFICULTIES).map(([key, value]) => `<option value="${key}" ${profile.difficulty === key ? 'selected' : ''}>${value.name}</option>`).join('')}</select></label>
          <label class="option-row"><span>${Texts.sensibilite}<output id="value-sensitivity" for="opt-sensitivity"></output></span><input id="opt-sensitivity" type="range" min=".3" max="2" step=".1" value="${profile.options.sensitivity}"></label>
          <p class="option-help" data-controls-help></p>
          <p class="option-help">${Texts.manetteHautBasPourParcourir}</p>
          <h3>${Texts.commandesTactiles}</h3>
          <label class="option-row"><span>${Texts.tailleDesCommandes}<output id="value-touch-scale" for="opt-touch-scale"></output></span><input id="opt-touch-scale" type="range" min=".85" max="1.25" step=".05" value="${profile.options.touchScale}"></label>
          <label class="option-row">${Texts.coteDesActions}<select id="opt-touch-side"><option value="right">${Texts.droiteDeplacementGauche}</option><option value="left">${Texts.gaucheDeplacementDroite}</option></select></label>
          <label class="option-row">${Texts.courseTactile}<select id="opt-touch-sprint"><option value="toggle">${Texts.appuyerPourActiverArreter}</option><option value="hold">${Texts.maintenirPourCourir}</option></select></label>
          <p class="option-help">${Texts.enModeBasculeUnSecond}</p>
          <h3>${Texts.touchesDuClavier}</h3>
          <p class="option-help">${Texts.choisissezUneActionPuisUne}</p>
          <div class="binding-grid">${Object.entries(ACTIONS).map(([key, action]) => `<div class="binding-row"><span id="binding-label-${key}">${action.title}</span><button type="button" data-remap="${key}" aria-labelledby="binding-label-${key} binding-key-${key}" id="binding-key-${key}">${actionKeys(profile, key).map(keyLabel).join(' / ')}</button></div>`).join('')}</div>
          <p id="binding-status" class="option-help" role="status"></p><button type="button" id="reset-bindings">${Texts.retablirLesTouchesOrigine}</button>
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
        $('#voice-availability').textContent = localVoice ? Texts.voixLocale(localVoice.name) : Texts.voixFrancaiseLocaleIndisponibleLes;
        $('#value-fov').textContent = `${profile.options.fov}°`;
        $('#value-sensitivity').textContent = Texts.facteur(profile.options.sensitivity.toFixed(1));
        $('#value-touch-scale').textContent = `${Math.round(profile.options.touchScale * 100)} %`;
      };
      updateDescription();
      box.querySelectorAll('[data-audio-preview]').forEach(button => {
        button.onclick = () => {
          if (button.dataset.audioPreview === 'voice' && !profile.options.voices) {
            $('#audio-preview-status').textContent = Texts.activezLesVoixFrancaisesLocales;
            return;
          }
          $('#audio-preview-status').textContent = Texts.preecouteVotreProgressionResteEn;
          if (!audio.preview(button.dataset.audioPreview)) $('#audio-preview-status').textContent = Texts.audioIndisponibleSurCetAppareil;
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
      title.textContent = Texts.sauvegardes;
      if (game?.level && returnTo === 'pause') game.save(true);
      const explanation = document.createElement('p');
      explanation.textContent = Texts.leDossierJsonConserveCampagne;
      const area = document.createElement('textarea');
      area.id = 'save-json';
      area.setAttribute('aria-label', Texts.dossierDeSauvegardeJson);
      area.className = 'save-area';
      area.spellcheck = false;
      area.value = storage.export();
      const actions = document.createElement('div');
      actions.className = 'save-actions';
      actions.innerHTML = `<button id="copy-save">${Texts.copier}</button><button id="download-save">${Texts.telecharger}</button><label class="file-button">${Texts.choisirUnFichier}<input id="save-file" type="file" accept="application/json,.json"></label><button id="import-save" class="primary">${Texts.importerLeJson}</button>`;
      const status = document.createElement('p');
      status.id = 'save-status';
      status.setAttribute('role', 'status');
      box.append(explanation, area, actions, status);
      if (storage.degraded) status.textContent = Texts.stockagePersistantIndisponibleLesDonnees;
      $('#copy-save').onclick = async () => {
        try {
          await navigator.clipboard.writeText(area.value);
          status.textContent = Texts.exportCopie;
        } catch {
          area.select();
          status.textContent = Texts.texteSelectionneCopiezLeManuellement;
        }
      };
      $('#download-save').onclick = () => {
        const url = URL.createObjectURL(new Blob([area.value], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `aziz-v1.2.0-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        status.textContent = Texts.dossierDeSauvegardeTelecharge;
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
            $('#save-status').textContent = imported.save ? Texts.campagneImporteeLeBoutonContinuer :
              storage.getSave() ? Texts.collectionEtOptionsImporteesCampagne : Texts.collectionEtOptionsImportees;
          };
          if (preview.save && storage.getSave()) requestConfirmation(Texts.remplacerLaCampagne,
            Texts.expeditionLocaleLeDossierImporte(formatSaveSummary(storage.getSave()), Data.CHAPTERS[preview.save.chapterIndex].title),
            Texts.importerCeDossier, commitImport);
          else commitImport();
        } catch (error) {
          status.textContent = error.message;
        }
      };
    } else if (kind === 'journal') {
      title.textContent = Texts.journalDeExpedition;
      const chapter = game?.level;
      const projector = game ? projectorState(game.aziz) : null;
      const journalHint = Data.DIFFICULTIES[profile.difficulty].hints ? chapter?.hint : Texts.leTempleNeLivreAucune;
      box.innerHTML = `
        <div class="journal-lead"><p class="eyebrow">${Texts.plateauDeGizehNovembre1926}</p><h3>${chapter?.objective || Texts.campagne}</h3><p>${journalHint || Texts.retrouvezLesDixHuitReleves}</p></div>
        <div class="journal-stats"><span>${Texts.progression} <b>${game?.objectiveCount || 0}/${chapter?.target || 0}</b></span><span>${Texts.lien} <b>${Math.ceil(projector?.link || 0)}%</b></span><span>${Texts.confiance} <b>${Math.round(game?.aziz?.trust || 0)}</b></span><span>${Texts.corruption} <b>${Math.round(game?.aziz?.corruption || 0)}</b></span></div>
        <figure class="survey"><canvas id="survey" width="640" height="560" role="img"></canvas><figcaption id="survey-text"></figcaption></figure>
        <div id="notebook"></div>
        <h3>${Texts.doctrineDeLumiere}</h3><p><b data-action-hint="signal"></b> ${Texts.transmettreSoleilSilenceSoleilEt} <b>${Texts.focalise2}</b> ${Texts.chargeEtBrule} <b>${Texts.balayage2}</b> ${Texts.revele} <b>${Texts.rempart}</b> ${Texts.protegeCourtePortee} <b data-action-hint="call"></b> ${Texts.reveilleAzizMaisProduitUn}</p>
        <h3>${Texts.menacesRelevees}</h3><div id="threat-notes" class="panel-grid"></div>
        <h3>${Texts.commandes}</h3><p data-controls-help></p>`;
      if (chapter) {
        const seen = game.explored, target = chapter.objects.find(object => object.id === game.beam?.target);
        const objects = chapter.objects.filter(object => object.type === chapter.kind && seen.has(Math.floor(object.y) * chapter.w + Math.floor(object.x)));
        const text = Texts.releveCeQueVousAvez(target ? Texts.leRayonEclaire(target.label) : game.beam?.target === 'exit' ? Texts.leRayonAtteintLaSortie : Texts.leRayonAttendLeProchain, chapter.objects.filter(object => object.type === chapter.kind).map(object => `${object.label} ${object.done ? Texts.relie : Texts.ouvert}`).join(', '));
        $('#survey-text').textContent = Texts.traitDoreRayonVioletHerse(text);
        $('#survey').setAttribute('aria-label', text);
        const brush = $('#survey').getContext('2d');
        if (brush) Visuals.drawSurvey(brush, 640, 560, { level: chapter, seen, segments: game.beam?.segments || [], player: game.player, objects, target: game.beam?.target, conduits: chapter.conduits });
      } else $('.survey').hidden = true;
      renderNotebook($('#notebook'));
      const notes = $('#threat-notes');
      for (const [type, threat] of Object.entries(Data.THREATS)) {
        const known = profile.notebook.includes(`threat:${type}`);
        appendCard(notes, known ? threat.name : Texts.presenceInconnue, known ? threat.lesson : Texts.pasEncoreObservee, !known);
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
      requestConfirmation(Texts.revenirAuPointDeControle,
        Texts.laProgressionDepuisCePoint,
        Texts.revenirAuPointDeControle2, () => {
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
      const error = event.ctrlKey || event.metaKey || event.altKey ? Texts.utilisezUneToucheSimpleSans : remapBinding(profile, remappingAction, event.code);
      if (error) { $('#binding-status').textContent = error; return; }
      const title = ACTIONS[remappingAction].title;
      storage.saveProfile(profile);
      cancelRemapping(Texts.enregistre(title, keyLabel(event.code)));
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
      tagline.textContent = Texts.azizAzizLaLumiere;
    }
  }, 1000);
  for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, () => {
    titleIdle = 0;
    if (!$('#title-screen').classList.contains('aziz-asleep')) return;
    $('#title-screen').classList.remove('aziz-asleep');
    tagline.textContent = taglineText;
  }, { capture: true, passive: true });

  applyOptions();
  $$('[data-build-revision]').forEach(node => { node.textContent = window.AZIZ_RELEASE?.revision || Texts.revisionLocale; });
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
