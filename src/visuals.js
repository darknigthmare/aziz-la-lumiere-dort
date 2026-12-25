/* Géométrie et accessoires Canvas natifs. Les dimensions sont en cases du monde.
 * Le rendu ne modifie jamais la simulation ni les données de sauvegarde. */
(function (root, factory) {
  const visuals = factory();
  if (typeof module === 'object' && module.exports) module.exports = visuals;
  root.AZIZ_VISUALS = visuals;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const WORLD = Object.freeze({ wallHeight: 1.2, eyeHeight: .65, nearPlane: .06, viewDistance: 17 });
  const metric = (width, height, extra = {}) => Object.freeze({ width, height, pivot: 'bottom', zOffset: 0, support: 'ground', ...extra });
  const PROPS = Object.freeze({
    archive: metric(.28, .28), oil: metric(.20, .29), flash: metric(.28, .11),
    seal: metric(.42, .64), mirror: metric(.48, .84), echo: metric(.58, .58),
    memory: metric(.46, .94), pylon: metric(.42, 1.02), finalMirror: metric(.70, 1.04),
    bell: metric(.38, .48), door: metric(.76, 1.10), inscription: metric(.60, .50),
    exit: metric(.88, 1.16),
    // Décors pleins du rendu WebGL2 ; le repli Canvas les dessine comme des blocs de mur.
    guardian: metric(.96, 1.12), sarcophagus: metric(.72, 1.14), jars: metric(.84, .66), relay: metric(.34, 1.2), well: metric(.96, 1.14), emblem: metric(.36, 1.2), eye: metric(.36, .92), conduit: metric(1, .10), shroud: metric(1, 1.2), papyrus: metric(.66, 1.02), lotus: metric(.62, .20), fallback: metric(.40, .48)
  });
  // Les anciennes silhouettes des menaces sont conservées avec un pivot au sol.
  const ENEMIES = Object.freeze({
    scarabs: metric(.32, .25, { unitScale: .5, bottom: .24 }),
    jackal: metric(.42, .48, { unitScale: .65, bottom: .42 }),
    scribe: metric(.40, .82, { unitScale: .9, bottom: .42 }),
    veiled: metric(.54, .81, { unitScale: .9, bottom: .43 }),
    pharaoh: metric(.60, 1.03, { unitScale: .95, bottom: .48 }),
    fallback: metric(.44, .84, { unitScale: .9, bottom: .48 })
  });
  const propMetrics = type => Object.hasOwn(PROPS, type) ? PROPS[type] : PROPS.fallback;
  // Posture d'une menace : élan, frappe, affaissement. Tirée des minuteries du jeu, donc figée en pause.
  const STRETCH = Object.freeze({ ushabti: .12, scarabs: .9, jackal: -.28, scribe: .16, veiled: .22, pharaoh: .10 });
  const enemyPose = (enemy, strike) => {
    const wind = enemy.wind > 0 ? 1 - enemy.wind / strike.wind : enemy.cast > 0 ? Math.min(1, (2.4 - enemy.cast) * 2) : 0;
    const since = enemy.rest > 0 ? strike.rest - enemy.rest : 9;
    return { stretch: STRETCH[enemy.type] || 0, raise: wind * (2 - wind), lunge: Math.max(0, 1 - since / .35),
      slump: Math.max(Math.min(1, Math.max(0, enemy.stun || 0) * 4), enemy.rest > 0 ? .7 * Math.min(1, since * 2, enemy.rest * 4) : 0) };
  };
  const enemyMetrics = type => Object.hasOwn(ENEMIES, type) ? ENEMIES[type] : ENEMIES.fallback;

  function createCamera(width, height, fov, pitch = 0) {
    // Le regard vertical décale l'horizon : murs et objets restent verticaux.
    const focal = width / (2 * Math.tan(fov / 2));
    return { width, height, horizon: height / 2 + Math.tan(pitch) * focal, focal, ...WORLD };
  }

  function projectSprite(camera, player, sprite, dimensions) {
    const dx = sprite.x - player.x, dy = sprite.y - player.y;
    const cosine = Math.cos(player.a), sine = Math.sin(player.a);
    const cameraDepth = dx * cosine + dy * sine;
    const distance = Math.hypot(dx, dy);
    if (cameraDepth <= camera.nearPlane || distance >= camera.viewDistance) return null;
    const scale = camera.focal / cameraDepth;
    const screenX = camera.width / 2 + (dy * cosine - dx * sine) * scale;
    const floorY = camera.horizon + camera.eyeHeight * scale;
    const baseY = floorY - dimensions.zOffset * scale;
    const halfWidth = dimensions.width * scale / 2;
    const left = screenX - halfWidth, right = screenX + halfWidth;
    const top = baseY - dimensions.height * scale;
    if (right < 0 || left > camera.width || top > camera.height || baseY < 0) return null;
    return { cameraDepth, distance, scale, screenX, floorY, baseY, top, left, right };
  }

  function sceneFilter(options = {}) {
    const value = Number.isFinite(options.brightness) ? options.brightness : 1;
    const brightness = clamp(value, .7, 1.6);
    return options.highContrast ? `contrast(1.28) brightness(${Number((brightness * 1.12).toFixed(4))})`
      : brightness === 1 ? 'none' : `brightness(${brightness})`;
  }

  function path(context, points, fill, stroke) {
    context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath();
    if (fill) { context.fillStyle = fill; context.fill(); }
    if (stroke) { context.strokeStyle = stroke; context.stroke(); }
  }
  function ellipse(context, x, y, rx, ry, fill, stroke) {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) { context.fillStyle = fill; context.fill(); }
    if (stroke) { context.strokeStyle = stroke; context.stroke(); }
  }
  function line(context, points, color) {
    context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.strokeStyle = color;
    context.stroke();
  }
  function pedestal(context, width, height = .08) {
    context.fillStyle = '#554532';
    context.fillRect(-width / 2, -height, width, height);
    context.fillStyle = '#9f865b';
    context.fillRect(-width / 2, -height, width, .018);
  }

  // Les trois signes du Puits : plume du souffle, lèvres closes du silence, disque du soleil.
  // Une couleur par pylône du Palais, de I à V.
  const PYLON_COLORS = Object.freeze(['#ffb050', '#6f9ff0', '#fff2b0', '#c48cf0', '#f0683c']);

  // Enseignes : plume, lèvres closes, soleil ; au-delà, un disque et autant de traits que le rang du pylône.
  function emblem(context, x, y, size, slot, color) {
    if (slot > 2) {
      ellipse(context, x, y - size * .45, size * .3, size * .3, color);
      for (let bar = 0; bar < slot - 2; bar++) line(context, [[x + (bar - (slot - 3) / 2) * size * .32, y], [x + (bar - (slot - 3) / 2) * size * .32, y + size * .8]], color);
    }
    else if (slot === 0) { ellipse(context, x, y - size * .1, size * .32, size * .9, color); line(context, [[x, y - size * .7], [x, y + size]], '#1b1712'); }
    else if (slot === 1) { line(context, [[x - size * .8, y], [x - size * .3, y + size * .14], [x + size * .3, y + size * .14], [x + size * .8, y]], color); line(context, [[x, y - size * .8], [x, y + size]], color); }
    else {
      ellipse(context, x, y, size * .5, size * .5, color);
      for (let ray = 0; ray < 8; ray++) { const a = ray * Math.PI / 4; line(context, [[x + Math.cos(a) * size * .65, y + Math.sin(a) * size * .65], [x + Math.cos(a) * size, y + Math.sin(a) * size]], color); }
    }
  }

  function drawProp(context, sprite, pixelsPerUnit) {
    const kind = sprite.type, dimensions = propMetrics(kind);
    const accent = sprite.color || '#c7a264';
    const brass = '#a27e42', stone = '#68543d', dark = '#1b1712', ivory = '#e2cf9f';
    context.save();
    context.scale(pixelsPerUnit, pixelsPerUnit);
    context.lineWidth = .012;
    context.lineJoin = 'round';
    // Contact au sol : une ombre courte, indépendante du halo de l'objet.
    ellipse(context, 0, -.009, dimensions.width * .48, .013, 'rgba(0,0,0,.65)');

    if (kind === 'oil') {
      // Bidon d'huile ambrée, bouchon et anse latérale.
      path(context, [[-.075, -.015], [-.08, -.20], [-.05, -.235], [.045, -.235], [.075, -.20], [.075, -.015]], '#8e5828', brass);
      context.fillStyle = '#d2a15b';
      context.fillRect(-.03, -.29, .06, .055);
      line(context, [[.05, -.22], [.095, -.22], [.095, -.12], [.073, -.12]], brass);
      context.fillStyle = '#392b1d';
      context.fillRect(-.056, -.15, .112, .06);
      path(context, [[0, -.144], [.017, -.113], [0, -.098], [-.017, -.113]], '#e4b360');
    } else if (kind === 'flash') {
      // Plaque de magnésium plate : métal froid, angles coupés, trois nervures.
      path(context, [[-.14, -.025], [-.11, -.10], [.11, -.11], [.14, -.035], [.11, -.009], [-.11, -.009]], '#aebdc3', '#e9f0e6');
      for (let x = -.07; x <= .071; x += .07) line(context, [[x - .015, -.078], [x + .01, -.033]], '#50636b');
      path(context, [[.09, -.10], [.12, -.10], [.13, -.065], [.10, -.06]], '#e7e0c3');
    } else if (kind === 'archive') {
      path(context, [[-.14, -.015], [-.12, -.26], [0, -.28], [.12, -.26], [.14, -.015], [0, -.04]], '#cbbf94', '#88aeb7');
      line(context, [[0, -.04], [0, -.26]], '#786848');
      for (let row = 0; row < 4; row++) {
        const y = -.20 + row * .038;
        line(context, [[-.10, y], [-.025, y - .012]], '#675a45');
        line(context, [[.025, y - .012], [.10, y]], '#675a45');
      }
    } else if (kind === 'exit' || kind === 'door') {
      const w = dimensions.width, h = dimensions.height;
      const open = kind === 'exit' ? sprite.open : (sprite.done || sprite.used);
      context.fillStyle = stone;
      context.fillRect(-w / 2, -h, w, h);
      context.fillStyle = dark;
      context.fillRect(-w * .34, -h * .86, w * .68, h * .80);
      if (open) {
        context.fillStyle = '#090b0a';
        context.fillRect(-w * .30, -h * .82, w * .60, h * .76);
        context.fillStyle = '#b9a476';
        context.fillRect(w * .29, -h * .81, w * .025, h * .74);
        path(context, [[-.12, -.12], [0, -.21], [.12, -.12], [.05, -.12], [.05, -.065], [-.05, -.065], [-.05, -.12]], accent);
      } else {
        context.fillStyle = '#40372b';
        context.fillRect(-w * .30, -h * .82, w * .60, h * .76);
        for (let bar = 1; bar < 4; bar++) {
          context.fillStyle = '#7b6845';
          context.fillRect(-w * .32, -h * (.19 + bar * .17), w * .64, .035);
        }
        path(context, [[0, -h * .58], [.075, -h * .49], [0, -h * .40], [-.075, -h * .49]], accent, brass);
      }
      for (let row = 1; row < 6; row++) {
        const y = -h * row / 6;
        line(context, [[-w / 2, y], [-w * .35, y]], '#b29463');
        line(context, [[w * .35, y], [w / 2, y]], '#b29463');
      }
      context.fillStyle = '#b29463';
      context.fillRect(-w / 2, -h, w, .055);
      pedestal(context, w, .055);
    } else if (kind === 'seal') {
      pedestal(context, .42);
      path(context, [[-.14, -.08], [-.12, -.43], [.12, -.43], [.14, -.08]], stone, brass);
      path(context, [[-.16, -.54], [-.07, -.64], [.07, -.64], [.16, -.54], [.16, -.39], [.07, -.31], [-.07, -.31], [-.16, -.39]], '#3e3426', accent);
      ellipse(context, 0, -.475, .09, .10, null, accent);
      line(context, [[0, -.55], [0, -.40]], accent);
    } else if (kind === 'mirror' || kind === 'finalMirror') {
      const final = kind === 'finalMirror';
      const cy = final ? -.66 : -.55, rx = final ? .26 : .19, ry = final ? .30 : .25;
      pedestal(context, final ? .70 : .48);
      context.fillStyle = brass;
      context.fillRect(-.035, -.40, .07, .32);
      if (final) {
        path(context, [[-.32, -.08], [-.32, -.89], [-.23, -.99], [-.21, -.89], [-.24, -.08]], stone, brass);
        path(context, [[.32, -.08], [.32, -.89], [.23, -.99], [.21, -.89], [.24, -.08]], stone, brass);
        path(context, [[-.09, -.96], [0, -1.04], [.09, -.96]], accent);
      }
      ellipse(context, 0, cy, rx + .025, ry + .025, brass);
      ellipse(context, 0, cy, rx, ry, '#456069', accent);
      line(context, [[-rx * .6, cy + ry * .45], [rx * .5, cy - ry * .56]], '#9ebfc2');
      // Repère fixe en haut, aiguille seule orientée (le support reste vertical).
      for (let index = 0; index < 4; index++) {
        const a = index * Math.PI / 2;
        line(context, [[Math.sin(a) * rx * .76, cy - Math.cos(a) * ry * .76], [Math.sin(a) * rx * .94, cy - Math.cos(a) * ry * .94]], ivory);
      }
      if (sprite.revealed) {
        const target = (sprite.targetOrientation || 0) * Math.PI / 2;
        const x = Math.sin(target) * rx * .87, y = cy - Math.cos(target) * ry * .87;
        ellipse(context, x, y, .025, .025, '#ecdfb1', dark);
      }
      context.save();
      context.translate(0, cy);
      context.rotate((sprite.orientation || 0) * Math.PI / 2);
      path(context, [[0, -ry * .70], [.038, .035], [0, .012], [-.038, .035]], accent, dark);
      context.restore();
    } else if (kind === 'eye') {
      // Œil gravé : la pupille regarde la bonne direction, l'or ne s'allume que sous le rayon.
      const lit = sprite.active ? '#fff0b0' : stone, [gx, gy] = [[0, 0], [-.07, 0], [0, -.035], [.07, 0]][sprite.orientation || 0];
      path(context, [[-.15, -.80], [0, -.87], [.15, -.80], [0, -.74]], dark, lit);
      ellipse(context, gx, -.80 + gy, .03, .03, lit);
      line(context, [[-.15, -.89], [0, -.92], [.15, -.89]], lit);
    } else if (kind === 'conduit') {
      const wide = .5 * Math.abs(Math.sin((sprite.facing || 0) - (sprite.bearing || 0))) + .04;
      path(context, [[-wide, -.01], [-wide, -.07], [wide, -.07], [wide, -.01]], brass, sprite.done ? '#91b9a1' : accent);
    } else if (kind === 'emblem') {
      line(context, [[0, -1.2], [0, -1.08]], brass);
      emblem(context, 0, -.95, .13, sprite.orientation, sprite.done ? '#91b9a1' : accent);
    } else if (kind === 'echo') {
      pedestal(context, .58);
      for (let pipe = -1; pipe <= 1; pipe++) {
        const x = pipe * .18, h = pipe === 0 ? .58 : .43;
        context.fillStyle = '#8f7044';
        context.fillRect(x - .055, -h + .05, .11, h - .13);
        ellipse(context, x, -h + .055, .07, .055, dark, brass);
        line(context, [[x - .045, -.18], [x + .045, -.18]], accent);
      }
    } else if (kind === 'memory') {
      // Une silhouette par souvenir : jasmin, cerf-volant, mère penchée, lampe.
      pedestal(context, .46);
      path(context, [[-.15, -.08], [-.13, -.28], [.13, -.28], [.15, -.08]], '#4b514b', brass);
      const lit = sprite.active || sprite.done;
      if (sprite.sequenceSlot === 1) {
        path(context, [[0, -.92], [.17, -.70], [0, -.46], [-.17, -.70]], lit ? '#c8412d' : '#6d2f27', accent);
        line(context, [[0, -.92], [0, -.46]], dark);
        line(context, [[-.17, -.70], [.17, -.70]], dark);
        line(context, [[0, -.46], [.08, -.40], [-.03, -.34], [.04, -.28]], accent);
      } else if (sprite.sequenceSlot === 2) {
        path(context, [[-.17, -.28], [-.13, -.62], [-.03, -.86], [.09, -.82], [.12, -.62], [.17, -.28]], '#3d5377', accent);
        ellipse(context, .03, -.70, .055, .07, lit ? '#d8b690' : '#7b6853', accent);
        ellipse(context, .07, -.47, .05, .06, lit ? '#d8b690' : '#7b6853', accent);
      } else if (sprite.sequenceSlot === 3) {
        path(context, [[-.17, -.40], [.10, -.42], [.19, -.47], [.12, -.30], [-.10, -.30]], '#8a5a2c', brass);
        path(context, [[.15, -.47], [.10, -.60], [.17, -.84], [.21, -.60]], lit ? '#ffd27a' : '#a8642c', accent);
      } else {
        path(context, [[-.07, -.28], [-.09, -.40], [.09, -.40], [.07, -.28]], '#7a4a2c', brass);
        line(context, [[0, -.40], [.02, -.58]], '#6b5a3c');
        for (const [x, y, r] of [[-.09, -.62, .10], [.10, -.64, .10], [.01, -.77, .12]]) ellipse(context, x, y, r, r * .9, '#33502f', accent);
        for (const [x, y] of [[-.12, -.66], [-.04, -.60], [.12, -.60], [.05, -.76], [-.03, -.84], [.08, -.70]]) ellipse(context, x, y, .018, .018, lit ? '#fff6da' : '#b9b399', dark);
      }
    } else if (kind === 'pylon') {
      pedestal(context, .42);
      path(context, [[-.14, -.08], [-.09, -.88], [0, -1.02], [.09, -.88], [.14, -.08]], stone, brass);
      path(context, [[0, -.98], [.09, -.87], [.135, -.08], [0, -.08]], '#40372b');
      for (let tier = 0; tier <= (sprite.sequenceSlot ?? 2); tier++) {
        const y = -.26 - tier * .13;
        line(context, [[-.065, y], [0, y - .035], [.065, y]], accent);
      }
    } else if (kind === 'bell') {
      ellipse(context, 0, -.44, .035, .034, null, brass);
      context.beginPath();
      context.moveTo(-.17, -.07);
      context.quadraticCurveTo(-.10, -.15, -.105, -.29);
      context.quadraticCurveTo(-.085, -.405, 0, -.41);
      context.quadraticCurveTo(.085, -.405, .105, -.29);
      context.quadraticCurveTo(.10, -.15, .17, -.07);
      context.closePath();
      context.fillStyle = '#9b7640';
      context.fill();
      context.strokeStyle = accent;
      context.stroke();
      ellipse(context, 0, -.07, .18, .035, dark, brass);
      ellipse(context, 0, -.045, .027, .035, brass);
    } else {
      // Stèle à inscriptions ; repli explicite pour les futurs objets de données.
      const w = dimensions.width, h = dimensions.height;
      pedestal(context, w);
      path(context, [[-w * .44, -.08], [-w * .42, -h * .90], [-w * .31, -h], [w * .37, -h], [w * .44, -.08]], stone, brass);
      for (let row = 0; row < 3; row++) {
        const y = -h * .73 + row * .085;
        line(context, [[-w * .26, y], [w * .23, y]], accent);
        line(context, [[-w * .10, y - .025], [-w * .10, y + .022]], accent);
      }
    }
    if (sprite.active && !sprite.done) {
      const half = dimensions.width * .45;
      line(context, [[-half, -.12], [-half, -.04], [-half + .04, -.04]], '#ecdfb1');
      line(context, [[half, -.12], [half, -.04], [half - .04, -.04]], '#ecdfb1');
      if (kind === 'seal') {
        context.fillStyle = '#e6d390';
        context.fillRect(-.15, -.065, .30 * clamp(sprite.progress || 0, 0, 1), .024);
      }
    }
    if (['mirror', 'finalMirror'].includes(kind) && !sprite.done && sprite.attempts > 0 && sprite.orientation !== sprite.targetOrientation) {
      line(context, [[-.032, -.073], [.032, -.018]], '#c3966c');
      line(context, [[.032, -.073], [-.032, -.018]], '#c3966c');
    }
    // État validé aussi exprimé par une coche, sans dépendre de la couleur.
    if (sprite.done && !['archive', 'oil', 'flash'].includes(kind)) {
      context.lineWidth = .019;
      line(context, [[-.052, -.052], [-.013, -.022], [.057, -.075]], '#bde4ca');
    }
    context.restore();
  }

  function viewmodelLayout(width, height) {
    return { x: width * .72, y: height * .975, scale: Math.min(width * .28, height * .33) };
  }

  function drawViewmodel(context, width, height, state) {
    const layout = viewmodelLayout(width, height);
    const lit = state.lampOn && state.battery > 0;
    const status = state.projector;
    const signal = state.signalActive ? '#f0d498' : status.online ? '#95b9b4' : '#5e5545';
    context.save();
    context.translate(layout.x, layout.y);
    context.scale(layout.scale, layout.scale);
    context.lineWidth = .018;
    context.lineJoin = 'round';
    // Manche et main tiennent la lampe ; aucune oscillation liée au monde.
    path(context, [[.12, .08], [-.04, -.28], [.10, -.47], [.28, -.41], [.49, .08]], '#514532', '#847253');
    path(context, [[-.05, -.31], [-.10, -.49], [.02, -.62], [.19, -.55], [.20, -.31]], '#9d7851', '#c29c69');
    path(context, [[-.045, -.40], [-.12, -.74], [.03, -.92], [.25, -.83], [.22, -.46]], '#514631', '#ae9158');
    for (let band = 0; band < 3; band++) line(context, [[-.03 + band * .015, -.48 - band * .08], [.19 + band * .005, -.52 - band * .08]], '#211e18');
    ellipse(context, .06, -.83, .185, .13, '#ae9158', '#d1b475');
    ellipse(context, .06, -.83, .145, .095, lit ? '#e8cf8c' : '#3b4546', lit ? '#fff0bc' : '#758182');
    line(context, [[-.045, -.83], [.15, -.83]], lit ? '#fff1c4' : '#586463');
    // Boîtier de signal fixé au poignet : cadran du mode et lien permanent.
    path(context, [[-.35, -.23], [-.40, -.53], [-.15, -.59], [-.095, -.28]], '#242c2b', '#8b7954');
    ellipse(context, -.255, -.43, .077, .071, '#141b1c', '#a6a084');
    const modeAngle = status.id === 'focus' ? 0 : status.id === 'shelter' ? Math.PI / 3 : -Math.PI / 3;
    line(context, [[-.255, -.43], [-.255 + Math.sin(modeAngle) * .055, -.43 - Math.cos(modeAngle) * .055]], signal);
    context.fillStyle = status.link < 24 ? '#b7814c' : signal;
    context.fillRect(-.32, -.32, .12, .026);
    if (state.reduceFlashes) {
      // Témoins locaux fixes : aucune alternance, aucun voile lumineux plein écran.
      if (state.magnesium) path(context, [[-.38, -.535], [-.30, -.55], [-.29, -.515], [-.37, -.50]], '#d9e0d8');
      if (state.veil) {
        line(context, [[-.20, -.55], [-.16, -.50], [-.12, -.55]], '#c9c1ac');
        line(context, [[-.20, -.52], [-.16, -.47], [-.12, -.52]], '#c9c1ac');
      }
    }
    context.restore();
  }

  // Les quatre fins réutilisent la même scène, avec un autre ciel et une autre lumière.
  const ENDING_SCENES = Object.freeze({
    true_dawn: { time: 1, nod: 0, beam: 0, child: 0, sky: ['#2b3a5c', '#e08a4e', '#ffd894'], sun: true, companion: true, backlit: '#ffd9a0' },
    guardian: { time: 1, nod: .12, beam: 0, child: 0, sky: ['#0a1020', '#2b2438', '#7a4a34'], buried: true, backlit: '#e0a060' },
    false_light: { time: 1, nod: 0, beam: 1.6, child: .45, sky: ['#b9a67c', '#e9d6a6', '#fff4d2'], startled: true, stars: false, backlit: '#fffbe8' },
    eternal_sleep: { time: 1, nod: 1, beam: 0, child: 1, sky: ['#000000', '#0b0a12', '#2c1012'], backlit: '#6a2a2a' }
  });

  // Aziz à la surface : torse de profil, manivelle, projecteur. nod 0 veille → 1 dort.
  function drawAziz(context, width, height, { time = 0, nod = 0, beam = 0, child = 0, tint = '#ffe0a0', sky = ['#04060d', '#0b0e18', '#3a2114'], sun = false, backlit = false, stars = !sun, companion = false, buried = false, startled = false }) {
    const awake = 1 - nod;
    context.save();
    context.scale(height, height);
    context.lineWidth = .012;
    // En contre-jour, les personnages deviennent des silhouettes cernées par la lumière.
    const tone = color => backlit ? '#0b0807' : color, w = width / height, fill = (points, color) => path(context, points, color);
    const air = context.createLinearGradient(0, 0, 0, .8);
    sky.forEach((color, index) => air.addColorStop(index / 2, color));
    context.fillStyle = air;
    context.fillRect(0, 0, w, 1);
    if (sun) {
      const halo = context.createRadialGradient(1.28, .62, .02, 1.28, .62, .6);
      halo.addColorStop(0, '#fff6d6'); halo.addColorStop(.16, '#ffe2a0'); halo.addColorStop(1, 'rgba(255,190,110,0)');
      context.fillStyle = halo; context.fillRect(0, 0, w, 1);
    }
    if (stars) for (let star = 0; star < 26; star++) {
      context.fillStyle = `rgba(230,225,205,${.2 + star % 5 * .12})`;
      context.fillRect(star * .7548777 % 1 * w, star * .5698403 % 1 * .5, .006, .006);
    }
    fill([[.02, .74], [.24, .48], [.46, .74]], '#0d0a0b'); fill([[1.02, .74], [1.20, .56], [1.38, .74]], '#120d0c');
    fill([[0, .73], [.5, .71], [1.1, .74], [w, .71], [w, 1], [0, 1]], '#17100b');
    if (buried) {
      const glow = context.createLinearGradient(0, .95, 0, .1);
      glow.addColorStop(0, 'rgba(255,214,140,.9)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
      fill([[1.30, .95], [1.40, .95], [1.56, .02], [1.14, .02]], glow);
    }
    // Faisceau vers la fosse.
    if (beam > .02) {
      const ray = context.createLinearGradient(1.28, 0, w, 0), alpha = clamp(beam, 0, 1);
      ray.addColorStop(0, tint); ray.addColorStop(1, 'rgba(255,220,150,0)');
      context.globalAlpha = .25 + alpha * .7;
      fill([[1.27, .50], [1.27, .60], [w, .60 + .34], [w, .52]], ray);
      context.globalAlpha = 1;
    }
    // L'enfant de la lentille n'apparaît qu'avec la corruption, derrière l'épaule.
    if (child > 0) {
      context.globalAlpha = child * .85;
      ellipse(context, .20, .52, .062, .072, '#d9d2c4'); fill([[.12, 1], [.14, .62], [.20, .58], [.26, .62], [.29, 1]], '#b9b1a4');
      ellipse(context, .222, .515, .010, .014, '#050404'); ellipse(context, .180, .515, .009, .013, '#050404');
      context.globalAlpha = 1;
    }
    if (backlit) { context.shadowColor = backlit; context.shadowBlur = height * .022; }
    if (companion) {
      ellipse(context, .24, .42, .068, .080, tone('#6d4b36')); fill([[.13, .37], [.35, .37], [.31, .33], [.29, .28], [.20, .28], [.17, .33]], tone('#8d7450'));
      fill([[.08, 1], [.12, .58], [.21, .50], [.31, .55], [.38, 1]], tone('#4b3d2c'));
    }
    // Projecteur, socle et roue.
    fill([[1.00, 1], [1.02, .66], [1.26, .66], [1.28, 1]], tone('#2b1c10')); fill([[1.02, .66], [1.26, .66], [1.26, .69], [1.02, .69]], tone('#5a3d20'));
    path(context, [[.98, .47], [1.25, .45], [1.25, .65], [.98, .63]], tone('#5e4526'), tone('#a37c43'));
    line(context, [[1.05, .465], [1.05, .635]], tone('#a37c43')); line(context, [[1.17, .455], [1.17, .645]], tone('#a37c43'));
    ellipse(context, 1.255, .55, .028, .10, beam > .02 ? '#fff3cf' : tone('#2a2622'), tone('#b98f50'));
    const turn = nod > .95 ? .6 : time * (1.2 + awake * 3.6), hub = [.93, .60];
    context.lineWidth = .014;
    ellipse(context, hub[0], hub[1], .092, .092, 'rgba(0,0,0,0)', tone('#8c6a3a'));
    for (let spoke = 0; spoke < 3; spoke++) { const a = turn + spoke * Math.PI / 3; line(context, [[hub[0] - Math.cos(a) * .09, hub[1] - Math.sin(a) * .09], [hub[0] + Math.cos(a) * .09, hub[1] + Math.sin(a) * .09]], tone('#8c6a3a')); }
    // Corps : il s'affaisse, la main glisse de la roue.
    const slump = nod * .07, lit = tone(beam > .02 ? '#7a5b38' : '#3f2f20');
    const hand = nod > .95 ? [.80, .93] : [hub[0] + Math.cos(turn) * .075, hub[1] + Math.sin(turn) * .075];
    fill([[.34, 1], [.38, .68 + slump], [.50, .57 + slump], [.66, .58 + slump], [.74, .70 + slump], [.76, 1]], tone('#38291b'));
    fill([[.66, .58 + slump], [.74, .70 + slump], [.76, 1], [.70, 1], [.67, .72 + slump]], lit);
    context.lineCap = 'round'; context.lineWidth = .074;
    const elbow = [.74, .84 + slump * .5];
    line(context, [[.62, .66 + slump], elbow], tone('#4a3724')); line(context, [elbow, hand], tone('#4a3724'));
    ellipse(context, hand[0], hand[1], .032, .030, tone('#9a6b48'));
    // Tête : pivot à la nuque.
    context.translate(.57, .56 + slump);
    context.rotate(nod * .85 + (nod > .3 && nod < .95 ? Math.sin(time * 5) * .06 : 0));
    fill([[-.05, .05], [-.045, -.06], [.045, -.06], [.06, .05]], tone('#7d5539'));
    path(context, [[-.085, -.10], [-.06, -.25], [.07, -.26], [.095, -.18], [.125, -.13], [.098, -.115], [.092, -.06], [.05, -.03], [-.04, -.05]], tone('#9a6b48'));
    fill([[.055, -.085], [.112, -.098], [.095, -.075], [.06, -.066]], tone('#1d130d')); // moustache
    path(context, [[-.115, -.17], [-.12, -.27], [-.05, -.345], [.05, -.34], [.105, -.27], [.10, -.215], [-.02, -.20], [-.10, -.13]], tone('#cfc0a0'), tone('#8f8064'));
    context.lineWidth = .009;
    line(context, [[-.11, -.24], [.10, -.28]], tone('#8f8064')); line(context, [[-.08, -.19], [.095, -.235]], tone('#8f8064'));
    fill([[-.11, -.16], [-.07, -.14], [-.10, .06], [-.15, .07]], tone('#b9aa8b'));
    // Œil : ouvert, lourd, fermé, écarquillé.
    if (nod > .6) line(context, [[.045, -.168], [.062, -.160], [.080, -.166]], tone('#20140c'));
    else { ellipse(context, .063, -.170, .018, startled ? .019 : .012 * (1 - nod * .8), tone('#efe6d2')); ellipse(context, .069, -.169, .008, .009, tone('#120b07')); }
    context.lineWidth = .012;
    line(context, startled ? [[.035, -.212], [.092, -.208]] : [[.035, -.196], [.092, -.192]], tone('#20140c'));
    context.restore();
  }

  // Relevé du journal : seulement les cases vues ou touchées par le rayon.
  function drawSurvey(context, width, height, { level, seen, segments, player, objects, target, conduits = [] }) {
    const size = Math.min(width / level.w, height / level.h);
    context.save();
    context.fillStyle = '#0b0805'; context.fillRect(0, 0, width, height);
    context.translate((width - level.w * size) / 2, (height - level.h * size) / 2);
    context.scale(size, size);
    for (const key of seen) {
      const x = key % level.w, y = Math.floor(key / level.w);
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const cell = level.grid[y + dy]?.[x + dx];
        if (!cell) continue;
        context.fillStyle = cell === 4 ? '#5a2f86' : cell === 1 ? '#6b5232' : '#8d7044';
        context.fillRect(x + dx, y + dy, 1.02, 1.02);
      }
    }
    for (const key of seen) {
      const x = key % level.w, y = Math.floor(key / level.w);
      if (level.grid[y][x] === 4) continue;
      context.fillStyle = level.water?.[y]?.[x] ? '#17363c' : '#241a10';
      context.fillRect(x, y, 1.02, 1.02);
    }
    // Conduits du Puits, seulement là où le joueur est passé.
    for (const { slot, points } of conduits) {
      context.fillStyle = ['#63c9c4', '#b9a7e0', '#d99b3a', ...PYLON_COLORS][slot];
      points.slice(1).forEach((to, index) => {
        const from = points[index], length = Math.hypot(to.x - from.x, to.y - from.y);
        for (let at = 0; at <= length; at += .5) { const x = from.x + (to.x - from.x) * at / length, y = from.y + (to.y - from.y) * at / length; if (seen.has(Math.floor(y) * level.w + Math.floor(x))) context.fillRect(x - .11, y - .11, .22, .22); }
      });
    }
    context.strokeStyle = '#ffd27a'; context.lineWidth = .2; context.lineCap = 'round';
    context.beginPath();
    for (const { from, to } of segments) { context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); }
    context.stroke();
    for (const object of objects) {
      context.beginPath(); context.arc(object.x, object.y, object.id === target ? .55 : .36, 0, Math.PI * 2);
      context.fillStyle = object.done ? '#91b9a1' : object.id === target ? '#fff0b0' : '#a27e42'; context.fill();
    }
    // Le joueur : une flèche tournée comme son regard.
    context.translate(player.x, player.y); context.rotate(player.a);
    context.fillStyle = '#7fd0e6'; context.beginPath();
    context.moveTo(.8, 0); context.lineTo(-.5, .5); context.lineTo(-.25, 0); context.lineTo(-.5, -.5); context.fill();
    context.restore();
  }

  return Object.freeze({ PYLON_COLORS, drawAziz, drawSurvey, ENDING_SCENES, WORLD, PROPS, ENEMIES, propMetrics, enemyMetrics, enemyPose, createCamera, projectSprite,
    sceneFilter, drawProp, viewmodelLayout, drawViewmodel });
});
