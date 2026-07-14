const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const clock = { seconds: 0 };
const canvasListeners = new Map();
const capturedPointers = new Set();
const canvasRect = { left: 0, top: 0, width: 1280, height: 720 };
const gradient = { addColorStop() {} };
const context2d = new Proxy({}, {
    get(target, property) {
        if (property === 'createLinearGradient' || property === 'createRadialGradient') return () => gradient;
        if (!(property in target)) target[property] = () => {};
        return target[property];
    },
});
const canvas = {
    width: 1280,
    height: 720,
    getContext: () => context2d,
    getBoundingClientRect: () => ({ ...canvasRect }),
    addEventListener(type, handler) { canvasListeners.set(type, handler); },
    setPointerCapture(id) { capturedPointers.add(id); },
    hasPointerCapture(id) { return capturedPointers.has(id); },
    releasePointerCapture(id) { capturedPointers.delete(id); },
};
const audio = {
    musicBuffer: null,
    ctx: { get currentTime() { return clock.seconds; }, state: 'running' },
    hitCount: 0,
    playHitSound() { this.hitCount++; },
    stopMusic() {},
    stopSynth() {},
    fadeOutMusic() {},
};
const sandbox = {
    console,
    Math,
    Map,
    Set,
    Promise,
    performance: { now: () => clock.seconds * 1000 },
    window: {
        matchMedia: () => ({ matches: false }),
        devicePixelRatio: 1,
        setTimeout,
    },
    document: {},
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('js/notes.js', 'utf8'), sandbox);
vm.runInContext(`${fs.readFileSync('js/game.js', 'utf8')}\nglobalThis.RhythmGame = RhythmGame;`, sandbox);

const noteColors = vm.runInContext('({ ...NOTE_TYPE_COLORS })', sandbox);
assert.equal(noteColors.tap, '#35bfff', 'separate tap notes must be blue');
assert.equal(noteColors.drag, '#ffd83d', 'continuous drag notes must be yellow');

function freshGame(notes) {
    clock.seconds = 0;
    audio.hitCount = 0;
    const game = new sandbox.RhythmGame(canvas, audio, {});
    game.state = 'playing';
    game.useAudioClock = true;
    game.songStartTime = 0;
    game.songStartPerf = 0;
    game.line = { x: 640, y: 720 * 0.66, angle: 0, alpha: 1 };
    game.notes = notes;
    game.totalNotes = notes.length;
    return game;
}

function note(overrides = {}) {
    return {
        time: 0,
        position: 0,
        type: 'tap',
        side: 1,
        speed: 1,
        hit: false,
        missed: false,
        holding: false,
        holdTouchId: null,
        ...overrides,
    };
}

freshGame([]);
assert.deepEqual(
    [...canvasListeners.keys()].sort(),
    ['lostpointercapture', 'pointercancel', 'pointerdown', 'pointermove', 'pointerup'],
    'gameplay should use one stable Pointer Events path',
);

{
    const target = note({ position: 0.213 });
    const game = freshGame([target]);
    canvasRect.width = 640;
    canvasRect.height = 360;
    const handler = canvasListeners.get('pointerdown');
    let prevented = false;
    handler({
        pointerType: 'touch', pointerId: 41,
        clientX: (640 + 0.213 * 1280) / 2,
        clientY: 180,
        cancelable: true,
        preventDefault() { prevented = true; },
    });
    assert.equal(target.hit, true, 'a real scaled touch pointer should hit the rendered bar center');
    assert.equal(prevented, true, 'touch pointers should suppress browser gestures');
    assert.equal(capturedPointers.has(41), true, 'touch pointers should be captured');
    canvasListeners.get('pointerup')({ pointerType: 'touch', pointerId: 41, cancelable: true, preventDefault() {} });
    assert.equal(game.activeTouches.size, 0, 'pointerup should clear the active touch');
    assert.equal(capturedPointers.has(41), false, 'pointerup should release capture');
    canvasRect.width = 1280;
    canvasRect.height = 720;
}

{
    const target = note();
    const game = freshGame([target]);
    canvasListeners.get('pointerdown')({
        pointerType: 'mouse', pointerId: 1, button: 0, clientX: 640, clientY: 360,
        cancelable: true, preventDefault() {},
    });
    assert.equal(target.hit, true, 'a primary desktop click should behave like one touch contact');
    assert.equal(game.activeTouches.size, 1, 'an accepted mouse pointer should be tracked until pointerup');
    game._clearActiveTouches();
}

{
    const target = note();
    const game = freshGame([target]);
    canvasListeners.get('pointerdown')({
        pointerType: 'mouse', pointerId: 2, button: 2, clientX: 640, clientY: 360,
        cancelable: true, preventDefault() {},
    });
    assert.equal(target.hit, false, 'a non-primary mouse button must not hit');
    assert.equal(game.activeTouches.size, 0, 'a non-primary click must not create a contact');
}

