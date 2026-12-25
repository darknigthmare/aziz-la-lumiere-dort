// Clavier, souris, tactile et manette.
(() => {
  'use strict';

  const Texts = window.AZIZ_TEXTS;
  const { $, $$, ACTIONS, actionCodes, connectedGamepad } = window.AZIZ_PROFILE;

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
      if (button) button.textContent = this.touchSprintActive ? Texts.course : Texts.courir2;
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

  window.AZIZ_INPUT = Object.freeze({ Input });
})();
