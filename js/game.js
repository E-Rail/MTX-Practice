/**
 * game.js — 节奏游戏引擎 (Phigros 风格视觉)
 * Canvas 渲染 · 判定系统 · 连击 · 视觉特效 · 音乐文件播放
 */

class RhythmGame {
    constructor(canvas, audio) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.audio = audio;

        this.width = canvas.width;
        this.height = canvas.height;
        this.laneCount = 4;
        this.laneWidth = this.width / this.laneCount;
        this.hitLineY = this.height - 110;

        // 状态
        this.state = 'idle';
        this.level = null;
        this.songStartTime = 0;
        this.approachTime = 2.0;
        this.useMusicFile = false;

        // 音符
        this.notes = [];
        this.nextAudioIdx = 0;
        this.audioQueue = [];

        // 输入
        this.keyPressed = [false, false, false, false];
        this.keyGlow = [0, 0, 0, 0];
        this.laneFlash = [0, 0, 0, 0];

        // 分数
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.judgments = { perfect: 0, great: 0, good: 0, miss: 0 };
        this.totalNotes = 0;
        this.judgedNotes = 0;
        this.emptyPresses = 0;

        // Phigros 特效
        this.hitEffects = [];
        this.particles = [];
        this.judgmentTexts = [];
        this.comboPulse = 0;
        this.shakeIntensity = 0;
        this.comboFlash = 0;
        this.beatPulse = 0;
        this.bgHueShift = 220; // HSL hue
        this.ambientParticles = [];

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

