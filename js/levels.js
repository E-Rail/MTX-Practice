/**
 * levels.js — LINE//SHIFT song manifest and continuous-position charts.
 */

const SONG_PACK = [
    {
        id: 1,
        slug: 'funk-game-loop',
        name: 'Funk Game Loop',
        nameEn: '玻璃地平线',
        artist: 'Kevin MacLeod',
        bpm: 104,
        difficulty: 1,
        chartTier: 'EZ',
        rating: 4,
        color: '#8df6ff',
        cover: 'assets/covers/glass-horizon.jpg',
        description: '四分音符呼应 · 清晰重复乐句',
        clipDurationSec: 46,
        waveform: 'triangle',
        audioFiles: [
            { src: 'music/pack/funk-game-loop.mp3', label: 'Funk Game Loop', preferred: true, gridBpm: 104, beatZeroSec: 0, gridPulsesPerBar: 4 },
            { src: 'music/Sneaky_Adventure.mp3', label: 'Sneaky Adventure', gridBpm: 107, beatZeroSec: 0, gridPulsesPerBar: 4 },
        ],
    },
    {
        id: 2,
        slug: 'exit-the-premises',
        name: 'Exit the Premises',
        nameEn: '天鹅绒回路',
        artist: 'Kevin MacLeod',
        bpm: 128,
        difficulty: 2,
        chartTier: 'HD',
        rating: 8,
        color: '#ff74de',
        cover: 'assets/covers/velvet-circuit.jpg',
        description: '镜像八分音符乐句 · 清晰和弦与滑动收束',
        clipDurationSec: 50,
        waveform: 'triangle',
        audioFiles: [
            { src: 'music/pack/exit-the-premises.mp3', label: 'Exit the Premises', preferred: true, gridBpm: 128, beatZeroSec: 0, gridPulsesPerBar: 4 },
            { src: 'music/Fluffing_a_Duck.mp3', label: 'Fluffing a Duck', gridBpm: 122, beatZeroSec: 0, gridPulsesPerBar: 4 },
        ],
    },
    {
        id: 3,
        slug: 'raving-energy-faster',
        name: 'Raving Energy',
        nameEn: '动能绽放',
        artist: 'Kevin MacLeod',
        bpm: 134,
        difficulty: 3,
        chartTier: 'HD',
        rating: 10,
        color: '#eaff42',
        cover: 'assets/covers/kinetic-bloom.jpg',
        description: '长按呼应段落 · 重复拖动弧线',
        clipDurationSec: 52,
        waveform: 'sawtooth',
        audioFiles: [
            { src: 'music/pack/raving-energy-faster.mp3', label: 'Raving Energy (faster)', preferred: true, gridBpm: 134, beatZeroSec: 0, gridPulsesPerBar: 4 },
            { src: 'music/Run_Amok.mp3', label: 'Run Amok', gridBpm: 148, beatZeroSec: 0, gridPulsesPerBar: 4 },
        ],
    },
    {
        id: 4,
        slug: 'cipher',
        name: 'Cipher',
        nameEn: '红线',
        artist: 'Kevin MacLeod',
        bpm: 150,
        difficulty: 4,
        chartTier: 'IN',
        rating: 12,
        color: '#ff6247',
        cover: 'assets/covers/redline.jpg',
        description: '切分镜像音群 · 有节奏的全线扫动',
        clipDurationSec: 50,
        waveform: 'square',
        audioFiles: [
            { src: 'music/pack/cipher.mp3', label: 'Cipher', preferred: true, gridBpm: 150, beatZeroSec: 0, gridPulsesPerBar: 4 },
            { src: 'music/Hitman.mp3', label: 'Hitman · 双倍速脉冲网格', gridBpm: 152, beatZeroSec: 0, gridPulsesPerBar: 8 },
        ],
    },
    {
        id: 5,
        slug: 'the-cannery',
        name: 'The Cannery',
        nameEn: '零号信号',
        artist: 'Kevin MacLeod',
        bpm: 178,
        difficulty: 5,
        chartTier: 'IN',
        rating: 14,
        color: '#7bdcff',
        cover: 'assets/covers/zero-signal.jpg',
        description: '循环高难音型 · 结构化多点触控高潮',
        clipDurationSec: 48,
        waveform: 'sawtooth',
        audioFiles: [
            { src: 'music/pack/the-cannery.mp3', label: 'The Cannery', preferred: true, gridBpm: 178, beatZeroSec: 0, gridPulsesPerBar: 4 },
            { src: 'music/Run_Amok.mp3', label: 'Run Amok · 加速混音', gridBpm: 148, beatZeroSec: 0, gridPulsesPerBar: 4 },
        ],
    },
];

