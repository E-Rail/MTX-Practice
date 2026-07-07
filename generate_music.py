#!/usr/bin/env python3
"""
generate_music.py — 为每个关卡生成高质量音乐 WAV 文件
使用 numpy 合成旋律、贝斯、鼓点，加入混响效果
"""

import numpy as np
import wave
import os

SR = 44100  # 采样率

# ===== 音符频率表 =====
NOTES = {
    'C2': 65.41, 'D2': 73.42, 'E2': 82.41, 'F2': 87.31, 'G2': 98.00, 'A2': 110.00, 'B2': 123.47,
    'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
    'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
    'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51,
    'F#4': 369.99, 'G#4': 415.30, 'A#4': 466.16,
    'F#5': 739.99,
}

def b2t(bpm, beat):
    return (beat / bpm) * 60

def build_melody(bpm, raw):
    return [{'time': b2t(bpm, b), 'lane': l, 'freq': NOTES[n], 'duration': b2t(bpm, d) if d else 0.35}
            for b, l, n, *rest in raw for d in [rest[0] if rest else None]]

def build_bass(bpm, raw):
    return [{'time': b2t(bpm, b), 'freq': NOTES[n], 'duration': b2t(bpm, d) if d else 0.5}
            for b, n, *rest in raw for d in [rest[0] if rest else None]]

def build_drums(bpm, total_beats, pattern):
    drums = []
    s = 0
    while s * 0.25 < total_beats:
        b = s * 0.25
        mod = round(b % 4, 2)
        if mod in pattern['kick']:
            drums.append({'time': b2t(bpm, b), 'type': 'kick'})
        if mod in pattern['snare']:
            drums.append({'time': b2t(bpm, b), 'type': 'snare'})
        if 'hat' in pattern and mod in pattern['hat']:
            drums.append({'time': b2t(bpm, b), 'type': 'hat'})
        s += 1
    return drums

# ===== 合成器 =====

def gen_melody_note(freq, duration, wave_type='triangle'):
    n = max(int(SR * duration), 1)
    t = np.linspace(0, duration, n, endpoint=False)
    
    if wave_type == 'square':
        w = np.sign(np.sin(2 * np.pi * freq * t))
    elif wave_type == 'sawtooth':
        w = 2 * (freq * t - np.floor(freq * t + 0.5))
    else:  # triangle
        phase = freq * t
        w = 2 * np.abs(2 * (phase - np.floor(phase + 0.5))) - 1
    
    # 谐波
    w += 0.25 * np.sin(2 * np.pi * freq * 2 * t)
    w += 0.1 * np.sin(2 * np.pi * freq * 3 * t)
    
    # ADSR
    attack = max(int(SR * 0.008), 1)
    decay = max(int(SR * 0.06), 1)
    release = max(int(SR * 0.08), 1)
    sustain = 0.35
    env = np.ones(n) * sustain
    env[:attack] = np.linspace(0, 1, attack)
    if attack + decay < n:
        env[attack:attack+decay] = np.linspace(1, sustain, decay)
    if n - release > attack + decay:
        env[-release:] = np.linspace(sustain, 0, release)
    
    return w * env * 0.4

def gen_bass_note(freq, duration):
    n = max(int(SR * duration), 1)
    t = np.linspace(0, duration, n, endpoint=False)
    w = 2 * (freq * t - np.floor(freq * t + 0.5))  # sawtooth
    
    # 低通滤波（移动平均）
    kernel = max(int(SR * 0.003), 1)
    w = np.convolve(w, np.ones(kernel)/kernel, mode='same')
    
    env = np.ones(n)
    a = max(int(SR * 0.01), 1)
    env[:a] = np.linspace(0, 1, a)
    r = max(int(SR * 0.05), 1)
    if n > r:
        env[-r:] = np.linspace(1, 0, r)
    return w * env * 0.25

def gen_kick(dur=0.15):
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 140 * np.exp(-t * 18)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * np.exp(-t * 12) * 0.5

def gen_snare(dur=0.12):
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    noise = np.random.randn(n)
    # 高通
    kernel = max(int(SR * 0.001), 1)
    lp = np.convolve(noise, np.ones(kernel)/kernel, mode='same')
    hp = noise - lp
    return hp * np.exp(-t * 22) * 0.2

