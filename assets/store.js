/* 大宗商品分析 · 公共数据层
 * - 品种目录、数据规范化、发布校验
 * - 本地草稿（IndexedDB）与登录信息（localStorage）
 * - GitHub Contents API（免费“后台”：把文字与图片提交到 GitHub 仓库）
 */
'use strict';
(function () {
  const CFG = Object.assign(
    { siteName: '大宗商品分析', repo: 'dushilouge/commodity-analysis', branch: 'main' },
    window.SITE_CONFIG || {}
  );

  const CATALOG = [
    { id: 'rebar',   name: '螺纹钢', sector: '黑色建材', exchange: '上期所', code: 'rb' },
    { id: 'gold',    name: '黄金',   sector: '贵金属',   exchange: '上期所', code: 'au' },
    { id: 'silver',  name: '白银',   sector: '贵金属',   exchange: '上期所', code: 'ag' },
    { id: 'crude',   name: '原油',   sector: '能源化工', exchange: '上期能源', code: 'sc' },
    { id: 'lithium', name: '碳酸锂', sector: '新能源材料', exchange: '广期所', code: 'lc' },
    { id: 'egg',     name: '鸡蛋',   sector: '农产品',   exchange: '大商所', code: 'jd' },
    { id: 'hog',     name: '生猪',   sector: '农产品',   exchange: '大商所', code: 'lh' }
  ];
  const IDS = CATALOG.map((v) => v.id);
  const DAILY_COUNT = 5;
  const MAX_IMAGES = 6;
  const CYCLES = ['日线', '周线', '1小时', '30分钟'];
  const DIRECTIONS = ['偏多', '偏空', '震荡', '观察'];
  const CONFIDENCES = ['较高', '中等', '偏低'];
  const HERO_DEFAULT = {
    title1: '用K线读懂结构，',
    title2: '用图文记录趋势。',
    lead: '每天从 7 个重点品种中精选 5 个，以K线图形为核心，配合文字记录未来情景、关键位置与失效边界。'
  };

  // ---------- 基础工具 ----------
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function todayStr(d) {
    const x = d instanceof Date ? d : new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }
  function fmtDate(s) { return String(s || '').replace(/-/g, '.'); }
  function shortDate(s) {
    const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})/);
    return m ? m[1] + '.' + m[2] : String(s || '');
  }
  function fmtTime(ts) {
    const d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function fmtDateTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function directionTone(dir) {
    if (dir === '偏多') return 'bull';
    if (dir === '偏空') return 'bear';
    if (dir === '震荡') return 'range';
    return 'watch';
  }
  function catOf(id) { return CATALOG.find((v) => v.id === id) || { id, name: id, sector: '', exchange: '', code: '' }; }
  function isLocalSrc(src) { return typeof src === 'string' && src.indexOf('local:') === 0; }

  // ---------- 数据规范化 ----------
  function normImages(list) {
    if (!Array.isArray(list)) return [];
    return list
      .map((it) => (typeof it === 'string' ? { src: it, name: '' } : it && it.src ? { src: String(it.src), name: String(it.name || '') } : null))
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
  }
  function snapshotOf(r) {
    return {
      date: r.date || '', cycle: r.cycle || '日线', direction: r.direction || '观察', confidence: r.confidence || '中等',
      title: r.title || '', summary: r.summary || '', outlook: r.outlook || '', support: r.support || '',
      resistance: r.resistance || '', invalidation: r.invalidation || '', logic: r.logic || '',
      images: clone(normImages(r.images)), cover: Math.max(0, Number(r.cover) || 0), demo: !!r.demo
    };
  }
  function normalizeHistory(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((h) => h && typeof h === 'object')
      .map((h) => {
        const src = h.snapshot && typeof h.snapshot === 'object' ? h.snapshot : {};
        const snap = snapshotOf(src);
        return {
          version: Math.max(1, Math.floor(Number(h.version) || 1)),
          action: String(h.action || '更新'),
          savedAt: Number(h.savedAt) || 0,
          snapshot: {
            date: src.date || '', cycle: CYCLES.includes(src.cycle) ? src.cycle : '日线',
            direction: DIRECTIONS.includes(src.direction) ? src.direction : '观察',
            confidence: CONFIDENCES.includes(src.confidence) ? src.confidence : '中等',
            title: src.title || '', summary: src.summary || '', outlook: src.outlook || '', support: src.support || '',
            resistance: src.resistance || '', invalidation: src.invalidation || '', logic: src.logic || '',
            images: snap.images, cover: snap.cover, demo: !!src.demo
          }
        };
      })
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, 5);
  }
  function normalizeRecord(cat, raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const s = (v, d) => (typeof v === 'string' ? v : d || '');
    const images = normImages(raw.images);
    let cover = Math.floor(Number(raw.cover) || 0);
    if (!(cover >= 0 && cover < images.length)) cover = 0;
    return {
      id: cat.id,
      name: cat.name,
      sector: cat.sector,
      exchange: cat.exchange,
      code: cat.code,
      date: s(raw.date, todayStr()),
      cycle: CYCLES.includes(raw.cycle) ? raw.cycle : '日线',
      direction: DIRECTIONS.includes(raw.direction) ? raw.direction : '观察',
      confidence: CONFIDENCES.includes(raw.confidence) ? raw.confidence : '中等',
      title: s(raw.title, ''),
      summary: s(raw.summary, ''),
      outlook: s(raw.outlook, ''),
      support: s(raw.support, ''),
      resistance: s(raw.resistance, ''),
      invalidation: s(raw.invalidation, ''),
      logic: s(raw.logic, ''),
      images,
      cover,
      demo: !!raw.demo,
      version: Math.max(1, Math.floor(Number(raw.version) || 1)),
      updatedAt: Number(raw.updatedAt) || 0,
      history: normalizeHistory(raw.history)
    };
  }
  function normalizeData(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const data = { schema: 1, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '', hero: {}, featured: [], records: {} };
    CATALOG.forEach((cat) => {
      data.records[cat.id] = normalizeRecord(cat, raw.records && raw.records[cat.id]);
    });
    if (Array.isArray(raw.featured)) {
      data.featured = raw.featured.filter((id, i, arr) => IDS.includes(id) && arr.indexOf(id) === i).slice(0, DAILY_COUNT);
    } else {
      data.featured = IDS.slice(0, DAILY_COUNT);
    }
    const h = raw.hero && typeof raw.hero === 'object' ? raw.hero : {};
    data.hero = {
      title1: typeof h.title1 === 'string' ? h.title1 : HERO_DEFAULT.title1,
      title2: typeof h.title2 === 'string' ? h.title2 : HERO_DEFAULT.title2,
      lead: typeof h.lead === 'string' ? h.lead : HERO_DEFAULT.lead,
      recordId: IDS.includes(h.recordId) ? h.recordId : ''
    };
    if (!data.featured.includes(data.hero.recordId)) data.hero.recordId = data.featured[0] || IDS[0];
    return data;
  }
  function publicRecords(data) {
    return (data.featured || []).map((id) => data.records[id]).filter(Boolean);
  }
  function heroRecord(data) {
    return data.records[data.hero.recordId] || publicRecords(data)[0] || data.records[data.featured[0]] || null;
  }
  function coverOf(r) {
    if (!r || !Array.isArray(r.images) || !r.images.length) return null;
    return r.images[r.cover] || r.images[0] || null;
  }

  // ---------- 发布校验 ----------
  function validateForPublish(data) {
    const errs = [];
    if (!Array.isArray(data.featured) || data.featured.length !== DAILY_COUNT) {
      errs.push({ id: null, msg: '“今日发布”需要正好 ' + DAILY_COUNT + ' 个品种（当前 ' + ((data.featured || []).length) + ' 个）' });
    }
    (data.featured || []).forEach((id) => {
      const r = data.records[id];
      if (!r) return;
      const miss = [];
      if (!r.images || !r.images.length) miss.push('至少 1 张图片');
      if (r.images && r.images.length > MAX_IMAGES) miss.push('图片不超过 6 张');
      if (!String(r.title || '').trim()) miss.push('研判标题');
      if (!String(r.date || '').trim()) miss.push('研判日期');
      if (!String(r.summary || '').trim()) miss.push('走势摘要');
      if (!String(r.support || '').trim()) miss.push('关键支撑');
      if (!String(r.resistance || '').trim()) miss.push('关键压力');
      if (!String(r.outlook || '').trim()) miss.push('未来情景');
      if (!String(r.invalidation || '').trim()) miss.push('判断失效条件');
      if (miss.length) errs.push({ id, msg: catOf(id).name + '：缺少' + miss.join('、') });
    });
    if (!data.hero.title1 || !data.hero.title1.trim() || !data.hero.title2 || !data.hero.title2.trim()) {
      errs.push({ id: null, msg: '首页首屏的两行主标题不能为空' });
    }
    return errs;
  }

  // ---------- 本机存储 ----------
  const DB_NAME = 'commodity-analysis-admin';
  const STORE = 'kv';
  let dbPromise = null;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('当前浏览器不支持 IndexedDB'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
    });
    return dbPromise;
  }
  function idbGet(key) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  }
  function idbSet(key, val) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('草稿保存失败'));
    }));
  }
  async function loadDraft() {
    try { return (await idbGet('draft')) || null; } catch (e) { return null; }
  }
  async function saveDraft(draft) {
    return idbSet('draft', draft);
  }
  async function clearDraft() {
    try { await idbSet('draft', { dirty: false, cleared: true, savedAt: Date.now() }); } catch (e) {}
  }

  const CRED_KEY = 'commodity-admin-cred';
  function loadCreds() {
    try { return JSON.parse(localStorage.getItem(CRED_KEY) || 'null'); } catch (e) { return null; }
  }
  function saveCreds(c) {
    try { localStorage.setItem(CRED_KEY, JSON.stringify(c)); } catch (e) {}
  }
  function clearCreds() {
    try { localStorage.removeItem(CRED_KEY); } catch (e) {}
  }

  // ---------- 图片压缩 ----------
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type || '')) return reject(new Error('仅支持图片文件：' + ((file && file.name) || '')));
      if (file.size > 15 * 1024 * 1024) return reject(new Error('单张图片不能超过 15MB：' + file.name));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('图片读取失败：' + file.name));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('图片格式无法读取：' + file.name));
        img.onload = () => {
          let scale = Math.min(1, 1600 / Math.max(img.width || 1, img.height || 1));
          let q = 0.86;
          let out = '';
          for (let attempt = 0; attempt < 5; attempt++) {
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#0e1a28';
            ctx.fillRect(0, 0, w, h);
            if (typeof ctx.drawImage === 'function') ctx.drawImage(img, 0, 0, w, h);
            out = canvas.toDataURL('image/jpeg', q);
            if (out.length * 0.75 <= 700 * 1024) break;
            if (attempt < 2 && Math.max(w, h) > 1280) scale *= 0.8;
            else q = Math.max(0.55, q - 0.1);
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- GitHub API ----------
  function b64EncodeUnicode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64DecodeUnicode(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  const GH_ERR = {
    400: '提交内容有误，被 GitHub 拒绝（400）',
    401: 'Token 无效或已过期，请重新生成后再试（401）',
    403: 'Token 权限不足：请确认该 Token 对仓库的 Contents 为 Read and write；若为请求限流请稍后再试（403）',
    404: '仓库、分支或文件不存在，或 Token 无权访问（404）',
    409: '内容冲突：线上数据已被其他设备更新，请刷新后再发布（409）',
    422: 'GitHub 无法处理本次提交（422）'
  };
  async function ghApi(path, opts) {
    opts = opts || {};
    const headers = {
      Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      Authorization: 'Bearer ' + opts.token,
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opts.body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch('https://api.github.com' + path, {
        method: opts.method || 'GET',
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store'
      });
    } catch (e) {
      throw new Error('无法连接 GitHub（请检查网络或代理后重试）');
    }
    if (!res.ok) {
      let raw = '';
      try { const j = await res.json(); raw = (j && j.message) || ''; } catch (e) {}
      let msg = GH_ERR[res.status] || ('GitHub 返回错误（' + res.status + '）');
      if (raw && (res.status === 422 || res.status === 400 || res.status === 403)) {
        if (!/rate limit/i.test(raw)) msg += '：' + raw;
        else msg = 'GitHub API 请求过于频繁，请稍等几分钟再试（403）';
      }
      const err = new Error(msg);
      err.status = res.status;
      err.raw = raw;
      throw err;
    }
    if (res.status === 204) return null;
    return opts.raw ? await res.text() : await res.json();
  }
  function encodeRepoPath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
  }
  async function ghVerify(creds) {
    const token = creds.token, repo = creds.repo, branch = creds.branch;
    const me = await ghApi('/user', { token });
    let info;
    try {
      info = await ghApi('/repos/' + repo, { token });
    } catch (e) {
      if (e.status === 404) throw new Error('找不到仓库 ' + repo + '，请检查仓库名，或确认 Token 已授权访问该仓库');
      throw e;
    }
    const perms = info.permissions || {};
    if (perms.push === false) throw new Error('该 Token 对仓库 ' + repo + ' 没有写入权限：请把 Contents 权限设为 Read and write');
    try {
      await ghApi('/repos/' + repo + '/branches/' + encodeURIComponent(branch), { token });
    } catch (e) {
      if (e.status === 404) throw new Error('仓库 ' + repo + ' 中没有分支 ' + branch + '，请检查分支名');
      throw e;
    }
    return { login: me.login, repo: info.full_name, branch: branch, defaultBranch: info.default_branch || 'main', isPrivate: !!info.private };
  }
  async function ghGetSite(creds) {
    const token = creds.token, repo = creds.repo, branch = creds.branch;
    try {
      const j = await ghApi('/repos/' + repo + '/contents/data/site.json?ref=' + encodeURIComponent(branch), { token });
      if (!j || typeof j.content !== 'string') throw new Error('GitHub 返回的数据格式异常');
      const raw = JSON.parse(b64DecodeUnicode(j.content));
      return { raw: raw, data: normalizeData(raw), sha: j.sha };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }
  async function ghPutFile(creds, path, base64, message, sha) {
    const body = { message: message, content: base64, branch: creds.branch };
    if (sha) body.sha = sha;
    return ghApi('/repos/' + creds.repo + '/contents/' + encodeRepoPath(path), { token: creds.token, method: 'PUT', body: body });
  }
  async function loadPublished() {
    const r = await fetch('data/site.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('读取 data/site.json 失败（' + r.status + '）');
    return normalizeData(await r.json());
  }
  function seedData() {
    return normalizeData(window.SITE_SEED || {});
  }
  function parseRepo(full) {
    const m = String(full || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '').match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
    return m ? m[1] + '/' + m[2] : '';
  }

  window.CommodityStore = {
    CFG, CATALOG, IDS, DAILY_COUNT, MAX_IMAGES, CYCLES, DIRECTIONS, CONFIDENCES, HERO_DEFAULT,
    esc, clone, todayStr, fmtDate, shortDate, fmtTime, fmtDateTime, directionTone, catOf, isLocalSrc,
    normalizeData, normalizeRecord, snapshotOf, publicRecords, heroRecord, coverOf, validateForPublish,
    loadDraft, saveDraft, clearDraft, loadCreds, saveCreds, clearCreds,
    compressImage, b64EncodeUnicode, b64DecodeUnicode,
    ghVerify, ghGetSite, ghPutFile, loadPublished, seedData, parseRepo
  };
})();
