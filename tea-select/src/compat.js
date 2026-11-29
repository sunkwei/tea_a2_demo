/*
 * 浏览器 API 适配层：把 Firefox 的 browser.*（原生 Promise）和 Chrome 的 chrome.*（回调）
 * 统一成「一律返回 Promise」的一套命名空间 —— globalThis.TeaExt。
 *
 * 其余脚本只认这一层，不再各自去摸 globalThis.browser || globalThis.chrome：
 *   background.js / content.js / options.js 里都是 `const ext = globalThis.TeaExt`。
 *
 * 注意 Chrome 的 Content Script 只给一部分 API（runtime / storage / i18n…），
 * **没有 tabs / commands / action** —— 所以这里的命名空间是按需挂的，缺了就挂 null，
 * 调用方（内容脚本）本来也用不到 tabs；后台脚本那边都有 `if (ext.tabs && ...)` 的守卫。
 *
 * 为什么不用现成的 webextension-polyfill：那玩意要打包成 UMD，还得在 content script
 * 里额外注入；这里只有十来个 API，手写更短、也好离线单测（tools/selftest.mjs 里三套假 API 各跑一遍）。
 */
(function (root) {
  'use strict';

  const nativeBrowser = root.browser;
  // Firefox 的 browser.* 是原生 Promise 实现（标志：getBrowserInfo 只有它认）
  const isFirefox = !!(
    nativeBrowser &&
    nativeBrowser.runtime &&
    typeof nativeBrowser.runtime.getBrowserInfo === 'function'
  );
  const raw = isFirefox ? nativeBrowser : root.chrome;

  if (!raw || !raw.runtime) {
    throw new Error('找不到 browser / chrome 扩展 API');
  }

  const isChrome = !isFirefox;
  const tabsApi = raw.tabs || null;

  /** Chrome 的 lastError 只能在同一轮回调里读 */
  function readLastError() {
    try {
      return raw.runtime.lastError || null;
    } catch (e) {
      return null;
    }
  }

  function makeError(err) {
    if (err instanceof Error) return err;
    const msg = err && err.message ? err.message : String(err);
    return new Error(msg);
  }

  /**
   * 调一个 WebExtension API，统一返回 Promise。
   * - Firefox：本来就有 Promise，直接等返回值（有些 API 会返回 undefined，按 undefined 算）；
   * - Chrome：老 API 只认回调 → 补一个；新版本（MV3 里不少 API）也返回 Promise，两个都收，
   *   谁先到用谁（done 标志防重复）。
   */
  function invoke(fn, thisArg, args) {
    if (typeof fn !== 'function') {
      return Promise.reject(new Error('这个浏览器 / 这个页面没有该 API'));
    }
    if (isFirefox) {
      return new Promise((resolve) => resolve(fn.apply(thisArg, args || [])));
    }
    return new Promise((resolve, reject) => {
      let done = false;
      const settle = (err, value) => {
        if (done) return;
        done = true;
        if (err) reject(makeError(err));
        else resolve(value);
      };
      const callback = (value) => {
        const err = readLastError();
        if (err) settle(err);
        else settle(null, value);
      };
      let ret;
      try {
        ret = fn.apply(thisArg, (args || []).concat([callback]));
      } catch (e) {
        settle(e);
        return;
      }
      if (ret && typeof ret.then === 'function') {
        ret.then((v) => settle(null, v), (e) => settle(e));
      }
    });
  }

  /** 内容脚本里没有 tabs：给它一个「一律 reject」的壳，省得调用方到处判空 */
  function tabsCall(name, args) {
    if (!tabsApi) return Promise.reject(new Error('当前页面没有 tabs API（内容脚本里拿不到）'));
    return invoke(tabsApi[name], tabsApi, args);
  }

  /** Chrome / Firefox 都认的「当前窗口的活动标签页」查询条件 */
  function activeQuery() {
    // Chrome 的 service worker 里没有「当前窗口」这回事，用最后聚焦的那个窗口
    return isChrome
      ? { active: true, lastFocusedWindow: true }
      : { active: true, currentWindow: true };
  }

  const ext = {
    isFirefox: isFirefox,
    isChrome: isChrome,
    // 后台脚本是不是跑在 Service Worker 里（Chrome MV3）；Firefox 是事件页
    isServiceWorker: isChrome && typeof root.document === 'undefined',

    storage: {
      local: {
        get(keys) {
          return invoke(raw.storage.local.get, raw.storage.local, [keys]);
        },
        set(items) {
          return invoke(raw.storage.local.set, raw.storage.local, [items]);
        },
      },
      onChanged: raw.storage && raw.storage.onChanged,
    },

    runtime: {
      get id() {
        return raw.runtime.id;
      },
      getURL(path) {
        return raw.runtime.getURL(path);
      },
      sendMessage(msg) {
        return invoke(raw.runtime.sendMessage, raw.runtime, [msg]);
      },
      connect(info) {
        return raw.runtime.connect(info);
      },
      // 便宜、无副作用，用来给 Chrome 的 Service Worker 续命（见 background.js 的 keepAlive）
      getPlatformInfo() {
        return invoke(raw.runtime.getPlatformInfo, raw.runtime, []);
      },
      onMessage: raw.runtime.onMessage,
      onConnect: raw.runtime.onConnect,
      onInstalled: raw.runtime.onInstalled,
    },

    tabs: {
      hasTabs: !!tabsApi,
      get(tabId) {
        return tabsCall('get', [tabId]);
      },
      update(tabId, props) {
        return tabsCall('update', [tabId, props]);
      },
      query(info) {
        return tabsCall('query', [info || activeQuery()]);
      },
      create(props) {
        return tabsCall('create', [props]);
      },
      sendMessage(tabId, msg) {
        return tabsCall('sendMessage', [tabId, msg]);
      },
      /**
       * 抓可视区域。windowId 在 Chrome / Firefox 里都是「可选整数」，
       * 传法不一致时容易踩参数位移的坑，所以拿得到具体 id 就传，拿不到才退化成只传 options。
       */
      captureVisibleTab(windowId, options) {
        const opts = options || { format: 'png' };
        if (typeof windowId === 'number' && windowId >= 0) {
          return tabsCall('captureVisibleTab', [windowId, opts]);
        }
        return tabsCall('captureVisibleTab', [opts]);
      },
      onActivated: tabsApi ? tabsApi.onActivated : null,
      onUpdated: tabsApi ? tabsApi.onUpdated : null,
    },

    commands: raw.commands || null,
    action: raw.action || raw.browserAction || null,

    // 测试用
    __raw: raw,
    activeQuery: activeQuery,
  };

  root.TeaExt = ext;
  if (typeof module !== 'undefined' && module.exports) module.exports = ext;
})(typeof globalThis !== 'undefined' ? globalThis : this);