def gen_hat(dur=0.05):
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    noise = np.random.randn(n)
    kernel = max(int(SR * 0.0005), 1)
    lp = np.convolve(noise, np.ones(kernel)/kernel, mode='same')
    hp = noise - lp
    return hp * np.exp(-t * 45) * 0.06

def apply_reverb(sig, decay=0.25):
    result = sig.copy()
    for i in range(1, 4):
        d = int(SR * 0.08 * i)
        g = decay ** i
        if d < len(sig):
            result[d:] += sig[:-d] * g
    return result

def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)

def save_wav(samples, filename):
    samples = np.clip(samples, -1, 1)
    samples = (samples * 32767).astype(np.int16)
    with wave.open(filename, 'w') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(samples.tobytes())

def generate_level(level, filename):
    bpm = level['bpm']
    total_beats = level['total_beats']
    duration = b2t(bpm, total_beats) + 1.0
    total = int(SR * duration)
    mix = np.zeros(total)
    
    # 旋律
    for note in level['melody']:
        s = int(note['time'] * SR)
        ns = gen_melody_note(note['freq'], note['duration'], level['waveform'])
        e = min(s + len(ns), total)
        if s < total:
            mix[s:e] += ns[:e-s]
    
    # 贝斯
    for note in level['bass']:
        s = int(note['time'] * SR)
        ns = gen_bass_note(note['freq'], note['duration'])
        e = min(s + len(ns), total)
        if s < total:
            mix[s:e] += ns[:e-s]
    
    # 鼓点
    for d in level['drums']:
        s = int(d['time'] * SR)
        if d['type'] == 'kick':
            ns = gen_kick()
        elif d['type'] == 'snare':
            ns = gen_snare()
        elif d['type'] == 'hat':
            ns = gen_hat()
        else:
            continue
        e = min(s + len(ns), total)
        if s < total:
            mix[s:e] += ns[:e-s]
    
    # 后处理
    mix = apply_reverb(mix)
    mix = soft_clip(mix, 1.5)
    peak = np.max(np.abs(mix))
    if peak > 0:
        mix = mix * (0.9 / peak)
    
    save_wav(mix, filename)
    print(f"  ✓ {filename} ({duration:.1f}s, {total} samples)")

# ===== 关卡定义 =====

def gen_level1():
    bpm = 85; total_beats = 72
    chords = [['C4','E4','G4','C5'],['D4','F4','A4','D5'],['E4','G4','B4','E5'],
              ['F4','A4','C5','F5'],['G4','B4','D5','G5'],['A4','C5','E5','A5']]
    melody = []; beat = 0
    for c in chords:
        melody += [[beat,0,c[0]],[beat+1,1,c[1]],[beat+2,2,c[2]],[beat+3,3,c[3]],
                   [beat+4,3,c[3]],[beat+5,2,c[2]],[beat+6,1,c[1]],[beat+7,0,c[0]]]
        beat += 8
    scale = ['C4','D4','E4','F4','G4','A4','B4','C5','C5','B4','A4','G4','F4','E4','D4','C4']
    for i, s in enumerate(scale):
        melody.append([beat + i*0.5, i%4, s])
    
    bass = []
    roots = ['C2','C2','D2','D2','E2','E2','F2','F2','G2','G2','A2','A2','C2','C2']
    for i, r in enumerate(roots):
        bass.append([i*4, r, 2])
    
    drums = build_drums(bpm, total_beats, {'kick':[0,2],'snare':[1,3]})
    return {'bpm':bpm,'total_beats':total_beats,'waveform':'triangle',
            'melody':build_melody(bpm,melody),'bass':build_bass(bpm,bass),'drums':drums}