{
    const target = note({ position: 0.213 });
    const game = freshGame([target]);
    game._handlePress(1, 640 + 0.213 * 1280, 360);
    assert.equal(target.hit, true, 'the visible rectangular bar center should hit');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const boundary = 640 + game._hitHalfWidth(target);
    const touchTop = game.line.y - game._touchZoneHalfHeight();
    game._handlePress(1, boundary, touchTop);
    assert.equal(target.hit, true, 'the inclusive X and touch-zone boundaries should hit');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const touchTop = game.line.y - game._touchZoneHalfHeight();
    game._handlePress(1, 640, touchTop);
    assert.equal(target.hit, true, 'the expanded upper touch-zone edge should hit the same X');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const touchBottom = game.line.y + game._touchZoneHalfHeight();
    game._handlePress(1, 640, touchBottom);
    assert.equal(target.hit, true, 'the expanded lower touch-zone edge should hit the same X');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const touchBottom = game.line.y + game._touchZoneHalfHeight();
    game._handlePress(1, 640 + game._hitHalfWidth(target) + 1, touchBottom);
    assert.equal(target.hit, false, 'the larger touch zone must not accept a pointer outside the bar X range');
}

{
    const above = note({ position: 0 });
    const game = freshGame([above]);
    game._handlePress(1, 640, game.line.y - game._touchZoneHalfHeight() - 1);
    assert.equal(above.hit, false, 'one pixel above the touch zone must not hit');

    const below = note({ position: 0 });
    const second = freshGame([below]);
    second._handlePress(1, 640, second.line.y + second._touchZoneHalfHeight() + 1);
    assert.equal(below.hit, false, 'one pixel below the touch zone must not hit');
}

{
    const target = note({ position: 0, time: 0.1 });
    const game = freshGame([target]);
    game._handlePress(1, 640, game.line.y);
    assert.equal(target.hit, false, 'matching X and touch Y must not bypass the note judgment band');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const bandSeconds = game._judgmentBandHalfHeight() / game.approachSpeed;
    clock.seconds = bandSeconds;
    game._handlePress(1, 640, game.line.y + game._touchZoneHalfHeight());
    assert.equal(target.hit, true, 'the late edge of the narrow note hitbox should remain hittable');
}

{
    const target = note({ position: 0 });
    const game = freshGame([target]);
    const bandSeconds = game._judgmentBandHalfHeight() / game.approachSpeed;
    clock.seconds = bandSeconds + 0.001;
    game._handlePress(1, 640, game.line.y);
    assert.equal(target.hit, false, 'a note beyond the narrow hitbox must not hit');
    game._checkMisses(clock.seconds);
    assert.equal(target.missed, true, 'a note should miss only after leaving the narrow hitbox');
}

{
    const target = note({ type: 'hold', position: 0.08, duration: 1, endTime: 1 });
    const game = freshGame([target]);
    const x = 640 + 0.08 * 1280;
    game._handlePress(1, x, 360);
    game._handleMove(1, 40, 680);
    clock.seconds = 0.5;
    game._checkHeldNotes(0.5);
    assert.equal(target.missed, false, 'a latched hold should not require chasing its moving bar');
    clock.seconds = 1;
    game._checkHeldNotes(1);
    assert.equal(target.hit, true, 'a maintained hold should complete');
    assert.equal(audio.hitCount, 1, 'a hold should play one hit sound');
}

{
    const target = note({ type: 'hold', position: 0, duration: 1, endTime: 1 });
    const game = freshGame([target]);
    game._handlePress(1, 640, 360);
    clock.seconds = 0.4;
    game._handleReleaseById(1);
    assert.equal(target.missed, true, 'releasing a hold early must miss');
}

{
    const target = note({ type: 'hold', duration: 1, endTime: 1 });
    const game = freshGame([target]);
    const down = canvasListeners.get('pointerdown');
    down({ pointerType: 'touch', pointerId: 52, clientX: 640, clientY: 360, cancelable: true, preventDefault() {} });
    assert.equal(target.holding, true, 'pointerdown should visibly latch a hold head');
    canvasListeners.get('pointercancel')({ pointerType: 'touch', pointerId: 52, cancelable: true, preventDefault() {} });
    assert.equal(target.missed, true, 'a cancelled hold pointer should miss once');
    assert.equal(game.activeTouches.size, 0, 'pointercancel should clear the touch');
    canvasListeners.get('lostpointercapture')({ pointerType: 'touch', pointerId: 52, cancelable: false, preventDefault() {} });
    assert.equal(game.judgments.miss, 1, 'lost capture after cancellation must be idempotent');
}

