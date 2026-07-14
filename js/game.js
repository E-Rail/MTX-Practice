/**
 * game.js — continuous-position pointer rhythm engine.
 * Fixed judgment line · tap/hold/drag/flick · true multitouch.
 */

class RhythmGame {
    constructor(canvas, audio, textures) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.audio = audio;
        this.textures = textures || {};

        this.width = canvas.width;
        this.height = canvas.height;

        // Notes can occupy any pixel along the fixed line. There are no lanes.
        this.lineWidth = this.width * 2.0;
        this.noteW = this.width * 0.105;
        this.noteH = Math.max(8, this.height * 0.012);
        this.holdW = this.width * 0.022;
        this.renderScale = 1;

        // 判定线状态
        this.line = { x: this.width / 2, y: this.height * 0.66, angle: 0, alpha: 1 };

        // 状态
        this.state = 'idle';
        this.level = null;
        this.songStartTime = 0;
        this.songStartPerf = 0;
        this.approachTime = 2.0;
        this.approachSpeed = 300;
        this.useMusicFile = false;
        this.musicPlaybackRate = 1;
        this.musicSourceStartOffset = 0;
        this.useAudioClock = false;
        this.pausedSongPos = 0;
        this.backgroundImage = null;
        this.endingTimeout = null;
        this.reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

        // 音符
        this.notes = [];
        this.nextAudioIdx = 0;
        this.audioQueue = [];

        // Input — pointer contacts tracked at exact canvas pixels. The broad
        // touch zone and narrow note judgment band are separate geometries.
        this.activeTouches = new Map();

        // 分数
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.judgments = { perfect: 0, great: 0, good: 0, miss: 0 };
        this.totalNotes = 0;
        this.judgedNotes = 0;
        this.emptyPresses = 0;

        // 特效
        this.hitEffects = [];
        this.particles = [];
        this.judgmentTexts = [];
        this.comboPulse = 0;
        this.shakeIntensity = 0;
        this.comboFlash = 0;
        this.beatPulse = 0;
        this.bgHueShift = 220;
        this.ambientParticles = [];
        this.lineGlow = 0;
        this.allPerfect = true;  // FC/AP 指示器
        this.fullCombo = true;

        // 回调
        this.onScoreUpdate = null;
        this.onEnd = null;

        // 循环
        this.rafId = null;
        this.lastFrame = 0;