def gen_level2():
    bpm = 105; total_beats = 80
    melody = []; beat = 0
    phrases = [
        ['G4','A4','B4','C5','D5','C5','B4','A4'],
        ['B4','C5','D5','E5','F5','E5','D5','C5'],
        ['C5','D5','E5','F5','G5','F5','E5','D5'],
        ['D5','E5','F5','G5','A5','G5','F5','E5'],
    ]
    for p in phrases:
        for i, n in enumerate(p):
            melody.append([beat + i*0.5, i%4, n])
        beat += 4
    for p in [['E5','D5','C5','B4','A4','B4','C5','D5'],['D5','C5','B4','A4','G4','A4','B4','C5']]:
        for i, n in enumerate(p):
            melody.append([beat + i*0.5, i%4, n])
        beat += 4
    finale = ['G4','B4','D5','G5','G5','D5','B4','G4']
    for i, n in enumerate(finale):
        melody.append([beat + i, i%4, n])
    
    bass = []
    roots = ['G2','C2','C2','G2','D2','G2','G2','C2']
    for i, r in enumerate(roots):
        bass.append([i*4, r, 2])
    
    drums = build_drums(bpm, total_beats, {'kick':[0,2],'snare':[1,3]})
    return {'bpm':bpm,'total_beats':total_beats,'waveform':'triangle',
            'melody':build_melody(bpm,melody),'bass':build_bass(bpm,bass),'drums':drums}

def gen_level3():
    bpm = 125; total_beats = 80
    melody = []; beat = 0
    p1 = [[0,0,'A4'],[0.5,2,'C5'],[1.5,3,'E5'],[2,1,'D5'],[2.5,3,'C5'],[3.5,2,'B4'],
          [4,0,'A4'],[4.5,1,'C5'],[5,2,'E5'],[5.5,3,'A5'],[6,2,'G5'],[6.5,1,'E5'],[7,0,'C5'],[7.5,1,'A4']]
    for b,l,n in p1: melody.append([beat+b,l,n])
    beat += 8
    p2 = [[0,0,'B4'],[0.5,2,'D5'],[1.5,3,'F5'],[2,1,'E5'],[2.5,3,'D5'],[3.5,2,'C5'],
          [4,0,'B4'],[4.5,1,'D5'],[5,2,'F5'],[5.5,3,'B5'],[6,2,'A5'],[6.5,1,'F5'],[7,0,'D5'],[7.5,1,'B4']]
    for b,l,n in p2: melody.append([beat+b,l,n])
    beat += 8
    for p in [['A4','C5','E5','A5','G5','E5','C5','A4','B4','D5','F5','B5','A5','F5','D5','B4'],
              ['C5','E5','G5','C6','B5','G5','E5','C5','D5','F5','A5','D5','C5','A4','F4','D4']]:
        for i, n in enumerate(p):
            melody.append([beat + i*0.5, i%4, n])
        beat += 8
    finale = ['A4','C5','E5','A5','E5','C5','A4','A4']
    for i, n in enumerate(finale):
        melody.append([beat + i, i%4, n])
    
    bass = []
    roots = ['A2','A2','A2','A2','F2','F2','G2','G2','A2','A2','A2','A2','D2','E2','A2','A2']
    for i, r in enumerate(roots):
        bass.append([i*2, r, 1.5])
    
    drums = build_drums(bpm, total_beats, {'kick':[0,2],'snare':[1,3],
        'hat':[0,0.5,1,1.5,2,2.5,3,3.5]})
    return {'bpm':bpm,'total_beats':total_beats,'waveform':'triangle',
            'melody':build_melody(bpm,melody),'bass':build_bass(bpm,bass),'drums':drums}

