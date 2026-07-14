import { access, copyFile, cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(root, 'submission', 'LINE-SHIFT_方向A');

async function exists(path) {
    try {
        await access(path);
        return true;
    } catch {
        return false;
    }
}

async function copy(relativePath) {
    const source = join(root, relativePath);
    const destination = join(output, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
}

await mkdir(output, { recursive: true });

const sourceFiles = [
    'index.html',
    'credits.html',
    'songs.html',
    'README.md',
    'SONGS.md',
    'CREDITS.md',
    '复盘文档.md',
    'css/style.css',
    'js/notes.js',
    'js/audio.js',
    'js/levels.js',
    'js/game.js',
    'js/app.js',
];

for (const file of sourceFiles) await copy(file);

const coverDirectory = join(root, 'assets', 'covers');
for (const name of await readdir(coverDirectory)) {
    if (extname(name).toLowerCase() === '.jpg') await copy(join('assets', 'covers', name));
}

const screenshotDirectory = join(root, '协作截图');
await mkdir(join(output, '协作截图'), { recursive: true });
if (await exists(screenshotDirectory)) {
    await cp(screenshotDirectory, join(output, '协作截图'), { recursive: true });
}

const audioCandidates = [
    'music/Sneaky_Adventure.mp3',
    'music/Fluffing_a_Duck.mp3',
    'music/Run_Amok.mp3',
    'music/Hitman.mp3',
    'music/pack/funk-game-loop.mp3',
    'music/pack/exit-the-premises.mp3',
    'music/pack/raving-energy-faster.mp3',
    'music/pack/cipher.mp3',
    'music/pack/the-cannery.mp3',
];

const embeddedAudio = {};
for (const relativePath of audioCandidates) {
    const source = join(root, relativePath);
    if (!(await exists(source))) continue;
    const bytes = await readFile(source);
    embeddedAudio[relativePath] = `data:audio/mpeg;base64,${bytes.toString('base64')}`;
}

const audioData = [
    '/** 自动生成：用于双击 index.html 时离线播放音乐。 */',
    `globalThis.EMBEDDED_AUDIO = Object.freeze(${JSON.stringify(embeddedAudio)});`,
    '',
].join('\n');
await mkdir(join(output, 'js'), { recursive: true });
await writeFile(join(output, 'js', 'audio-data.js'), audioData, 'utf8');

const realScreenshots = (await readdir(join(output, '协作截图')))
    .filter(name => /\.(png|jpe?g|webp)$/i.test(name));

console.log(`提交目录已生成：${output}`);
console.log(`已内嵌 ${Object.keys(embeddedAudio).length} 个音乐文件，可直接双击 index.html。`);
if (realScreenshots.length < 2) {
    console.warn('提交前仍需加入 2～3 张真实 WorkBuddy 协作截图。');
}
console.log('最后请将文件夹压缩，并按“姓名_方向A.zip”格式重命名。');
