/* Moteur WebGL2 d'AZIZ. Il dessine le monde hors écran, puis le jeu recopie l'image.
 * Tant qu'il n'est pas prêt, ou s'il échoue, le rendu Canvas d'origine reste actif. */
(function (root, factory) {
  root.AZIZ_RENDERER = factory(root.AZIZ_ATMOSPHERE, root.AZIZ_SHADERS, root.AZIZ_VISUALS);
})(typeof window !== 'undefined' ? window : globalThis, function (Atmosphere, Shaders, Visuals) {
  'use strict';

  const TILE = 256, LOW_TEXTURE = 128, GI_SCALE = 4, NOISE_SIZE = 64;
  const linear = hex => [1, 3, 5].map(at => (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2);
  // Pierre, deux pigments, dorure ; style : pigment, métal des filets, placage métallique, humidité.
  const PALETTES = [
    { stone: '#a58a62', ink: '#8c3a22', ink2: '#2f5f68', trim: '#c08a3a', style: [.8, .35, 0, .2] },
    { stone: '#77604a', ink: '#2c564c', ink2: '#7b3322', trim: '#a8673a', style: [.6, .8, 1, .3] },
    { stone: '#5f655b', ink: '#20474a', ink2: '#5c5a34', trim: '#7e7a52', style: [.5, .2, 0, 1] },
    { stone: '#9b8f80', ink: '#36547c', ink2: '#93463a', trim: '#c2a666', style: [1, .3, 0, .4] },
    { stone: '#a3683f', ink: '#1f4d74', ink2: '#8d2a1c', trim: '#dca43c', style: [1, 1, 0, .2] },
    { stone: '#5b565a', ink: '#4c1c1c', ink2: '#1f2c44', trim: '#d09a3a', style: [.7, 1, 0, .5] }
  ];
  const GRADES = [[1.03, 1, .94], [1, 1, .97], [.93, 1.02, 1.03], [.97, 1, 1.05], [1.07, .99, .90], [1.02, .97, 1.02]];

  // Seize signes originaux gravés dans la pierre, dessinés sans police externe.
  function drawGlyphs() {
    const canvas = document.createElement('canvas'), size = 256;
    canvas.width = canvas.height = size * 4;
    const c = canvas.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, size * 4, size * 4);
    c.strokeStyle = c.fillStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
    const L = (...p) => { c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
    const O = (x, y, rx, ry = rx, fill) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); fill ? c.fill() : c.stroke(); };
    const Q = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) c.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); c.stroke(); };
    const signs = [
      () => { O(50, 30, 13, 18); L([50, 48], [50, 88]); L([26, 54], [74, 54]); },
      () => { O(50, 50, 30); O(50, 50, 7, 7, true); },
      () => { for (const y of [32, 50, 68]) L([14, y], [26, y - 8], [38, y], [50, y - 8], [62, y], [74, y - 8], [86, y]); },
      () => { Q(14, 48, 48, 20, 86, 46); Q(14, 48, 48, 66, 86, 46); O(50, 45, 9, 9, true); L([46, 58], [42, 82]); Q(60, 58, 72, 84, 84, 72); },
      () => { L([44, 88], [44, 40]); Q(44, 40, 40, 10, 62, 14); Q(62, 14, 70, 40, 44, 56); },
      () => { O(48, 26, 11); Q(40, 36, 20, 60, 26, 84); Q(56, 36, 70, 50, 64, 84); L([26, 84], [64, 84]); L([38, 84], [38, 92]); L([58, 26], [76, 32]); },
      () => { O(50, 56, 20, 26); L([50, 34], [50, 82]); L([32, 46], [16, 30]); L([68, 46], [84, 30]); L([32, 66], [16, 80]); L([68, 66], [84, 80]); O(50, 22, 10); },
      () => { Q(12, 76, 30, 44, 48, 72, 66, 92, 78, 46); Q(78, 46, 80, 26, 64, 28); L([64, 28], [56, 34]); },
      () => { Q(16, 40, 50, 92, 84, 40); L([16, 40], [84, 40]); },
      () => { L([20, 86], [20, 24], [80, 24], [80, 86], [58, 86], [58, 48], [42, 48], [42, 86], [20, 86]); },
      () => { L([50, 90], [50, 34]); L([34, 20], [50, 34], [66, 20]); L([38, 56], [62, 56]); L([38, 68], [62, 68]); },
      () => { O(50, 24, 12, 12, true); Q(50, 34, 8, 40, 12, 74); Q(50, 34, 92, 40, 88, 74); L([28, 50], [22, 78]); L([72, 50], [78, 78]); },
      () => { L([26, 88], [38, 40], [50, 22], [62, 40], [74, 88], [26, 88]); L([38, 40], [62, 40]); },
      () => { O(38, 26, 10); L([38, 36], [36, 62], [66, 64], [66, 88]); L([36, 62], [30, 88]); L([40, 44], [74, 34]); },
      () => { L([12, 58], [88, 58]); O(26, 40, 7, 7, true); O(50, 40, 7, 7, true); O(74, 40, 7, 7, true); L([12, 72], [88, 72]); },
      () => { L([24, 84], [24, 36], [76, 36], [76, 84]); L([16, 84], [84, 84]); Q(24, 36, 50, 4, 76, 36); }
    ];
    signs.forEach((draw, index) => {
      c.save(); c.translate(index % 4 * size, Math.floor(index / 4) * size); c.scale(size / 100, size / 100);
      c.lineWidth = 6.5; draw(); c.restore();
    });
    return canvas;
  }

  class Renderer {
    static create(options = {}) {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: options.automatic !== false });
      if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) return null;
      return new Renderer(canvas, gl, options);
    }

    constructor(canvas, gl, options) {
      this.canvas = canvas;
      this.gl = gl;
      this.configure(options);
      this.failed = false;
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.failed = true; });
      this.parallel = gl.getExtension('KHR_parallel_shader_compile');
      this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
      this.programs = new Map();
      this.compiling = [];
      this.targets = new Map();
      this.jobs = [];
      this.materials = new Map();
      this.stats = { frames: 0, tilesStreamed: 0, setsEvicted: 0, drawn: 0, culled: 0, skyCycles: 0 };
      this.plain = gl.createVertexArray(); this.instanced = gl.createVertexArray();
      this.spray = Atmosphere.createSpray(); this.sprayBuffer = gl.createBuffer();
      gl.bindVertexArray(this.instanced); gl.bindBuffer(gl.ARRAY_BUFFER, this.sprayBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.spray.data.byteLength, gl.DYNAMIC_DRAW);
      for (const slot of [0, 1]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, 32, slot * 16); gl.vertexAttribDivisor(slot, 1); }
      gl.bindVertexArray(this.plain);
      gl.disable(gl.DITHER);
      for (const [name, source] of Object.entries({ panorama: Shaders.PANORAMA, noise: Shaders.NOISE, surface: Shaders.SURFACE, gi: Shaders.GI,
        scene: Shaders.SCENE, waves: Shaders.WAVES, water: Shaders.WATER, fog: Shaders.FOG, volume: Shaders.VOLUME, temporal: Shaders.TEMPORAL, bloom: Shaders.BLOOM, final: Shaders.FINAL, viewmodel: Shaders.VIEWMODEL })) this.compile(name, Shaders.FULLSCREEN, source);
      this.compile('spray', Shaders.SPRAY_VERTEX, Shaders.SPRAY);
      this.glyphs = this.texture(gl.TEXTURE_2D, gl.RGBA8, 1024, 1024, { mips: true, linear: true });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, drawGlyphs());
      gl.generateMipmap(gl.TEXTURE_2D);
      this.noise = this.texture(gl.TEXTURE_3D, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, { depth: NOISE_SIZE, linear: true, repeat: true });
      this.noiseSlice = 0;
      this.framebuffer = gl.createFramebuffer();
      this.sky = null;
      this.frame = 0;
    }

    configure({ quality = 'auto', automatic = quality === 'auto', mobile = false } = {}) {
      const tier = quality === 'ultra' ? 3 : quality === 'high' ? 2 : mobile ? 0 : 2;
      this.quality = quality;
      this.governor = Atmosphere.createGovernor({ tier, automatic });
    }

    // ---- Ressources -----------------------------------------------------------------
    compile(name, vertex, fragment) {
      const { gl } = this, program = gl.createProgram();
      const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
        return shader;
      });
      gl.linkProgram(program);
      const entry = { name, program, shaders, uniforms: null, ready: false };
      this.programs.set(name, entry);
      this.compiling.push(entry);
    }

    // Une validation par image sans extension ; sinon seulement les compilations terminées.
    pollPrograms() {
      const { gl } = this;
      let budget = this.parallel ? 4 : 1;
      this.compiling = this.compiling.filter(entry => {
        if (!budget || (this.parallel && !gl.getProgramParameter(entry.program, this.parallel.COMPLETION_STATUS_KHR))) return true;
        budget--;
        if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) {
          if (!gl.isContextLost()) console.warn(`AZIZ : programme ${entry.name} indisponible, retour au rendu Canvas.`, entry.shaders.map(shader => gl.getShaderInfoLog(shader)).join('\n'), gl.getProgramInfoLog(entry.program));
          this.failed = true;
          return false;
        }
        entry.uniforms = [];
        const count = gl.getProgramParameter(entry.program, gl.ACTIVE_UNIFORMS);
        for (let index = 0; index < count; index++) {
          const info = gl.getActiveUniform(entry.program, index);
          entry.uniforms.push({ key: info.name.replace('[0]', ''), type: info.type, location: gl.getUniformLocation(entry.program, info.name) });
        }
        entry.ready = true;
        return false;
      });
    }

    texture(target, format, width, height, { depth = 0, mips = false, linear: smoothing = false, repeat = false } = {}) {
      const { gl } = this, texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(target, texture);
      const levels = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
      if (depth) gl.texStorage3D(target, levels, format, width, height, depth);
      else gl.texStorage2D(target, levels, format, width, height);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : smoothing ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, smoothing ? gl.LINEAR : gl.NEAREST);
      const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
      if (depth) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
      if (mips && this.anisotropy) gl.texParameterf(target, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(this.anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      texture.target = target;
      return texture;
    }

    // Cible nommée, recréée uniquement quand sa taille change.
    target(name, width, height, { count = 1, depth = false, format = this.gl.RGBA16F, repeatX = false } = {}) {
      const { gl } = this, previous = this.targets.get(name);
      if (previous && previous.width === width && previous.height === height) return previous;
      if (previous) this.release(previous);
      const textures = Array.from({ length: count }, () => this.texture(gl.TEXTURE_2D, format, width, height, { linear: true }));
      if (repeatX) { gl.bindTexture(gl.TEXTURE_2D, textures[0]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      textures.forEach((texture, index) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + index, gl.TEXTURE_2D, texture, 0));
      gl.drawBuffers(textures.map((_, index) => gl.COLOR_ATTACHMENT0 + index));
      let renderbuffer = null;
      if (depth) {
        renderbuffer = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, renderbuffer);
      }
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const created = { width, height, textures, texture: textures[0], framebuffer, renderbuffer, fresh: true };
      this.targets.set(name, created);
      return created;
    }

    release(target) {
      const { gl } = this;
      target.textures.forEach(texture => gl.deleteTexture(texture));
      gl.deleteFramebuffer(target.framebuffer);
      if (target.renderbuffer) gl.deleteRenderbuffer(target.renderbuffer);
    }

    dispose() {
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.failed = true;
    }

    draw(name, values, target, { vertices = 3, scissor = null, instances = 0 } = {}) {
      const { gl } = this, entry = this.programs.get(name);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
      gl.viewport(0, 0, target ? target.width : this.canvas.width, target ? target.height : this.canvas.height);
      if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scissor); } else gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(entry.program);
      let unit = 0;
      for (const { key, type, location } of entry.uniforms) {
        const value = values[key] ?? this.shared?.[key];
        if (value === undefined || value === null) { if (this.debug) throw new Error(`Uniforme absent : ${name}.${key}`); continue; }
        if (type === gl.FLOAT) gl.uniform1f(location, value);
        else if (type === gl.FLOAT_VEC2) gl.uniform2fv(location, value);
        else if (type === gl.FLOAT_VEC3) gl.uniform3fv(location, value);
        else if (type === gl.FLOAT_VEC4) gl.uniform4fv(location, value);
        else if (type === gl.INT) gl.uniform1i(location, value);
        else if (type === gl.INT_VEC2) gl.uniform2iv(location, value);
        else {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(value.target, value);
          gl.uniform1i(location, unit++);
        }
      }
      if (instances) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vertices, instances);
      else gl.drawArrays(vertices === 4 ? gl.TRIANGLE_STRIP : gl.TRIANGLES, 0, vertices);
      this.stats.drawn++;
    }

    // ---- Diffusion des textures en flux ---------------------------------------------
    // Une version 128² est disponible aussitôt ; les tuiles fines arrivent ensuite.
    requestMaterials(chapter, size) {
      let set = this.materials.get(chapter);
      if (!set) {
        set = { chapter, coarse: this.createSurface(chapter, LOW_TEXTURE), fine: null, size: 0 };
        for (let layer = 0; layer < 4; layer++) this.drawSurfaceTile(set.coarse, layer, 0, 0, LOW_TEXTURE);
        this.finishSurface(set.coarse);
        this.materials.set(chapter, set);
      }
      if (set.size < size && !this.jobs.some(job => job.set === set)) {
        const surface = this.createSurface(chapter, size), tiles = [];
        for (let layer = 0; layer < 4; layer++) for (let y = 0; y < size; y += TILE) for (let x = 0; x < size; x += TILE) tiles.push([layer, x, y]);
        this.jobs.push({ set, surface, tiles, size });
      }
      return set;
    }

    createSurface(chapter, size) {
      const { gl } = this, options = { depth: 4, mips: true, linear: true, repeat: true };
      return { chapter, size, a: this.texture(gl.TEXTURE_2D_ARRAY, gl.RGBA8, size, size, options), b: this.texture(gl.TEXTURE_2D_ARRAY, gl.RGBA8, size, size, options) };
    }

    drawSurfaceTile(surface, layer, x, y, tile) {
      const { gl } = this, palette = PALETTES[surface.chapter % PALETTES.length];
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, surface.a, 0, layer);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, surface.b, 0, layer);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      this.draw('surface', { uGlyph: this.glyphs, uLayer: layer, uSize: surface.size, uSeed: surface.chapter * 7 + 3, uStone: linear(palette.stone), uInk: linear(palette.ink),
        uInk2: linear(palette.ink2), uTrim: linear(palette.trim), uStyle: palette.style }, { framebuffer: this.framebuffer, width: surface.size, height: surface.size }, { scissor: [x, y, tile, tile] });
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, null, 0, 0);
      this.stats.tilesStreamed++;
    }

    finishSurface(surface) {
      const { gl } = this;
      gl.activeTexture(gl.TEXTURE0);
      for (const texture of [surface.a, surface.b]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    }

    deleteSurface(surface) {
      if (surface) { this.gl.deleteTexture(surface.a); this.gl.deleteTexture(surface.b); }
    }

    // Zone courante d'abord, puis préchargement de la suivante ; le reste est libéré.
    streamMaterials(chapter, tier) {
      const next = chapter + 1 < PALETTES.length ? chapter + 1 : -1;
      for (const [key, set] of this.materials) if (key !== chapter && key !== next) {
        this.jobs = this.jobs.filter(job => { if (job.set !== set) return true; this.deleteSurface(job.surface); return false; });
        this.deleteSurface(set.coarse); this.deleteSurface(set.fine);
        this.materials.delete(key); this.stats.setsEvicted++;
      }
      const current = this.requestMaterials(chapter, tier.texture);
      if (!this.jobs.length && next >= 0) this.requestMaterials(next, Math.min(1024, tier.texture));
      const job = this.jobs.find(item => item.set.chapter === chapter) || this.jobs[0];
      if (job) {
        this.drawSurfaceTile(job.surface, ...job.tiles.shift(), TILE);
        if (!job.tiles.length) {
          this.finishSurface(job.surface);
          this.deleteSurface(job.set.fine);
          job.set.fine = job.surface; job.set.size = job.size;
          this.jobs.splice(this.jobs.indexOf(job), 1);
        }
      }
      return current.fine || current.coarse;
    }

    // ---- Niveau, ciel ----------------------------------------------------------------
    setLevel(level) {
      if (this.levelKey === level) return;
      this.levelKey = level;
      const { gl } = this;
      for (const texture of [this.map, this.roof, this.pool]) if (texture) gl.deleteTexture(texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      this.map = this.texture(gl.TEXTURE_2D, gl.R8, level.w, level.h);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, level.w, level.h, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(level.grid.flat(), cell => [0, 255, 128, 0, 0][cell]));
      const pool = Atmosphere.createPool(level);
      this.poolCells = pool.cells;
      this.pool = this.texture(gl.TEXTURE_2D, gl.R8, pool.width, pool.height, { linear: true });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, pool.width, pool.height, gl.RED, gl.UNSIGNED_BYTE, pool.data);
      this.columns = level.grid.flatMap((row, y) => row.flatMap((cell, x) => cell === 2 ? [{ x: x + .5, y: y + .5 }] : []));
      this.wakes = new Map(); this.sinks = {}; this.spray.clear(); this.sprayTime = null; this.flashed = 0; this.trail = null; this.wavesTime = null; this.wavesFresh = true;
      const roof = level.roof || Atmosphere.createRoof(level);
      this.holes = roof.holes || [];
      this.roof = this.texture(gl.TEXTURE_2D, gl.RG8, roof.width, roof.height, { linear: true });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, roof.width, roof.height, gl.RG, gl.UNSIGNED_BYTE, roof.data);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this.roofOpen = null;
      this.sky = null;
      this.giWarm = 24;
      this.reset = true;
      // Les familles visibles dans cette zone passent en premier.
      this.required = Shaders.families(level);
      for (const type of this.required) if (!this.programs.has(`object:${type}`)) this.compile(`object:${type}`, Shaders.OBJECT_VERTEX, Shaders.objectShader(type));
    }

    prepareNoise() {
      const { gl } = this;
      if (this.noiseSlice >= NOISE_SIZE) return true;
      for (let count = 0; count < 8; count++, this.noiseSlice++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noise, 0, this.noiseSlice);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        this.draw('noise', { uSlice: (this.noiseSlice + .5) / NOISE_SIZE }, { framebuffer: this.framebuffer, width: NOISE_SIZE, height: NOISE_SIZE });
      }
      return false;
    }

    // Le panorama est recalculé par bandes ; deux versions complètes sont fondues entre elles.
    updateSky(tier, values) {
      const [width, height] = tier.sky, bands = 24;
      if (!this.sky || this.sky.width !== width) {
        this.sky = { width, band: 0, order: ['skyA', 'skyB', 'skyC'], values, ready: false };
      }
      const sky = this.sky, targets = sky.order.map(name => this.target(name, width, height, { repeatX: true }));
      const uniforms = { uPanoSize: [width, height], uSteps: tier.skySteps };
      if (!sky.ready) {
        for (const target of targets) this.draw('panorama', { ...values, ...uniforms }, target);
        sky.ready = true;
      }
      if (sky.band === 0) sky.values = values;
      const from = Math.floor(sky.band * width / bands), to = Math.floor((sky.band + 1) * width / bands);
      this.draw('panorama', { ...sky.values, ...uniforms }, targets[2], { scissor: [from, 0, to - from, height] });
      const mix = sky.band / bands;
      if (++sky.band === bands) { sky.band = 0; sky.order.push(sky.order.shift()); this.stats.skyCycles++; }
      return { uSkyA: targets[0].texture, uSkyB: targets[1].texture, uSkyMix: mix };
    }

    // Ondes à pas fixe. Les êtres qui traversent l'eau poussent la surface devant eux.
    updateWaves(state, weather, calm) {
      const { level, player, sprites, elapsed } = state, { gl } = this;
      const targets = ['wavesA', 'wavesB'].map(name => this.target(name, level.w * 16, level.h * 16));
      if (this.wavesFresh) {
        for (const target of targets) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        this.wavesFresh = false; this.wavesIndex = 0;
      }
      const previous = this.wavesTime ?? elapsed, steps = calm ? 0 : Math.min(4, Math.round((elapsed - previous) * 60));
      if (steps > 0 || this.wavesTime === null) this.wavesTime = elapsed;
      const drops = [];
      for (const body of [{ id: 'player', x: player.x, y: player.y }, ...sprites.filter(sprite => sprite.enemy)]) {
        const last = this.wakes.get(body.id);
        if (steps > 0 || !last) this.wakes.set(body.id, { x: body.x, y: body.y });
        const speed = last ? Math.min(.2, Math.hypot(body.x - last.x, body.y - last.y)) : 0;
        if (speed > .002 && drops.length < 8 && level.water?.[Math.floor(body.y)]?.[Math.floor(body.x)]) drops.push(body.x, body.y, body.type === 'scarabs' ? .10 : .17, Math.min(.03, speed * .4));
      }
      const packed = new Float32Array(32); packed.set(drops.slice(0, 32));
      for (let step = 0; step < steps; step++) {
        const from = targets[this.wavesIndex], to = targets[1 - this.wavesIndex];
        this.draw('waves', { uPrev: from.texture, uDrops: packed, uDropN: Math.min(8, drops.length / 4), uSeed: (this.frame * 4 + step) % 997, uDrip: .00012, uRain: weather.rain }, to);
        this.wavesIndex = 1 - this.wavesIndex;
      }
      return targets[this.wavesIndex].texture;
    }

    // Embruns des pas dans l'eau et de la pluie, braises, éclats de magnésium, poussière des pas.
    updateSpray(state, weather, calm, tier) {
      const { spray } = this, { SPRAY } = Atmosphere, { level, player, sprites, elapsed } = state, limit = tier.spray;
      const dt = Math.max(0, Math.min(.1, elapsed - (this.sprayTime ?? elapsed)));
      this.sprayTime = elapsed;
      if (calm) { spray.clear(); return; }
      if (!dt) return;
      const chance = rate => Math.floor(rate * dt + spray.random());
      const wet = (x, y) => level.water?.[Math.floor(y)]?.[Math.floor(x)] === 1;
      const trail = new Map();
      for (const body of [{ id: 'player', x: player.x, y: player.y }, ...sprites.filter(sprite => sprite.enemy)]) {
        trail.set(body.id, body);
        const last = this.trail?.get(body.id), speed = last ? Math.min(4, Math.hypot(body.x - last.x, body.y - last.y) / dt) : 0;
        if (body.fade > 0 && body.fade < 1) spray.emit(SPRAY.spark, body.x, body.y, body.dimensions.height * spray.random(), chance(70), { spread: .16, speed: .35, up: .9, size: .004, life: 1, limit });
        if (speed < .15) continue;
        if (wet(body.x, body.y)) spray.emit(SPRAY.water, body.x, body.y, -.04, chance(70 * speed), { spread: .16, speed: .30 + speed * .22, up: .75 + speed * .30, size: .0045, life: .7, limit });
        else spray.emit(SPRAY.dust, body.x, body.y, .02, chance(5 * speed * (1 - weather.wetness)), { spread: .1, speed: .12, up: .12, size: .05, life: 1.3, limit });
      }
      this.trail = trail;
      if (weather.rain > .05 && this.roofOpen > .5) for (const hole of this.holes) if (Math.hypot(hole.x - player.x, hole.y - player.y) < 7) {
        for (let drop = chance(26 * weather.rain); drop > 0; drop--) {
          const angle = spray.random() * Math.PI * 2, reach = Math.sqrt(spray.random()) * .85, x = hole.x + Math.cos(angle) * hole.rx * reach, y = hole.y + Math.sin(angle) * hole.ry * reach;
          if (level.grid[Math.floor(y)]?.[Math.floor(x)] === 0) spray.emit(SPRAY.water, x, y, wet(x, y) ? -.04 : .01, 3, { spread: .01, speed: .35, up: .75, size: .004, life: .35, limit });
        }
      }
      if (state.flashTime > this.flashed && !state.options.reduceFlashes) spray.emit(SPRAY.spark, player.x + Math.cos(player.a) * .8, player.y + Math.sin(player.a) * .8, .55, 60, { spread: .05, speed: 1.5, up: 1, size: .0028, life: .8, limit });
      this.flashed = state.flashTime;
      spray.step(dt);
    }

    ready() {
      return !this.failed && this.compiling.length === 0;
    }

    // ---- Image -------------------------------------------------------------------------
    /* Renvoie le canevas WebGL, ou null si le rendu Canvas doit prendre le relais. */
    render(state) {
      if (this.failed || this.gl.isContextLost()) return null;
      const { gl } = this, { level, camera, player, options, projector } = state;
      this.setLevel(level);
      this.pollPrograms();
      if (!this.ready() || !this.prepareNoise()) return null;
      const { width, height } = camera;
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; this.reset = true; }
      const tier = Atmosphere.TIERS[this.governor.state.tier], factor = tier.scale * this.governor.state.factor;
      const w = Math.max(96, Math.round(width * factor)), h = Math.max(96, Math.round(height * factor));
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      const material = this.streamMaterials(level.index, tier);
      const { weather, lightning, celestial } = state, calm = options.reduceMotion, still = options.reduceFlashes;
      const elapsed = state.elapsed, forward = [Math.cos(player.a), Math.sin(player.a)];
      const cam = [player.x + (state.shake || 0) * -forward[1], player.y + (state.shake || 0) * forward[0], camera.eyeHeight];
      const slope = (camera.horizon - height / 2) / camera.focal, norm = Math.hypot(1, slope);
      const direction = (azimuth, elevation) => [Math.cos(azimuth) * Math.cos(elevation), Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation)];
      const opening = level.finale && !state.objectiveComplete ? 0 : 1;
      this.roofOpen = this.roofOpen === null ? opening : this.roofOpen + (opening - this.roofOpen) * .02;
      const wind = [Math.cos(1.1 + level.index), Math.sin(1.1 + level.index)];
      const moonDir = direction(celestial.moonAzimuth, celestial.moonElevation), sunDir = direction(celestial.sunAzimuth, celestial.sunElevation);
      const moonColor = [.30, .40, .62];
      const sky = this.updateSky(tier, { uNoise: this.noise, uWindDir: wind, uMoonDir: moonDir, uSunDir: sunDir, uMoonColor: moonColor, uCloudTime: elapsed + level.index * 400,
        uCover: weather.cover, uDensity: weather.density, uDust: weather.dust, uWind: weather.wind });
      const flicker = still ? 1 : 1 + Math.sin(elapsed * 13) * .02 + Math.sin(elapsed * 31.7) * .025 - (player.battery < 18 && Math.sin(elapsed * 23) > .72 ? .35 : 0);
      const unstable = AZIZ_MECHANICS.steadiness(projector.link, elapsed, still);
      const phase = this.frame % 16 + 1, halton = base => { let f = 1, r = 0, i = phase; while (i) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r - .5; };
      const jitter = [halton(2), halton(3)];
      const occluders = state.sprites.filter(sprite => !['exit', 'door', 'lotus', 'relay', 'shroud', 'eye', 'emblem', 'conduit'].includes(sprite.type) && !(sprite.fade > .5) && sprite.distance < 8).sort((a, b) => a.distance - b.distance).slice(0, 7);
      const columns = this.columns.map(item => ({ ...item, distance: Math.hypot(item.x - player.x, item.y - player.y), dimensions: { width: .74, height: 1.2 } }))
        .filter(item => item.distance < 6).sort((a, b) => a.distance - b.distance).slice(0, 10 - occluders.length);
      occluders.push(...columns);
      occluders.sort((a, b) => a.distance - b.distance);
      const pack = (items, map) => { const array = new Float32Array(items); return map(array), array; };
      // Les dix segments du rayon les plus proches suffisent : au-delà, murs et brume les cachent.
      const power = projector.link / 100 * Math.min(1.8, projector.power / 1.1) * unstable;
      const rays = state.beam.slice(0, 10);
      const glows = state.sprites.filter(sprite => sprite.glow).sort((a, b) => a.distance - b.distance).slice(0, 8);
      this.shared = {
        ...sky, uMoonDir: moonDir, uSunDir: sunDir, uMoonColor: moonColor, uBolt: [still ? 0 : lightning.intensity, lightning.azimuth, lightning.id % 97, 0],
        uDust: weather.dust, uTime: calm ? 0 : elapsed % 3600, uNoise: this.noise, uGlyph: this.glyphs, uMoonT: (1 - weather.cover * .55) * (1 - weather.dust * .55),
        uCam: cam, uFwd: forward, uView: [width, height, camera.focal, camera.horizon], uGrid: [level.w, level.h], uMap: this.map, uRoof: this.roof, uPool: this.pool, uPoolOn: this.poolCells.some(cell => Math.hypot(cell.x - player.x, cell.y - player.y) < 11) ? 1 : 0, uRoofOpen: this.roofOpen, uJitter: jitter,
        uLamp: [player.lampOn && player.battery > 0 ? flicker * (.72 + .28 * Math.min(1, player.battery / 35)) : 0, AZIZ_MECHANICS.LAMP.cone, AZIZ_MECHANICS.LAMP.range, 0],
        uProj: [projector.online ? projector.link / 100 * projector.power * unstable * 1.05 : 0, projector.cone, projector.range, 0], uProjTint: [...linear(projector.tint), 1],
        uAim: [forward[0] / norm, forward[1] / norm, slope / norm],
        uLampPos: [cam[0] - forward[1] * .17 + forward[0] * .05, cam[1] + forward[0] * .17 + forward[1] * .05, .47], uProjPos: [cam[0] - forward[0] * .1, cam[1] - forward[1] * .1, 1.02],
        uFlash: still ? 0 : Math.min(1, state.flashTime * 4), uOccN: occluders.length, uGlowN: glows.length,
        uOcc: pack(40, a => occluders.forEach((s, i) => a.set([s.x, s.y, Math.min(.31, s.dimensions.width * .42), s.dimensions.height], i * 4))),
        uGlow: pack(32, a => glows.forEach((s, i) => a.set([s.x, s.y, s.dimensions.height * .62, 5], i * 4))),
        uGlowColor: pack(24, a => glows.forEach((s, i) => a.set(linear(s.color).map(value => value * s.glow), i * 3))),
        uMatA: material.a, uMatB: material.b, uWet: weather.wetness, uRain: weather.rain, uSand: weather.dust, uDetail: tier.detail, uContrast: options.highContrast ? 3.2 : 1,
        uWindDir: wind, uWind: weather.wind, uFrame: this.frame % 1024, uDark: state.dark ? 1 : 0,
        uShadowLamp: this.map, uShadowProj: this.map, uShadowView: [1, 1, 0, 0], uOccMap: 0, uShadowPass: 0, uRayN: rays.length, uRayA: pack(40, a => rays.forEach(({ from }, i) => a.set([from.x, from.y, from.z, power], i * 4))), uRayB: pack(40, a => rays.forEach(({ to }, i) => a.set([to.x, to.y, to.z, 0], i * 4)))
      };

      // 1. Éclairage indirect. Le cache converge avant la première image d'une zone.
      const giWidth = level.w * GI_SCALE, giHeight = level.h * GI_SCALE;
      const giTargets = ['giA', 'giB'].map(name => this.target(name, giWidth, giHeight, { count: 2 }));
      if (this.giLevel !== level) { this.giLevel = level; giTargets.forEach(target => { gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }); }
      let gi = giTargets[this.frame & 1];
      const passes = this.giWarm > 0 ? 4 : 1;
      for (let pass = 0; pass < passes; pass++) {
        const output = gi === giTargets[0] ? giTargets[1] : giTargets[0];
        this.draw('gi', { uGi0: gi.textures[0], uGi1: gi.textures[1], uRays: tier.giRays, uGiBlend: this.giWarm > 0 ? .25 : .13, uFrame: this.frame % 1024 + pass * .37 }, output);
        gi = output;
      }
      if (passes % 2 === 0) { const other = gi === giTargets[0] ? giTargets[1] : giTargets[0]; this.draw('gi', { uGi0: gi.textures[0], uGi1: gi.textures[1], uRays: tier.giRays, uGiBlend: .25, uFrame: this.frame % 1024 + 7.7 }, other); gi = other; }
      this.giWarm = Math.max(0, this.giWarm - passes);
      this.shared.uGi0 = gi.textures[0]; this.shared.uGi1 = gi.textures[1];

      // Cartes d'ombre des objets, vues de la lampe et du projecteur. Sans carte, l'occultation analytique suffit.
      const size = tier.shadow, half = [AZIZ_MECHANICS.LAMP.cone, projector.cone].map(cone => .5 / Math.tan(Math.min(1.05, cone * 1.5)));
      let mapped = 0;
      if (size) {
        const casters = occluders.map((sprite, index) => ({ sprite, index })).filter(({ sprite }) => sprite.type && !(sprite.fade > 0));
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        ['uShadowLamp', 'uShadowProj'].forEach((name, light) => {
          const map = this.target(name, size, size, { depth: true, format: gl.R32F });
          gl.bindFramebuffer(gl.FRAMEBUFFER, map.framebuffer); gl.disable(gl.SCISSOR_TEST); gl.clearColor(60, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          this.shared.uShadowLamp = this.shared.uShadowProj = this.map; // jamais lire la carte en cours d'écriture
          if (light === 0 && !this.shared.uLamp[0] || light === 1 && !this.shared.uProj[0]) return;
          for (const { sprite, index } of casters) if (this.drawObject(sprite, state, tier, map, 1, { position: light ? this.shared.uProjPos : this.shared.uLampPos, focal: half[light], slope, size })) mapped |= 1 << index;
        });
        for (const name of ['uShadowLamp', 'uShadowProj']) this.shared[name] = this.targets.get(name).texture;
        gl.disable(gl.DEPTH_TEST);
      }
      Object.assign(this.shared, { uShadowView: [half[0], half[1], slope, size], uOccMap: mapped });
      this.shared.uResolution = [w, h];

      // 2. Temple, puis volumes des accessoires et menaces.
      const scene = this.target('scene', w, h, { depth: true });
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer); gl.disable(gl.SCISSOR_TEST); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      this.draw('scene', {}, scene);
      this.stats.culled = 0;
      for (const sprite of state.sprites) if (!this.drawObject(sprite, state, tier, scene, factor)) this.stats.culled++;
      gl.disable(gl.DEPTH_TEST);

      // Eau : seulement si un bassin peut se trouver dans le champ.
      let surface = scene;
      if (this.poolCells.length) {
        const waves = this.updateWaves(state, weather, calm);
        const inView = this.poolCells.some(cell => { const dx = cell.x - cam[0], dy = cell.y - cam[1]; return dx * forward[0] + dy * forward[1] > -1 && dx * dx + dy * dy < 400; });
        if (inView) { surface = this.target('water', w, h); this.draw('water', { uScene: scene.texture, uWaves: waves }, surface); }
      }

      // 3. Brume, faisceaux, pluie et poussière.
      // La diffusion est lisse : calculée au quart des pixels, puis recalée sur les contours.
      const fog = this.target('fog', Math.ceil(w / 2), Math.ceil(h / 2)), volume = this.target('volume', w, h);
      this.draw('fog', { uScene: surface.texture, uSteps: tier.steps, uFogDensity: .018 + weather.fog * .06, uOccN: Math.min(4, occluders.length) }, fog);
      this.draw('volume', { uScene: surface.texture, uFog: fog.texture, uParticles: calm ? 0 : 1 }, volume);
      this.updateSpray(state, weather, calm, tier);
      if (this.spray.count) {
        gl.bindVertexArray(this.instanced); gl.bindBuffer(gl.ARRAY_BUFFER, this.sprayBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spray.data, 0, this.spray.count * 8);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        this.draw('spray', { uScene: surface.texture }, volume, { vertices: 4, instances: this.spray.count });
        gl.disable(gl.BLEND); gl.bindVertexArray(this.plain);
      }

      // 4. Accumulation temporelle à la résolution de sortie.
      const history = this.target(`history${this.frame & 1}`, width, height), output = this.target(`history${1 - (this.frame & 1)}`, width, height);
      const view = { cam, forward, view: this.shared.uView };
      const previous = this.previous || view;
      const reset = this.reset || history.fresh || Math.hypot(cam[0] - previous.cam[0], cam[1] - previous.cam[1]) > 1.5;
      this.draw('temporal', { uCurrent: volume.texture, uHistory: history.texture, uPrevCam: previous.cam, uPrevFwd: previous.forward, uPrevView: previous.view, uOutput: [width, height], uReset: reset ? 1 : 0 }, output);
      output.fresh = false; this.previous = view; this.reset = false;

      // 5. Halo, étalonnage, puis matériel tenu.
      let source = output;
      const blooms = [4, 12, 36].map((divider, index) => {
        const target = this.target(`bloom${index}`, Math.max(4, Math.ceil(width / divider)), Math.max(4, Math.ceil(height / divider)));
        this.draw('bloom', { uSource: source.texture, uTexel: index ? [1.2 / source.width, 1.2 / source.height] : [1.6 / width, 1.6 / height], uThreshold: index ? 0 : .9 }, target);
        source = target;
        return target.texture;
      });
      const brightness = Math.max(.7, Math.min(1.6, Number.isFinite(options.brightness) ? options.brightness : 1)) * (options.highContrast ? 1.12 : 1), contrast = options.highContrast ? 1.18 : 1.02;
      this.draw('final', { uColor: output.texture, uBloom0: blooms[0], uBloom1: blooms[1], uBloom2: blooms[2], uOutput: [width, height], uBrightness: brightness, uContrastGain: contrast,
        uGrain: options.highContrast ? 0 : .022, uVignette: .75, uGrade: GRADES[level.index % GRADES.length] }, null);
      this.drawViewmodel(state, width, height, brightness, contrast);
      this.frame++; this.stats.frames++;
      return this.canvas;
    }

    drawObject(sprite, state, tier, scene, factor, light = null) {
      const { camera, player, options } = state, { dimensions } = sprite;
      const flora = type => type === 'lotus' || type === 'papyrus' || type === 'conduit';
      if (sprite.hidden && !light || flora(sprite.type) && sprite.distance < .34 || sprite.scale * dimensions.height * factor < 2) return false;
      const type = Shaders.family(sprite.type), padX = sprite.scale * (dimensions.width * (flora(sprite.type) ? .5 : .22) + .05), padY = sprite.scale * (flora(sprite.type) ? .45 : dimensions.height * .14 + .05);
      const x = value => value / camera.width * 2 - 1, y = value => 1 - value / camera.height * 2;
      // Une menace descend dans le bassin au lieu de marcher sur l'eau.
      const wading = sprite.enemy && state.level.water?.[Math.floor(sprite.y)]?.[Math.floor(sprite.x)] ? .16 : 0;
      const sunk = light ? this.sinks[sprite.id] ?? wading : (this.sinks[sprite.id] ?? wading) + (wading - (this.sinks[sprite.id] ?? wading)) * .12;
      if (sprite.enemy && !light) this.sinks[sprite.id] = sunk;
      const pose = sprite.enemy ? Visuals.enemyPose(sprite, AZIZ_DATA.THREATS[sprite.type].strike) : null;
      const reach = pose && pose.raise + pose.lunge + pose.slump > 0 ? .3 : 0;
      const radial = ['pylon', 'bell', 'echo', 'oil'].includes(type);
      const pixels = sprite.scale * dimensions.height * factor;
      // LOD : le nombre de pas suit la taille à l'écran, les détails secondaires disparaissent au loin.
      const steps = light ? 40 : Math.round(Math.max(28, Math.min(tier.objectSteps * 1.2, 24 + pixels * .32)));
      let rect = null;
      if (light) {
        // Même volume, vu de la lumière : boîte projetée large, sans détail ni couleur.
        const { position: at, focal, slope } = light, forward = this.shared.uFwd, dx = sprite.x - at[0], dy = sprite.y - at[1], z = dx * forward[0] + dy * forward[1], radius = dimensions.width * .62 + .12 + reach * .6;
        if (z + radius < .12) return false;
        const near = Math.max(.12, z - radius), side = -dx * forward[1] + dy * forward[0], tall = dimensions.height * 1.25 + reach;
        const px = value => Math.max(-1, Math.min(1, value * focal * 2)), py = value => Math.max(-1, Math.min(1, (value - slope) * focal * 2));
        rect = [px(Math.min((side - radius) / near, (side - radius) / (z + radius))), py(Math.min((-at[2] - .2) / near, (-at[2] - .2) / (z + radius))), px(Math.max((side + radius) / near, (side + radius) / (z + radius))), py(Math.max((tall - at[2]) / near, (tall - at[2]) / (z + radius)))];
        if (rect[0] >= rect[2] || rect[1] >= rect[3]) return false;
      }
      this.draw(`object:${type}`, {
        ...(light ? { uShadowPass: 1, uCam: light.position, uView: [1, 1, light.focal, .5 + light.slope * light.focal], uResolution: [light.size, light.size], uJitter: [0, 0] } : {}),
        uRect: rect || [x(sprite.left - padX), y(sprite.baseY + padY + sprite.scale * sunk), x(sprite.right + padX), y(sprite.top - padY - sprite.scale * dimensions.height * (pose?.raise && pose.stretch > .5 ? .9 : reach))],
        uFade: sprite.fade || 0, uObject: [sprite.x, sprite.y, sprite.type === 'lotus' ? -.06 : sprite.type === 'papyrus' ? -.10 : -sunk, 0], uHeight: dimensions.height * (pose?.raise && pose.stretch > .5 ? 1.9 : 1 + reach * .6), uPose: pose ? [pose.raise, pose.lunge, pose.slump, sprite.exposed ? 1 : type === 'pharaoh' && state.objectiveComplete ? -1 : 0] : [0, 0, 0, 0], uHalf: [dimensions.width * .62 + .06 + reach * .5, reach ? .85 : type === 'jackal' ? .46 : type === 'guardian' || type === 'well' ? .48 : flora(type) ? dimensions.width * .62 : .30],
        uYaw: Number.isFinite(sprite.facing) ? sprite.facing : radial ? sprite.x * 1.7 : Math.atan2(player.y - sprite.y, player.x - sprite.x), uAccent: linear(sprite.enemy ? '#a8602c' : sprite.color),
        uS0: [type === 'memory' || type === 'pylon' ? sprite.sequenceSlot : sprite.orientation || 0, sprite.revealed ? sprite.targetOrientation || 0 : -1, sprite.done && !['archive', 'oil', 'flash'].includes(sprite.type) ? 1 : 0, sprite.active ? 1 : 0],
        uS1: [sprite.progress || 0, !sprite.done && sprite.attempts > 0 && sprite.orientation !== sprite.targetOrientation ? 1 : 0, sprite.open || (sprite.type === 'door' && (sprite.done || sprite.used)) || ['chase', 'investigate', 'strike'].includes(sprite.state) ? 1 : 0, options.reduceMotion ? 0 : state.elapsed % 3600],
        uLegible: options.highContrast ? 4 : 1, uEye: sprite.state === 'stunned' ? 1 : 0, uObjectSteps: steps, uDetail: pixels > 60 ? tier.detail : 0
      }, scene, { vertices: 4 });
      return true;
    }

    drawViewmodel(state, width, height, brightness, contrast) {
      const { gl } = this, layout = Visuals.viewmodelLayout(width, height), { projector, player } = state;
      const signal = state.signalActive ? '#f0d498' : projector.link < 24 ? '#b7814c' : projector.online ? '#95d9cb' : '#5e5545';
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const lit = this.shared.uLamp[0], still = state.options.reduceFlashes;
      const box = [layout.x - layout.scale * .62, 0, layout.scale * 1.35, height - layout.y + layout.scale * 1.22].map(Math.round);
      this.draw('viewmodel', { uLayout: [layout.x, layout.y, layout.scale, 0], uState: [lit, 0, projector.id === 'focus' ? 0 : projector.id === 'shelter' ? Math.PI / 3 : -Math.PI / 3, 0],
        uAmbient: [.05 + this.shared.uFlash, .047 + this.shared.uFlash, .045 + this.shared.uFlash], uSignal: linear(signal), uOutput: [width, height], uWitness: [still && state.flashTime > 0 ? 1 : 0, still && state.veil ? 1 : 0],
        uBrightness: brightness, uContrastGain: contrast, uTime: state.elapsed % 3600 }, null, { scissor: box });
      gl.disable(gl.BLEND);
    }
  }

  return Object.freeze({ Renderer });
});
