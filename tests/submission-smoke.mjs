import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = relativePath => readFile(join(root, relativePath), 'utf8');

const [index, app, audio, levels, game, buildSite, readme, reflection, credits] = await Promise.all([
    read('index.html'),
    read('js/app.js'),
    read('js/audio.js'),
    read('js/levels.js'),
    read('js/game.js'),
    read('scripts/build-site.mjs'),
    read('README.md'),
    read('复盘文档.md'),
    read('credits.html'),
]);

assert.match(index, /<html lang="zh-CN">/, 'the project language must be Simplified Chinese');
for (const phrase of ['选择曲目', '游玩说明', '无固定轨道', '返回曲库', '最大连击', '准确率']) {
    assert.ok(index.includes(phrase), `missing Chinese UI phrase: ${phrase}`);
}
for (const phrase of ['新谱面', '正在加载音频', '演示音频', '曲目完成', '下一曲']) {
    assert.ok(app.includes(phrase), `missing Chinese dynamic phrase: ${phrase}`);
}
for (const phrase of ['完美', '优秀', '良好', '失误', '连击']) {
    assert.ok(game.includes(phrase), `missing Chinese judgment phrase: ${phrase}`);
}
for (const phrase of ['玻璃地平线', '天鹅绒回路', '动能绽放', '红线', '零号信号']) {
    assert.ok(levels.includes(phrase), `missing Chinese chart alias: ${phrase}`);
}

const dataScriptIndex = index.indexOf('js/audio-data.js');
const audioScriptIndex = index.indexOf('js/audio.js');
assert.ok(dataScriptIndex >= 0 && dataScriptIndex < audioScriptIndex, 'embedded audio data must load before audio.js');
assert.ok(audio.includes('globalThis.EMBEDDED_AUDIO'), 'audio loader must support the direct-open embedded soundtrack');
assert.ok(audio.includes('primeMusic'), 'audio engine must provide a media-element fallback for embedded browsers');
assert.ok(buildSite.includes('data:audio/mpeg;base64'), 'the public site build must embed soundtracks for CodeBuddy');

for (const heading of ['## 选题方向', '## 主要功能（200 字以内）', '## 启动方式', '## WorkBuddy 协作截图']) {
    assert.ok(readme.includes(heading), `README is missing required heading: ${heading}`);
}
assert.ok(readme.includes('方向 A：音乐主题小游戏'), 'README must identify Direction A');
assert.ok(readme.includes('双击根目录中的 `index.html`'), 'README must name the file to double-click');

const summaryMatch = readme.match(/## 主要功能（200 字以内）\s+([\s\S]*?)\s+## 启动方式/);
assert.ok(summaryMatch, 'README feature summary could not be found');
const summaryLength = summaryMatch[1].replace(/\s/g, '').length;
assert.ok(summaryLength <= 200, `README feature summary is ${summaryLength} characters; maximum is 200`);

const reflectionBody = reflection
    .replace(/^#.*$/gm, '')
    .replace(/^\d+\.\s*/gm, '')
    .replace(/\s/g, '');
assert.ok(reflectionBody.length >= 100 && reflectionBody.length <= 300,
    `reflection is ${reflectionBody.length} characters; required range is 100-300`);

assert.ok(credits.includes('CC BY 4.0'), 'visible credits must include the music license');
assert.ok(credits.includes('返回游戏'), 'credits page must provide Chinese navigation');

const requiredMusic = [
    'music/Sneaky_Adventure.mp3',
    'music/Fluffing_a_Duck.mp3',
    'music/Run_Amok.mp3',
    'music/Hitman.mp3',
];
await Promise.all(requiredMusic.map(path => access(join(root, path))));
await access(join(root, 'scripts/build-submission.mjs'));

console.log('submission smoke tests passed');