{
    const timingCloser = note({ position: 0, time: 0 });
    const physicallyTouched = note({ position: 0.03, time: 0.06 });
    const game = freshGame([timingCloser, physicallyTouched]);
    game._handlePress(1, 640 + 0.03 * 1280, 360 - 0.06 * game.approachSpeed);
    assert.equal(physicallyTouched.hit, true, 'the spatially touched bar should win overlapping timing windows');
    assert.equal(timingCloser.hit, false, 'a timing-closer neighboring bar must not steal the touch');
}

{
    const target = note({ type: 'drag', position: 0 });
    const game = freshGame([target]);
    game._handlePress(1, 640, 360);
    game._checkDragNotes(0);
    assert.equal(target.hit, true, 'a live stationary contact in the strip should catch a drag');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.06 });
    const game = freshGame([target]);
    game._handlePress(1, 610, 360 - 0.06 * game.approachSpeed);
    clock.seconds = 0.06;
    game._handleMove(1, 670, 360);
    assert.equal(target.hit, true, 'a sideways swipe should hit a flick');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.04 });
    const game = freshGame([target]);
    const swipeY = game.line.y + game._touchZoneHalfHeight() - 2;
    game._handlePress(1, 400, swipeY);
    clock.seconds = 0.04;
    game._handleMove(1, 880, swipeY);
    assert.equal(target.hit, true, 'a fast swipe segment crossing the X strip must hit even when both endpoints are outside');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.05 });
    const game = freshGame([target]);
    game._handlePress(1, 400, game.line.y);
    clock.seconds = 0.15;
    game._handleMove(1, 880, game.line.y);
    assert.equal(target.hit, true, 'a coarse pointer segment must hit when it crossed X and timing between events');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.04 });
    const game = freshGame([target]);
    const outsideY = game.line.y - game._touchZoneHalfHeight() - 2;
    game._handlePress(1, 400, outsideY);
    clock.seconds = 0.04;
    game._handleMove(1, 880, outsideY);
    assert.equal(target.hit, false, 'the same swipe entirely outside the touch zone must not hit');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.12 });
    const game = freshGame([target]);
    game._handlePress(1, 640, 360);
    clock.seconds = 0.12;
    game._handleMove(1, 650, 360);
    assert.equal(target.hit, false, 'a short slow movement must not hit a flick');
}

{
    const target = note({ type: 'flick', position: 0, time: 0.06 });
    const game = freshGame([target]);
    game._handlePress(1, 610, 360 - 0.06 * game.approachSpeed);
    clock.seconds = 0.06;
    game._handleMove(1, 650, 360);
    assert.equal(target.hit, true, 'a diagonal swipe in any direction should hit a flick');
}

{
    const target = note({ type: 'drag', position: 0, time: 0.15 });
    const game = freshGame([target]);
    game._handlePress(1, 300, 360);
    clock.seconds = 0.04;
    game._handleMove(1, 640, 360 - (0.15 - 0.04) * game.approachSpeed);
    clock.seconds = 0.1;
    game._handleMove(1, 300, 360);
    clock.seconds = 0.15;
    game._checkDragNotes(0.15);
    assert.equal(target.hit, false, 'a departed historical crossing must not catch a drag');
}

{
    const left = note({ position: -0.08 });
    const right = note({ position: 0.08 });
    const game = freshGame([left, right]);
    const handler = canvasListeners.get('pointerdown');
    handler({ pointerType: 'touch', pointerId: 1, clientX: 640 + 0.08 * 1280, clientY: 360, cancelable: true, preventDefault() {} });
    handler({ pointerType: 'touch', pointerId: 2, clientX: 640 - 0.08 * 1280, clientY: 360, cancelable: true, preventDefault() {} });
    assert.equal(left.hit && right.hit, true, 'two simultaneous exact touches should resolve a chord uniquely');
    game._clearActiveTouches();
}

{
    const game = freshGame([]);
    game.activeTouches.set(1, { samples: [] });
    game._endGame();
    assert.equal(game.activeTouches.size, 0, 'ending should clear outstanding touches');
}

{
    const game = freshGame([]);
    const early = game._lineStateAt(-2);
    const late = game._lineStateAt(20);
    assert.equal(early.x, 640, 'line X must stay fixed');
    assert.equal(early.y, 720 * 0.66, 'line Y must stay fixed');
    assert.equal(early.angle, 0, 'line rotation must stay fixed');
    assert.deepEqual(early, late, 'line must not drift while notes approach');
}

