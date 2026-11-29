/*
 * 打包：一次出两份扩展（Firefox / Chrome），外加可以直接「加载已解压」的目录。
 *   node tea-select/tools/build.mjs
 *
 * 产物：
 *   tea-select/dist/firefox/   ← 解压目录（manifest：事件页 + SVG 图标）
 *   tea-select/dist/chrome/    ← 解压目录（manifest：Service Worker + PNG 图标）
 *   tea-select/dist/tea-select-<版本>-firefox.zip
 *   tea-select/dist/tea-select-<版本>-chrome.zip
 *
 * 只维护一份 manifest.json（Firefox 的那份），Chrome 的由 tools/manifest.mjs 派生，
 * PNG 图标由 tools/make-icons.mjs 现场画（Chrome 的扩展图标不认 SVG）。
 *
 * 注意：GNU tar 的 `-a` 只会按后缀猜 gzip/bzip2/xz，猜不到 zip 就原样打成 tar
 * （文件叫 .zip、内容却是 tar，浏览器装不上）。所以这里自己挑打包器：
 * bsdtar（-a 认 .zip）→ zip 命令 → 都没有就报错。打完还要验一下 ZIP 魔数。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readManifest, chromeManifest, validateManifest, missingFiles } from './manifest.mjs';
import { writeIcons } from './make-icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const dist = path.join(root, 'dist');
const firefoxManifest = readManifest(root);
const version = firefoxManifest.version;

const targets = [
  {
    name: 'firefox',
    manifest: firefoxManifest,
    hint: '安装：Firefox → about:debugging#/runtime/this-firefox → 临时载入附加组件 → 选这个 zip（或选 dist/firefox 目录）',
  },
  {
    name: 'chrome',
    manifest: chromeManifest(firefoxManifest),
    hint: '安装：Chrome → chrome://extensions → 打开「开发者模式」→ 加载已解压的扩展程序 → 选 dist/chrome 目录',
  },
];

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

// ────────────────────────── 工具 ──────────────────────────

function which(cmd) {
  // Windows 上不一定有 sh（git-bash 的 sh 常常不在 PATH 里）→ 先用 where
  const probes =
    process.platform === 'win32'
      ? [
          { bin: 'where', args: [cmd] },
          { bin: 'sh', args: ['-c', `command -v ${cmd}`] },
        ]
      : [{ bin: 'sh', args: ['-c', `command -v ${cmd}`] }];
  for (const p of probes) {
    const res = spawnSync(p.bin, p.args, { encoding: 'utf8' });
    const out = res.status === 0 ? String(res.stdout || '').trim() : '';
    if (out) return out.split(/\r?\n/)[0].trim();
  }
  return '';
}

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

// Windows 自带的 bsdtar 叫 tar.exe（System32），所以两个名字都找
const bsdtar = which('bsdtar') || which('tar');
const zipBin = which('zip');
if (!bsdtar && !zipBin) {
  console.error('打包失败：找不到 bsdtar，也没有 zip 命令');
  process.exit(1);
}

function makeZip(stage, outFile) {
  const cmd = bsdtar
    ? { bin: bsdtar, args: ['-a', '-c', '-f', outFile, 'manifest.json', 'src', 'icons'] }
    : { bin: zipBin, args: ['-r', '-q', outFile, 'manifest.json', 'src', 'icons'] };
  const res = spawnSync(cmd.bin, cmd.args, { cwd: stage, stdio: 'inherit' });
  if (res.status !== 0) {
    console.error('打包失败（退出码 ' + res.status + '）：' + outFile);
    process.exit(1);
  }

  // 真的是 zip 吗？manifest.json 在根目录吗？
  const head = fs.readFileSync(outFile).subarray(0, 4);
  if (!(head[0] === 0x50 && head[1] === 0x4b)) {
    console.error('打包失败：产物不是 zip（开头字节 ' + head.toString('hex') + '）');
    process.exit(1);
  }
  const list = spawnSync('unzip', ['-Z1', outFile], { encoding: 'utf8' });
  if (list.status === 0 && !list.stdout.split('\n').includes('manifest.json')) {
    console.error('打包失败：manifest.json 不在压缩包根目录');
    process.exit(1);
  }
  return fs.statSync(outFile).size;
}

// ────────────────────────── 出包 ──────────────────────────

const built = [];
for (const target of targets) {
  const stage = path.join(dist, target.name);
  fs.mkdirSync(stage, { recursive: true });
  copyTree(path.join(root, 'src'), path.join(stage, 'src'));
  copyTree(path.join(root, 'icons'), path.join(stage, 'icons'));

  if (target.name === 'chrome') {
    // Chrome 只认位图图标：把源目录里的旧 PNG 清掉，按 icons/icon.svg 的形状重画
    for (const f of fs.readdirSync(path.join(stage, 'icons'))) {
      if (/\.png$/i.test(f)) fs.rmSync(path.join(stage, 'icons', f), { force: true });
    }
    writeIcons(path.join(stage, 'icons'));
  }

  const errors = validateManifest(target.manifest, target.name).concat(
    missingFiles(target.manifest, stage).map((f) => 'manifest 引用的文件不存在：' + f)
  );
  if (errors.length) {
    console.error(`✗ ${target.name} 的 manifest 有问题：`);
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }

  fs.writeFileSync(
    path.join(stage, 'manifest.json'),
    JSON.stringify(target.manifest, null, 2) + '\n'
  );

  const outFile = path.join(dist, `tea-select-${version}-${target.name}.zip`);
  const size = makeZip(stage, outFile);
  built.push({ target, outFile, size });
  console.log(
    `已打包：dist/${path.basename(outFile)}（${(size / 1024).toFixed(1)} KB）+ 解压目录 dist/${target.name}/`
  );
}

for (const b of built) {
  console.log('\n[' + b.target.name + '] ' + b.target.hint);
}
console.log('\nFirefox 的 manifest 是手写的那份；Chrome 的那份由它派生（见 tools/manifest.mjs）。');
