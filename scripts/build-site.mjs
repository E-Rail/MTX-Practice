import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const client = join(root, 'dist', 'client');
const server = join(root, 'dist', 'server');

async function copy(relativePath) {
    const source = join(root, relativePath);
    const destination = join(client, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
}

await mkdir(client, { recursive: true });
await mkdir(server, { recursive: true });

const soundtrackFiles = [
    { source: 'music/Sneaky_Adventure.mp3', webClip: 'music/web/Sneaky_Adventure.mp3' },
    { source: 'music/Fluffing_a_Duck.mp3', webClip: 'music/web/Fluffing_a_Duck.mp3' },
    { source: 'music/Run_Amok.mp3', webClip: 'music/web/Run_Amok.mp3' },
    { source: 'music/Hitman.mp3', webClip: 'music/web/Hitman.mp3' },
];

const runtimeFiles = [
    'index.html',
    'credits.html',
    'songs.html',
    'css/style.css',
    'js/notes.js',
    'js/audio-data.js',
    'js/audio.js',
    'js/levels.js',
    'js/game.js',
    'js/app.js',
    ...soundtrackFiles.map(track => track.source),
];

for (const file of runtimeFiles) await copy(file);

// CodeBuddy Cloud Studio's temporary static server omits MP3 files. Embed the
// same soundtracks in JavaScript so the public share build remains audible.
const embeddedAudio = {};
for (const track of soundtrackFiles) {
    const bytes = await readFile(join(root, track.webClip));
    embeddedAudio[track.source] = `data:audio/mpeg;base64,${bytes.toString('base64')}`;
}
const embeddedAudioSource = [
    '/** Soundtracks embedded for static hosts that omit audio assets. */',
    `globalThis.EMBEDDED_AUDIO = Object.freeze(${JSON.stringify(embeddedAudio)});`,
    '',
].join('\n');
await writeFile(join(client, 'js', 'audio-data.js'), embeddedAudioSource, 'utf8');

const coverDirectory = join(root, 'assets', 'covers');
for (const name of await readdir(coverDirectory)) {
    if (extname(name).toLowerCase() === '.jpg') await copy(join('assets', 'covers', name));
}

const workerSource = `/** LINE//SHIFT static-site worker. */
export default {
    async fetch(request, env) {
        return env.ASSETS.fetch(request);
    },
};
`;
await writeFile(join(server, 'index.js'), workerSource, 'utf8');

console.log(`网站构建完成：${join(root, 'dist')}`);
