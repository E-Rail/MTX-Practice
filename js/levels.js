/**
 * levels.js — 关卡定义与音符谱面生成
 * 5 个关卡，难度递增，最终关卡为 Rush E
 */

/* ================================================================
 *  Level 1: 星空圆舞曲 (Starlight Waltz) — 85 BPM · 入门
 * ================================================================ */
function genLevel1() {
    const bpm = 85;
    const approachTime = 2.2;
    const totalBeats = 72;

    // 旋律：C大调琶音上下行，简单四分音符
    const chords = [
        ['C4', 'E4', 'G4', 'C5'],
        ['D4', 'F4', 'A4', 'D5'],
        ['E4', 'G4', 'B4', 'E5'],
        ['F4', 'A4', 'C5', 'F5'],
        ['G4', 'B4', 'D5', 'G5'],
        ['A4', 'C5', 'E5', 'A5'],
    ];

    const melodyRaw = [];
    let beat = 0;
    for (const chord of chords) {
        // 上行
        melodyRaw.push([beat,     0, chord[0]]);
        melodyRaw.push([beat + 1, 1, chord[1]]);
        melodyRaw.push([beat + 2, 2, chord[2]]);
        melodyRaw.push([beat + 3, 3, chord[3]]);
        // 下行
        melodyRaw.push([beat + 4, 3, chord[3]]);
        melodyRaw.push([beat + 5, 2, chord[2]]);
        melodyRaw.push([beat + 6, 1, chord[1]]);
        melodyRaw.push([beat + 7, 0, chord[0]]);
        beat += 8;
    }
    // 八分音符音阶跑动
    const scale = ['C4','D4','E4','F4','G4','A4','B4','C5',
                   'C5','B4','A4','G4','F4','E4','D4','C4'];
    for (let i = 0; i < scale.length; i++) {
        melodyRaw.push([beat + i * 0.5, i % 4, scale[i]]);
    }

    // 贝斯：每两拍一个根音
    const bassRaw = [];
    const bassRoots = ['C2','C2','D2','D2','E2','E2','F2','F2','G2','G2','A2','A2','C2','C2'];
    for (let i = 0; i < bassRoots.length; i++) {
        bassRaw.push([i * 4, bassRoots[i], 2]);
    }

    const drums = buildDrums(bpm, totalBeats, {
        kick:  [0, 2],
        snare: [1, 3],
    });

    return {
        id: 1,
        name: '星空圆舞曲',
        nameEn: 'Starlight Waltz',
        bpm,
        approachTime,
        difficulty: 1,
        color: '#4a9eff',
        waveform: 'triangle',
        description: '轻松入门 · 感受四分音符的律动',
        melody: buildMelody(bpm, melodyRaw),
        bass: buildBass(bpm, bassRaw),
        drums,
    };
}

/* ================================================================
 *  Level 2: 春风序曲 (Spring Breeze) — 105 BPM · 简单
 * ================================================================ */
function genLevel2() {
    const bpm = 105;
    const approachTime = 2.0;
    const totalBeats = 80;

    const melodyRaw = [];
    let beat = 0;

    // 4 组八分音符跑动乐句
    const phrases = [
        ['G4','A4','B4','C5','D5','C5','B4','A4'],
        ['B4','C5','D5','E5','F5','E5','D5','C5'],
        ['C5','D5','E5','F5','G5','F5','E5','D5'],
        ['D5','E5','F5','G5','A5','G5','F5','E5'],
    ];
    for (const phrase of phrases) {
        for (let i = 0; i < phrase.length; i++) {
            melodyRaw.push([beat + i * 0.5, i % 4, phrase[i]]);
        }
        beat += 4;
    }

    // 下行乐句
    const desc = ['E5','D5','C5','B4','A4','B4','C5','D5'];
    for (let i = 0; i < desc.length; i++) {
        melodyRaw.push([beat + i * 0.5, i % 4, desc[i]]);
    }
    beat += 4;

    const desc2 = ['D5','C5','B4','A4','G4','A4','B4','C5'];
    for (let i = 0; i < desc2.length; i++) {
        melodyRaw.push([beat + i * 0.5, i % 4, desc2[i]]);
    }
    beat += 4;

    // 四分音符琶音收尾
    const finale = ['G4','B4','D5','G5','G5','D5','B4','G4'];
    for (let i = 0; i < finale.length; i++) {
        melodyRaw.push([beat + i, i % 4, finale[i]]);
    }

    // 贝斯
    const bassRaw = [];
    const roots = ['G2','C2','C2','G2','D2','G2','G2','C2'];
    for (let i = 0; i < roots.length; i++) {
        bassRaw.push([i * 4, roots[i], 2]);
    }

    const drums = buildDrums(bpm, totalBeats, {
        kick:  [0, 2],
        snare: [1, 3],
    });

    return {
        id: 2,
        name: '春风序曲',
        nameEn: 'Spring Breeze',
        bpm,
        approachTime,
        difficulty: 2,
        color: '#00ff88',
        waveform: 'triangle',
        description: '八分音符跑动 · 感受旋律的流动',
        melody: buildMelody(bpm, melodyRaw),
        bass: buildBass(bpm, bassRaw),
        drums,
    };
}

