import { HourglassRenderer } from './renderer.js';
import { SoundEngine } from './audio.js';

const MessageTypes = Object.freeze({
    Ready: 'ready',
    DragWindow: 'drag_window',
    UpdateSettings: 'update_settings',
    CloseApp: 'close_app',
    InitState: 'init_state',
    SettingsUpdated: 'settings_updated'
});

function postHostMessage(payload) {
    if (window.chrome && window.chrome.webview) {
        window.chrome.webview.postMessage(payload);
    }
}

function formatDuration(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    if (hours > 0) {
        return `${hours}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
}

const widgetRoot = document.getElementById('widget-root');
const canvas = document.getElementById('hourglass-canvas');
const quickBar = document.getElementById('quick-bar');
const btnDrag = document.getElementById('btn-drag');
const btnPlayPause = document.getElementById('btn-play-pause');
const iconPlay = document.getElementById('icon-play');
const iconPause = document.getElementById('icon-pause');
const btnFlip = document.getElementById('btn-flip');
const btnPin = document.getElementById('btn-pin');
const btnMute = document.getElementById('btn-mute');
const iconUnmuted = document.getElementById('icon-unmuted');
const iconMuted = document.getElementById('icon-muted');
const btnSettings = document.getElementById('btn-settings');
const btnClose = document.getElementById('btn-close');

const timeBadge = document.getElementById('time-badge');
const timeDisplay = document.getElementById('time-display');
const settingsPanel = document.getElementById('settings-panel');
const btnCloseSettings = document.getElementById('btn-close-settings');

const durationPresets = document.getElementById('duration-presets');
const inputMinutes = document.getElementById('input-minutes');
const inputSeconds = document.getElementById('input-seconds');
const btnApplyTime = document.getElementById('btn-apply-time');

const stylePresets = document.getElementById('style-presets');
const colorSwatches = document.getElementById('color-swatches');
const inputCustomColor = document.getElementById('input-custom-color');
const inputZoom = document.getElementById('input-zoom');
const zoomLabel = document.getElementById('zoom-label');

const selectSound = document.getElementById('select-sound');
const btnPreviewSound = document.getElementById('btn-preview-sound');
const checkboxMute = document.getElementById('checkbox-mute');
const checkboxOnTop = document.getElementById('checkbox-ontop');
const btnResetView = document.getElementById('btn-reset-view');

let renderer;
try {
    renderer = new HourglassRenderer(canvas);
} catch (error) {
    console.error(error);
    window.alert('SandTimer could not start the 3D hourglass. Check that WebGL 2 is available in Microsoft Edge WebView2.');
    postHostMessage({ type: MessageTypes.CloseApp });
}

const soundEngine = new SoundEngine();

const state = {
    styleId: 'classic',
    sandColor: '#E6B450',
    durationSeconds: 300,
    alwaysOnTop: true,
    soundId: 'crystal_bell',
    muted: false,
    zoomScale: 1.0,
    isRunning: true,
    accumulatedElapsedMs: 0,
    runStartPerfMs: performance.now(),
    panelOpen: false,
    initializedFromHost: false
};

let deadlineTimer = null;
let displayedSeconds = null;
let completedAlertTimer = null;
let zoomSaveDebounceTimer = null;

function getElapsedMs(nowMs = performance.now()) {
    if (!state.isRunning) {
        return state.accumulatedElapsedMs;
    }
    return state.accumulatedElapsedMs + Math.max(0, nowMs - state.runStartPerfMs);
}

function getDurationMs() {
    return Math.max(1000, state.durationSeconds * 1000);
}

function getProgress(nowMs = performance.now()) {
    return Math.min(1, getElapsedMs(nowMs) / getDurationMs());
}

function clearCompletedAlert() {
    widgetRoot.classList.remove('completed-alert');
    if (completedAlertTimer !== null) {
        clearTimeout(completedAlertTimer);
        completedAlertTimer = null;
    }
}

function syncTimerState() {
    iconPlay.classList.toggle('hidden', state.isRunning);
    iconPause.classList.toggle('hidden', !state.isRunning);

    // WebView2 can suspend animation frames when the window is hidden.
    clearTimeout(deadlineTimer);
    if (state.isRunning) {
        const remainingMs = getDurationMs() - getElapsedMs();
        deadlineTimer = setTimeout(() => {
            updateTimer(performance.now());
            if (state.isRunning) {
                syncTimerState();
            }
        }, Math.ceil(remainingMs));
    }
}

function syncZoomBadgeLayout() {
    const pct = Math.round(state.zoomScale * 100);
    zoomLabel.textContent = `${pct}%`;
    if (document.activeElement !== inputZoom) {
        inputZoom.value = String(pct);
    }

    const viewH = widgetRoot.clientHeight || 500;
    const halfHourglassPx = (viewH * 0.415) * state.zoomScale;

    const barHeight = quickBar.offsetHeight || 40;
    let targetTop = Math.max(10, Math.round(viewH * 0.5 - halfHourglassPx - barHeight - 8));
    if (state.panelOpen) {
        const panelHeight = settingsPanel.offsetHeight || 376;
        const maxTopAbovePanel = Math.max(10, viewH - 12 - panelHeight - barHeight - 8);
        targetTop = Math.min(targetTop, maxTopAbovePanel);
    }
    quickBar.style.top = `${targetTop}px`;

    const badgeHeight = timeBadge.offsetHeight || 26;
    const targetBottom = Math.max(18, Math.round(viewH * 0.5 - halfHourglassPx - badgeHeight - 8));
    timeBadge.style.bottom = `${targetBottom}px`;
}

function syncSettingsUi({ commitDuration = false } = {}) {
    document.documentElement.style.setProperty('--accent', state.sandColor);
    renderer.setStyle(state.styleId);
    renderer.setSandColor(state.sandColor);
    renderer.setZoomScale(state.zoomScale);
    inputCustomColor.value = state.sandColor;

    for (const chip of stylePresets.querySelectorAll('.chip-btn')) {
        chip.classList.toggle('selected', chip.dataset.style === state.styleId);
    }

    for (const btn of colorSwatches.querySelectorAll('.swatch-btn')) {
        const swatchColor = (btn.dataset.color || '').toUpperCase();
        btn.classList.toggle('selected', swatchColor === state.sandColor.toUpperCase());
    }

    for (const chip of durationPresets.querySelectorAll('.chip-btn')) {
        const sec = Number(chip.dataset.seconds);
        chip.classList.toggle('selected', sec === state.durationSeconds);
    }

    const mins = Math.floor(state.durationSeconds / 60);
    const secs = state.durationSeconds % 60;
    if (commitDuration || document.activeElement !== inputMinutes) {
        inputMinutes.value = String(mins);
    }
    if (commitDuration || document.activeElement !== inputSeconds) {
        inputSeconds.value = String(secs);
    }

    btnPin.classList.toggle('active-state', state.alwaysOnTop);
    checkboxOnTop.checked = state.alwaysOnTop;

    selectSound.value = state.soundId;
    checkboxMute.checked = state.muted;
    iconUnmuted.classList.toggle('hidden', state.muted);
    iconMuted.classList.toggle('hidden', !state.muted);
    btnMute.classList.toggle('active-state', !state.muted);

    syncZoomBadgeLayout();
}

function setPanelOpen(open) {
    state.panelOpen = open;
    settingsPanel.classList.toggle('hidden', !open);
    widgetRoot.classList.toggle('panel-open', open);
    syncZoomBadgeLayout();
}

function startTimer() {
    clearCompletedAlert();
    if (getProgress() >= 1) {
        flipAndReset(true);
        return;
    }
    if (!state.isRunning) {
        state.runStartPerfMs = performance.now();
        state.isRunning = true;
        syncTimerState();
    }
}

function pauseTimer() {
    if (state.isRunning) {
        state.accumulatedElapsedMs = getElapsedMs(performance.now());
        state.isRunning = false;
        syncTimerState();
    }
}

function togglePlayPause() {
    if (state.isRunning) {
        pauseTimer();
    } else {
        startTimer();
    }
}

function flipAndReset(autoRun = true) {
    clearCompletedAlert();
    const currentProgress = getProgress();
    renderer.triggerFlipAnimation(currentProgress);
    state.accumulatedElapsedMs = 0;
    state.runStartPerfMs = performance.now();
    state.isRunning = autoRun;
    syncTimerState();
}

function updateDuration(newSeconds) {
    const maxSeconds = Number(inputMinutes.max) * 60 + Number(inputSeconds.max);
    const sanitized = Math.max(5, Math.min(maxSeconds, Math.round(newSeconds)));
    state.durationSeconds = sanitized;
    syncSettingsUi({ commitDuration: true });
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: { durationSeconds: sanitized }
    });
    flipAndReset(true);
}

function updateStyle(styleId) {
    state.styleId = styleId;
    syncSettingsUi();
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: { styleId: state.styleId }
    });
}

function updateSandColor(hexColor) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hexColor)) {
        return;
    }
    state.sandColor = hexColor.toUpperCase();
    syncSettingsUi();
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: { sandColor: state.sandColor }
    });
}

function saveZoom() {
    clearTimeout(zoomSaveDebounceTimer);
    zoomSaveDebounceTimer = null;
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: { zoomScale: Number(state.zoomScale.toFixed(3)) }
    });
}

function scheduleZoomSave() {
    clearTimeout(zoomSaveDebounceTimer);
    zoomSaveDebounceTimer = setTimeout(saveZoom, 220);
}

function updateZoomScale(nextScale) {
    renderer.setZoomScale(nextScale);
    state.zoomScale = renderer.getZoomScale();
    syncZoomBadgeLayout();
    scheduleZoomSave();
}

function updateAlwaysOnTop(enabled) {
    state.alwaysOnTop = Boolean(enabled);
    syncSettingsUi();
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: { alwaysOnTop: state.alwaysOnTop }
    });
}

function updateSoundPreferences({ soundId, muted }) {
    if (typeof soundId === 'string') {
        state.soundId = soundId;
    }
    if (typeof muted === 'boolean') {
        state.muted = muted;
    }
    syncSettingsUi();
    postHostMessage({
        type: MessageTypes.UpdateSettings,
        settings: {
            soundId: state.soundId,
            muted: state.muted
        }
    });
}

// Host message listener
if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object' || !msg.settings) {
            return;
        }

        const s = msg.settings;
        if (typeof s.styleId === 'string') {
            state.styleId = s.styleId;
        }
        if (typeof s.sandColor === 'string') {
            state.sandColor = s.sandColor;
        }
        if (typeof s.alwaysOnTop === 'boolean') {
            state.alwaysOnTop = s.alwaysOnTop;
        }
        if (typeof s.soundId === 'string') {
            state.soundId = s.soundId;
        }
        if (typeof s.muted === 'boolean') {
            state.muted = s.muted;
        }
        if (typeof s.zoomScale === 'number' && Number.isFinite(s.zoomScale)) {
            if (msg.type === MessageTypes.InitState || zoomSaveDebounceTimer === null) {
                state.zoomScale = s.zoomScale;
            }
        }

        if (msg.type === MessageTypes.InitState && !state.initializedFromHost) {
            state.initializedFromHost = true;
            if (typeof s.durationSeconds === 'number') {
                state.durationSeconds = s.durationSeconds;
            }
            state.accumulatedElapsedMs = 0;
            state.runStartPerfMs = performance.now();
            state.isRunning = true;
            syncTimerState();
        } else if (typeof s.durationSeconds === 'number') {
            state.durationSeconds = s.durationSeconds;
        }

        syncSettingsUi();
    });
}

// Toolbar button handlers
btnDrag.addEventListener('pointerdown', (e) => {
    if (e.button === 0) {
        e.preventDefault();
        postHostMessage({ type: MessageTypes.DragWindow });
    }
});

btnPlayPause.addEventListener('click', () => togglePlayPause());
btnFlip.addEventListener('click', () => flipAndReset(true));
btnPin.addEventListener('click', () => updateAlwaysOnTop(!state.alwaysOnTop));
btnMute.addEventListener('click', () => updateSoundPreferences({ muted: !state.muted }));
btnSettings.addEventListener('click', () => setPanelOpen(!state.panelOpen));
btnCloseSettings.addEventListener('click', () => setPanelOpen(false));
btnClose.addEventListener('click', () => {
    if (zoomSaveDebounceTimer !== null) {
        saveZoom();
    }
    postHostMessage({ type: MessageTypes.CloseApp });
});
timeBadge.addEventListener('click', () => setPanelOpen(!state.panelOpen));

// Settings panel controls
durationPresets.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip-btn');
    if (!btn) {
        return;
    }
    const seconds = Number(btn.dataset.seconds);
    if (Number.isFinite(seconds) && seconds > 0) {
        updateDuration(seconds);
    }
});

stylePresets.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip-btn');
    if (btn && btn.dataset.style) {
        updateStyle(btn.dataset.style);
    }
});

function applyCustomTimeInputs() {
    const mins = Math.max(0, Math.min(Number(inputMinutes.max), Math.trunc(inputMinutes.valueAsNumber || 0)));
    const secs = Math.max(0, Math.min(Number(inputSeconds.max), Math.trunc(inputSeconds.valueAsNumber || 0)));
    updateDuration(mins * 60 + secs);
}

btnApplyTime.addEventListener('click', applyCustomTimeInputs);
inputMinutes.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        applyCustomTimeInputs();
    }
});
inputSeconds.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        applyCustomTimeInputs();
    }
});

colorSwatches.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch-btn');
    if (btn && btn.dataset.color) {
        updateSandColor(btn.dataset.color);
    }
});

inputCustomColor.addEventListener('input', (e) => {
    updateSandColor(e.target.value);
});

inputZoom.addEventListener('input', () => {
    const pct = Number(inputZoom.value);
    if (Number.isFinite(pct)) {
        updateZoomScale(pct / 100);
    }
});

selectSound.addEventListener('change', () => {
    updateSoundPreferences({ soundId: selectSound.value });
    soundEngine.play(selectSound.value, { forceUnmuted: true });
});

btnPreviewSound.addEventListener('click', () => {
    soundEngine.play(state.soundId, { forceUnmuted: true });
});

checkboxMute.addEventListener('change', () => {
    updateSoundPreferences({ muted: checkboxMute.checked });
});

checkboxOnTop.addEventListener('change', () => {
    updateAlwaysOnTop(checkboxOnTop.checked);
});

btnResetView.addEventListener('click', () => {
    renderer.resetCamera();
    state.zoomScale = renderer.getZoomScale();
    syncZoomBadgeLayout();
    saveZoom();
});

window.addEventListener('resize', () => {
    syncZoomBadgeLayout();
});

// Canvas pointer interactions
let pointerMode = null;
let pointerStartX = 0;
let pointerStartY = 0;
let lastOrbitX = 0;
let lastOrbitY = 0;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
        pointerMode = 'orbit';
        lastOrbitX = e.clientX;
        lastOrbitY = e.clientY;
        canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
    }

    if (e.button === 0) {
        pointerMode = 'left_pending';
        pointerStartX = e.clientX;
        pointerStartY = e.clientY;
    }
});

canvas.addEventListener('pointermove', (e) => {
    if (pointerMode === 'orbit') {
        const dx = e.clientX - lastOrbitX;
        const dy = e.clientY - lastOrbitY;
        lastOrbitX = e.clientX;
        lastOrbitY = e.clientY;
        renderer.orbit(dx, dy);
        return;
    }

    if (pointerMode === 'left_pending') {
        const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
        if (dist > 4) {
            pointerMode = null;
            postHostMessage({ type: MessageTypes.DragWindow });
        }
    }
});

canvas.addEventListener('pointerup', (e) => {
    if (pointerMode === 'orbit') {
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        pointerMode = null;
        return;
    }

    if (pointerMode === 'left_pending') {
        pointerMode = null;
        if (state.panelOpen) {
            setPanelOpen(false);
        } else if (renderer.isPointNearHourglass(e.clientX, e.clientY)) {
            setPanelOpen(true);
        }
    }
});

canvas.addEventListener('pointercancel', () => {
    pointerMode = null;
});

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.zoomScale = renderer.zoomByWheel(e.deltaY);
    syncZoomBadgeLayout();
    scheduleZoomSave();
}, { passive: false });

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.panelOpen) {
        setPanelOpen(false);
        return;
    }
    if (e.key === ' ' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'SELECT') {
        e.preventDefault();
        togglePlayPause();
    }
});

widgetRoot.classList.add('initial-reveal');
setTimeout(() => {
    widgetRoot.classList.remove('initial-reveal');
}, 2600);

function updateTimer(nowMs) {
    const durationMs = getDurationMs();
    const elapsedMs = Math.min(durationMs, getElapsedMs(nowMs));
    const justCompleted = state.isRunning && elapsedMs >= durationMs;

    if (justCompleted) {
        state.accumulatedElapsedMs = durationMs;
        state.isRunning = false;
        syncTimerState();

        soundEngine.play(state.soundId, { muted: state.muted });
        widgetRoot.classList.add('completed-alert');
        if (completedAlertTimer !== null) {
            clearTimeout(completedAlertTimer);
        }
        completedAlertTimer = setTimeout(() => {
            widgetRoot.classList.remove('completed-alert');
            completedAlertTimer = null;
        }, 6000);
    }

    const progress = elapsedMs / durationMs;
    const remainingSec = Math.ceil((durationMs - elapsedMs) / 1000);

    if (remainingSec !== displayedSeconds) {
        displayedSeconds = remainingSec;
        timeDisplay.textContent = formatDuration(remainingSec);
    }
    renderer.setTimerVisualState({
        progress,
        isFlowing: state.isRunning && progress < 1.0,
        justCompleted
    });
}

function frame(nowMs) {
    updateTimer(nowMs);
    renderer.render(nowMs);
    requestAnimationFrame(frame);
}

if (renderer) {
    syncSettingsUi();
    syncTimerState();
    postHostMessage({ type: MessageTypes.Ready });
    requestAnimationFrame(frame);
}
