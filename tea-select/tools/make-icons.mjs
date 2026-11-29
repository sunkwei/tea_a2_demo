/*
 * 生成 Chrome 要的 PNG 图标（Chrome 的扩展图标不认 SVG）。
 *   node tea-select/tools/make-icons.mjs
 *
 * 画的东西和 icons/icon.svg 一致：圆角渐变方块 + 两条白色划词横线 + 白色圆 + 蓝色对勾。
 * 之所以不用浏览器 / sharp 去栅格化 SVG：打包脚本不该依赖外挂。这里用 zlib 手写 PNG，
 * 4×4 超采样做抗锯齿，输出是确定的（同一个形状永远同一份字节）。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const ICON_DIR = path.join(ROOT, 'icons');
const SIZES = [16, 32, 48, 128];
const SS = 4; // 每像素 4×4 超采样

// ────────────────────────── 形状（设计坐标是 64×64，和 icon.svg 的 viewBox 一致）──────────────────────────

function roundRectSdf(x, y, rx, ry, w, h, r) {
  const cx = rx + w / 2;
  const cy = ry + h / 2;
  const dx = Math.abs(x - cx) - (w / 2 - r);
  const dy = Math.abs(y - cy) - (h / 2 - r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(dx, dy), 0) - r;
}

function inCircle(x, y, cx, cy, r) {
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

/** 点到线段的距离（用来画对勾：圆头圆角的折线 = 到两段线段的距离 < 线宽/2） */
function distToSegment(x, y, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 ? ((x - x1) * vx + (y - y1) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = x1 + t * vx;
  const py = y1 + t * vy;
  return Math.hypot(x - px, y - py);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

// 颜色一律用 0..1 的直通 alpha 分量（外面 mix / over 都按这个来）
const GRAD_FROM = [0x4c / 255, 0x8d / 255, 1];
const GRAD_TO = [0x7b / 255, 0x5c / 255, 1];

/** 在 64×64 设计坐标里取一个样本，返回直通 alpha 的 rgba（0..1） */
function sampleAt(x, y) {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  const over = (color, alpha) => {
    if (alpha <= 0) return;
    const na = alpha + a * (1 - alpha);
    if (na <= 0) return;
    r = (color[0] * alpha + r * a * (1 - alpha)) / na;
    g = (color[1] * alpha + g * a * (1 - alpha)) / na;
    b = (color[2] * alpha + b * a * (1 - alpha)) / na;
    a = na;
  };

  // 1) 圆角方块 + 左上→右下渐变（linearGradient 默认 objectBoundingBox）
  if (roundRectSdf(x, y, 2, 2, 60, 60, 14) <= 0) {
    const t = (((x - 2) / 60 + (y - 2) / 60) / 2);
    over(
      [
        mix(GRAD_FROM[0], GRAD_TO[0], t),
        mix(GRAD_FROM[1], GRAD_TO[1], t),
        mix(GRAD_FROM[2], GRAD_TO[2], t),
      ],
      1
    );
  }
  // 2) 第一条划词横线（白色 95%）
  if (roundRectSdf(x, y, 13, 23, 38, 6, 3) <= 0) over([1, 1, 1], 0.95);
  // 3) 第二条划词横线（白色 70%）
  if (roundRectSdf(x, y, 13, 34, 24, 6, 3) <= 0) over([1, 1, 1], 0.7);
  // 4) 白色圆
  if (inCircle(x, y, 46, 46, 10)) over([1, 1, 1], 1);
  // 5) 对勾（#4c8dff，线宽 3.2，圆头圆角）
  const stroke = Math.min(
    distToSegment(x, y, 41.5, 46, 45, 49.5),
    distToSegment(x, y, 45, 49.5, 50.5, 43)
  );
  if (stroke <= 1.6) over([0x4c / 255, 0x8d / 255, 1], 1);

  return { r, g, b, a };
}

/** 渲染一个 size×size 的 RGBA 位图（Uint8Array） */
export function renderIcon(size) {
  const k = 64 / size; // 输出像素 → 设计坐标
  const out = Buffer.alloc(size * size * 4);
  const samples = SS * SS;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let ar = 0;
      let ag = 0;
      let ab = 0;
      let aa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) * k;
          const y = (py + (sy + 0.5) / SS) * k;
          const c = sampleAt(x, y);
          ar += c.r * c.a;
          ag += c.g * c.a;
          ab += c.b * c.a;
          aa += c.a;
        }
      }
      const i = (py * size + px) * 4;
      const a = aa / samples;
      if (a > 0) {
        out[i] = Math.round(Math.min(1, ar / aa) * 255);
        out[i + 1] = Math.round(Math.min(1, ag / aa) * 255);
        out[i + 2] = Math.round(Math.min(1, ab / aa) * 255);
      }
      out[i + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  return out;
}

// ────────────────────────── PNG 编码（RGBA8，无依赖）──────────────────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

export function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 写出一整套 PNG 图标，返回写过的文件（相对扩展根目录） */
export function writeIcons(dir) {
  const outDir = dir || ICON_DIR;
  fs.mkdirSync(outDir, { recursive: true });
  const written = [];
  for (const size of SIZES) {
    const file = path.join(outDir, `icon${size}.png`);
    fs.writeFileSync(file, encodePng(size, renderIcon(size)));
    written.push(path.relative(ROOT, file).split(path.sep).join('/'));
  }
  return written;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const written = writeIcons();
  console.log('已生成 PNG 图标：' + written.join(', '));
}
