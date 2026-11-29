/**
 * 书画长河 —— 单文件构建
 *
 *   node shuhua-river/tools/build-single.mjs              # 图片全部内联 → shuhua-river/shuhua-river.html
 *   node shuhua-river/tools/build-single.mjs --no-images  # 不内联图片（需连同 assets/images/ 一起拷）
 *
 * 为什么要单文件：双击就能看，不需要起服务器；AI 仍然可以连本机 tea_a2。
 * 背景声是 Web Audio 实时合成的，本来就没有音频文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(ROOT, 'shuhua-river.html');
const NO_IMAGES = process.argv.includes('--no-images');

const SCRIPTS = [
  'assets/images/sources.js',
  'src/data.js',
  'src/core.js',
  'src/audio.js',
  'src/online.js',
  'src/app.js',
];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/** 防止源码里的 </script 提前闭合当前脚本块 */
function safeInline(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function dataUri(p, mime) {
  return 'data:' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
}

function imageMap() {
  const map = {};
  const dir = path.join(ROOT, 'assets', 'images');
  for (const file of fs.readdirSync(dir)) {
    if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    map['assets/images/' + file] = dataUri(path.join(dir, file), mime);
  }
  return map;
}

function main() {
  let html = read('index.html');

  const cssTag = /<link rel="stylesheet" href="src\/styles\.css"\s*\/?>/;
  if (!cssTag.test(html)) throw new Error('找不到 styles.css 的 link');
  html = html.replace(cssTag, () => '<style>\n' + read('src/styles.css') + '\n</style>');

  for (const rel of SCRIPTS) {
    const tag = new RegExp('<script src="' + rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"></script>');
    if (!tag.test(html)) throw new Error('找不到脚本标签：' + rel);
    html = html.replace(tag, () => '<script>\n' + safeInline(read(rel)) + '\n</script>');
  }

  if (!NO_IMAGES) {
    const map = imageMap();
    for (const [rel, uri] of Object.entries(map)) {
      html = html.split(rel).join(uri);
    }
  }

  fs.writeFileSync(OUT, html, 'utf8');
  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(2);
  console.log('已生成 ' + path.relative(process.cwd(), OUT) + '（' + mb + ' MB）');
  if (NO_IMAGES) console.log('注意：--no-images 模式需要把 assets/images/ 一起拷走。');
}

main();