/* ================================================================
 *  Level 3: 潮汐之梦 (Ocean Dream) — 125 BPM · 中等
 * ================================================================ */
function genLevel3() {
    const bpm = 125;
    const approachTime = 1.7;
    const totalBeats = 80;

    const melodyRaw = [];
    let beat = 0;

    // A小调 — 切分节奏，混合四分与八分
    const patterns = [
        // [beat_offset, lane, note]
        [0,   0, 'A4'], [0.5, 2, 'C5'], [1.5, 3, 'E5'],
        [2,   1, 'D5'], [2.5, 3, 'C5'], [3.5, 2, 'B4'],
        [4,   0, 'A4'], [4.5, 1, 'C5'], [5, 2, 'E5'], [5.5, 3, 'A5'],
        [6,   2, 'G5'], [6.5, 1, 'E5'], [7, 0, 'C5'], [7.5, 1, 'A4'],
    ];
    for (const p of patterns) {
        melodyRaw.push([beat + p[0], p[1], p[2]]);
    }
    beat += 8;

    // 第二乐句 — 上行模进
    const p2 = [
        [0,   0, 'B4'], [0.5, 2, 'D5'], [1.5, 3, 'F5'],
        [2,   1, 'E5'], [2.5, 3, 'D5'], [3.5, 2, 'C5'],
        [4,   0, 'B4'], [4.5, 1, 'D5'], [5, 2, 'F5'], [5.5, 3, 'B5'],
        [6,   2, 'A5'], [6.5, 1, 'F5'], [7, 0, 'D5'], [7.5, 1, 'B4'],
    ];
    for (const p of p2) {
        melodyRaw.push([beat + p[0], p[1], p[2]]);
    }
    beat += 8;

    // 第三乐句 — 八分音符密集
    const p3 = ['A4','C5','E5','A5','G5','E5','C5','A4',
                'B4','D5','F5','B5','A5','F5','D5','B4'];
    for (let i = 0; i < p3.length; i++) {
        melodyRaw.push([beat + i * 0.5, i % 4, p3[i]]);
    }
    beat += 8;

    // 第四乐句 — 变奏
    const p4 = ['C5','E5','G5','C6','B5','G5','E5','C5',
                'D5','F5','A5','D5','C5','A4','F4','D4'];
    for (let i = 0; i < p4.length; i++) {
        melodyRaw.push([beat + i * 0.5, i % 4, p4[i]]);
    }
    beat += 8;

    // 收尾 — 长音琶音
    const finale = ['A4','C5','E5','A5','E5','C5','A4','A4'];
    for (let i = 0; i < finale.length; i++) {
        melodyRaw.push([beat + i, i % 4, finale[i]]);
    }

    // 贝斯
    const bassRaw = [];
    const roots = ['A2','A2','A2','A2','F2','F2','G2','G2',
                   'A2','A2','A2','A2','D2','E2','A2','A2'];
    for (let i = 0; i < roots.length; i++) {
        bassRaw.push([i * 2, roots[i], 1.5]);
    }

    const drums = buildDrums(bpm, totalBeats, {
        kick:  [0, 2],
        snare: [1, 3],
        hat:   [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    });

    return {
        id: 3,
        name: '潮汐之梦',
        nameEn: 'Ocean Dream',
        bpm,
        approachTime,
        difficulty: 3,
        color: '#a855f7',
        waveform: 'triangle',
        description: '切分节奏 · 八分音符密集挑战',
        melody: buildMelody(bpm, melodyRaw),
        bass: buildBass(bpm, bassRaw),
        drums,
    };
}

/* ================================================================
 *  Level 4: 雷霆冲击 (Thunder Strike) — 145 BPM · 困难
 * ================================================================ */
function genLevel4() {
    const bpm = 145;
    const approachTime = 1.4;
    const totalBeats = 96;

    const melodyRaw = [];
    let beat = 0;

    // E小调 — 十六分音符快速跑动
    // 第一段：连续十六分音符
    const run1 = ['E4','G4','B4','E5','B4','G4','E4','G4',
                  'F#4','A4','C5','F#5','C5','A4','F#4','A4'];
    for (let i = 0; i < run1.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run1[i]]);
    }
    beat += 4;

    // 第二段
    const run2 = ['G4','B4','D5','G5','D5','B4','G4','B4',
                  'A4','C5','E5','A5','E5','C5','A4','C5'];
    for (let i = 0; i < run2.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run2[i]]);
    }
    beat += 4;

    // 第三段 — 锯齿形
    const run3 = ['B4','D5','E5','D5','C5','D5','E5','F#5',
                  'G5','F#5','E5','D5','C5','B4','A4','G4'];
    for (let i = 0; i < run3.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run3[i]]);
    }
    beat += 4;

    // 第四段 — 上行冲刺
    const run4 = ['E4','F#4','G4','A4','B4','C5','D5','E5',
                  'F#5','G5','A5','B5','C6','B5','A5','G5'];
    for (let i = 0; i < run4.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run4[i]]);
    }
    beat += 4;

    // 重复第一、二段
    for (let i = 0; i < run1.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run1[i]]);
    }
    beat += 4;
    for (let i = 0; i < run2.length; i++) {
        melodyRaw.push([beat + i * 0.25, i % 4, run2[i]]);
    }
    beat += 4;

    // 高速八分音符双音交替
    for (let i = 0; i < 16; i++) {
        const notes = ['E5','B4','E5','B4','E5','B4','E5','B4',
                       'G5','D5','G5','D5','G5','D5','G5','D5'];
        melodyRaw.push([beat + i * 0.5, i % 4, notes[i]]);
    }
    beat += 8;

    // 收尾 — E小调琶音
    const finale = ['E4','G4','B4','E5','B4','G4','E4','B4'];
    for (let i = 0; i < finale.length; i++) {
        melodyRaw.push([beat + i, i % 4, finale[i]]);
    }

    // 贝斯 — 八分音符持续驱动
    const bassRaw = [];
    for (let i = 0; i < totalBeats; i += 0.5) {
        bassRaw.push([i, i % 4 < 2 ? 'E2' : 'B2', 0.4]);
    }

    const drums = buildDrums(bpm, totalBeats, {
        kick:  [0, 1, 2, 3],
        snare: [1, 3],
        hat:   [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    });

    return {
        id: 4,
        name: '雷霆冲击',
        nameEn: 'Thunder Strike',
        bpm,
        approachTime,
        difficulty: 4,
        color: '#ff6b00',
        waveform: 'sawtooth',
        description: '十六分音符高速跑动 · 全力出击',
        melody: buildMelody(bpm, melodyRaw),
        bass: buildBass(bpm, bassRaw),
        drums,
    };
}