const CHART_PITCHES = ['C4', 'E4', 'G4', 'C5', 'E5', 'G5'];

const X = Object.freeze({
    FAR_LEFT: -0.32,
    LEFT: -0.20,
    INNER_LEFT: -0.10,
    CENTER: 0,
    INNER_RIGHT: 0.10,
    RIGHT: 0.20,
    FAR_RIGHT: 0.32,
});

function sequence(step, positions, type = 'tap') {
    return positions.map((position, index) => [index * step, position, type]);
}

function mirror(rows) {
    return rows.map(([offset, position, type, duration]) => [offset, -position, type, duration]);
}

// Authored four-beat motifs. Every transformation below is deliberate and
// repeats on a conventional eight-bar phrase instead of wandering by seed.
const MOTIFS = {
    quarterRise: sequence(1, [X.FAR_LEFT, X.LEFT, X.RIGHT, X.FAR_RIGHT]),
    quarterPulse: sequence(1, [X.LEFT, X.RIGHT, X.LEFT, X.RIGHT]),
    quarterCenter: sequence(1, [X.CENTER, X.LEFT, X.CENTER, X.RIGHT]),
    quarterArch: sequence(1, [X.FAR_LEFT, X.CENTER, X.FAR_RIGHT, X.CENTER]),
    holdLeft: [
        [0, X.FAR_LEFT, 'hold', 2],
        [2, X.CENTER, 'tap'],
        [3, X.RIGHT, 'tap'],
    ],

    eighthRise: sequence(0.5, [
        X.FAR_LEFT, X.LEFT, X.INNER_LEFT, X.CENTER,
        X.INNER_RIGHT, X.RIGHT, X.FAR_RIGHT, X.RIGHT,
    ]),
    eighthCall: sequence(0.5, [
        X.FAR_LEFT, X.LEFT, X.CENTER, X.LEFT,
        X.FAR_RIGHT, X.RIGHT, X.CENTER, X.RIGHT,
    ]),
    chordAnswer: [
        [0, X.FAR_LEFT, 'tap'], [0, X.FAR_RIGHT, 'tap'],
        [1, X.CENTER, 'tap'],
        [2, X.LEFT, 'tap'], [2, X.RIGHT, 'tap'],
        [3, X.CENTER, 'tap'], [3.5, X.FAR_RIGHT, 'flick'],
    ],
    flickCadence: [
        [0, X.FAR_LEFT, 'tap'], [0.5, X.LEFT, 'tap'],
        [1, X.CENTER, 'tap'], [1.5, X.RIGHT, 'tap'],
        [2, X.FAR_RIGHT, 'tap'], [2.5, X.RIGHT, 'tap'],
        [3, X.CENTER, 'tap'], [3.5, X.LEFT, 'flick'],
    ],
    holdReply: [
        [0, X.FAR_LEFT, 'hold', 2],
        [2, X.CENTER, 'tap'], [2.5, X.RIGHT, 'tap'],
        [3, X.FAR_RIGHT, 'tap'], [3.5, X.RIGHT, 'flick'],
    ],

    dragArc: sequence(0.5, [
        X.FAR_LEFT, X.LEFT, X.INNER_LEFT, X.CENTER,
        X.INNER_RIGHT, X.RIGHT, X.FAR_RIGHT, X.RIGHT,
    ], 'drag'),
    dragBounce: sequence(0.5, [
        X.LEFT, X.CENTER, X.RIGHT, X.CENTER,
        X.FAR_LEFT, X.CENTER, X.FAR_RIGHT, X.CENTER,
    ], 'drag'),
    holdCounter: [
        [0, X.FAR_LEFT, 'hold', 4],
        [1, X.RIGHT, 'tap'], [1.5, X.FAR_RIGHT, 'tap'],
        [2, X.RIGHT, 'tap'], [2.5, X.CENTER, 'tap'],
        [3, X.RIGHT, 'tap'], [3.5, X.FAR_RIGHT, 'flick'],
    ],
    dragChordCadence: [
        [0, X.FAR_LEFT, 'tap'], [0, X.FAR_RIGHT, 'tap'],
        [0.5, X.LEFT, 'drag'], [1, X.CENTER, 'drag'], [1.5, X.RIGHT, 'drag'],
        [2, X.LEFT, 'tap'], [2, X.RIGHT, 'tap'],
        [2.5, X.CENTER, 'drag'], [3, X.LEFT, 'drag'], [3.5, X.FAR_LEFT, 'flick'],
    ],

    syncopatedRun: [
        [0, X.FAR_LEFT, 'tap'], [0.5, X.LEFT, 'tap'],
        [1, X.CENTER, 'tap'], [1.25, X.INNER_RIGHT, 'tap'], [1.5, X.RIGHT, 'tap'],
        [2, X.FAR_RIGHT, 'tap'], [2.5, X.RIGHT, 'tap'],
        [3, X.CENTER, 'tap'], [3.25, X.INNER_LEFT, 'tap'], [3.5, X.LEFT, 'flick'],
    ],
    splitBurst: [
        [0, X.CENTER, 'tap'], [0.25, X.INNER_LEFT, 'tap'],
        [0.5, X.LEFT, 'tap'], [0.75, X.FAR_LEFT, 'tap'],
        [1, X.LEFT, 'tap'], [1.5, X.CENTER, 'tap'],
        [2, X.CENTER, 'tap'], [2.25, X.INNER_RIGHT, 'tap'],
        [2.5, X.RIGHT, 'tap'], [2.75, X.FAR_RIGHT, 'tap'],
        [3, X.RIGHT, 'tap'], [3.5, X.CENTER, 'flick'],
    ],
    chordDrive: [
        [0, X.FAR_LEFT, 'tap'], [0, X.FAR_RIGHT, 'tap'],
        [0.5, X.LEFT, 'tap'], [1, X.CENTER, 'tap'], [1.5, X.RIGHT, 'tap'],
        [2, X.LEFT, 'tap'], [2, X.RIGHT, 'tap'],
        [2.5, X.CENTER, 'tap'], [3, X.FAR_LEFT, 'tap'], [3.5, X.FAR_RIGHT, 'flick'],
    ],
    fastDragArc: sequence(0.25, [
        X.FAR_LEFT, X.LEFT, X.INNER_LEFT, X.CENTER,
        X.INNER_RIGHT, X.RIGHT, X.FAR_RIGHT, X.RIGHT,
        X.INNER_RIGHT, X.CENTER, X.INNER_LEFT, X.LEFT,
        X.FAR_LEFT, X.LEFT, X.CENTER, X.RIGHT,
    ], 'drag'),
    holdSplit: [
        [0, X.FAR_LEFT, 'hold', 4],
        [0.5, X.CENTER, 'tap'], [1, X.RIGHT, 'tap'], [1.5, X.FAR_RIGHT, 'tap'],
        [2, X.RIGHT, 'tap'], [2.5, X.CENTER, 'tap'],
        [3, X.RIGHT, 'tap'], [3.5, X.FAR_RIGHT, 'flick'],
    ],

    bossCell: [
        [0, X.FAR_LEFT, 'tap'], [0.25, X.LEFT, 'tap'],
        [0.5, X.RIGHT, 'tap'], [0.75, X.FAR_RIGHT, 'tap'],
        [1, X.RIGHT, 'tap'], [1.25, X.CENTER, 'tap'], [1.5, X.LEFT, 'tap'],
        [2, X.FAR_LEFT, 'tap'], [2.25, X.LEFT, 'tap'],
        [2.5, X.CENTER, 'tap'], [2.75, X.RIGHT, 'tap'],
        [3, X.FAR_RIGHT, 'tap'], [3.25, X.RIGHT, 'tap'], [3.5, X.CENTER, 'tap'],
    ],
    bossChordPulse: [
        [0, X.FAR_LEFT, 'tap'], [0, X.FAR_RIGHT, 'tap'],
        [0.5, X.CENTER, 'tap'],
        [1, X.LEFT, 'tap'], [1, X.RIGHT, 'tap'],
        [1.5, X.CENTER, 'flick'],
        [2, X.FAR_LEFT, 'tap'], [2, X.FAR_RIGHT, 'tap'],
        [2.5, X.CENTER, 'tap'],
        [3, X.LEFT, 'tap'], [3, X.RIGHT, 'tap'],
        [3.5, X.CENTER, 'flick'],
    ],
    bossDragCross: [
        [0, X.FAR_LEFT, 'drag'], [0.25, X.LEFT, 'drag'],
        [0.5, X.INNER_LEFT, 'drag'], [0.75, X.CENTER, 'drag'],
        [1, X.INNER_RIGHT, 'drag'], [1.25, X.RIGHT, 'drag'],
        [2, X.FAR_RIGHT, 'drag'], [2.25, X.RIGHT, 'drag'],
        [2.5, X.INNER_RIGHT, 'drag'], [2.75, X.CENTER, 'drag'],
        [3, X.INNER_LEFT, 'drag'], [3.25, X.LEFT, 'drag'],
    ],
    bossHold: [
        [0, X.FAR_LEFT, 'hold', 4],
        [0.5, X.CENTER, 'tap'], [1, X.RIGHT, 'tap'],
        [1.5, X.FAR_RIGHT, 'tap'], [2, X.RIGHT, 'tap'],
        [2.5, X.CENTER, 'tap'], [3, X.RIGHT, 'tap'],
        [3.5, X.FAR_RIGHT, 'flick'],
    ],
    bossFlickRun: [
        [0, X.FAR_LEFT, 'tap'], [0.25, X.LEFT, 'tap'], [0.5, X.CENTER, 'tap'], [0.75, X.RIGHT, 'flick'],
        [1, X.FAR_RIGHT, 'tap'], [1.25, X.RIGHT, 'tap'], [1.5, X.CENTER, 'tap'], [1.75, X.LEFT, 'flick'],
        [2, X.FAR_LEFT, 'tap'], [2.25, X.LEFT, 'tap'], [2.5, X.CENTER, 'tap'], [2.75, X.RIGHT, 'flick'],
        [3, X.FAR_RIGHT, 'tap'], [3.25, X.RIGHT, 'tap'], [3.5, X.CENTER, 'tap'], [3.75, X.LEFT, 'flick'],
    ],
};

