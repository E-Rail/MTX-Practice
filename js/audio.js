/**
 * audio.js — Web Audio 合成引擎
 * 负责旋律、贝斯、鼓点的实时合成与调度
 */

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.compressor = null;
        this.initialized = false;
    }

    /** 初始化音频上下文（需在用户交互后调用） */
    init() {
        if (this.initialized) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -12;
        this.compressor.ratio.value = 4;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.28;

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        this.initialized = true;
    }

    /** 恢复被浏览器挂起的音频上下文 */
    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    /**
     * 播放一个旋律音符
     * @param {number} freq   频率
     * @param {number} when   调度时间（ctx.currentTime 基准）
     * @param {number} dur    持续秒数
     * @param {string} wave   波形 'sine'|'triangle'|'square'|'sawtooth'
     */
    playNote(freq, when, dur, wave = 'triangle') {
        if (!this.ctx) return;
        const t = Math.max(when, this.ctx.currentTime);

        // 主振荡器
        const osc = this.ctx.createOscillator();
        osc.type = wave;
        osc.frequency.value = freq;

        // 谐波振荡器（八度上 + 五度，增加亮度）
        const osc2 = this.ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.value = freq * 2;

        const gain = this.ctx.createGain();
        const gain2 = this.ctx.createGain();

        // ADSR 包络
        const attack = 0.008;
        const decay = 0.06;
        const sustainLevel = 0.35;
        const release = 0.08;

        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.45, t + attack);
        gain.gain.exponentialRampToValueAtTime(sustainLevel, t + attack + decay);
        gain.gain.setValueAtTime(sustainLevel, t + dur - release);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        gain2.gain.setValueAtTime(0, t);
        gain2.gain.linearRampToValueAtTime(0.12, t + attack);
        gain2.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(gain);
        osc2.connect(gain2);
        gain.connect(this.masterGain);
        gain2.connect(this.masterGain);

        osc.start(t);
        osc.stop(t + dur + 0.05);
        osc2.start(t);
        osc2.stop(t + dur + 0.05);
    }

    /** 播放贝斯音 */
    playBass(freq, when, dur) {
        if (!this.ctx) return;
        const t = Math.max(when, this.ctx.currentTime);

        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 400;
        filter.Q.value = 3;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.3, t + 0.01);
        gain.gain.setValueAtTime(0.3, t + dur * 0.7);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(t);
        osc.stop(t + dur + 0.05);
    }

    /** 播放底鼓 */
    playKick(when) {
        if (!this.ctx) return;
        const t = Math.max(when, this.ctx.currentTime);

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, t);
        osc.frequency.exponentialRampToValueAtTime(0.01, t + 0.12);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.5, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(t);
        osc.stop(t + 0.2);
    }

    /** 播放军鼓（噪声爆发） */
    playSnare(when) {
        if (!this.ctx) return;
        const t = Math.max(when, this.ctx.currentTime);

        const bufferSize = this.ctx.sampleRate * 0.15;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 1000;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        noise.start(t);
        noise.stop(t + 0.15);
    }

    /** 播放踩镲 */
    playHat(when) {
        if (!this.ctx) return;
        const t = Math.max(when, this.ctx.currentTime);

        const bufferSize = this.ctx.sampleRate * 0.05;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 6000;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        noise.start(t);
        noise.stop(t + 0.06);
    }

    /** 播放命中音效 */
    playHitSound(judgment) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        const freqs = { perfect: 880, great: 660, good: 440 };
        const freq = freqs[judgment] || 440;

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(t);
        osc.stop(t + 0.1);
    }

    /* ============ 音乐文件播放 ============ */

    /**
     * 异步加载音乐文件并解码为 AudioBuffer
     * @param {string} url 音乐文件 URL
     */
    async loadMusic(url) {
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const arrayBuffer = await response.arrayBuffer();
            this.musicBuffer = await this.ctx.decodeAudioData(arrayBuffer);
        } catch (e) {
            console.warn('Failed to load music file:', url, e);
            this.musicBuffer = null;
        }
    }

    /**
     * 在指定时间播放已加载的音乐
     * @param {number} when 开始时间（ctx.currentTime 基准）
     */
    playMusic(when) {
        if (!this.musicBuffer) return;
        this.stopMusic();

        this.musicSource = this.ctx.createBufferSource();
        this.musicSource.buffer = this.musicBuffer;

        const gain = this.ctx.createGain();
        gain.gain.value = 0.55;

        this.musicSource.connect(gain);
        gain.connect(this.masterGain);

        const t = Math.max(when, this.ctx.currentTime);
        this.musicSource.start(t);
    }

    /** 停止音乐播放 */
    stopMusic() {
        if (this.musicSource) {
            try { this.musicSource.stop(); } catch (e) { /* already stopped */ }
            this.musicSource = null;
        }
    }
}
