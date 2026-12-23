export const SOUND_PRESETS = [
    { id: 'crystal_bell', label: 'Crystal Bell' },
    { id: 'zen_bowl', label: 'Zen Bowl' },
    { id: 'soft_marimba', label: 'Soft Marimba' },
    { id: 'digital_beep', label: 'Digital Beep' }
];

export class SoundEngine {
    constructor() {
        this._ctx = null;
    }

    _ensureContext() {
        if (!this._ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                this._ctx = new AudioCtx();
            }
        }
        if (this._ctx && this._ctx.state === 'suspended') {
            this._ctx.resume();
        }
        return this._ctx;
    }

    play(soundId, { forceUnmuted = false, muted = false } = {}) {
        if (muted && !forceUnmuted) {
            return;
        }

        const ctx = this._ensureContext();
        if (!ctx) {
            return;
        }

        const now = ctx.currentTime;
        switch (soundId) {
            case 'zen_bowl':
                this._playZenBowl(ctx, now);
                break;
            case 'soft_marimba':
                this._playSoftMarimba(ctx, now);
                break;
            case 'digital_beep':
                this._playDigitalBeep(ctx, now);
                break;
            case 'crystal_bell':
            default:
                this._playCrystalBell(ctx, now);
                break;
        }
    }

    _playCrystalBell(ctx, t0) {
        const notes = [
            { freq: 1046.5, delay: 0.0, dur: 1.6, gain: 0.22 },
            { freq: 1318.5, delay: 0.14, dur: 1.7, gain: 0.18 },
            { freq: 1568.0, delay: 0.28, dur: 2.1, gain: 0.20 },
            { freq: 3136.0, delay: 0.28, dur: 1.1, gain: 0.07 }
        ];

        for (const n of notes) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(n.freq, t0 + n.delay);

            gain.gain.setValueAtTime(0.0001, t0 + n.delay);
            gain.gain.linearRampToValueAtTime(n.gain, t0 + n.delay + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.delay + n.dur);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0 + n.delay);
            osc.stop(t0 + n.delay + n.dur + 0.05);
        }
    }

    _playZenBowl(ctx, t0) {
        const partials = [
            { freq: 432.0, gain: 0.24, dur: 2.8 },
            { freq: 434.2, gain: 0.12, dur: 2.6 },
            { freq: 1204.0, gain: 0.08, dur: 2.0 },
            { freq: 2290.0, gain: 0.03, dur: 1.2 }
        ];

        for (const p of partials) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(p.freq, t0);

            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(p.gain, t0 + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + p.dur + 0.05);
        }
    }

    _playSoftMarimba(ctx, t0) {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
            const start = t0 + idx * 0.11;
            const osc = ctx.createOscillator();
            const overtone = ctx.createOscillator();
            const gain = ctx.createGain();
            const overGain = ctx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, start);

            overtone.type = 'sine';
            overtone.frequency.setValueAtTime(freq * 4, start);

            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(0.24, start + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

            overGain.gain.setValueAtTime(0.0001, start);
            overGain.gain.linearRampToValueAtTime(0.06, start + 0.005);
            overGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

            osc.connect(gain);
            overtone.connect(overGain);
            gain.connect(ctx.destination);
            overGain.connect(ctx.destination);

            osc.start(start);
            overtone.start(start);
            osc.stop(start + 0.6);
            overtone.stop(start + 0.15);
        });
    }

    _playDigitalBeep(ctx, t0) {
        const pulses = [0.0, 0.16, 0.42, 0.58];
        for (const offset of pulses) {
            const start = t0 + offset;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'square';
            osc.frequency.setValueAtTime(1760.0, start);

            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(0.09, start + 0.006);
            gain.gain.setValueAtTime(0.09, start + 0.075);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.10);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.11);
        }
    }
}