MOTIFS.quarterFall = mirror(MOTIFS.quarterRise);
MOTIFS.quarterArchMirror = mirror(MOTIFS.quarterArch);
MOTIFS.holdRight = mirror(MOTIFS.holdLeft);
MOTIFS.eighthFall = mirror(MOTIFS.eighthRise);
MOTIFS.eighthResponse = mirror(MOTIFS.eighthCall);
MOTIFS.chordAnswerMirror = mirror(MOTIFS.chordAnswer);
MOTIFS.flickCadenceMirror = mirror(MOTIFS.flickCadence);
MOTIFS.holdReplyMirror = mirror(MOTIFS.holdReply);
MOTIFS.dragArcMirror = mirror(MOTIFS.dragArc);
MOTIFS.dragBounceMirror = mirror(MOTIFS.dragBounce);
MOTIFS.holdCounterMirror = mirror(MOTIFS.holdCounter);
MOTIFS.dragChordCadenceMirror = mirror(MOTIFS.dragChordCadence);
MOTIFS.syncopatedRunMirror = mirror(MOTIFS.syncopatedRun);
MOTIFS.splitBurstMirror = mirror(MOTIFS.splitBurst);
MOTIFS.chordDriveMirror = mirror(MOTIFS.chordDrive);
MOTIFS.fastDragArcMirror = mirror(MOTIFS.fastDragArc);
MOTIFS.holdSplitMirror = mirror(MOTIFS.holdSplit);
MOTIFS.bossCellMirror = mirror(MOTIFS.bossCell);
MOTIFS.bossChordPulseMirror = mirror(MOTIFS.bossChordPulse);
MOTIFS.bossDragCrossMirror = mirror(MOTIFS.bossDragCross);
MOTIFS.bossHoldMirror = mirror(MOTIFS.bossHold);
MOTIFS.bossFlickRunMirror = mirror(MOTIFS.bossFlickRun);

