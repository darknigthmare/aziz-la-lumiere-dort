// Sons synthétisés, voix locales et leur texte de secours.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const { clamp } = window.AZIZ_MECHANICS;
  const { finite } = window.AZIZ_PROFILE;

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
      if (category === 'voice') this.voice(Texts.jeTiensLaLumiere);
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

  window.AZIZ_AUDIO = Object.freeze({ AudioEngine });
})();