    start(level) {
        this.level = level;
        this.approachTime = level.approachTime;
        this.state = 'playing';

        // 复制音符
        this.notes = level.melody.map(n => ({ ...n, hit: false, missed: false }));
        this.totalNotes = this.notes.length;
        this.judgedNotes = 0;
        this.emptyPresses = 0;

        // 判断是否使用音乐文件
        if (this.audio.musicBuffer) {
            this.useMusicFile = true;
        } else {
            this.useMusicFile = false;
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

        // 重置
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
        this.laneFlash = [0, 0, 0, 0];

        // 设置开始时间
        const leadTime = this.approachTime + 0.5;
        this.songStartTime = this.audio.ctx.currentTime + leadTime;

        // 播放音乐文件
        if (this.useMusicFile) {
            this.audio.playMusic(this.songStartTime);
        }

        // 开始循环
        this.lastFrame = performance.now();
        this._loop();
    }

    stop() {
        this.state = 'idle';
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.audio.stopMusic();
    }

    /* ============ 游戏循环 ============ */

    _loop() {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
        this.lastFrame = now;

        if (this.state === 'playing') {
            this._update(dt);
        } else if (this.state === 'ending') {
            this._updateEnding(dt);
        }
        this._render();

        if (this.state !== 'idle') {
            this.rafId = requestAnimationFrame(() => this._loop());
        }
    }

    _update(dt) {
        const songPos = this.audio.ctx.currentTime - this.songStartTime;

        // 调度音频（仅合成模式）
        if (!this.useMusicFile) {
            this._scheduleAudio(songPos);
        }

        // 节拍脉冲
        const bpm = this.level.bpm;
        const beatPos = songPos * (bpm / 60);
        const beatPhase = beatPos - Math.floor(beatPos);
        this.beatPulse = Math.pow(1 - beatPhase, 2.5);

        // 按键光效衰减
        for (let i = 0; i < 4; i++) {
            this.keyGlow[i] *= 0.85;
            this.laneFlash[i] *= 0.82;
        }

        // 更新特效
        this._updateEffects(dt);
        this._updateAmbientParticles(dt);

        // 屏幕震动衰减
        this.shakeIntensity *= 0.85;
        this.comboFlash *= 0.88;
        this.comboPulse *= 0.9;

        // 检查漏掉的音符
        this._checkMisses(songPos);

        // 检查游戏结束
        if (this.judgedNotes >= this.totalNotes && this.judgmentTexts.length === 0) {
            this.state = 'ending';
            setTimeout(() => {
                if (this.state === 'ending') this._endGame();
            }, 1000);
        }
    }

    _updateEnding(dt) {
        for (let i = 0; i < 4; i++) {
            this.keyGlow[i] *= 0.85;
            this.laneFlash[i] *= 0.82;
        }
        this._updateEffects(dt);
        this._updateAmbientParticles(dt);
        this.shakeIntensity *= 0.85;
        this.comboFlash *= 0.88;
        this.comboPulse *= 0.9;
        this.beatPulse *= 0.9;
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

    /* ============ 输入处理 ============ */

    _setupInput() {
        const keyMap = { 'd': 0, 'f': 1, 'j': 2, 'k': 3 };

        document.addEventListener('keydown', (e) => {
            if (this.state !== 'playing') return;
            const lane = keyMap[e.key.toLowerCase()];
            if (lane !== undefined && !e.repeat) {
                this._handleHit(lane);
            }
        });

        const handlePointer = (e) => {
            if (this.state !== 'playing') return;
            const rect = this.canvas.getBoundingClientRect();
            const scale = this.canvas.width / rect.width;
            const x = (e.clientX - rect.left) * scale;
            const lane = Math.floor(x / this.laneWidth);
            if (lane >= 0 && lane < 4) {
                this._handleHit(lane);
                e.preventDefault();
            }
        };

        this.canvas.addEventListener('touchstart', (e) => {
            for (const touch of e.changedTouches) {
                handlePointer(touch);
            }
            e.preventDefault();
        }, { passive: false });

        this.canvas.addEventListener('mousedown', handlePointer);

        document.querySelectorAll('.lane-key').forEach(el => {
            const lane = parseInt(el.dataset.lane);
            el.addEventListener('touchstart', (e) => {
                if (this.state === 'playing') this._handleHit(lane);
                e.preventDefault();
            }, { passive: false });
            el.addEventListener('mousedown', () => {
                if (this.state === 'playing') this._handleHit(lane);
            });
        });
    }

    _handleHit(lane) {
        this.keyPressed[lane] = true;
        this.keyGlow[lane] = 1.0;

        const keyEl = document.querySelector(`.lane-key[data-lane="${lane}"]`);
        if (keyEl) {
            keyEl.classList.add('pressed');
            setTimeout(() => keyEl.classList.remove('pressed'), 100);
        }

        const songPos = this.audio.ctx.currentTime - this.songStartTime;

        // 找到该轨道上最近的未命中音符
        let bestNote = null;
        let bestDelta = Infinity;

        for (const note of this.notes) {
            if (note.hit || note.missed) continue;
            if (note.lane !== lane) continue;
            const delta = Math.abs(note.time - songPos);
            if (delta < bestDelta) {
                bestDelta = delta;
                bestNote = note;
            }
        }

        if (bestNote && bestDelta < 0.18) {
            this._judge(bestNote, bestDelta);
        } else {
            // Bug 修复: 空按 = miss，打断连击
            this.combo = 0;
            this.emptyPresses++;
            this.shakeIntensity = Math.max(this.shakeIntensity, 2);
            this._spawnJudgmentText('miss');
            this._spawnEmptyPressEffect(lane);
            this._updateHUD();
        }
    }

    _judge(note, delta) {
        note.hit = true;
        this.judgedNotes++;

        let judgment;
        let baseScore;

        if (delta < 0.05) {
            judgment = 'perfect';
            baseScore = 300;
            this.judgments.perfect++;
            this.shakeIntensity = 5;
        } else if (delta < 0.1) {
            judgment = 'great';
            baseScore = 200;
            this.judgments.great++;
            this.shakeIntensity = 3;
        } else {
            judgment = 'good';
            baseScore = 100;
            this.judgments.good++;
            this.shakeIntensity = 1;
        }

        // 连击加成
        this.combo++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        const comboBonus = Math.min(this.combo * 0.01, 1.0);
        this.score += Math.floor(baseScore * (1 + comboBonus));

        // 连击里程碑闪光
        if (this.combo > 0 && this.combo % 50 === 0) {
            this.comboFlash = 1.0;
        }

        // 背景色随连击偏移
        this.bgHueShift = 220 + Math.min(this.combo * 0.5, 120);

        // 轨道闪光
        this.laneFlash[note.lane] = 1.0;

        // 音效
        this.audio.playHitSound(judgment);

        // 视觉特效
        this._spawnHitEffect(note.lane, judgment);
        this._spawnParticles(note.lane, judgment);
        this._spawnJudgmentText(judgment);

        this.comboPulse = 1.0;
        this._updateHUD();
    }

    _checkMisses(songPos) {
        for (const note of this.notes) {
            if (note.hit || note.missed) continue;
            if (songPos - note.time > 0.18) {
                note.missed = true;
                this.judgedNotes++;
                this.judgments.miss++;
                this.combo = 0;
                this.bgHueShift = 220;
                this._spawnJudgmentText('miss');
                this._updateHUD();
            }
        }
    }

    _updateHUD() {
        if (this.onScoreUpdate) {
            // 准确率 = (perfect + great + good) / 已判定音符
            const hits = this.judgments.perfect + this.judgments.great + this.judgments.good;
            const acc = this.judgedNotes > 0 ? (hits / this.judgedNotes * 100) : 100;
            this.onScoreUpdate({
                score: this.score,
                combo: this.combo,
                accuracy: acc,
            });
        }
    }

    /* ============ 特效 ============ */

    _spawnHitEffect(lane, judgment) {
        const colors = {
            perfect: '#ffee00',
            great: '#00ff88',
            good: '#00f0ff',
        };
        const color = colors[judgment] || '#ffffff';
        const ringCount = judgment === 'perfect' ? 3 : judgment === 'great' ? 2 : 1;

        for (let i = 0; i < ringCount; i++) {
            this.hitEffects.push({
                lane,
                color,
                radius: 0,
                maxRadius: 50 + i * 20,
                alpha: 1,
                life: 0.45 + i * 0.1,
                maxLife: 0.45 + i * 0.1,
                delay: i * 0.05,
            });
        }
    }

    _spawnEmptyPressEffect(lane) {
        this.hitEffects.push({
            lane,
            color: '#ff2050',
            radius: 0,
            maxRadius: 35,
            alpha: 0.5,
            life: 0.25,
            maxLife: 0.25,
            delay: 0,
        });
    }

    _spawnParticles(lane, judgment) {
        const cx = lane * this.laneWidth + this.laneWidth / 2;
        const cy = this.hitLineY;
        const color = LANE_COLORS[lane];
        const count = judgment === 'perfect' ? 20 : judgment === 'great' ? 14 : 8;

        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 / count) * i + Math.random() * 0.4;
            const speed = 100 + Math.random() * 180;
            const isStreak = judgment === 'perfect' && i % 3 === 0;

            this.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 80,
                color: i % 4 === 0 ? '#ffffff' : color,
                size: isStreak ? 2 : (3 + Math.random() * 4),
                life: 0.5 + Math.random() * 0.4,
                maxLife: 0.9,
                streak: isStreak,
                angle: angle,
            });
        }
    }

    _spawnJudgmentText(judgment) {
        const colors = {
            perfect: '#ffee00',
            great: '#00ff88',
            good: '#00f0ff',
            miss: '#ff2050',
        };
        const texts = {
            perfect: 'PERFECT',
            great: 'GREAT',
            good: 'GOOD',
            miss: 'MISS',
        };
        this.judgmentTexts.push({
            text: texts[judgment],
            color: colors[judgment],
            y: this.hitLineY - 45,
            alpha: 1,
            life: 0.7,
            maxLife: 0.7,
            scale: judgment === 'perfect' ? 1.3 : 1.0,
        });
    }

    _initAmbientParticles() {
        this.ambientParticles = [];
        for (let i = 0; i < 25; i++) {
            this.ambientParticles.push({
                x: Math.random() * this.width,
                y: Math.random() * this.height,
                vy: -(10 + Math.random() * 20),
                size: 1 + Math.random() * 2,
                alpha: 0.1 + Math.random() * 0.2,
                color: LANE_COLORS[Math.floor(Math.random() * 4)],
                twinkle: Math.random() * Math.PI * 2,
            });
        }
    }

    _updateAmbientParticles(dt) {
        for (const p of this.ambientParticles) {
            p.y += p.vy * dt;
            p.twinkle += dt * 2;
            if (p.y < -10) {
                p.y = this.height + 10;
                p.x = Math.random() * this.width;
            }
        }
    }

    _updateEffects(dt) {
        // 命中圆环
        for (let i = this.hitEffects.length - 1; i >= 0; i--) {
            const e = this.hitEffects[i];
            if (e.delay > 0) {
                e.delay -= dt;
                continue;
            }
            e.life -= dt;
            e.radius = e.maxRadius * (1 - e.life / e.maxLife);
            e.alpha = e.life / e.maxLife;
            if (e.life <= 0) this.hitEffects.splice(i, 1);
        }

        // 粒子
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 250 * dt;
            p.vx *= 0.97;
            if (p.life <= 0) this.particles.splice(i, 1);
        }

        // 判定文字
        for (let i = this.judgmentTexts.length - 1; i >= 0; i--) {
            const t = this.judgmentTexts[i];
            t.life -= dt;
            t.y -= 35 * dt;
            t.alpha = t.life / t.maxLife;
            if (t.life <= 0) this.judgmentTexts.splice(i, 1);
        }
    }

    /* ============ 渲染 ============ */

    _render() {
        const ctx = this.ctx;

        ctx.save();

        // 屏幕震动
        if (this.shakeIntensity > 0.1) {
            const sx = (Math.random() - 0.5) * this.shakeIntensity;
            const sy = (Math.random() - 0.5) * this.shakeIntensity;
            ctx.translate(sx, sy);
        }

        // 背景
        this._drawBackground();

        // 环境粒子
        this._drawAmbientParticles();

        // 轨道
        this._drawLanes();

        // 音符拖尾
        this._drawNoteTrails();

        // 判定线
        this._drawHitLine();

        // 轨道闪光
        this._drawLaneFlash();

        // 按键光效
        this._drawKeyGlow();

        // 音符
        this._drawNotes();

        // 命中圆环
        this._drawHitEffects();

        // 粒子
        this._drawParticles();

        // 判定文字
        this._drawJudgmentTexts();

        // 连击数
        this._drawCombo();

        // 连击里程碑闪光
        this._drawComboFlash();

        ctx.restore();
    }

    _drawBackground() {
        const ctx = this.ctx;
        // 随连击变化的渐变背景
        const hue = this.bgHueShift;
        const pulse = this.beatPulse * 0.15;

        const grad = ctx.createLinearGradient(0, 0, 0, this.height);
        grad.addColorStop(0, `hsl(${hue}, 40%, ${4 + pulse * 100}%)`);
        grad.addColorStop(0.5, `hsl(${hue + 20}, 35%, ${3 + pulse * 100}%)`);
        grad.addColorStop(1, `hsl(${hue - 10}, 30%, ${2 + pulse * 100}%)`);
        ctx.fillStyle = grad;
        ctx.fillRect(-10, -10, this.width + 20, this.height + 20);

        // 节拍脉冲光晕
        if (this.beatPulse > 0.1) {
            const cx = this.width / 2;
            const cy = this.height / 2;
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
            const alpha = p.alpha * (0.5 + twinkle * 0.5);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    _drawLanes() {
        const ctx = this.ctx;
        for (let i = 0; i < this.laneCount; i++) {
            const x = i * this.laneWidth;
            const rgb = LANE_COLORS_RGB[i];
            const grad = ctx.createLinearGradient(0, 0, 0, this.height);
            grad.addColorStop(0, 'rgba(255,255,255,0.005)');
            grad.addColorStop(0.6, `rgba(${rgb.join(',')}, 0.02)`);
            grad.addColorStop(1, `rgba(${rgb.join(',')}, 0.06)`);
            ctx.fillStyle = grad;
            ctx.fillRect(x, 0, this.laneWidth, this.height);

            if (i > 0) {
                ctx.strokeStyle = 'rgba(255,255,255,0.05)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, this.height);
                ctx.stroke();
            }
        }
    }

    _drawNoteTrails() {
        if (this.state !== 'playing' && this.state !== 'ending') return;
        const ctx = this.ctx;
        const songPos = this.audio.ctx.currentTime - this.songStartTime;

        for (const note of this.notes) {
            if (note.hit || note.missed) continue;
            const timeUntilHit = note.time - songPos;
            if (timeUntilHit > this.approachTime || timeUntilHit < -0.3) continue;

            const progress = 1 - (timeUntilHit / this.approachTime);
            const y = progress * this.hitLineY;
            const cx = note.lane * this.laneWidth + this.laneWidth / 2;
            const rgb = LANE_COLORS_RGB[note.lane];

            // 拖尾渐变
            const trailLen = 50;
            const trailGrad = ctx.createLinearGradient(0, y - trailLen, 0, y);
            trailGrad.addColorStop(0, `rgba(${rgb.join(',')}, 0)`);
            trailGrad.addColorStop(1, `rgba(${rgb.join(',')}, 0.15)`);
            ctx.fillStyle = trailGrad;
            ctx.fillRect(cx - this.laneWidth * 0.32, y - trailLen, this.laneWidth * 0.64, trailLen);
        }
    }

    _drawHitLine() {
        const ctx = this.ctx;
        const pulse = this.beatPulse;

        // 判定线发光带
        const glowAlpha = 0.06 + pulse * 0.1;
        const grad = ctx.createLinearGradient(0, this.hitLineY - 25, 0, this.hitLineY + 25);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, `rgba(255,255,255,${glowAlpha})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, this.hitLineY - 25, this.width, 50);

        // 判定线
        ctx.strokeStyle = `rgba(255,255,255,${0.25 + pulse * 0.2})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, this.hitLineY);
        ctx.lineTo(this.width, this.hitLineY);
        ctx.stroke();

        // 判定区圆圈（随节拍脉动）
        for (let i = 0; i < this.laneCount; i++) {
            const cx = i * this.laneWidth + this.laneWidth / 2;
            const r = 26 + pulse * 4;
            ctx.strokeStyle = `rgba(${LANE_COLORS_RGB[i].join(',')}, ${0.35 + pulse * 0.2})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, this.hitLineY, r, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    _drawLaneFlash() {
        const ctx = this.ctx;
        for (let i = 0; i < 4; i++) {
            if (this.laneFlash[i] > 0.01) {
                const alpha = this.laneFlash[i];
                const rgb = LANE_COLORS_RGB[i];
                // 整条轨道闪光
                const grad = ctx.createLinearGradient(0, 0, 0, this.hitLineY);
                grad.addColorStop(0, `rgba(${rgb.join(',')}, 0)`);
                grad.addColorStop(1, `rgba(${rgb.join(',')}, ${alpha * 0.15})`);
                ctx.fillStyle = grad;
                ctx.fillRect(i * this.laneWidth, 0, this.laneWidth, this.hitLineY);
            }
        }
    }

    _drawKeyGlow() {
        const ctx = this.ctx;
        for (let i = 0; i < 4; i++) {
            if (this.keyGlow[i] > 0.01) {
                const alpha = this.keyGlow[i];
                const rgb = LANE_COLORS_RGB[i];
                const grad = ctx.createLinearGradient(0, this.hitLineY, 0, this.height);
                grad.addColorStop(0, `rgba(${rgb.join(',')}, ${alpha * 0.5})`);
                grad.addColorStop(1, `rgba(${rgb.join(',')}, 0)`);
                ctx.fillStyle = grad;
                ctx.fillRect(i * this.laneWidth, this.hitLineY - 10, this.laneWidth, this.height - this.hitLineY + 10);
            }
        }
    }

    _drawNotes() {
        if (this.state !== 'playing' && this.state !== 'ending') return;
        const ctx = this.ctx;
        const songPos = this.audio.ctx.currentTime - this.songStartTime;

        for (const note of this.notes) {
            if (note.hit || note.missed) continue;

            const timeUntilHit = note.time - songPos;
            if (timeUntilHit > this.approachTime || timeUntilHit < -0.3) continue;

            const progress = 1 - (timeUntilHit / this.approachTime);
            const y = progress * this.hitLineY;

            // 接近判定线时增大发光
            const approachGlow = Math.max(0, 1 - timeUntilHit / 0.5);
            const noteSize = 1 + approachGlow * 0.15;

            const cx = note.lane * this.laneWidth + this.laneWidth / 2;
            const w = this.laneWidth * 0.72 * noteSize;
            const h = 22 * noteSize;
            const rgb = LANE_COLORS_RGB[note.lane];

            ctx.save();
            ctx.shadowColor = LANE_COLORS[note.lane];
            ctx.shadowBlur = 12 + approachGlow * 15;

            // 主体渐变
            const grad = ctx.createLinearGradient(cx - w/2, y, cx + w/2, y);
            grad.addColorStop(0, `rgba(${rgb.join(',')}, 0.5)`);
            grad.addColorStop(0.5, LANE_COLORS[note.lane]);
            grad.addColorStop(1, `rgba(${rgb.join(',')}, 0.5)`);
            ctx.fillStyle = grad;
            this._roundRect(cx - w/2, y - h/2, w, h, 8);
            ctx.fill();

            // 高光
            ctx.fillStyle = `rgba(255,255,255,${0.3 + approachGlow * 0.2})`;
            this._roundRect(cx - w/2 + 4, y - h/2 + 3, w - 8, 4, 2);
            ctx.fill();

            // 边缘描边
            ctx.strokeStyle = `rgba(255,255,255,${0.2 + approachGlow * 0.3})`;
            ctx.lineWidth = 1;
            this._roundRect(cx - w/2, y - h/2, w, h, 8);
            ctx.stroke();

            ctx.restore();
        }
    }

    _drawHitEffects() {
        const ctx = this.ctx;
        for (const e of this.hitEffects) {
            if (e.delay > 0) continue;
            const cx = e.lane * this.laneWidth + this.laneWidth / 2;
            ctx.save();
            ctx.globalAlpha = e.alpha;
            ctx.strokeStyle = e.color;
            ctx.lineWidth = 3;
            ctx.shadowColor = e.color;
            ctx.shadowBlur = 20;
            ctx.beginPath();
            ctx.arc(cx, this.hitLineY, e.radius, 0, Math.PI * 2);
            ctx.stroke();

            // 内圈
            if (e.radius > 15) {
                ctx.lineWidth = 1.5;
                ctx.globalAlpha = e.alpha * 0.5;
                ctx.beginPath();
                ctx.arc(cx, this.hitLineY, e.radius * 0.6, 0, Math.PI * 2);
                ctx.stroke();
            }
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
            ctx.shadowBlur = 8;

            if (p.streak) {
                // 光束粒子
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

    _drawJudgmentTexts() {
        const ctx = this.ctx;
        for (const t of this.judgmentTexts) {
            ctx.save();
            ctx.globalAlpha = t.alpha;
            ctx.fillStyle = t.color;
            ctx.font = `bold ${22 * (t.scale || 1)}px "Segoe UI", sans-serif`;
            ctx.textAlign = 'center';
            ctx.shadowColor = t.color;
            ctx.shadowBlur = 12;
            ctx.fillText(t.text, this.width / 2, t.y);
            ctx.restore();
        }
    }

    _drawCombo() {
        if (this.combo < 2) return;
        const ctx = this.ctx;
        const scale = 1 + this.comboPulse * 0.35;
        const hue = this.bgHueShift;

        ctx.save();
        ctx.translate(this.width / 2, this.hitLineY - 85);
        ctx.scale(scale, scale);

        // 连击数字
        ctx.font = 'bold 38px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = `hsl(${hue}, 80%, 60%)`;
        ctx.shadowBlur = 20;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(this.combo, 0, 0);

        // COMBO 标签
        ctx.font = 'bold 11px "Segoe UI", sans-serif';
        ctx.fillStyle = `hsla(${hue}, 60%, 70%, 0.7)`;
        ctx.shadowBlur = 8;
        ctx.fillText('COMBO', 0, 16);
        ctx.restore();
    }

    _drawComboFlash() {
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

        // 准确率 = (perfect + great + good) / 总音符数
        const hits = this.judgments.perfect + this.judgments.great + this.judgments.good;
        const result = {
            score: this.score,
            maxCombo: this.maxCombo,
            judgments: { ...this.judgments },
            totalNotes: this.totalNotes,
            accuracy: this.totalNotes > 0 ? hits / this.totalNotes : 0,
            emptyPresses: this.emptyPresses,
        };
        result.passed = result.accuracy >= 2/3;

        if (this.onEnd) this.onEnd(result);
    }
}