const SONG_ARRANGEMENTS = Object.freeze({
    1: ['quarterRise', 'quarterFall', 'quarterCenter', 'quarterPulse', 'quarterArch', 'quarterArchMirror', 'holdLeft', 'holdRight'],
    2: ['eighthRise', 'eighthFall', 'eighthCall', 'eighthResponse', 'chordAnswer', 'chordAnswerMirror', 'holdReply', 'holdReplyMirror'],
    3: ['eighthCall', 'eighthResponse', 'holdCounter', 'holdCounterMirror', 'dragArc', 'dragArcMirror', 'dragChordCadence', 'dragChordCadenceMirror'],
    4: ['syncopatedRun', 'syncopatedRunMirror', 'splitBurst', 'splitBurstMirror', 'chordDrive', 'chordDriveMirror', 'holdSplit', 'holdSplitMirror'],
    5: ['bossCell', 'bossCellMirror', 'bossChordPulse', 'bossChordPulseMirror', 'bossDragCross', 'bossDragCrossMirror', 'bossHold', 'bossHoldMirror'],
});

function pitchForPosition(position) {
    const normalized = Math.max(0, Math.min(1, (position - X.FAR_LEFT) / (X.FAR_RIGHT - X.FAR_LEFT)));
    return CHART_PITCHES[Math.round(normalized * (CHART_PITCHES.length - 1))];
}