def gen_level4():
    bpm = 145; total_beats = 96
    melody = []; beat = 0
    runs = [
        ['E4','G4','B4','E5','B4','G4','E4','G4','F#4','A4','C5','F#5','C5','A4','F#4','A4'],
        ['G4','B4','D5','G5','D5','B4','G4','B4','A4','C5','E5','A5','E5','C5','A4','C5'],
        ['B4','D5','E5','D5','C5','D5','E5','F#5','G5','F#5','E5','D5','C5','B4','A4','G4'],
        ['E4','F#4','G4','A4','B4','C5','D5','E5','F#5','G5','A5','B5','C6','B5','A5','G5'],
    ]
    for run in runs:
        for i, n in enumerate(run):
            melody.append([beat + i*0.25, i%4, n])
        beat += 4
    # 重复前两段
    for run in runs[:2]:
        for i, n in enumerate(run):
            melody.append([beat + i*0.25, i%4, n])
        beat += 4
    # 八分音符双音
    notes8 = ['E5','B4','E5','B4','E5','B4','E5','B4','G5','D5','G5','D5','G5','D5','G5','D5']
    for i, n in enumerate(notes8):
        melody.append([beat + i*0.5, i%4, n])
    beat += 8
    finale = ['E4','G4','B4','E5','B4','G4','E4','B4']
    for i, n in enumerate(finale):
        melody.append([beat + i, i%4, n])
    
    bass = []
    for i in range(0, total_beats, 2):
        bass.append([i, 'E2' if i%4 < 2 else 'B2', 0.4])
    
    drums = build_drums(bpm, total_beats, {'kick':[0,1,2,3],'snare':[1,3],
        'hat':[0,0.5,1,1.5,2,2.5,3,3.5]})
    return {'bpm':bpm,'total_beats':total_beats,'waveform':'sawtooth',
            'melody':build_melody(bpm,melody),'bass':build_bass(bpm,bass),'drums':drums}

def gen_level5():
    bpm = 170; total_beats = 120
    melody = []; beat = 0
    # 开场
    for i in range(4):
        melody.append([beat+i, i%2, 'E4'])
    beat += 4
    # 渐强
    for i in range(8):
        melody.append([beat+i*0.5, i%2, 'E4'])
    beat += 4
    # 旋律段
    mel_section = [['E4',0],['G4',1],['B4',2],['E5',3],['D5',2],['B4',1],['G4',0],['A4',1],
                   ['B4',2],['C5',3],['D5',2],['E5',3],['D5',2],['B4',1],['G4',0],['E4',0]]
    for i, (n, l) in enumerate(mel_section):
        melody.append([beat+i*0.5, l, n])
    beat += 8
    # Rush 段
    rush_lanes = [0,1,2,3,3,2,1,0]
    rush_notes = ['E4','E4','E4','E5','E5','E4','E4','E5']
    for rep in range(6):
        for i in range(8):
            melody.append([beat+i*0.25, rush_lanes[i], rush_notes[i]])
        beat += 2
    # 密集段
    for rep in range(4):
        for i in range(8):
            melody.append([beat+i*0.25, 0 if i<4 else 1, 'E4' if i%2==0 else 'B4'])
        beat += 2
        for i in range(8):
            melody.append([beat+i*0.25, 2 if i<4 else 3, 'E5' if i%2==0 else 'B4'])
        beat += 2
    # 高潮
    climax = [0,1,2,3,0,1,2,3]
    for rep in range(4):
        for i in range(16):
            melody.append([beat+i*0.125, climax[i%4], 'E5' if rep<2 else 'E6'])
        beat += 2
    # 终极和弦
    finale = ['E4','B4','E5','B5']
    for i in range(4):
        for l in range(4):
            melody.append([beat+i, l, finale[l]])
    beat += 4
    for l in range(4):
        melody.append([beat, l, finale[l], 2])
    
    bass = []
    for i in range(0, total_beats, 1):
        bass.append([i, 'E2' if i%4 < 2 else 'B2', 0.8])
    
    drums = build_drums(bpm, total_beats, {
        'kick':[0,0.5,1.5,2,2.5,3.5],'snare':[1,3],
        'hat':[0,0.25,0.5,0.75,1,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5,3.75]})
    return {'bpm':bpm,'total_beats':total_beats,'waveform':'square',
            'melody':build_melody(bpm,melody),'bass':build_bass(bpm,bass),'drums':drums}

# ===== 主程序 =====

if __name__ == '__main__':
    os.makedirs('music', exist_ok=True)
    levels = [
        ('music/level1.wav', gen_level1()),
        ('music/level2.wav', gen_level2()),
        ('music/level3.wav', gen_level3()),
        ('music/level4.wav', gen_level4()),
        ('music/level5.wav', gen_level5()),
    ]
    print("Generating music files...")
    for filename, level in levels:
        generate_level(level, filename)
    print("Done!")
