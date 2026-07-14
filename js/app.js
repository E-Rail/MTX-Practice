/**
 * app.js — LINE//SHIFT application controller
 * Song library · async-safe loading · pause/retry · progress/results
 */

const App = {
    audio: null,
    game: null,
    canvas: null,
    progress: null,
    currentLevelId: null,
    sessionId: 0,
    readySession: null,
    timers: new Set(),
    coverCache: new Map(),

    async init() {
        this.audio = new AudioEngine();
        this.canvas = document.getElementById('gameCanvas');
        this.game = new RhythmGame(this.canvas, this.audio, {});
        this._loadProgress();
        this._bindEvents();
        this._renderLobby();
    },

    /* Progress */

    _loadProgress() {
        try {
            const saved = localStorage.getItem('lineShift_progress_v1');
            if (saved) this.progress = JSON.parse(saved);
        } catch (error) {
            this.progress = null;
        }

        if (!this.progress || typeof this.progress !== 'object') {
            this.progress = { unlockedLevels: LEVELS.length, levelData: {} };
        }
        if (!this.progress.levelData) this.progress.levelData = {};
        // The collection is intentionally open: progression is mastery, not access.
        this.progress.unlockedLevels = LEVELS.length;
    },

    _saveProgress() {
        try {
            localStorage.setItem('lineShift_progress_v1', JSON.stringify(this.progress));
        } catch (error) {
            // Private browsing can reject storage; the game should still run.
        }
    },

    /* Lobby */

    _renderLobby() {
        const grid = document.getElementById('levelsGrid');
        grid.innerHTML = '';
        let completedCount = 0;

        for (const level of LEVELS) {
            const data = this.progress.levelData[level.id];
            const completed = Boolean(data && data.passed);
            if (completed) completedCount++;

            const card = document.createElement('article');
            card.className = `level-card${completed ? ' completed' : ''}`;
            card.style.setProperty('--card-color', level.color);

            const bestScore = data ? this._formatScore(data.score) : '—';
            const bestAccuracy = data ? `${(data.accuracy * 100).toFixed(2)}%` : '新谱面';
            card.innerHTML = `
                <button type="button" aria-label="游玩 ${level.name}">
                    <div class="level-art" style="background-image:url('${level.cover}')">
                        <div class="level-badges">
                            <span class="difficulty-chip">${level.chartTier} ${String(level.rating).padStart(2, '0')}</span>
                            <span class="bpm-chip">${level.bpm} BPM</span>
                        </div>
                    </div>
                    <div class="level-card-body">
                        <span class="level-number">曲目 ${String(level.id).padStart(2, '0')}</span>
                        <h3 class="level-name">${level.name}</h3>
                        <p class="level-name-en">${level.nameEn} · ${level.artist}</p>
                        <p class="level-desc">${level.description}</p>
                        <div class="level-best"><span>最佳 <strong>${bestScore}</strong></span><span>${bestAccuracy}</span></div>
                    </div>
                </button>
            `;

            const select = () => this._setLobbyArt(level.cover);
            card.addEventListener('pointerenter', select);
            card.addEventListener('focusin', select);
            card.querySelector('button').addEventListener('click', () => this._startLevel(level.id));
            grid.appendChild(card);
        }

        const total = LEVELS.length;
        document.getElementById('progressText').textContent = `${completedCount} / ${total}`;
        document.getElementById('overallProgress').style.width = `${(completedCount / total) * 100}%`;
        this._setLobbyArt(LEVELS[0].cover);
    },

    _setLobbyArt(cover) {
        document.getElementById('lobbyBackdrop').style.backgroundImage = `url('${cover}')`;
    },

    /* View/session helpers */

    _showView(viewId) {
        document.querySelectorAll('.view').forEach(view => {
            const active = view.id === viewId;
            view.classList.toggle('active', active);
            view.setAttribute('aria-hidden', String(!active));
            view.inert = !active;
        });
    },

    _focusSoon(elementId) {
        window.requestAnimationFrame(() => document.getElementById(elementId)?.focus());
    },

    _setTimer(callback, delay) {
        const id = window.setTimeout(() => {
            this.timers.delete(id);
            callback();
        }, delay);
        this.timers.add(id);
        return id;
    },

    _clearTimers() {
        for (const timer of this.timers) window.clearTimeout(timer);
        this.timers.clear();
        const overlay = document.getElementById('countdownOverlay');
        overlay.classList.remove('show');
        overlay.textContent = '';
    },

    async _loadCover(path) {
        if (this.coverCache.has(path)) return this.coverCache.get(path);
        const promise = new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = path;
        });
        this.coverCache.set(path, promise);
        return promise;
    },

    /* Game lifecycle */

    async _startLevel(levelId) {
        const level = LEVELS.find(item => item.id === levelId);
        if (!level) return;

        const session = ++this.sessionId;
        this.currentLevelId = levelId;
        this.readySession = null;
        this._clearTimers();
        this.game.stop();

        this.audio.init();
        this.audio.resume();

        document.getElementById('gameBackdrop').style.backgroundImage = `linear-gradient(rgba(0,0,0,.28), rgba(0,0,0,.28)), url('${level.cover}')`;
        document.getElementById('readyCover').style.backgroundImage = `url('${level.cover}')`;
        document.getElementById('readyTitle').textContent = level.name;
        document.getElementById('readyChart').textContent = `${level.chartTier} · 难度 ${String(level.rating).padStart(2, '0')}`;
        document.getElementById('readyMeta').textContent = `${level.nameEn} · ${level.artist}`;
        document.getElementById('readyAudioState').textContent = '正在加载音频';
        document.getElementById('readyStart').disabled = true;
        document.getElementById('readyOverlay').classList.add('active');
        document.getElementById('readyOverlay').setAttribute('aria-hidden', 'false');
        document.getElementById('pauseMenu').classList.remove('active');
        document.getElementById('pauseMenu').setAttribute('aria-hidden', 'true');

        this._applyGameMetadata(level);
        this._updateHUD({ score: 0, combo: 0, accuracy: 100 });
        this._showView('game');
        this.game.resizeToDisplay();
        this._focusSoon('readyBack');

        const [track, coverImage] = await Promise.all([
            this.audio.loadMusic(level.audioFiles),
            this._loadCover(level.cover),
        ]);
        if (session !== this.sessionId) return;

        this.game.setBackground(coverImage);
        const audioState = document.getElementById('readyAudioState');
        if (track && track.isPreferred) {
            audioState.textContent = '原曲音频 · 已就绪';
        } else if (track) {
            const rate = level.bpm / (track.gridBpm || level.bpm);
            const tempoFit = Math.abs(rate - 1) > 0.015 ? ' · 已适配节奏' : '';
            audioState.textContent = `演示音频 · ${track.label}${tempoFit}`;
        } else {
            audioState.textContent = '合成备用音频 · 请添加曲包';
        }

        this.readySession = session;
        document.getElementById('readyStart').disabled = false;
        this._focusSoon('readyStart');
    },

    _applyGameMetadata(level) {
        document.getElementById('levelNameDisplay').textContent = level.name;
        document.getElementById('gameArtist').textContent = `${level.nameEn} · ${level.artist}`;
        document.getElementById('gameChartCode').textContent = `${level.chartTier} ${String(level.rating).padStart(2, '0')}`;
        document.getElementById('pauseSongTitle').textContent = level.name;
    },

    async _beginReadyLevel() {
        const level = LEVELS.find(item => item.id === this.currentLevelId);
        const session = this.readySession;
        if (!level || session !== this.sessionId) return;

        // Re-resume inside the explicit START gesture; browsers may suspend the
        // context again while the song file is decoding on the ready screen.
        // Start both unlock attempts synchronously inside this click. Some
        // embedded preview browsers block Web Audio but allow a media element.
        const contextAttempt = this.audio.resume();
        const mediaAttempt = this.audio.musicBuffer ? this.audio.primeMusic() : Promise.resolve(false);
        const [audioReady, mediaReady] = await Promise.all([contextAttempt, mediaAttempt]);
        if (session !== this.sessionId) return;
        if (!audioReady && !mediaReady) {
            document.getElementById('readyAudioState').textContent = '声音未启用 · 请再次点击开始';
            document.getElementById('readyStart').disabled = false;
            return;
        }
        this.audio.preferMediaElement = !audioReady && mediaReady;
        this.readySession = null;
        document.getElementById('readyStart').disabled = true;
        document.getElementById('readyOverlay').classList.remove('active');
        document.getElementById('readyOverlay').setAttribute('aria-hidden', 'true');
        this._showCountdown(session, () => {
            if (session !== this.sessionId) return;
            this.game.onScoreUpdate = data => this._updateHUD(data);
            this.game.onEnd = result => this._showResults(result);
            this.game.start(level);
            this._focusSoon('game');
            this._updateHUD({ score: 0, combo: 0, accuracy: 100 });
        });
    },

    _showCountdown(session, callback) {
        const overlay = document.getElementById('countdownOverlay');
        const sequence = ['3', '2', '1', '开始'];
        let index = 0;

        const showNext = () => {
            if (session !== this.sessionId) return;
            overlay.classList.remove('show');
            void overlay.offsetWidth;
            overlay.textContent = sequence[index];
            overlay.classList.add('show');
            index++;
            if (index < sequence.length) {
                this._setTimer(showNext, 620);
            } else {
                this._setTimer(() => {
                    overlay.classList.remove('show');
                    callback();
                }, 520);
            }
        };
        showNext();
    },

    _pause() {
        if (this.game.state === 'idle') {
            this._exitToLobby();
            return;
        }
        if (this.game.state !== 'playing') return;
        this.game.pause();
        document.getElementById('pauseMenu').classList.add('active');
        document.getElementById('pauseMenu').setAttribute('aria-hidden', 'false');
        this._focusSoon('btnResume');
    },

    async _resume() {
        if (this.game.state !== 'paused') return;
        await this.game.resume();
        if (this.game.state !== 'playing') return;
        document.getElementById('pauseMenu').classList.remove('active');
        document.getElementById('pauseMenu').setAttribute('aria-hidden', 'true');
        this._focusSoon('game');
    },

    _exitToLobby() {
        this.sessionId++;
        this.readySession = null;
        this.audio.cancelLoad();
        this._clearTimers();
        this.game.stop();
        document.getElementById('readyOverlay').classList.remove('active');
        document.getElementById('readyOverlay').setAttribute('aria-hidden', 'true');
        document.getElementById('pauseMenu').classList.remove('active');
        document.getElementById('pauseMenu').setAttribute('aria-hidden', 'true');
        this._showView('lobby');
        this._renderLobby();
        this._focusSoon('lobbyTitle');
    },

    _updateHUD(data) {
        document.getElementById('score').textContent = this._formatScore(data.score);
        document.getElementById('combo').textContent = `${data.combo || 0} 连击`;
        document.getElementById('accuracy').textContent = `${Number(data.accuracy).toFixed(2)}%`;
    },

    _formatScore(score) {
        return String(Math.max(0, Math.round(score || 0))).padStart(7, '0');
    },

    _showResults(result) {
        const level = LEVELS.find(item => item.id === this.currentLevelId);
        if (!level) return;

        const existing = this.progress.levelData[level.id];
        if (!existing || result.score > existing.score) {
            this.progress.levelData[level.id] = {
                score: result.score,
                maxCombo: result.maxCombo,
                accuracy: result.accuracy,
                passed: result.passed || Boolean(existing && existing.passed),
            };
        } else if (result.passed && !existing.passed) {
            existing.passed = true;
        }
        this._saveProgress();

        document.getElementById('resultsBackdrop').style.backgroundImage = `url('${level.cover}')`;
        document.getElementById('resultsSongTitle').textContent = level.name;
        document.getElementById('resultsKicker').textContent = `${level.chartTier} ${String(level.rating).padStart(2, '0')} · ${level.nameEn}`;
        document.getElementById('resultsTitle').textContent = result.passed ? '曲目完成' : '曲目中断';

        const grade = this._calcGrade(result.accuracy);
        const gradeEl = document.getElementById('resultsGrade');
        gradeEl.textContent = grade;
        gradeEl.className = `results-grade grade-${grade}`;

        document.getElementById('finalScore').textContent = this._formatScore(result.score);
        document.getElementById('finalCombo').textContent = result.maxCombo;
        document.getElementById('finalPerfect').textContent = result.judgments.perfect;
        document.getElementById('finalGreat').textContent = result.judgments.great;
        document.getElementById('finalGood').textContent = result.judgments.good;
        document.getElementById('finalMiss').textContent = result.judgments.miss;
        document.getElementById('finalAccuracy').textContent = `${(result.accuracy * 100).toFixed(2)}%`;

        const next = document.getElementById('btnNextLevel');
        next.disabled = level.id >= LEVELS.length;
        next.textContent = next.disabled ? '已到最后一曲' : '下一曲';
        this._showView('results');
        this._focusSoon('resultsSongTitle');
    },

    _calcGrade(accuracy) {
        if (accuracy >= 0.95) return 'S';
        if (accuracy >= 0.87) return 'A';
        if (accuracy >= 0.75) return 'B';
        if (accuracy >= 0.62) return 'C';
        return 'D';
    },

    /* Events */

    _bindEvents() {
        document.getElementById('readyStart').addEventListener('click', () => this._beginReadyLevel());
        document.getElementById('readyBack').addEventListener('click', () => this._exitToLobby());
        document.getElementById('btnPause').addEventListener('click', () => this._pause());
        document.getElementById('btnResume').addEventListener('click', () => this._resume());
        document.getElementById('btnBack').addEventListener('click', () => this._exitToLobby());

        document.getElementById('btnRetryPause').addEventListener('click', () => {
            const id = this.currentLevelId;
            document.getElementById('pauseMenu').classList.remove('active');
            this._startLevel(id);
        });

        document.getElementById('btnRetry').addEventListener('click', () => this._startLevel(this.currentLevelId));
        document.getElementById('btnNextLevel').addEventListener('click', () => {
            const next = this.currentLevelId + 1;
            if (next <= LEVELS.length) this._startLevel(next);
        });
        document.getElementById('btnBackToLobby').addEventListener('click', () => this._exitToLobby());

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) return;
            if (this.game.state === 'playing') this._pause();
            else if (document.getElementById('game').classList.contains('active') &&
                     !document.getElementById('readyOverlay').classList.contains('active')) {
                this._exitToLobby();
            }
        });

        window.addEventListener('resize', () => {
            if (!document.getElementById('game').classList.contains('active')) return;
            const previousWidth = this.canvas.width;
            const wasPlaying = this.game.state === 'playing';
            this.game.resizeToDisplay();
            const materialReflow = Math.abs(this.canvas.width - previousWidth) > previousWidth * 0.12;
            // Mobile address bars emit small resize events during play. Only a
            // real orientation/layout change should interrupt active touches.
            if (wasPlaying && materialReflow) this._pause();
        });

    },
};

document.addEventListener('DOMContentLoaded', () => App.init());
