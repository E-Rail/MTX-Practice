/**
 * app.js — 应用控制器
 * 大厅渲染 · 进度管理 · 页面切换 · 游戏生命周期
 */

const App = {
    audio: null,
    game: null,
    canvas: null,
    progress: null,
    currentLevelId: null,
    devMode: false,

    /* ============ 初始化 ============ */

    init() {
        this.audio = new AudioEngine();
        this.canvas = document.getElementById('gameCanvas');
        this.game = new RhythmGame(this.canvas, this.audio);

        this._loadProgress();
        this._bindEvents();
        this._renderLobby();
    },

    /* ============ 进度管理 ============ */

    _loadProgress() {
        try {
            const saved = localStorage.getItem('neonRhythm_progress');
            if (saved) {
                this.progress = JSON.parse(saved);
            }
        } catch (e) { /* ignore */ }

        if (!this.progress) {
            this.progress = {
                unlockedLevels: 1, // 初始解锁第1关
                levelData: {},     // { levelId: { score, maxCombo, accuracy, passed } }
            };
        }
        // 确保至少解锁第1关
        if (this.progress.unlockedLevels < 1) this.progress.unlockedLevels = 1;
    },

    _saveProgress() {
        try {
            localStorage.setItem('neonRhythm_progress', JSON.stringify(this.progress));
        } catch (e) { /* ignore */ }
    },

    /* ============ 大厅渲染 ============ */

    _renderLobby() {
        const grid = document.getElementById('levelsGrid');
        grid.innerHTML = '';

        let completedCount = 0;

        for (const level of LEVELS) {
            const unlocked = level.id <= this.progress.unlockedLevels;
            const data = this.progress.levelData[level.id];
            const completed = data && data.passed;
            if (completed) completedCount++;

            const card = document.createElement('div');
            card.className = `level-card ${unlocked ? '' : 'locked'} ${completed ? 'completed' : ''}`;
            card.style.setProperty('--card-color', level.color);

            const stars = Array.from({ length: 5 }, (_, i) =>
                `<span class="diff-star ${i < level.difficulty ? 'active' : ''}">★</span>`
            ).join('');

            card.innerHTML = `
                <div class="level-card-header">
                    <span class="level-number">LEVEL ${String(level.id).padStart(2, '0')}</span>
                    ${unlocked ? '' : '<span class="level-lock">🔒</span>'}
                </div>
                <div class="level-name">${level.name}</div>
                <div class="level-name-en">${level.nameEn} · ${level.bpm} BPM</div>
                <div class="level-difficulty">${stars}</div>
                ${data ? `
                    <div class="level-stats">
                        <div class="stat">
                            <span>最高分</span>
                            <span class="stat-val">${data.score}</span>
                        </div>
                        <div class="stat">
                            <span>命中率</span>
                            <span class="stat-val">${(data.accuracy * 100).toFixed(1)}%</span>
                        </div>
                        <div class="stat">
                            <span>最大连击</span>
                            <span class="stat-val">${data.maxCombo}</span>
                        </div>
                    </div>
                ` : ''}
                <div class="level-desc">${level.description}</div>
            `;

            if (unlocked) {
                card.addEventListener('click', () => this._startLevel(level.id));
            }

            grid.appendChild(card);
        }

        // 总进度
        const totalLevels = LEVELS.length;
        const pct = (completedCount / totalLevels) * 100;
        document.getElementById('overallProgress').style.width = pct + '%';
        document.getElementById('progressText').textContent = `${completedCount} / ${totalLevels}`;
    },

    /* ============ 视图切换 ============ */

    _showView(viewId) {
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.getElementById(viewId).classList.add('active');
    },

    /* ============ 游戏生命周期 ============ */

    async _startLevel(levelId) {
        this.currentLevelId = levelId;
        const level = LEVELS.find(l => l.id === levelId);
        if (!level) return;

        // 初始化音频（需用户交互后）
        this.audio.init();
        this.audio.resume();

        // 显示加载提示
        document.getElementById('levelNameDisplay').textContent = '加载音乐中...';
        this._showView('game');

        // 异步加载音乐文件
        if (level.musicFile) {
            await this.audio.loadMusic(level.musicFile);
        }

        // 显示关卡名
        document.getElementById('levelNameDisplay').textContent =
            `${level.name} · ${level.nameEn}`;

        // 倒计时
        this._showCountdown(level, () => {
            // 设置 HUD 回调
            this.game.onScoreUpdate = (data) => this._updateHUD(data);
            this.game.onEnd = (result) => this._showResults(result);

            // 启动游戏
            this.game.start(level);
            this._updateHUD({ score: 0, combo: 0, accuracy: 100 });
        });
    },

    _showCountdown(level, callback) {
        const overlay = document.getElementById('countdownOverlay');
        let count = 3;
        overlay.textContent = count;
        overlay.classList.add('show');

        const tick = () => {
            count--;
            if (count > 0) {
                overlay.classList.remove('show');
                void overlay.offsetWidth; // reflow
                overlay.textContent = count;
                overlay.classList.add('show');
                setTimeout(tick, 800);
            } else {
                overlay.classList.remove('show');
                void overlay.offsetWidth;
                overlay.textContent = 'GO!';
                overlay.classList.add('show');
                setTimeout(() => {
                    overlay.classList.remove('show');
                    callback();
                }, 600);
            }
        };

        setTimeout(tick, 800);
    },

    _updateHUD(data) {
        document.getElementById('score').textContent = data.score;
        document.getElementById('combo').textContent = data.combo;
        document.getElementById('accuracy').textContent = data.accuracy.toFixed(1) + '%';

        const comboEl = document.getElementById('combo');
        if (data.combo > 0) {
            comboEl.classList.add('pulse');
            setTimeout(() => comboEl.classList.remove('pulse'), 100);
        }
    },

    _showResults(result) {
        // 更新进度
        const levelId = this.currentLevelId;
        const existing = this.progress.levelData[levelId];
        const isNewBest = !existing || result.score > existing.score;

        if (isNewBest) {
            this.progress.levelData[levelId] = {
                score: result.score,
                maxCombo: result.maxCombo,
                accuracy: result.accuracy,
                passed: result.passed,
            };
        }

        // 解锁下一关
        if (result.passed && levelId === this.progress.unlockedLevels && levelId < LEVELS.length) {
            this.progress.unlockedLevels = levelId + 1;
        }

        this._saveProgress();

        // 渲染结果
        const passed = result.passed;
        const title = document.getElementById('resultsTitle');
        title.textContent = passed ? '通关！' : '未达标';
        title.className = passed ? 'pass' : 'fail';

        // 评级
        const grade = this._calcGrade(result.accuracy, result.judgments.miss, result.totalNotes);
        const gradeEl = document.getElementById('resultsGrade');
        gradeEl.textContent = grade;
        gradeEl.className = 'results-grade grade-' + grade;

        document.getElementById('finalScore').textContent = result.score;
        document.getElementById('finalCombo').textContent = result.maxCombo;
        document.getElementById('finalPerfect').textContent = result.judgments.perfect;
        document.getElementById('finalGreat').textContent = result.judgments.great;
        document.getElementById('finalGood').textContent = result.judgments.good;
        document.getElementById('finalMiss').textContent = result.judgments.miss;
        document.getElementById('finalAccuracy').textContent =
            (result.accuracy * 100).toFixed(1) + '%';

        // 按钮
        const nextBtn = document.getElementById('btnNextLevel');
        const isLastLevel = levelId >= LEVELS.length;
        const nextUnlocked = result.passed && levelId < this.progress.unlockedLevels;
        nextBtn.style.display = (nextUnlocked && !isLastLevel) ? '' : 'none';

        this._showView('results');
    },

    _calcGrade(accuracy, misses, total) {
        const missRate = misses / total;
        if (accuracy >= 0.95 && missRate < 0.02) return 'S';
        if (accuracy >= 0.85) return 'A';
        if (accuracy >= 0.70) return 'B';
        if (accuracy >= 0.50) return 'C';
        return 'D';
    },

    /* ============ 开发者模式 ============ */

    _toggleDevMode() {
        this.devMode = !this.devMode;
        const btn = document.getElementById('btnDevMode');
        if (this.devMode) {
            btn.classList.add('active');
            btn.textContent = 'DEV ✓';
            // 解锁全部关卡
            this.progress.unlockedLevels = LEVELS.length;
            this._saveProgress();
            this._renderLobby();
        } else {
            btn.classList.remove('active');
            btn.textContent = 'DEV';
        }
    },

    /* ============ 事件绑定 ============ */

    _bindEvents() {
        // 退出游戏
        document.getElementById('btnBack').addEventListener('click', () => {
            this.game.stop();
            this._showView('lobby');
            this._renderLobby();
        });

        // 重试
        document.getElementById('btnRetry').addEventListener('click', () => {
            this._startLevel(this.currentLevelId);
        });

        // 下一关
        document.getElementById('btnNextLevel').addEventListener('click', () => {
            const nextId = this.currentLevelId + 1;
            if (nextId <= LEVELS.length) {
                this._startLevel(nextId);
            }
        });

        // 返回大厅
        document.getElementById('btnBackToLobby').addEventListener('click', () => {
            this._showView('lobby');
            this._renderLobby();
        });

        // 开发者模式
        document.getElementById('btnDevMode').addEventListener('click', () => {
            this._toggleDevMode();
        });
    },
};

// 启动
document.addEventListener('DOMContentLoaded', () => App.init());
