/**
 * notes.js — 音符频率表 & 工具函数
 */

const NOTES = {
    'C2': 65.41, 'D2': 73.42, 'E2': 82.41, 'F2': 87.31, 'G2': 98.00, 'A2': 110.00, 'B2': 123.47,
    'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
    'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
    'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51, 'F6': 1396.91, 'G6': 1567.98,
    'C#4': 277.18, 'D#4': 311.13, 'F#4': 369.99, 'G#4': 415.30, 'A#4': 466.16,
    'C#5': 554.37, 'D#5': 622.25, 'F#5': 739.99, 'G#5': 830.61, 'A#5': 932.33,
};

/** 将拍数转为秒 */
function beatToTime(bpm, beat) {
    return (beat / bpm) * 60;
}

/**
 * 将旋律数据 [beat, lane, noteName] 转为完整的音符对象
 * @returns {{time, lane, freq, duration}}
 */
function buildMelody(bpm, raw) {
    return raw.map(([beat, lane, noteName, dur]) => ({
        time: beatToTime(bpm, beat),
        lane: lane,
        freq: NOTES[noteName],
        duration: dur ? beatToTime(bpm, dur) : 0.35,
    }));
}

/** 构建贝斯轨 [beat, noteName, dur] */
function buildBass(bpm, raw) {
    return raw.map(([beat, noteName, dur]) => ({
        time: beatToTime(bpm, beat),
        freq: NOTES[noteName],
        duration: dur ? beatToTime(bpm, dur) : 0.5,
    }));
}

/** 构建鼓点节拍数组 */
function buildDrums(bpm, totalBeats, pattern) {
    const drums = [];
    const stepSize = 0.25;
    const steps = Math.ceil(totalBeats / stepSize);
    for (let s = 0; s < steps; s++) {
        const b = s * stepSize;
        const mod = Math.round((b % 4) * 100) / 100; // 四舍五入避免浮点误差
        if (pattern.kick.includes(mod)) {
            drums.push({ time: beatToTime(bpm, b), type: 'kick' });
        }
        if (pattern.snare.includes(mod)) {
            drums.push({ time: beatToTime(bpm, b), type: 'snare' });
        }
        if (pattern.hat && pattern.hat.includes(mod)) {
            drums.push({ time: beatToTime(bpm, b), type: 'hat' });
        }
    }
    return drums;
}

/** 轨道颜色 */
const LANE_COLORS = ['#00f0ff', '#ff3df0', '#ffee00', '#00ff88'];
const LANE_COLORS_RGB = [[0,240,255], [255,61,240], [255,238,0], [0,255,136]];
