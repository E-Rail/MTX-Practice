/**
 * notes.js — note data helpers for a continuous, lane-free playfield.
 */

const NOTES = {
    'C2': 65.41, 'D2': 73.42, 'E2': 82.41, 'F2': 87.31, 'G2': 98.00, 'A2': 110.00, 'B2': 123.47,
    'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
    'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
    'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51, 'F6': 1396.91, 'G6': 1567.98,
};

const NOTE_TYPES = ['tap', 'hold', 'drag', 'flick'];

const NOTE_TYPE_COLORS = {
    tap: '#35bfff',
    hold: '#63d7ff',
    drag: '#ffd83d',
    flick: '#ff72de',
};

function beatToTime(bpm, beat) {
    return (beat / bpm) * 60;
}

/**
 * Convert [beat, position, pitch, duration?, type?, side?, speed?] rows.
 * position is normalized across the judgment line: -0.46 is near the left
 * edge, 0 is center, and 0.46 is near the right edge.
 */
function buildMelody(bpm, raw) {
    return raw.map(([beat, position, noteName, durationBeats, type, side, speed]) => {
        const duration = durationBeats ? beatToTime(bpm, durationBeats) : 0.35;
        const note = {
            time: beatToTime(bpm, beat),
            position: Math.max(-0.46, Math.min(0.46, Number(position) || 0)),
            freq: NOTES[noteName] || NOTES.C4,
            duration,
            type: NOTE_TYPES.includes(type) ? type : 'tap',
            side: side === -1 ? -1 : 1,
            speed: Math.max(0.75, Math.min(1.3, speed || 1)),
        };
        if (note.type === 'hold') note.endTime = note.time + duration;
        return note;
    });
}

function buildBass(bpm, raw) {
    return raw.map(([beat, noteName, durationBeats]) => ({
        time: beatToTime(bpm, beat),
        freq: NOTES[noteName] || NOTES.C2,
        duration: durationBeats ? beatToTime(bpm, durationBeats) : 0.5,
    }));
}

function buildDrums(bpm, totalBeats, pattern) {
    const drums = [];
    const stepSize = 0.25;
    const steps = Math.ceil(totalBeats / stepSize);
    for (let step = 0; step < steps; step++) {
        const beat = step * stepSize;
        const mod = Math.round((beat % 4) * 100) / 100;
        if (pattern.kick.includes(mod)) drums.push({ time: beatToTime(bpm, beat), type: 'kick' });
        if (pattern.snare.includes(mod)) drums.push({ time: beatToTime(bpm, beat), type: 'snare' });
        if (pattern.hat && pattern.hat.includes(mod)) drums.push({ time: beatToTime(bpm, beat), type: 'hat' });
    }
    return drums;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}