        this._setupInput();
        this._initAmbientParticles();
    }

    /* ============ 启动 / 停止 ============ */

    setBackground(image) {
        this.backgroundImage = image || null;
    }

    resizeToDisplay() {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetWidth = Math.max(640, Math.min(1920, Math.round(rect.width * dpr)));
        const targetHeight = Math.round(targetWidth * 9 / 16);
        const inputScaleX = targetWidth / rect.width;
        this.renderScale = inputScaleX;
        if (this.canvas.width === targetWidth && this.canvas.height === targetHeight) {
            this.noteH = Math.max(8 * this.renderScale, this.height * 0.012);
            return;
        }

        const oldWidth = this.width || targetWidth;
        const oldHeight = this.height || targetHeight;
        const lineX = this.line ? this.line.x / oldWidth : 0.5;
        const lineY = this.line ? this.line.y / oldHeight : 0.66;

        this.canvas.width = targetWidth;
        this.canvas.height = targetHeight;
        this.width = targetWidth;
        this.height = targetHeight;
        this.lineWidth = this.width * 2;
        this.noteW = this.width * 0.105;
        this.noteH = Math.max(8 * this.renderScale, this.height * 0.012);
        this.holdW = this.width * 0.022;
        this.line.x = lineX * this.width;
        this.line.y = lineY * this.height;
        if (this.level) this.approachSpeed = (this.height * 0.66) / this.approachTime;
        this._initAmbientParticles();
    }

    start(level) {
        if (this.endingTimeout) clearTimeout(this.endingTimeout);
        this.level = level;
        this.approachTime = level.approachTime;
        this.approachSpeed = (this.height * 0.66) / this.approachTime;
        this.state = 'playing';
        this.pausedSongPos = 0;

        // 音符
        this.notes = level.melody.map(n => ({
            ...n,
            hit: false, missed: false, holding: false, holdTouchId: null,
        }));
        this.totalNotes = this.notes.length;
        this.judgedNotes = 0;
        this.emptyPresses = 0;

        // 重置输入
        this._clearActiveTouches();

        // 音频
        if (this.audio.musicBuffer) {
            this.useMusicFile = true;
            const gridBpm = this.audio.activeTrack?.gridBpm || level.bpm;
            this.musicPlaybackRate = Math.max(0.5, Math.min(2, level.bpm / gridBpm));
            const beatZeroSec = Number(this.audio.activeTrack?.beatZeroSec);
            this.musicSourceStartOffset = Number.isFinite(beatZeroSec) ? beatZeroSec : (level.clipStartSec || 0);
        } else {
            this.useMusicFile = false;
            this.musicPlaybackRate = 1;
            this.musicSourceStartOffset = 0;
            this.audioQueue = [];
            for (const n of level.melody) {
                this.audioQueue.push({ time: n.time, freq: n.freq, duration: n.duration, type: 'melody' });
            }
            for (const b of level.bass) {
                this.audioQueue.push({ time: b.time, freq: b.freq, duration: b.duration, type: 'bass' });
            }
            for (const d of level.drums) {
                this.audioQueue.push({ time: d.time, type: 'drum', drumType: d.type });
            }
            this.audioQueue.sort((a, b) => a.time - b.time);
        }
        this.nextAudioIdx = 0;

        // 重置分数和特效
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.judgments = { perfect: 0, great: 0, good: 0, miss: 0 };
        this.hitEffects = [];
        this.particles = [];
        this.judgmentTexts = [];
        this.shakeIntensity = 0;
        this.comboFlash = 0;
        this.bgHueShift = 220;
        this.lineGlow = 0;
        this.allPerfect = true;
        this.fullCombo = true;

        // 开始时间
        const leadTime = this.approachTime + 0.5;
        this.useAudioClock = this.audio.ctx?.state === 'running' && !this.audio.preferMediaElement;
        this.songStartTime = this.audio.ctx.currentTime + leadTime;
        this.songStartPerf = performance.now() / 1000 + leadTime;

        if (this.useMusicFile) {
            this.audio.playMusic(
                this.songStartTime,
                this.musicSourceStartOffset,
                (level.chartDurationSec || level.clipDurationSec || 60) + 0.5,
                this.musicPlaybackRate,
            );
        }

        this.lastFrame = performance.now();
        this._loop();
    }

    stop() {
        this.state = 'idle';
        if (this.endingTimeout) clearTimeout(this.endingTimeout);
        this.endingTimeout = null;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.rafId = null;
        this.audio.stopMusic();
        this.audio.stopSynth();
        this._clearActiveTouches();
    }

    pause() {
        if (this.state !== 'playing') return;
        this.pausedSongPos = this._getSongPos();
        this.state = 'paused';
        for (const note of this.notes) {
            if (note.holding) {
                note.holding = false;
                note.holdTouchId = null;
                note.pausedHolding = true;
            }
        }
        this.audio.stopMusic();
        this.audio.stopSynth();
        this._clearActiveTouches();
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.rafId = null;
        this._render();
    }

    async resume() {
        if (this.state !== 'paused') return;
        const contextAttempt = this.audio.resume();
        const mediaAttempt = this.useMusicFile ? this.audio.primeMusic() : Promise.resolve(false);
        const [contextReady, mediaReady] = await Promise.all([contextAttempt, mediaAttempt]);
        if (this.state !== 'paused') return;
        if (!contextReady && this.useMusicFile && !mediaReady) return;
        this.audio.preferMediaElement = !contextReady && mediaReady;
        this.useAudioClock = contextReady && !this.audio.preferMediaElement;
        const resumeAt = this.pausedSongPos;
        const wait = Math.max(0, -resumeAt);
        this.songStartTime = this.audio.ctx.currentTime + wait - Math.max(0, resumeAt);
        this.songStartPerf = performance.now() / 1000 - resumeAt;
        for (const note of this.notes) {
            if (note.pausedHolding) note.resumeGraceUntil = resumeAt + 0.45;
        }
        if (this.useMusicFile) {
            const offset = this.musicSourceStartOffset + Math.max(0, resumeAt) * this.musicPlaybackRate;
            const remaining = Math.max(0.1, (this.level.chartDurationSec || 60) - Math.max(0, resumeAt) + 0.5);
            this.audio.playMusic(this.audio.ctx.currentTime + wait, offset, remaining, this.musicPlaybackRate);
        } else {
            const next = this.audioQueue.findIndex(item => item.time >= resumeAt - 0.01);
            this.nextAudioIdx = next >= 0 ? next : this.audioQueue.length;
        }
        this.state = 'playing';
        this.lastFrame = performance.now();
        this._loop();
    }

    /* ============ 游戏循环 ============ */

    _loop() {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrame) / 1000, 0.25);
        this.lastFrame = now;

        if (this.state === 'playing') {
            this._update(dt);
        } else if (this.state === 'ending') {
            this._updateEnding(dt);
        }
        this._render();

        if (this.state === 'playing' || this.state === 'ending') {
            this.rafId = requestAnimationFrame(() => this._loop());
        }
    }

    _getSongPos() {
        if (this.state === 'paused') return this.pausedSongPos;
        const audioNow = Number(this.audio.ctx?.currentTime);
        if (this.useAudioClock && Number.isFinite(audioNow)) return audioNow - this.songStartTime;
        return performance.now() / 1000 - this.songStartPerf;
    }

    _update(dt) {
        const songPos = this._getSongPos();

        if (!this.useMusicFile) {
            this._scheduleAudio(songPos);
        }

        // 节拍脉冲
        const bpm = this.level.bpm;
        const beatPos = songPos * (bpm / 60);
        const beatPhase = beatPos - Math.floor(beatPos);
        this.beatPulse = Math.pow(0.5 + 0.5 * Math.cos(beatPhase * Math.PI * 2), 4);

        // 更新判定线位置
        this._updateJudgeLine(songPos);

        // Time-based decay looks identical at 60 Hz and 120 Hz.
        this.shakeIntensity *= Math.exp(-12 * dt);
        this.comboFlash *= Math.exp(-8 * dt);
        this.comboPulse *= Math.exp(-7 * dt);
        this.lineGlow *= Math.exp(-8 * dt);
        for (const touch of this.activeTouches.values()) touch.pulse *= Math.exp(-6 * dt);

        this._updateEffects(dt);
        this._updateAmbientParticles(dt);
        this._checkHeldNotes(songPos);
        this._checkDragNotes(songPos);
        this._checkMisses(songPos);

        if (this.judgedNotes >= this.totalNotes && this.judgmentTexts.length === 0) {
            this.state = 'ending';
            this.audio.fadeOutMusic(0.45);
            this.endingTimeout = setTimeout(() => {
                if (this.state === 'ending') this._endGame();
            }, 1000);
        }
    }

    _updateEnding(dt) {
        const songPos = this._getSongPos();
        const beatPos = songPos * (this.level.bpm / 60);
        const beatPhase = beatPos - Math.floor(beatPos);
        this.beatPulse = Math.pow(0.5 + 0.5 * Math.cos(beatPhase * Math.PI * 2), 4);
        this._updateJudgeLine(songPos);
        this._updateEffects(dt);
        this._updateAmbientParticles(dt);
        this.shakeIntensity *= Math.exp(-12 * dt);
        this.comboFlash *= Math.exp(-8 * dt);
        this.comboPulse *= Math.exp(-7 * dt);
        this.lineGlow *= Math.exp(-8 * dt);
    }

    _scheduleAudio(songPos) {
        const lookAhead = 0.3;
        const now = this.audio.ctx.currentTime;
        while (this.nextAudioIdx < this.audioQueue.length) {
            const item = this.audioQueue[this.nextAudioIdx];
            const scheduleAt = this.songStartTime + item.time;
            if (scheduleAt < now + lookAhead) {
                if (item.type === 'melody') {
                    this.audio.playNote(item.freq, scheduleAt, item.duration, this.level.waveform);
                } else if (item.type === 'bass') {
                    this.audio.playBass(item.freq, scheduleAt, item.duration);
                } else if (item.type === 'drum') {
                    if (item.drumType === 'kick') this.audio.playKick(scheduleAt);
                    else if (item.drumType === 'snare') this.audio.playSnare(scheduleAt);
                    else if (item.drumType === 'hat') this.audio.playHat(scheduleAt);
                }
                this.nextAudioIdx++;
            } else {
                break;
            }
        }
    }

    /* ============ 判定线系统 (Phigros 核心) ============ */

    _lineStateAt(songPos) {
        return {
            x: this.width / 2,
            y: this.height * 0.66,
            angle: 0,
            alpha: 1,
        };
    }

    _updateJudgeLine(songPos) {
        const state = this._lineStateAt(songPos);
        this.line.x = state.x;
        this.line.y = state.y;
        this.line.angle = state.angle;
        this.line.alpha = state.alpha;
    }

    /* ============ 多触点输入 (变换坐标) ============ */

    _setupInput() {
        const canvas = this.canvas;
        const getCanvasCoords = (clientX, clientY) => {
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            return {
                x: (clientX - rect.left) * scaleX,
                y: (clientY - rect.top) * scaleY,
            };
        };

        const isGameplayPointer = event =>
            event.pointerType === 'touch' || event.pointerType === 'mouse' || event.pointerType === 'pen';
        const preventGesture = event => {
            if (event.cancelable) event.preventDefault();
        };
        const finishPointer = (event, cancelled) => {
            if (!this.activeTouches.has(event.pointerId)) return;
            preventGesture(event);
            if (this.state === 'playing') this._handleReleaseById(event.pointerId, cancelled);
            else {
                this.activeTouches.delete(event.pointerId);
                this._releasePointerCapture(event.pointerId);
            }
        };

        // One Pointer Events path handles real multitouch and the desktop click
        // shown in the bug report. Keyboard gameplay remains excluded.
        canvas.addEventListener('pointerdown', event => {
            if (!isGameplayPointer(event) || this.state !== 'playing') return;
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            preventGesture(event);
            const point = getCanvasCoords(event.clientX, event.clientY);
            if (!this._screenPointInTouchZone(point.x, point.y)) return;
            if (this.activeTouches.has(event.pointerId)) this._handleReleaseById(event.pointerId, true);
            try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* capture can race cancellation */ }
            this._handlePressBatch([{ id: event.pointerId, x: point.x, y: point.y }], this._getSongPos());
        }, { passive: false });

        canvas.addEventListener('pointermove', event => {
            if (!isGameplayPointer(event) || !this.activeTouches.has(event.pointerId) || this.state !== 'playing') return;
            preventGesture(event);
            const point = getCanvasCoords(event.clientX, event.clientY);
            this._handleMove(event.pointerId, point.x, point.y);
        }, { passive: false });

        canvas.addEventListener('pointerup', event => finishPointer(event, false), { passive: false });
        canvas.addEventListener('pointercancel', event => finishPointer(event, true), { passive: false });
        canvas.addEventListener('lostpointercapture', event => finishPointer(event, true), { passive: false });
    }

    _releasePointerCapture(pointerId) {
        try {
            if (this.canvas.hasPointerCapture?.(pointerId)) this.canvas.releasePointerCapture(pointerId);
        } catch (error) {
            // The browser may have released capture implicitly on pointerup.
        }
    }

    _clearActiveTouches() {
        const ids = [...this.activeTouches.keys()];
        this.activeTouches.clear();
        for (const pointerId of ids) this._releasePointerCapture(pointerId);
    }

    /** 将屏幕坐标转换为判定线本地坐标 */
    _screenToLocal(screenX, screenY) {
        const dx = screenX - this.line.x;
        const dy = screenY - this.line.y;
        const cos = Math.cos(-this.line.angle);
        const sin = Math.sin(-this.line.angle);
        return {
            x: dx * cos - dy * sin,
            y: dx * sin + dy * cos,
        };
    }

    /* ===== Continuous-position pointer judgment =====
     * A note owns a narrow X column matching its rendered bar. The note must
     * be inside the judgment band while the contact may occupy the much taller
     * touch zone drawn around the lower half of the playfield.
     */

    _localToScreen(localX, localY = 0) {
        const cos = Math.cos(this.line.angle);
        const sin = Math.sin(this.line.angle);
        return {
            x: this.line.x + localX * cos - localY * sin,
            y: this.line.y + localX * sin + localY * cos,
        };
    }

    _noteLocalX(note) {
        return note.position * this.width;
    }

    _touchZoneHalfHeight() {
        return this.height * 0.25;
    }

    _judgmentBandHalfHeight() {
        return this.height * 0.04;
    }

    _localPointInTouchZone(point) {
        return Math.abs(point.y) <= this._touchZoneHalfHeight() + 1e-9;
    }

    _screenPointInTouchZone(screenX, screenY) {
        return this._localPointInTouchZone(this._screenToLocal(screenX, screenY));
    }

    _visibleNoteWidth(note) {
        if (note.type === 'drag') return this.noteW * 0.82;
        if (note.type === 'flick') return this.noteW * 1.08;
        return this.noteW;
    }

    _hitHalfWidth(note, multiplier = 1) {
        const fingerSlop = 24 * this.renderScale * multiplier;
        return this._visibleNoteWidth(note) / 2 + fingerSlop;
    }

    _noteLocalY(note, songPos) {
        if (note.pausedHolding) return 0;
        return -(note.time - songPos) * this.approachSpeed;
    }

    _noteInJudgmentBand(note, songPos) {
        return Math.abs(this._noteLocalY(note, songPos)) <= this._judgmentBandHalfHeight() + 1e-9;
    }

    _notePastJudgmentBand(note, songPos) {
        return this._noteLocalY(note, songPos) > this._judgmentBandHalfHeight() + 1e-9;
    }

    _normalizedHorizontalDistance(point, note, multiplier = 1) {
        // The bar's rendered X footprint stays authoritative. Pointer Y is
        // checked separately against the larger touch zone.
        return Math.abs(point.x - this._noteLocalX(note)) / this._hitHalfWidth(note, multiplier);
    }

    _isHorizontalMatch(distance) {
        // Canvas scaling can place an exact geometric edge a few floating-point
        // units above 1, so keep the documented boundary inclusive.
        return distance <= 1 + 1e-9;
    }

    _touchMatchesNote(touch, note, multiplier = 1) {
        const latest = touch.samples[touch.samples.length - 1];
        if (!latest) return false;
        const local = this._screenToLocal(latest.x, latest.y);
        if (!this._localPointInTouchZone(local)) return false;
        return this._isHorizontalMatch(this._normalizedHorizontalDistance(local, note, multiplier));
    }

    _segmentHorizontalDistance(start, end, note, multiplier = 1) {
        const a = this._screenToLocal(start.x, start.y);
        const b = this._screenToLocal(end.x, end.y);
        const zone = this._touchZoneHalfHeight();
        const segmentY = b.y - a.y;
        let from = 0;
        let to = 1;

        if (Math.abs(segmentY) < 1e-9) {
            if (Math.abs(a.y) > zone + 1e-9) return Infinity;
        } else {
            const atTop = (-zone - a.y) / segmentY;
            const atBottom = (zone - a.y) / segmentY;
            from = Math.max(0, Math.min(atTop, atBottom));
            to = Math.min(1, Math.max(atTop, atBottom));
            if (from > to) return Infinity;
        }

        const segmentX = b.x - a.x;
        const clippedStartX = a.x + segmentX * from;
        const clippedEndX = a.x + segmentX * to;
        const minX = Math.min(clippedStartX, clippedEndX);
        const maxX = Math.max(clippedStartX, clippedEndX);
        const noteX = this._noteLocalX(note);
        const dx = noteX < minX ? minX - noteX : noteX > maxX ? noteX - maxX : 0;
        return dx / this._hitHalfWidth(note, multiplier);
    }

    _touchPathHorizontalDistance(touch, note, multiplier = 1) {
        if (!touch.samples.length) return Infinity;
        if (touch.samples.length === 1) {
            const local = this._screenToLocal(touch.samples[0].x, touch.samples[0].y);
            if (!this._localPointInTouchZone(local)) return Infinity;
            return this._normalizedHorizontalDistance(local, note, multiplier);
        }

        let closest = Infinity;
        for (let index = 1; index < touch.samples.length; index++) {
            closest = Math.min(
                closest,
                this._segmentHorizontalDistance(touch.samples[index - 1], touch.samples[index], note, multiplier),
            );
        }
        return closest;
    }

    _clipLinearConstraint(range, start, end, minimum, maximum) {
        const delta = end - start;
        if (Math.abs(delta) < 1e-9) {
            return start >= minimum - 1e-9 && start <= maximum + 1e-9 ? range : null;
        }
        const first = (minimum - start) / delta;
        const second = (maximum - start) / delta;
        const from = Math.max(range.from, Math.min(first, second));
        const to = Math.min(range.to, Math.max(first, second));
        return from <= to + 1e-9 ? { from, to } : null;
    }

    _segmentHitsFlick(start, end, note, multiplier = 1) {
        const a = this._screenToLocal(start.x, start.y);
        const b = this._screenToLocal(end.x, end.y);
        let range = { from: 0, to: 1 };
        const touchZone = this._touchZoneHalfHeight();
        range = this._clipLinearConstraint(range, a.y, b.y, -touchZone, touchZone);
        if (!range) return false;

        const noteX = this._noteLocalX(note);
        const halfWidth = this._hitHalfWidth(note, multiplier);
        range = this._clipLinearConstraint(range, a.x, b.x, noteX - halfWidth, noteX + halfWidth);
        if (!range) return false;

        const bandSeconds = this._judgmentBandHalfHeight() / Math.max(1, this.approachSpeed);
        range = this._clipLinearConstraint(
            range,
            start.songTime,
            end.songTime,
            note.time - bandSeconds,
            note.time + bandSeconds,
        );
        return Boolean(range);
    }

    _touchPathHitsFlick(touch, note, multiplier = 1) {
        if (!touch.samples.length) return false;
        if (touch.samples.length === 1) {
            const sample = touch.samples[0];
            const local = this._screenToLocal(sample.x, sample.y);
            return this._localPointInTouchZone(local) &&
                this._isHorizontalMatch(this._normalizedHorizontalDistance(local, note, multiplier)) &&
                this._noteInJudgmentBand(note, sample.songTime);
        }
        for (let index = 1; index < touch.samples.length; index++) {
            if (this._segmentHitsFlick(touch.samples[index - 1], touch.samples[index], note, multiplier)) return true;
        }
        return false;
    }

    _touchPathTimingDelta(touch, note) {
        let closest = Infinity;
        for (const sample of touch.samples) closest = Math.min(closest, Math.abs(note.time - sample.songTime));
        for (let index = 1; index < touch.samples.length; index++) {
            const from = touch.samples[index - 1].songTime;
            const to = touch.samples[index].songTime;
            if (note.time >= Math.min(from, to) && note.time <= Math.max(from, to)) return 0;
        }
        return closest;
    }

    _createTouch(touchId, screenX, screenY, songPos) {
        const now = performance.now();
        const touch = {
            id: touchId,
            screenX,
            screenY,
            startX: screenX,
            startY: screenY,
            startTime: now,
            startLineAngle: this.line.angle,
            note: null,
            pulse: 1,
            samples: [{ x: screenX, y: screenY, time: now, songTime: songPos }],
        };
        this.activeTouches.set(touchId, touch);
        return { id: touchId, touch, local: this._screenToLocal(screenX, screenY) };
    }

    _activateTouchNote(entry, note, songPos) {
        const delta = Math.abs(note.time - songPos);
        if (note.type === 'hold') {
            note.holding = true;
            note.holdTouchId = entry.id;
            note.holdStartDelta = delta;
            entry.touch.note = note;
            this.lineGlow = 1;
            const judgment = this._judgmentForDelta(delta);
            this.audio.playHitSound(judgment);
            this._spawnHitEffect(note, judgment);
            this._spawnParticles(note, judgment);
            this._spawnJudgmentText(judgment, note);
        } else {
            this._judge(note, delta);
        }
    }

    _handlePressBatch(starts, songPos = this._getSongPos()) {
        const acceptedStarts = starts.filter(start => this._screenPointInTouchZone(start.x, start.y));
        this.emptyPresses += starts.length - acceptedStarts.length;
        const entries = acceptedStarts.map(start => this._createTouch(start.id, start.x, start.y, songPos));
        const assignedTouches = new Set();
        const assignedNotes = new Set();

        const pausedPairs = [];
        for (const entry of entries) {
            for (const note of this.notes) {
                if (!note.pausedHolding || note.hit || note.missed || songPos >= note.endTime || songPos > note.resumeGraceUntil) continue;
                const distance = this._normalizedHorizontalDistance(entry.local, note, 1.35);
                if (this._isHorizontalMatch(distance)) pausedPairs.push({ entry, note, cost: distance });
            }
        }
        pausedPairs.sort((a, b) => a.cost - b.cost);
        for (const pair of pausedPairs) {
            if (assignedTouches.has(pair.entry.id) || assignedNotes.has(pair.note)) continue;
            assignedTouches.add(pair.entry.id);
            assignedNotes.add(pair.note);
            pair.note.pausedHolding = false;
            pair.note.resumeGraceUntil = null;
            pair.note.holding = true;
            pair.note.holdTouchId = pair.entry.id;
            pair.entry.touch.note = pair.note;
            this.lineGlow = 1;
        }

        const pairs = [];
        for (const entry of entries) {
            if (assignedTouches.has(entry.id)) continue;
            for (const note of this.notes) {
                if (assignedNotes.has(note) || note.hit || note.missed || note.holding || note.pausedHolding) continue;
                // Flicks require movement. Drag notes can be caught immediately
                // or by a finger that was already resting in their X column.
                if (note.type === 'flick') continue;
                if (!this._noteInJudgmentBand(note, songPos)) continue;
                const delta = Math.abs(note.time - songPos);
                const spatial = this._normalizedHorizontalDistance(entry.local, note, 1);
                if (!this._isHorizontalMatch(spatial)) continue;
                pairs.push({ entry, note, delta, spatial });
            }
        }
        // What the player physically touched wins before timing breaks a tie.
        // This prevents a nearby bar inside the same time window stealing it.
        pairs.sort((a, b) => a.spatial - b.spatial || a.delta - b.delta);
        for (const pair of pairs) {
            if (assignedTouches.has(pair.entry.id) || assignedNotes.has(pair.note)) continue;
            assignedTouches.add(pair.entry.id);
            assignedNotes.add(pair.note);
            this._activateTouchNote(pair.entry, pair.note, songPos);
        }

        for (const entry of entries) {
            if (!assignedTouches.has(entry.id)) this.emptyPresses++;
        }
    }

    _handlePress(touchId, screenX, screenY) {
        this._handlePressBatch([{ id: touchId, x: screenX, y: screenY }]);
    }
    _handleMove(touchId, screenX, screenY) {
        const touch = this.activeTouches.get(touchId);
        if (!touch) return;
        const now = performance.now();
        const songPos = this._getSongPos();
        touch.screenX = screenX;
        touch.screenY = screenY;
        touch.pulse = 1;
        touch.samples.push({ x: screenX, y: screenY, time: now, songTime: songPos });
        touch.samples = touch.samples.filter(sample => now - sample.time <= 220);

        // Holds own their touch until release. Other active fingers can catch a
        // flick without a fresh tap, and every deliberate screen-space
        // direction is valid.
        if (touch.note?.type === 'hold' || touch.samples.length < 2) return;
        const origin = touch.samples[0];
        const dx = screenX - origin.x;
        const dy = screenY - origin.y;
        const gestureDistance = Math.hypot(dx, dy);
        const elapsed = Math.max(0.001, (now - origin.time) / 1000);
        const velocity = gestureDistance / elapsed;
        if (gestureDistance < 18 * this.renderScale || velocity < 180 * this.renderScale) return;

        const candidates = this.notes
            .filter(note => note.type === 'flick' && !note.hit && !note.missed)
            .map(note => ({
                note,
                delta: this._touchPathTimingDelta(touch, note),
                pathHit: this._touchPathHitsFlick(touch, note, 1),
                spatial: this._touchPathHorizontalDistance(touch, note, 1),
            }))
            .filter(candidate => candidate.pathHit)
            .sort((a, b) => a.spatial - b.spatial || a.delta - b.delta);
        if (candidates.length > 0) this._judge(candidates[0].note, candidates[0].delta);
    }

    _handleReleaseById(touchId, cancelled = false) {
        const touch = this.activeTouches.get(touchId);
        if (!touch) return;
        const note = touch.note;
        if (note && note.type === 'hold' && note.holding) {
            const songPos = this._getSongPos();
            if (!cancelled && songPos >= note.endTime - 0.12) {
                this._judge(note, Math.max(0.02, note.holdStartDelta || 0), { silent: true, feedback: false });
            } else {
                this._missNote(note);
            }
        }
        this.activeTouches.delete(touchId);
        this._releasePointerCapture(touchId);
    }

    _checkHeldNotes(songPos) {
        for (const note of this.notes) {
            if (!note.holding || note.hit || note.missed) continue;
            const touch = this.activeTouches.get(note.holdTouchId);
            if (!touch) continue;
            if (songPos >= note.endTime) {
                this._judge(note, Math.max(0.02, note.holdStartDelta || 0), { silent: true, feedback: false });
            }
        }
    }

    _judgmentForDelta(delta) {
        if (delta <= 0.08) return 'perfect';
        if (delta <= 0.12) return 'great';
        return 'good';
    }

    _judge(note, delta, { silent = false, feedback = true } = {}) {
        if (note.hit || note.missed) return;
        note.hit = true;
        note.holding = false;
        note.holdTouchId = null;
        note.pausedHolding = false;
        note.resumeGraceUntil = null;
        for (const touch of this.activeTouches.values()) {
            if (touch.note === note) touch.note = null;
        }
        this.judgedNotes++;

        const judgment = this._judgmentForDelta(delta);
        this.judgments[judgment]++;

        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        if (judgment !== 'perfect') this.allPerfect = false;
        this._recalculateScore();
        if (this.combo > 0 && this.combo % 50 === 0) this.comboFlash = 1;
        this.bgHueShift = 220 + Math.min(this.combo * 0.5, 120);
        this.lineGlow = 1;

        if (!silent) this.audio.playHitSound(judgment);
        if (feedback) {
            this._spawnHitEffect(note, judgment);
            this._spawnParticles(note, judgment);
            this._spawnJudgmentText(judgment, note);
        }
        this.comboPulse = 1;
        this._updateHUD();
    }

    _checkMisses(songPos) {
        for (const note of this.notes) {
            if (note.hit || note.missed) continue;
            if (note.type === 'hold') {
                if (note.pausedHolding) {
                    if (songPos <= note.resumeGraceUntil) continue;
                    note.pausedHolding = false;
                    note.resumeGraceUntil = null;
                    this._missNote(note);
                } else if (!note.holding && this._notePastJudgmentBand(note, songPos)) {
                    this._missNote(note);
                }
            } else if (this._notePastJudgmentBand(note, songPos)) {
                this._missNote(note);
            }
        }
    }

    _missNote(note) {
        if (note.hit || note.missed) return;
        note.missed = true;
        note.holding = false;
        note.holdTouchId = null;
        note.pausedHolding = false;
        note.resumeGraceUntil = null;
        for (const touch of this.activeTouches.values()) {
            if (touch.note === note) touch.note = null;
        }
        this.judgedNotes++;
        this.judgments.miss++;
        this.combo = 0;
        this.fullCombo = false;
        this.allPerfect = false;
        this.bgHueShift = 220;
        this._recalculateScore();
        this._spawnJudgmentText('miss', note);
        this._updateHUD();
    }

    _checkDragNotes(songPos) {
        if (this.activeTouches.size === 0) return;
        const usedTouches = new Set();
        for (const note of this.notes) {
            if (note.hit || note.missed || note.type !== 'drag') continue;
            if (!this._noteInJudgmentBand(note, songPos)) continue;
            const delta = Math.abs(note.time - songPos);
            for (const touch of this.activeTouches.values()) {
                if (usedTouches.has(touch.id) || touch.note?.type === 'hold') continue;
                if (this._touchMatchesNote(touch, note, 1)) {
                    this._judge(note, delta);
                    usedTouches.add(touch.id);
                    break;
                }
            }
        }
    }

    _weightedHits() {
        return this.judgments.perfect + this.judgments.great * 0.72 + this.judgments.good * 0.35;
    }

    _recalculateScore() {
        if (!this.totalNotes) {
            this.score = 0;
            return;
        }
        const accuracyPart = this._weightedHits() / this.totalNotes;
        const comboPart = this.maxCombo / this.totalNotes;
        this.score = Math.round(Math.min(1, accuracyPart * 0.9 + comboPart * 0.1) * 1000000);
    }

    _updateHUD() {
        if (this.onScoreUpdate) {
            const acc = this.judgedNotes > 0 ? (this._weightedHits() / this.judgedNotes * 100) : 100;
            this.onScoreUpdate({ score: this.score, combo: this.combo, accuracy: acc });
        }
    }

    /* ============ 特效 ============ */

    _spawnHitEffect(note, judgment) {
        const colors = { perfect: '#f0ed69', great: '#0ac3ff', good: '#0ac3ff' };
        const color = colors[judgment] || '#ffffff';
        const origin = this._localToScreen(this._noteLocalX(note));
        const ringCount = judgment === 'perfect' ? 2 : 1;
        for (let i = 0; i < ringCount; i++) {
            this.hitEffects.push({
                x: origin.x, y: origin.y, color, radius: 0, maxRadius: (42 + i * 18) * this.renderScale,
                alpha: 1, life: 0.38 + i * 0.08, maxLife: 0.38 + i * 0.08, delay: i * 0.045,
            });
        }
    }

    _spawnParticles(note, judgment) {
        if (this.reducedMotion) return;
        const origin = this._localToScreen(this._noteLocalX(note));
        const count = judgment === 'perfect' ? 14 : judgment === 'great' ? 9 : 6;
        const noteColor = NOTE_TYPE_COLORS[note.type] || NOTE_TYPE_COLORS.tap;
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 / count) * i + Math.random() * 0.4;
            const speed = (70 + Math.random() * 130) * this.renderScale;
            this.particles.push({
                x: origin.x, y: origin.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 45,
                color: i % 4 === 0 ? '#ffffff' : noteColor,
                size: (judgment === 'perfect' && i % 3 === 0 ? 2 : (2 + Math.random() * 3)) * this.renderScale,
                life: 0.42 + Math.random() * 0.25, maxLife: 0.67,
                streak: judgment === 'perfect' && i % 3 === 0,
                angle: angle,
            });
        }
    }

    _spawnJudgmentText(judgment, note) {
        const colors = { perfect: '#f0ed69', great: '#0ac3ff', good: '#0ac3ff', miss: '#ff2050' };
        const texts = { perfect: '完美', great: '优秀', good: '良好', miss: '失误' };
        const origin = note ? this._localToScreen(this._noteLocalX(note)) : { x: this.width / 2, y: this.line.y };
        const existing = this.judgmentTexts[0];
        if (existing) {
            existing.text = texts[judgment];
            existing.color = colors[judgment];
            existing.x = lerp(existing.x, origin.x, 0.58);
            existing.y = lerp(existing.y, origin.y - 30 * this.renderScale, 0.58);
            existing.alpha = Math.max(existing.alpha, 0.35);
            existing.life = 0.52;
            existing.maxLife = 0.52;
            existing.scale = judgment === 'perfect' ? 1.08 : 1;
            this.judgmentTexts.length = 1;
            return;
        }
        this.judgmentTexts.push({
            text: texts[judgment], color: colors[judgment],
            x: origin.x, y: origin.y - 30 * this.renderScale, alpha: 0, life: 0.52, maxLife: 0.52,
            scale: judgment === 'perfect' ? 1.08 : 1,
        });
    }

    _initAmbientParticles() {
        this.ambientParticles = [];
        const count = this.reducedMotion ? 0 : 25;
        for (let i = 0; i < count; i++) {
            this.ambientParticles.push({
                x: Math.random() * this.width,
                y: Math.random() * this.height,
                vy: -(10 + Math.random() * 20),
                size: 1 + Math.random() * 2,
                alpha: 0.1 + Math.random() * 0.2,
                color: ['#8df6ff', '#ff74de', '#fff06a', '#7dffd0'][Math.floor(Math.random() * 4)],
                twinkle: Math.random() * Math.PI * 2,
            });
        }
    }

    _updateAmbientParticles(dt) {
        for (const p of this.ambientParticles) {
            p.y += p.vy * dt;
            p.twinkle += dt * 2;
            if (p.y < -10) { p.y = this.height + 10; p.x = Math.random() * this.width; }
        }
    }

    _updateEffects(dt) {
        for (let i = this.hitEffects.length - 1; i >= 0; i--) {
            const e = this.hitEffects[i];
            if (e.delay > 0) { e.delay -= dt; continue; }
            e.life -= dt;
            const progress = Math.max(0, Math.min(1, 1 - e.life / e.maxLife));
            e.radius = e.maxRadius * (1 - Math.pow(1 - progress, 3));
            e.alpha = Math.pow(Math.max(0, e.life / e.maxLife), 1.7);
            if (e.life <= 0) this.hitEffects.splice(i, 1);
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 250 * this.renderScale * dt;
            p.vx *= Math.exp(-2.2 * dt);
            if (p.life <= 0) this.particles.splice(i, 1);
        }
        for (let i = this.judgmentTexts.length - 1; i >= 0; i--) {
            const t = this.judgmentTexts[i];
            t.life -= dt;
            t.y -= 18 * this.renderScale * dt;
            const progress = Math.max(0, Math.min(1, 1 - t.life / t.maxLife));
            t.alpha = Math.min(1, progress / 0.16) * Math.pow(Math.max(0, t.life / t.maxLife), 1.8);
            if (t.life <= 0) this.judgmentTexts.splice(i, 1);
        }
    }

    /* ============ 渲染 ============ */

    _render() {
        const ctx = this.ctx;
        ctx.save();

        // 1. 背景（屏幕空间）
        this._drawBackground();
        this._drawAmbientParticles();

        // 2. 判定线 + 音符 + 特效（变换空间）
        this._drawJudgeLineScene();

        // Short hit feedback is frozen in screen space.
        this._drawHitEffects();
        this._drawParticles();

        // 3. HUD（屏幕空间）
        this._drawJudgmentTexts();
        this._drawCombo();
        this._drawProgressBar();
        this._drawComboFlash();

        ctx.restore();
    }

    _drawBackground() {
        const ctx = this.ctx;
        const image = this.backgroundImage;

        if (image && image.naturalWidth) {
            const zoom = 1.035 + (this.reducedMotion ? 0 : this.beatPulse * 0.012);
            const scale = Math.max(this.width / image.naturalWidth, this.height / image.naturalHeight) * zoom;
            const drawW = image.naturalWidth * scale;
            const drawH = image.naturalHeight * scale;
            ctx.save();
            ctx.filter = `saturate(${0.76 + this.beatPulse * 0.12}) contrast(1.03)`;
            ctx.drawImage(image, (this.width - drawW) / 2, (this.height - drawH) / 2, drawW, drawH);
            ctx.restore();
        } else {
            const fallback = ctx.createLinearGradient(0, 0, this.width, this.height);
            fallback.addColorStop(0, '#091522');
            fallback.addColorStop(0.5, '#151024');
            fallback.addColorStop(1, '#04070c');
            ctx.fillStyle = fallback;
            ctx.fillRect(0, 0, this.width, this.height);
        }

        const shade = ctx.createLinearGradient(0, 0, 0, this.height);
        shade.addColorStop(0, `rgba(3,5,8,${0.58 - this.beatPulse * 0.05})`);
        shade.addColorStop(0.52, 'rgba(3,5,8,0.52)');
        shade.addColorStop(1, 'rgba(3,5,8,0.7)');
        ctx.fillStyle = shade;
        ctx.fillRect(-10, -10, this.width + 20, this.height + 20);

        const vignette = ctx.createRadialGradient(this.width / 2, this.height / 2, this.height * 0.12, this.width / 2, this.height / 2, this.width * 0.64);
        vignette.addColorStop(0, 'rgba(0,0,0,0)');
        vignette.addColorStop(1, 'rgba(0,0,0,0.5)');
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, this.width, this.height);

        if (this.beatPulse > 0.1) {
            const cx = this.width / 2, cy = this.height / 2;
            const r = 200 + this.beatPulse * 100;
            const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            rg.addColorStop(0, `rgba(255,255,255,${this.beatPulse * 0.04})`);
            rg.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = rg;
            ctx.fillRect(0, 0, this.width, this.height);
        }
    }

    _drawAmbientParticles() {
        const ctx = this.ctx;
        for (const p of this.ambientParticles) {
            const twinkle = (Math.sin(p.twinkle) + 1) * 0.5;
            ctx.save();
            ctx.globalAlpha = p.alpha * (0.5 + twinkle * 0.5);
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    /* ===== 判定线场景渲染（变换空间） ===== */

    _drawJudgeLineScene() {
        const ctx = this.ctx;
        const songPos = this._getSongPos();

        ctx.save();
        ctx.translate(this.line.x, this.line.y);
        ctx.rotate(this.line.angle);
        ctx.globalAlpha = this.line.alpha;

        // 判定线本体
        this._drawLine();

        // Exact touch locations, never quantized to hidden lanes.
        this._drawTouchContacts();

        // 音符
        this._drawNotes(songPos);

        ctx.restore();
    }

    _drawLine() {
        const ctx = this.ctx;
        const pulse = this.beatPulse;
        const glow = this.lineGlow;
        const lw = this.lineWidth;

        // 发光带
        const glowAlpha = 0.08 + pulse * 0.12 + glow * 0.2;
        const bandH = (30 + glow * 20) * this.renderScale;
        const grad = ctx.createLinearGradient(0, -bandH, 0, bandH);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, `rgba(255,255,255,${glowAlpha})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-lw / 2, -bandH, lw, bandH * 2);

        // FC/AP 指示器颜色 (金色=AP, 蓝色=FC, 白色=普通)
        let lineColor = '#ffffff';
        if (this.allPerfect) lineColor = '#f0ed69';
        else if (this.fullCombo) lineColor = '#a2eeff';

        if (this.textures.judgeLine) {
            ctx.save();
            ctx.shadowColor = lineColor;
            ctx.shadowBlur = (8 + pulse * 6 + glow * 15) * this.renderScale;
            ctx.drawImage(this.textures.judgeLine, -lw / 2, -2 * this.renderScale, lw, 4 * this.renderScale);
            ctx.restore();
        } else {
            ctx.save();
            ctx.shadowColor = '#a2eeff';
            ctx.shadowBlur = (8 + pulse * 6 + glow * 15) * this.renderScale;
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 3 * this.renderScale;
            ctx.beginPath();
            ctx.moveTo(-lw / 2, 0);
            ctx.lineTo(lw / 2, 0);
            ctx.stroke();
            ctx.restore();
        }

    }

    _drawTouchContacts() {
        const ctx = this.ctx;
        for (const touch of this.activeTouches.values()) {
            const local = this._screenToLocal(touch.screenX, touch.screenY);
            const radius = (18 + touch.pulse * 12) * this.renderScale;
            const glow = ctx.createRadialGradient(local.x, local.y, 0, local.x, local.y, radius);
            glow.addColorStop(0, `rgba(216,251,255,${0.25 + touch.pulse * 0.2})`);
            glow.addColorStop(1, 'rgba(216,251,255,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(local.x - radius, local.y - radius, radius * 2, radius * 2);
        }
    }

    /* ===== 音符渲染（贴图 + 程序化回退） ===== */

    _drawNotes(songPos) {
        const ctx = this.ctx;
        const visibilityLimit = this.height * 1.18;
        const fadeSpan = this.height * 0.16;

        for (const note of this.notes) {
            if (note.hit || note.missed) continue;
            const type = note.type || 'tap';
            const localX = this._noteLocalX(note);
            let localY = 0;
            let visibilityDistance = 0;

            if (type === 'hold') {
                if (!note.holding && songPos >= note.time) continue;
                const headY = this._noteLocalY(note, songPos);
                const tailY = -(note.endTime - songPos) * this.approachSpeed;
                visibilityDistance = headY * tailY <= 0 ? 0 : Math.min(Math.abs(headY), Math.abs(tailY));
                if (visibilityDistance > visibilityLimit) continue;
                const spawnAlpha = Math.max(0, Math.min(1, (visibilityLimit - visibilityDistance) / fadeSpan));
                ctx.save();
                ctx.globalAlpha *= spawnAlpha;
                this._drawHoldNote(note, localX, songPos);
                ctx.restore();
            } else {
                // A bar exists only on the approach side. Once its center
                // reaches the judgment line it vanishes instead of overshooting
                // and hovering toward the opposite edge.
                if (songPos >= note.time) continue;
                const approachDist = (note.time - songPos) * this.approachSpeed;
                localY = -approachDist;
                visibilityDistance = Math.abs(localY);
                if (visibilityDistance > visibilityLimit) continue;
                const spawnAlpha = Math.max(0, Math.min(1, (visibilityLimit - visibilityDistance) / fadeSpan));

                ctx.save();
                ctx.globalAlpha *= spawnAlpha;
                if (type === 'drag') this._drawDragNote(note, localX, localY, songPos);
                else if (type === 'flick') this._drawFlickNote(note, localX, localY, songPos);
                else this._drawTapNote(note, localX, localY, songPos);
                ctx.restore();
            }
        }
    }

    _drawTapNote(note, x, y, songPos) {
        const ctx = this.ctx;
        const approachGlow = Math.max(0, 1 - Math.abs(note.time - songPos) / 0.5);
        const w = this.noteW;
        const h = this.noteH;

        ctx.save();
        ctx.shadowColor = NOTE_TYPE_COLORS.tap;
        ctx.shadowBlur = (4 + approachGlow * 8) * this.renderScale;

        if (this.textures.tap) {
            ctx.drawImage(this.textures.tap, x - w / 2, y - h / 2, w, h);
        } else {
            const grad = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
            grad.addColorStop(0, 'rgba(53,191,255,.34)');
            grad.addColorStop(0.14, NOTE_TYPE_COLORS.tap);
            grad.addColorStop(0.86, NOTE_TYPE_COLORS.tap);
            grad.addColorStop(1, 'rgba(53,191,255,.34)');
            ctx.fillStyle = grad;
            this._roundRect(x - w / 2, y - h / 2, w, h, 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255,255,255,${0.42 + approachGlow * 0.25})`;
            ctx.fillRect(x - w / 2 + 5, y - h / 2 + 1, w - 10, Math.max(1, h * 0.24));
            ctx.fillStyle = 'rgba(255,255,255,.7)';
            ctx.fillRect(x - w / 2 - 5, y - h / 2 + 1, 2, h - 2);
            ctx.fillRect(x + w / 2 + 3, y - h / 2 + 1, 2, h - 2);
        }
        ctx.restore();
    }

    _drawHoldNote(note, x, songPos) {
        const ctx = this.ctx;
        const rgb = [168, 244, 255];

        const headDist = (note.time - songPos) * this.approachSpeed;
        const tailDist = (note.endTime - songPos) * this.approachSpeed;

        const headY = -headDist;
        const tailY = -tailDist;

        // 可见性检查
        if (headY > this.height * 1.2 && tailY > this.height * 1.2) return;
        if (headY < -this.height * 1.2 && tailY < -this.height * 1.2) return;

        const barStart = note.holding ? 0 : headY;
        const barEnd = tailY;
        const barTop = Math.min(barStart, barEnd);
        const barBottom = Math.max(barStart, barEnd);

        const barH = barBottom - barTop;
        const bw = this.holdW;

        ctx.save();
        ctx.shadowColor = '#a0f0f0';
        ctx.shadowBlur = (note.holding ? 12 : 6) * this.renderScale;

        if (barH > 0) {
            if (this.textures.hold) {
                // 贴图渲染：旋转水平贴图为垂直
                ctx.save();
                ctx.translate(x, (barTop + barBottom) / 2);
                ctx.rotate(Math.PI / 2);
                ctx.drawImage(this.textures.hold, -barH / 2, -bw / 2, barH, bw);
                ctx.restore();
            } else {
                const grad = ctx.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0);
                grad.addColorStop(0, `rgba(${rgb.join(',')}, ${note.holding ? 0.25 : 0.16})`);
                grad.addColorStop(0.5, `rgba(${rgb.join(',')}, ${note.holding ? 0.82 : 0.58})`);
                grad.addColorStop(1, `rgba(${rgb.join(',')}, ${note.holding ? 0.25 : 0.16})`);
                ctx.fillStyle = grad;
                this._roundRect(x - bw / 2, barTop, bw, barH, 2);
                ctx.fill();
                ctx.fillStyle = `rgba(255,255,255,${note.holding ? 0.22 : 0.1})`;
                ctx.fillRect(x - 1, barTop + 1, 2, Math.max(0, barH - 2));
            }
        }

        // 头部
        if (!note.holding && Math.abs(headY) < this.height * 1.1) {
            ctx.shadowBlur = 10 * this.renderScale;
            if (this.textures.holdHead) {
                const hw = this.noteW;
                ctx.drawImage(this.textures.holdHead, x - hw / 2, headY - this.noteH / 2, hw, this.noteH);
            } else {
                const grad = ctx.createLinearGradient(x - this.noteW / 2, headY, x + this.noteW / 2, headY);
                grad.addColorStop(0, 'rgba(168,244,255,.35)');
                grad.addColorStop(0.15, NOTE_TYPE_COLORS.hold);
                grad.addColorStop(0.85, NOTE_TYPE_COLORS.hold);
                grad.addColorStop(1, 'rgba(168,244,255,.35)');
                ctx.fillStyle = grad;
                this._roundRect(x - this.noteW / 2, headY - this.noteH / 2, this.noteW, this.noteH, 2);
                ctx.fill();
            }
        }

        // 尾部
        if (Math.abs(tailY) < this.height * 1.1) {
            ctx.shadowBlur = 8 * this.renderScale;
            if (this.textures.holdEnd) {
                const ew = this.holdW * 0.8;
                ctx.drawImage(this.textures.holdEnd, x - ew / 2, tailY - ew / 2, ew, ew);
            } else {
                ctx.fillStyle = `rgba(${rgb.join(',')}, 0.76)`;
                ctx.fillRect(x - bw * 0.65, tailY - 2, bw * 1.3, 4);
            }
        }

        // 持有时光晕
        if (note.holding) {
            ctx.shadowBlur = 16 * this.renderScale;
            const glowGrad = ctx.createRadialGradient(x, 0, 0, x, 0, 30);
            glowGrad.addColorStop(0, `rgba(${rgb.join(',')}, 0.36)`);
            glowGrad.addColorStop(1, `rgba(${rgb.join(',')}, 0)`);
            ctx.fillStyle = glowGrad;
            ctx.fillRect(x - 30, -30, 60, 60);
        }

        ctx.restore();
    }

    _drawDragNote(note, x, y, songPos) {
        const ctx = this.ctx;
        const approachGlow = Math.max(0, 1 - Math.abs(note.time - songPos) / 0.5);
        const color = NOTE_TYPE_COLORS.drag;
        const w = this.noteW * 0.82;
        const h = Math.max(6, this.noteH * 0.78);

        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = (5 + approachGlow * 9) * this.renderScale;

        if (this.textures.drag) {
            ctx.drawImage(this.textures.drag, x - w / 2, y - h / 2, w, h);
        } else {
            const grad = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
            grad.addColorStop(0, 'rgba(255, 216, 61, 0.35)');
            grad.addColorStop(0.5, color);
            grad.addColorStop(1, 'rgba(255, 216, 61, 0.35)');
            ctx.fillStyle = grad;
            this._roundRect(x - w / 2, y - h / 2, w, h, 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(255,255,255,${0.45 + approachGlow * 0.25})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(x - 9, y - 3);
            ctx.lineTo(x - 4, y);
            ctx.lineTo(x - 9, y + 3);
            ctx.moveTo(x + 4, y - 3);
            ctx.lineTo(x + 9, y);
            ctx.lineTo(x + 4, y + 3);
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawFlickNote(note, x, y, songPos) {
        const ctx = this.ctx;
        const approachGlow = Math.max(0, 1 - Math.abs(note.time - songPos) / 0.5);
        const flickPulse = 1;
        const color = NOTE_TYPE_COLORS.flick;
        const w = this.noteW * 1.08;
        const h = this.noteH;

        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = (6 + approachGlow * 10) * flickPulse * this.renderScale;

        if (this.textures.flick) {
            ctx.drawImage(this.textures.flick, x - w / 2, y - h / 2, w, h);
        } else {
            const grad = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
            grad.addColorStop(0, 'rgba(255,114,222,.3)');
            grad.addColorStop(0.16, color);
            grad.addColorStop(0.84, color);
            grad.addColorStop(1, 'rgba(255,114,222,.3)');
            ctx.fillStyle = grad;
            this._roundRect(x - w / 2, y - h / 2, w, h, 2);
            ctx.fill();
            ctx.save();
            ctx.translate(x, y);
            if (note.side === -1) ctx.rotate(Math.PI);
            ctx.strokeStyle = `rgba(255,255,255,${0.65 * flickPulse})`;
            ctx.lineWidth = 1.6;
            for (let offset = -18; offset <= 18; offset += 12) {
                ctx.beginPath();
                ctx.moveTo(offset - 4, 2);
                ctx.lineTo(offset, -2);
                ctx.lineTo(offset + 4, 2);
                ctx.stroke();
            }
            ctx.restore();
        }
        ctx.restore();
    }

    _drawHitEffects() {
        const ctx = this.ctx;
        for (const e of this.hitEffects) {
            if (e.delay > 0) continue;
            ctx.save();
            ctx.globalAlpha = e.alpha;
            ctx.strokeStyle = e.color;
            ctx.lineWidth = 2 * this.renderScale;
            ctx.shadowColor = e.color;
            ctx.shadowBlur = 14 * this.renderScale;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawParticles() {
        const ctx = this.ctx;
        for (const p of this.particles) {
            const alpha = p.life / p.maxLife;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 8 * this.renderScale;
            if (p.streak) {
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                ctx.fillRect(-1, -p.size * 3, 2, p.size * 6);
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }

    /* ===== 屏幕空间渲染 ===== */

    _drawJudgmentTexts() {
        const ctx = this.ctx;
        for (const t of this.judgmentTexts) {
            ctx.save();
            ctx.globalAlpha = t.alpha;
            ctx.fillStyle = t.color;
            ctx.font = `bold ${22 * this.renderScale * (t.scale || 1)}px "Segoe UI", sans-serif`;
            ctx.textAlign = 'center';
            ctx.shadowColor = t.color;
            ctx.shadowBlur = 9 * this.renderScale;
            ctx.fillText(t.text, t.x, t.y);
            ctx.restore();
        }
    }

    _drawCombo() {
        if (this.combo < 2) return;
        const ctx = this.ctx;
        const scale = 1 + this.comboPulse * 0.35;
        const hue = this.bgHueShift;

        ctx.save();
        ctx.translate(this.width / 2, 50 * this.renderScale);
        ctx.scale(scale, scale);
        ctx.font = `bold ${38 * this.renderScale}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = `hsl(${hue}, 80%, 60%)`;
        ctx.shadowBlur = 20;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(this.combo, 0, 0);
        ctx.font = `bold ${11 * this.renderScale}px "Segoe UI", sans-serif`;
        ctx.fillStyle = `hsla(${hue}, 60%, 70%, 0.7)`;
        ctx.shadowBlur = 8;
        ctx.fillText('连击', 0, 16 * this.renderScale);
        ctx.restore();
    }

    _drawProgressBar() {
        if (this.state !== 'playing' && this.state !== 'ending') return;
        const ctx = this.ctx;
        const songPos = this._getSongPos();
        const totalTime = this.level.chartDurationSec || 60;
        const progress = Math.max(0, Math.min(1, songPos / totalTime));

        const barW = this.width;
        const barH = 3 * this.renderScale;
        const barY = 0;
        const barX = 0;

        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = '#8df6ff';
        ctx.shadowColor = '#8df6ff';
        ctx.shadowBlur = 6;
        ctx.fillRect(barX, barY, barW * progress, barH);
        ctx.restore();
    }

    _drawComboFlash() {
        if (this.reducedMotion) return;
        if (this.comboFlash < 0.01) return;
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = this.comboFlash * 0.25;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
    }

    _roundRect(x, y, w, h, r) {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    /* ============ 结束 ============ */

    _endGame() {
        this.state = 'ended';
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.audio.stopMusic();
        this._clearActiveTouches();

        const accuracy = this.totalNotes > 0 ? this._weightedHits() / this.totalNotes : 0;
        const result = {
            score: this.score,
            maxCombo: this.maxCombo,
            judgments: { ...this.judgments },
            totalNotes: this.totalNotes,
            accuracy,
            emptyPresses: this.emptyPresses,
        };
        result.passed = result.accuracy >= 0.68;
        if (this.onEnd) this.onEnd(result);
    }
}
