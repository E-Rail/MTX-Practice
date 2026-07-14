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
        this.musicBuffer = null;
        this.musicSource = null;
        this.musicGain = null;
        this.activeTrack = null;
        this.activeMediaUrl = null;
        this.activePlaybackRate = 1;
        this.mediaElement = null;
        this.mediaLoadedUrl = null;
        this.mediaPrimed = false;
        this.mediaStartTimer = null;
        this.preferMediaElement = false;
        this.bufferCache = new Map();
        this.maxCachedBuffers = 2;
        this.loadToken = 0;
        this.loadController = null;
        this.synthSources = new Set();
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
        this.masterGain.gain.value = 0.5;

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        this.initialized = true;
    }

    /** 恢复被浏览器挂起的音频上下文 */
    resume(timeoutMs = 1200) {
        if (!this.initialized) this.init();
        if (this.ctx && this.ctx.state !== 'running') {
            // Some embedded browsers leave resume() pending when a synthetic
            // activation is rejected. Keep the visual chart responsive while
            // the real resume attempt remains in flight.
            const attempt = this.ctx.resume()
                .then(() => this.ctx.state === 'running')
                .catch(() => false);
            return Promise.race([
                attempt,
                new Promise(resolve => window.setTimeout(() => resolve(false), timeoutMs)),
            ]);
        }
        return Promise.resolve(Boolean(this.ctx && this.ctx.state === 'running'));
    }

    _trackSynthSource(source) {
        this.synthSources.add(source);
        source.addEventListener('ended', () => this.synthSources.delete(source), { once: true });
        return source;
    }

    stopSynth() {
        for (const source of this.synthSources) {
            try { source.stop(); } catch (error) { /* already stopped */ }
        }
        this.synthSources.clear();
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
        this._trackSynthSource(osc);
        this._trackSynthSource(osc2);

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
        this._trackSynthSource(osc);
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
        this._trackSynthSource(osc);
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
        this._trackSynthSource(noise);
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
        this._trackSynthSource(noise);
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
        this._trackSynthSource(osc);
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
    async loadMusic(candidates) {
        const token = ++this.loadToken;
        if (this.loadController) this.loadController.abort();
        const controller = new AbortController();
        this.loadController = controller;
        const files = (Array.isArray(candidates) ? candidates : [candidates])
            .filter(Boolean)
            .map(item => typeof item === 'string' ? { src: item, label: item } : item);

        this.musicBuffer = null;
        this.activeTrack = null;
        this.activeMediaUrl = null;

        for (const file of files) {
            try {
                const embeddedSource = globalThis.EMBEDDED_AUDIO?.[file.src];
                let buffer = this.bufferCache.get(file.src);
                if (buffer) {
                    this.bufferCache.delete(file.src);
                    this.bufferCache.set(file.src, buffer);
                }
                if (!buffer) {
                    const response = await fetch(embeddedSource || file.src, { signal: controller.signal });
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const contentType = (response.headers.get('content-type') || '').toLowerCase();
                    if (contentType.includes('text/html')) {
                        throw new Error('Audio URL returned an HTML fallback');
                    }
                    const arrayBuffer = await response.arrayBuffer();
                    const signature = new TextDecoder().decode(arrayBuffer.slice(0, 64)).trimStart().toLowerCase();
                    if (signature.startsWith('<!doctype') || signature.startsWith('<html')) {
                        throw new Error('Audio URL returned HTML data');
                    }
                    buffer = await this.ctx.decodeAudioData(arrayBuffer);
                    if (token !== this.loadToken) return null;
                    this.bufferCache.set(file.src, buffer);
                    while (this.bufferCache.size > this.maxCachedBuffers) {
                        const oldest = this.bufferCache.keys().next().value;
                        this.bufferCache.delete(oldest);
                    }
                }
                if (token !== this.loadToken) return null;
                this.musicBuffer = buffer;
                this.activeTrack = { ...file, isPreferred: Boolean(file.preferred) };
                this.activeMediaUrl = embeddedSource || file.src;
                this._prepareMediaSource(this.activeMediaUrl);
                this.loadController = null;
                return this.activeTrack;
            } catch (error) {
                if (error.name !== 'AbortError') {
                    console.info(`Audio candidate unavailable: ${file.src}`, error.message || error);
                }
            }
        }

        if (token === this.loadToken) {
            this.musicBuffer = null;
            this.activeTrack = null;
            this.activeMediaUrl = null;
            this.loadController = null;
        }
        return null;
    }

    /**
     * Prime a normal media element inside the user's START gesture. This is a
     * fallback for embedded preview browsers that keep Web Audio suspended.
     */
    _prepareMediaSource(source) {
        if (!source || typeof Audio === 'undefined') return null;
        const element = this.mediaElement || new Audio();
        this.mediaElement = element;
        element.preload = 'auto';
        element.playsInline = true;
        if (this.mediaLoadedUrl !== source) {
            element.src = source;
            this.mediaLoadedUrl = source;
            element.load();
        }
        return element;
    }

    primeMusic(timeoutMs = 3000) {
        if (!this.activeMediaUrl || typeof Audio === 'undefined') return Promise.resolve(false);
        if (this.mediaStartTimer) window.clearTimeout(this.mediaStartTimer);
        this.mediaStartTimer = null;

        const element = this._prepareMediaSource(this.activeMediaUrl);
        element.muted = false;
        element.volume = 0.001;
        try { element.currentTime = 0; } catch (error) { /* metadata not ready yet */ }

        const attempt = element.play()
            .then(() => {
                this.mediaPrimed = true;
                return true;
            })
            .catch(error => {
                console.info('Media-element audio unlock unavailable', error.message || error);
                return false;
            });
        return Promise.race([
            attempt,
            new Promise(resolve => window.setTimeout(() => resolve(false), timeoutMs)),
        ]);
    }

    cancelLoad() {
        this.loadToken++;
        if (this.loadController) this.loadController.abort();
        this.loadController = null;
    }

    /**
     * 在指定时间播放已加载的音乐
     * @param {number} when 开始时间（ctx.currentTime 基准）
     */
    playMusic(when, offset = 0, duration = null, playbackRate = 1) {
        if (!this.musicBuffer) return;
        this._stopBufferMusic();

        const mediaFallbackReady = this.mediaPrimed && this.mediaElement;
        // Embedded previews can re-suspend Web Audio after the START gesture
        // while the countdown is running. In that case keep the soundtrack
        // audible by switching to the media element that START already primed.
        if (mediaFallbackReady && (this.preferMediaElement || this.ctx?.state !== 'running')) {
            this.preferMediaElement = true;
            const element = this.mediaElement;
            const safeOffset = Math.max(0, offset);
            const rate = Math.max(0.5, Math.min(2, playbackRate || 1));
            const delayMs = Math.max(0, (when - (this.ctx?.currentTime || 0)) * 1000);
            element.playbackRate = rate;
            element.volume = 0.001;
            try { element.currentTime = safeOffset; } catch (error) { /* metadata not ready yet */ }
            this.mediaStartTimer = window.setTimeout(() => {
                if (!this.mediaElement || !this.mediaPrimed) return;
                try { this.mediaElement.currentTime = safeOffset; } catch (error) { /* keep current position */ }
                this.mediaElement.volume = 0.95;
                this.mediaElement.play().catch(error => {
                    console.info('Media-element soundtrack could not start', error.message || error);
                });
            }, delayMs);
            this.activePlaybackRate = rate;
            return;
        }

        this._stopMediaMusic();

        this.musicSource = this.ctx.createBufferSource();
        this.musicSource.buffer = this.musicBuffer;
        this.activePlaybackRate = Math.max(0.5, Math.min(2, playbackRate || 1));
        this.musicSource.playbackRate.value = this.activePlaybackRate;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.9;

        this.musicSource.connect(this.musicGain);
        this.musicGain.connect(this.masterGain);

        const t = Math.max(when, this.ctx.currentTime);
        const safeOffset = Math.max(0, Math.min(offset, Math.max(0, this.musicBuffer.duration - 0.05)));
        const available = Math.max(0.05, this.musicBuffer.duration - safeOffset);
        if (duration && duration > 0) {
            this.musicSource.start(t, safeOffset, Math.min(duration * this.activePlaybackRate, available));
        } else {
            this.musicSource.start(t, safeOffset);
        }
    }

    fadeOutMusic(seconds = 0.35) {
        if (this.preferMediaElement && this.mediaElement && !this.mediaElement.paused) {
            this.mediaElement.volume = 0.001;
            window.setTimeout(() => {
                if (this.mediaElement) this.mediaElement.pause();
            }, Math.max(0, seconds) * 1000);
            return;
        }
        if (!this.musicGain || !this.ctx) return;
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(Math.max(0.001, this.musicGain.gain.value), now);
        this.musicGain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    }

    /** 停止音乐播放 */
    _stopBufferMusic() {
        if (this.musicSource) {
            try { this.musicSource.stop(); } catch (e) { /* already stopped */ }
            this.musicSource = null;
        }
        this.musicGain = null;
    }

    _stopMediaMusic() {
        if (this.mediaStartTimer) window.clearTimeout(this.mediaStartTimer);
        this.mediaStartTimer = null;
        if (this.mediaElement) {
            this.mediaElement.pause();
            this.mediaElement.volume = 0.001;
        }
        this.mediaPrimed = false;
    }

    stopMusic() {
        this._stopBufferMusic();
        this._stopMediaMusic();
        this.activePlaybackRate = 1;
    }
}