function buildStructuredChart(song) {
    const { bpm, difficulty, clipDurationSec } = song;
    const raw = [];
    const beatPositions = new Map();
    const totalBeats = Math.floor(clipDurationSec * bpm / 60);
    const chartStartBeat = 4;
    const totalBars = Math.max(8, Math.floor((totalBeats - chartStartBeat - 8) / 4));
    const arrangement = SONG_ARRANGEMENTS[song.id];

    const push = (beat, position, type = 'tap', duration) => {
        const key = beat.toFixed(4);
        const atBeat = beatPositions.get(key) || [];
        if (atBeat.some(existing => Math.abs(existing - position) < 0.13)) {
            throw new Error(`Overlapping authored chord at beat ${beat}`);
        }
        atBeat.push(position);
        beatPositions.set(key, atBeat);
        raw.push([
            beat,
            position,
            pitchForPosition(position),
            duration,
            type,
            1,
            1,
        ]);
    };

    for (let bar = 0; bar < totalBars; bar++) {
        const start = chartStartBeat + bar * 4;
        const motif = MOTIFS[arrangement[bar % arrangement.length]];
        for (const [offset, position, type = 'tap', duration] of motif) {
            push(start + offset, position, type, duration);
        }
    }

    const finaleBeat = chartStartBeat + totalBars * 4;
    const finalePositions = difficulty === 1 ? [X.CENTER] :
        difficulty <= 3 ? [X.LEFT, X.RIGHT] : [X.FAR_LEFT, X.FAR_RIGHT];
    finalePositions.forEach(position => {
        push(finaleBeat, position, 'hold', 4);
    });

    return buildMelody(bpm, raw)
        .map((note, index) => ({ ...note, beat: raw[index][0] }))
        .sort((a, b) => a.time - b.time || a.position - b.position);
}

function buildFallbackBacking(song) {
    const totalBeats = Math.ceil(song.clipDurationSec * song.bpm / 60) + 4;
    const roots = ['C2', 'A2', 'F2', 'G2'];
    const bassRaw = [];
    for (let beat = 0, index = 0; beat < totalBeats; beat += 4, index++) {
        bassRaw.push([beat, roots[index % roots.length], 3.4]);
    }
    return {
        bass: buildBass(song.bpm, bassRaw),
        drums: buildDrums(song.bpm, totalBeats, {
            kick: song.difficulty >= 4 ? [0, 1.5, 2, 3.5] : [0, 2],
            snare: [1, 3],
            hat: song.difficulty >= 2 ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] : [0, 1, 2, 3],
        }),
    };
}

const LEVELS = SONG_PACK.map(song => {
    const melody = buildStructuredChart(song);
    const backing = buildFallbackBacking(song);
    const finalNote = melody[melody.length - 1];
    return {
        ...song,
        approachTime: Math.max(1.25, 2.2 - song.difficulty * 0.16),
        melody,
        bass: backing.bass,
        drums: backing.drums,
        chartDurationSec: (finalNote.endTime || finalNote.time) + 1.4,
        clipStartSec: 0,
    };
});