/* ================================================================
 *  Level 5: Rush E — 170 BPM · 最终挑战
 *  经典 Rush E 的可玩版：从慢到极快的 E 音冲刺
 * ================================================================ */
function genLevel5() {
    const bpm = 170;
    const approachTime = 1.1;
    const totalBeats = 120;

    const melodyRaw = [];
    let beat = 0;

    // === 第一段：戏剧性开场（四分音符 E，单轨）===
    for (let i = 0; i < 4; i++) {
        melodyRaw.push([beat + i, i % 2 === 0 ? 0 : 1, i < 2 ? 'E4' : 'E4']);
    }
    beat += 4;

    // === 第二段：渐强（八分音符 E，双轨交替）===
    for (let i = 0; i < 8; i++) {
        melodyRaw.push([beat + i * 0.5, i % 2, 'E4']);
    }
    beat += 4;

    // === 第三段：旋律段（E小调）===
    const melodySection = [
        ['E4', 0], ['G4', 1], ['B4', 2], ['E5', 3],
        ['D5', 2], ['B4', 1], ['G4', 0], ['A4', 1],
        ['B4', 2], ['C5', 3], ['D5', 2], ['E5', 3],
        ['D5', 2], ['B4', 1], ['G4', 0], ['E4', 0],
    ];
    for (let i = 0; i < melodySection.length; i++) {
        melodyRaw.push([beat + i * 0.5, melodySection[i][1], melodySection[i][0]]);
    }
    beat += 8;

    // === 第四段：THE RUSH — 十六分音符 E 音洪流 ===
    // 经典的 Rush E 快速段：E 音在四条轨道间快速流动
    const rushLanes = [0, 1, 2, 3, 3, 2, 1, 0];
    const rushNotes = ['E4','E4','E4','E5','E5','E4','E4','E5'];
    for (let repeat = 0; repeat < 6; repeat++) {
        for (let i = 0; i < 8; i++) {
            melodyRaw.push([beat + i * 0.25, rushLanes[i], rushNotes[i]]);
        }
        beat += 2;
    }

    // === 第五段：更密集 — 双轨同时 ===
    for (let repeat = 0; repeat < 4; repeat++) {
        // 两条轨道交替十六分
        for (let i = 0; i < 8; i++) {
            melodyRaw.push([beat + i * 0.25, i < 4 ? 0 : 1, i % 2 === 0 ? 'E4' : 'B4']);
        }
        beat += 2;
        for (let i = 0; i < 8; i++) {
            melodyRaw.push([beat + i * 0.25, i < 4 ? 2 : 3, i % 2 === 0 ? 'E5' : 'B4']);
        }
        beat += 2;
    }

    // === 第六段：冲刺高潮 — 极速三十二分音符 ===
    const climaxLanes = [0, 1, 2, 3, 0, 1, 2, 3];
    for (let repeat = 0; repeat < 4; repeat++) {
        for (let i = 0; i < 16; i++) {
            melodyRaw.push([beat + i * 0.125, climaxLanes[i % 4],
                           repeat < 2 ? 'E5' : 'E6']);
        }
        beat += 2;
    }

    // === 第七段：终极和弦 — 全轨同时 ===
    const finaleChord = ['E4', 'B4', 'E5', 'B5'];
    for (let i = 0; i < 4; i++) {
        for (let lane = 0; lane < 4; lane++) {
            melodyRaw.push([beat + i, lane, finaleChord[lane]]);
        }
    }
    beat += 4;

    // 最后一个长和弦
    for (let lane = 0; lane < 4; lane++) {
        melodyRaw.push([beat, lane, finaleChord[lane], 2]);
    }

    // === 贝斯：E 持续踏板 ===
    const bassRaw = [];
    for (let i = 0; i < totalBeats; i += 1) {
        bassRaw.push([i, i % 4 < 2 ? 'E2' : 'B2', 0.8]);
    }

    // === 鼓：高强度双踩 ===
    const drums = buildDrums(bpm, totalBeats, {
        kick:  [0, 0.5, 1.5, 2, 2.5, 3.5],
        snare: [1, 3],
        hat:   [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75],
    });

    return {
        id: 5,
        name: 'Rush E',
        nameEn: 'Rush E',
        bpm,
        approachTime,
        difficulty: 5,
        color: '#ff2050',
        waveform: 'square',
        description: '最终挑战 · 极速 E 音洪流 · 你能跟上吗？',
        melody: buildMelody(bpm, melodyRaw),
        bass: buildBass(bpm, bassRaw),
        drums,
    };
}

/* ================================================================
 *  汇总所有关卡
 * ================================================================ */
const LEVELS = [
    genLevel1(),
    genLevel2(),
    genLevel3(),
    genLevel4(),
    genLevel5(),
].map((level, i) => ({ ...level, musicFile: `music/level${i + 1}.wav` }));