{
    const target = note({ time: 0 });
    const game = freshGame([target]);
    let draws = 0;
    game._drawTapNote = () => { draws++; };
    game._drawNotes(-0.01);
    assert.equal(draws, 1, 'a bar should render immediately before the judgment line');
    game._drawNotes(0);
    assert.equal(draws, 1, 'a bar should disappear exactly when it reaches the judgment line');
    const bandSeconds = game._judgmentBandHalfHeight() / game.approachSpeed;
    game._checkMisses(bandSeconds);
    assert.equal(target.missed, false, 'the invisible lower half of the drawn hitbox should preserve late input');
    game._checkMisses(bandSeconds + 0.001);
    assert.equal(target.missed, true, 'an unhit bar should miss after leaving the hitbox');
}

{
    const target = note({ time: 1, side: -1 });
    const game = freshGame([target]);
    const yEarly = game._noteLocalY(target, 0);
    const yLater = game._noteLocalY(target, 0.5);
    assert.ok(yEarly < yLater && yLater < 0, 'legacy side data must still descend monotonically from above');
    clock.seconds = 1.05;
    game._handlePress(1, 640, game.line.y);
    assert.equal(target.hit, true, 'the annotated lower half of the hitbox should allow a small late tap');
}

{
    const game = freshGame([]);
    game.songStartTime = 10;
    game.songStartPerf = -999;
    clock.seconds = 12.5;
    assert.equal(game._getSongPos(), 2.5, 'the chart clock must follow AudioContext time instead of visual-frame time');
}

const levelsSource = fs.readFileSync('js/levels.js', 'utf8');
assert.equal(/chartSeed|positionWave|Math\.sin/.test(levelsSource), false, 'production charts must not use wandering seed or sine placement');
vm.runInContext(`${levelsSource}\nglobalThis.LEVELS_FOR_TEST = LEVELS;`, sandbox);
const fixedPositions = new Set([-0.32, -0.20, -0.10, 0, 0.10, 0.20, 0.32]);
const expectedCounts = [61, 165, 216, 286, 370];
for (const level of sandbox.LEVELS_FOR_TEST) {
    assert.equal(
        level.melody.slice(0, 4).map(item => item.type).join(','),
        'tap,tap,tap,tap',
        `level ${level.id} should open with four immediately readable taps`,
    );
    assert.equal(level.melody.every(item => item.side === 1), true, `level ${level.id} should only descend toward the line`);
    assert.equal(level.melody[0].beat, 4, `level ${level.id} should begin on a measure downbeat`);
    assert.equal(level.melody.every(item => Math.abs(item.beat * 4 - Math.round(item.beat * 4)) < 1e-8), true, `level ${level.id} should stay on the beat grid`);
    assert.equal(level.melody.every(item => fixedPositions.has(Number(item.position.toFixed(2)))), true, `level ${level.id} should use authored X anchors only`);
    assert.equal(level.audioFiles.every(track => Number.isFinite(track.gridBpm) && Number.isFinite(track.beatZeroSec) && Number.isFinite(track.gridPulsesPerBar)), true, `level ${level.id} audio candidates need explicit grid metadata`);

    const dragNotes = level.melody.filter(item => item.type === 'drag');
    for (const drag of dragNotes) {
        assert.equal(
            dragNotes.some(other => other !== drag && Math.abs(other.beat - drag.beat) <= 0.5),
            true,
            `level ${level.id} must not color an isolated note as a continuous yellow drag`,
        );
    }

    const firstPhrase = level.melody
        .filter(item => item.beat >= 4 && item.beat < 36)
        .map(item => [item.beat - 4, item.position, item.type, Number(item.duration.toFixed(6))]);
    const repeatedPhrase = level.melody
        .filter(item => item.beat >= 36 && item.beat < 68)
        .map(item => [item.beat - 36, item.position, item.type, Number(item.duration.toFixed(6))]);
    assert.deepEqual(JSON.parse(JSON.stringify(repeatedPhrase)), JSON.parse(JSON.stringify(firstPhrase)), `level ${level.id} should repeat its authored eight-bar phrase exactly`);

    const simultaneous = new Map();
    for (const item of level.melody) {
        const positions = simultaneous.get(item.beat) || [];
        assert.equal(positions.every(position => Math.abs(position - item.position) >= 0.13), true, `level ${level.id} chords must remain physically separated`);
        positions.push(item.position);
        simultaneous.set(item.beat, positions);
    }

    if (level.difficulty === 1) {
        assert.equal(level.melody.every(item => Number.isInteger(item.beat)), true, 'EZ should use whole-beat notes only');
    } else if (level.difficulty <= 3) {
        assert.equal(level.melody.every(item => Number.isInteger(item.beat * 2)), true, `level ${level.id} should use eighth-note resolution`);
    }

    if (expectedCounts[level.id - 1]) {
        assert.equal(level.melody.length, expectedCounts[level.id - 1], `level ${level.id} note count should remain authored and stable`);
    }
}

console.log('engine smoke tests passed');
