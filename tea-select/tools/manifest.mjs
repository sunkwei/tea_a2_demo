/*
 * manifest 的两套形态。
 *
 * 仓库里只维护一份手写的 manifest.json（Firefox 用的那份）；Chrome 的那份由它派生：
 *   - background.scripts（Firefox 事件页）→ background.service_worker（Chrome MV3 只认这个）；
 *   - 去掉 browser_specific_settings（Chrome 会当作未知字段报警告）；
 *   - 图标从 SVG 换成 PNG（Chrome 不认 SVG 图标）；
 *   - 加 minimum_chrome_version。
 *
 * build.mjs 打包时用它，tools/selftest.mjs 也用它做断言，保证「测的就是打出来的」。
 */
import fs from 'node:fs';
import path from 'node:path';

// Chrome 的扩展图标只认位图（PNG/BMP/GIF/ICO/JPEG），不认 SVG
export const CHROME_ICONS = {
  16: 'icons/icon16.png',
  32: 'icons/icon32.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
};

// OffscreenCanvas.convertToBlob + Service Worker 里 importScripts 的组合，116 起都稳
export const CHROME_MIN_VERSION = '116';

export function readManifest(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
}

/** Firefox 的 manifest.json → Chrome 能装的那份 */
export function chromeManifest(firefoxManifest) {
  const m = JSON.parse(JSON.stringify(firefoxManifest));
  delete m.browser_specific_settings;
  m.minimum_chrome_version = CHROME_MIN_VERSION;
  // Chrome MV3 不接受 background.scripts / background.page，只认 service_worker
  m.background = { service_worker: 'src/background.js' };
  m.icons = Object.assign({}, CHROME_ICONS);
  if (m.action) m.action.default_icon = Object.assign({}, CHROME_ICONS);
  return m;
}

/** 'chrome' | 'firefox' */
export function validateManifest(manifest, target) {
  const errors = [];
  const need = (cond, msg) => {
    if (!cond) errors.push(msg);
  };
  need(manifest.manifest_version === 3, 'manifest_version 必须是 3');
  need(!!manifest.name, '缺少 name');
  need(!!manifest.version, '缺少 version');

  const bg = manifest.background || {};
  const contentJs = ((manifest.content_scripts || [])[0] || {}).js || [];

  if (target === 'chrome') {
    need(typeof bg.service_worker === 'string', 'Chrome 版必须有 background.service_worker');
    need(!bg.scripts && !bg.page, 'Chrome 版不能带 background.scripts / background.page');
    need(!manifest.browser_specific_settings, 'Chrome 版不该带 browser_specific_settings');
    const iconPaths = Object.values(manifest.icons || {});
    need(iconPaths.length > 0, 'Chrome 版缺少 icons');
    for (const p of iconPaths) need(!/\.svg$/i.test(p), 'Chrome 不认 SVG 图标：' + p);
    const actionIcons = Object.values((manifest.action && manifest.action.default_icon) || {});
    for (const p of actionIcons) need(!/\.svg$/i.test(p), 'Chrome 不认 SVG 图标：' + p);
    need(/\d+/.test(String(manifest.minimum_chrome_version || '')), 'Chrome 版建议写 minimum_chrome_version');
  } else {
    need(Array.isArray(bg.scripts) && bg.scripts.length > 0, 'Firefox 版必须用 background.scripts（事件页）');
    need(!bg.service_worker, 'Firefox 版不要带 service_worker（Firefox 还不支持 MV3 的 SW 后台）');
    need(!!(manifest.browser_specific_settings && manifest.browser_specific_settings.gecko), 'Firefox 版需要 browser_specific_settings.gecko');
    const scripts = bg.scripts || [];
    need(
      scripts.indexOf('src/core.js') >= 0 && scripts.indexOf('src/compat.js') >= 0,
      'Firefox 版 background.scripts 里要加载 core.js 与 compat.js'
    );
    need(
      scripts[scripts.length - 1] === 'src/background.js',
      'Firefox 版 background.scripts 最后一项要是 background.js'
    );
  }

  // 两边都要：内容脚本先加载 core + compat，再加载内容脚本本体
  need(contentJs.indexOf('src/core.js') >= 0, 'content_scripts 里缺 core.js');
  need(contentJs.indexOf('src/compat.js') >= 0, 'content_scripts 里缺 compat.js');
  need(
    contentJs.indexOf('src/core.js') < contentJs.indexOf('src/content.js') &&
      contentJs.indexOf('src/compat.js') < contentJs.indexOf('src/content.js'),
    'content_scripts 里 core.js / compat.js 要排在 content.js 前面'
  );
  return errors;
}

/** manifest 里引用到的文件在磁盘上都得有（打包前检查，免得打出装不上的包） */
export function missingFiles(manifest, root) {
  const refs = new Set();
  const add = (p) => {
    if (typeof p === 'string' && p) refs.add(p);
  };
  for (const p of Object.values(manifest.icons || {})) add(p);
  for (const p of Object.values((manifest.action && manifest.action.default_icon) || {})) add(p);
  if (manifest.options_ui && manifest.options_ui.page) add(manifest.options_ui.page);
  if (manifest.action && manifest.action.default_popup) add(manifest.action.default_popup);
  for (const cs of manifest.content_scripts || []) {
    for (const f of cs.js || []) add(f);
    for (const f of cs.css || []) add(f);
  }
  const bg = manifest.background || {};
  for (const f of bg.scripts || []) add(f);
  if (bg.service_worker) add(bg.service_worker);
  return Array.from(refs).filter((rel) => !fs.existsSync(path.join(root, rel)));
}
