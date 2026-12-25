/* 大宗商品分析 · 前台展示 */
'use strict';
(function () {
  const S = window.CommodityStore;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const backdrop = $('#modalBackdrop');
  const modal = backdrop ? backdrop.querySelector('.modal') : null;
  const modalContent = $('#modalContent');
  let DATA = null;
  let PREVIEW = false;
  let lastFocused = null;
  let toastTimer = null;

  function toast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  function reveal() {
    document.documentElement.classList.add('page-ready');
  }

  async function loadData() {
    // 后台的“预览草稿”：从本机 IndexedDB 读取未发布草稿，仅本机可见
    try {
      if (new URLSearchParams(location.search).get('preview') === '1') {
        const draft = await S.loadDraft();
        if (draft && draft.state) {
          DATA = S.normalizeData(draft.state);
          const pend = draft.pending && typeof draft.pending === 'object' ? draft.pending : {};
          Object.keys(DATA.records).forEach((id) => {
            const r = DATA.records[id];
            r.images = r.images.map((im) => (pend[im.src] ? { src: pend[im.src], name: im.name } : im));
          });
          PREVIEW = true;
          return DATA;
        }
      }
    } catch (e) {}
    try {
      DATA = await S.loadPublished();
    } catch (e) {
      DATA = S.seedData();
    }
    return DATA;
  }

  // ---------- 首屏 ----------
  function renderHero() {
    const h = DATA.hero;
    const heading = $('#heroHeading');
    if (heading) {
      heading.innerHTML = S.esc(h.title1 || S.HERO_DEFAULT.title1) + '<br><em>' + S.esc(h.title2 || S.HERO_DEFAULT.title2) + '</em>';
    }
    const lead = $('#heroLead');
    if (lead) lead.textContent = h.lead || S.HERO_DEFAULT.lead;

    const r = S.heroRecord(DATA);
    if (!r) return;
    const img = S.coverOf(r);
    const heroImg = $('#heroChartImage');
    if (heroImg) {
      heroImg.src = img ? img.src : 'assets/charts/chart-range.svg';
      heroImg.alt = r.name + r.cycle + 'K线研判图';
    }
    $('#heroChartTitle').textContent = r.title || r.name + ' · 结构观察';
    $('#heroDate').textContent = S.shortDate(r.date) || '今日';
    $('#heroCycle').textContent = r.cycle;
    const dir = $('#heroDirection');
    dir.textContent = r.direction;
    dir.className = 'tone-' + S.directionTone(r.direction);
    $('#heroConfidence').textContent = r.confidence;
  }

  // ---------- 今日研判 ----------
  function cardHtml(r, index) {
    const cover = S.coverOf(r);
    const tone = S.directionTone(r.direction);
    const src = cover ? cover.src : 'assets/charts/chart-range.svg';
    return (
      '<article class="analysis-card" style="--i:' + index + '">' +
        '<button type="button" class="card-cover" data-open="' + r.id + '" aria-label="查看' + S.esc(r.name) + '研判">' +
          '<img src="' + S.esc(src) + '" alt="' + S.esc(r.name + r.cycle) + 'K线研判图" loading="lazy">' +
          '<span class="dir-badge tone-' + tone + '">' + S.esc(r.direction) + '</span>' +
          '<span class="img-count">' + r.images.length + ' 张图</span>' +
        '</button>' +
        '<div class="card-body">' +
          '<div class="card-meta"><span>' + S.esc(r.sector || S.catOf(r.id).sector) + ' · ' + S.esc(r.cycle) + '</span><span>' + S.esc(S.fmtDate(r.date)) + '</span></div>' +
          '<h3>' + S.esc(r.title || r.name + ' · 结构观察') + '</h3>' +
          '<p class="card-summary">' + S.esc(r.summary) + '</p>' +
          '<div class="key-level"><strong>关键支撑</strong><span>' + S.esc(r.support || '待更新') + '</span></div>' +
          '<div class="card-foot">' +
            '<span class="ver">v' + (r.version || 1) + (r.demo ? ' · 示例内容' : ' · 已更新') + '</span>' +
            '<button type="button" data-open="' + r.id + '">查看研判 <span aria-hidden="true">→</span></button>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderLatest() {
    const recs = S.publicRecords(DATA);
    const chip = $('#todayChip');
    const first = recs[0];
    if (chip) {
      chip.innerHTML = '<i class="live-dot" aria-hidden="true"></i>' + (first ? '更新于 ' + S.esc(S.fmtDate(first.date)) : '等待更新');
    }
    const tabs = $('#featuredTabs');
    if (tabs) {
      tabs.innerHTML = recs
        .map((r) => {
          const tone = S.directionTone(r.direction);
          return '<button type="button" class="v-tab tone-' + tone + '" data-open="' + r.id + '"><i aria-hidden="true"></i>' + S.esc(r.name) + '<small>' + S.esc(r.direction) + '</small></button>';
        })
        .join('');
    }
    const grid = $('#featuredGrid');
    if (grid) {
      grid.innerHTML = recs.length
        ? recs.map(cardHtml).join('')
        : '<div class="empty-state">今日研判尚未发布，请稍后再来。</div>';
    }
    const sub = $('#latestSub');
    if (sub && recs.length) {
      sub.textContent = '今日发布 ' + recs.length + ' 个品种（' + recs.map((r) => r.name).join('、') + '），7 选 5 自由组合，图文记录结构与情景。';
    }
  }

  // ---------- 关注品种 ----------
  function renderPool() {
    const grid = $('#poolGrid');
    if (!grid) return;
    grid.innerHTML = S.CATALOG.map((cat) => {
      const on = DATA.featured.includes(cat.id);
      const r = DATA.records[cat.id];
      return (
        '<article class="pool-card' + (on ? ' is-on' : '') + '">' +
          '<div class="pool-top"><span class="pool-code">' + S.esc(cat.code) + '</span>' +
            (on ? '<span class="pool-status on"><i aria-hidden="true"></i>今日发布</span>' : '<span class="pool-status">待入选</span>') +
          '</div>' +
          '<h3>' + S.esc(cat.name) + '</h3>' +
          '<p>' + S.esc(cat.sector) + ' · ' + S.esc(cat.exchange) + '</p>' +
          (on
            ? '<button type="button" class="pool-link" data-open="' + cat.id + '">' + S.esc(r && r.direction ? r.direction + ' · 查看研判' : '查看研判') + ' <span aria-hidden="true">→</span></button>'
            : '<span class="pool-idle">品种池 · 等待入选</span>') +
        '</article>'
      );
    }).join('');
  }

  // ---------- 弹窗 ----------
  function openModal() {
    lastFocused = document.activeElement;
    backdrop.hidden = false;
    document.body.classList.add('modal-open');
    const closeBtn = modal.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus();
  }
  function closeModal() {
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.classList.remove('modal-open');
    modalContent.innerHTML = '';
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  function openDetail(id) {
    const r = DATA.records[id];
    if (!r) return;
    if (!r.images || !r.images.length) {
      toast('该品种今日暂无研判内容');
      return;
    }
    const imgs = r.images;
    const cover = Math.min(Math.max(Number(r.cover) || 0, 0), imgs.length - 1);
    const tone = S.directionTone(r.direction);
    const cat = S.catOf(id);
    const html =
      '<div class="detail-tags">' +
        '<span class="tag tag-gold">' + S.esc(r.sector || cat.sector) + ' · ' + S.esc(cat.name) + '</span>' +
        '<span class="tag">' + S.esc(r.cycle) + '</span>' +
        '<span class="tag">' + S.esc(cat.exchange) + ' · ' + S.esc(cat.code) + '</span>' +
        (r.demo ? '<span class="tag tag-demo">示例内容</span>' : '') +
      '</div>' +
      '<h2 id="modalTitle">' + S.esc(r.title || cat.name + ' · 结构观察') + '</h2>' +
      '<div class="detail-meta">' +
        '<span>' + S.esc(S.fmtDate(r.date)) + '</span>' +
        '<span>版本 v' + (r.version || 1) + '</span>' +
        '<span>信心程度：' + S.esc(r.confidence) + '</span>' +
        '<span class="tone-' + tone + '">方向：' + S.esc(r.direction) + '</span>' +
      '</div>' +
      '<div class="gallery' + (imgs.length > 1 ? ' has-thumbs' : '') + '">' +
        (imgs.length > 1
          ? '<div class="gallery-thumbs" role="tablist" aria-label="研判图片">' +
              imgs.map((im, i) =>
                '<button type="button" class="gallery-thumb' + (i === cover ? ' active' : '') + '" data-thumb="' + i + '" aria-label="查看第 ' + (i + 1) + ' 张图" aria-pressed="' + (i === cover) + '">' +
                  '<img src="' + S.esc(im.src) + '" alt="" loading="lazy">' +
                '</button>'
              ).join('') +
            '</div>'
          : '') +
        '<div class="gallery-main"><img id="galleryMain" src="' + S.esc(imgs[cover].src) + '" alt="' + S.esc(cat.name + r.cycle) + 'K线研判图"></div>' +
      '</div>' +
      '<div class="detail-grid">' +
        '<div class="detail-box span-2"><span class="box-label">未来情景</span><p>' + S.esc(r.outlook) + '</p></div>' +
        '<div class="detail-box"><span class="box-label">关键支撑</span><p>' + S.esc(r.support) + '</p></div>' +
        '<div class="detail-box"><span class="box-label">关键压力</span><p>' + S.esc(r.resistance) + '</p></div>' +
        '<div class="detail-box span-2 box-warn"><span class="box-label">判断失效条件</span><p>' + S.esc(r.invalidation) + '</p></div>' +
      '</div>' +
      '<div class="detail-section"><h3>走势摘要</h3><p>' + S.esc(r.summary) + '</p></div>' +
      (r.logic ? '<div class="detail-section"><h3>品种关联逻辑</h3><p>' + S.esc(r.logic) + '</p></div>' : '') +
      '<div class="notice">本内容为作者个人研究记录，仅供交流参考，不构成任何投资建议。期货及衍生品交易风险较高，请独立判断并自行承担风险。' +
        (r.demo ? ' 当前展示为示例内容，请以实际发布为准。' : '') +
      '</div>';
    modalContent.innerHTML = html;
    openModal();
  }

  function openInfo(kind) {
    const html =
      kind === 'about'
        ? '<div class="eyebrow">ABOUT</div><h2 id="modalTitle">关于本站</h2>' +
          '<p>「大宗商品分析」是一个轻量的图文研判展示站：每天从 7 个重点品种（螺纹钢、黄金、白银、原油、碳酸锂、鸡蛋、生猪）中自由组合 5 个发布。</p>' +
          '<p>每篇研判以K线图片为主，配合走势摘要、未来情景、关键位置与失效条件，方便记录、回顾与复盘。</p>' +
          '<p>本站为纯静态网站：页面托管与内容存储均使用免费服务，不需要自购服务器和域名。</p>'
        : '<div class="eyebrow">RISK</div><h2 id="modalTitle">风险提示</h2>' +
          '<p>本站展示的K线图与研判内容仅为研究记录或示例展示，不构成任何投资建议、收益承诺或交易依据。</p>' +
          '<p>期货、期权等衍生品交易具有较高风险，可能导致本金损失。任何趋势判断都可能失效，请结合自身风险承受能力独立决策，并自行承担相应后果。</p>';
    modalContent.innerHTML = html;
    openModal();
  }

  function switchThumb(btn) {
    const main = $('#galleryMain');
    const img = btn.querySelector('img');
    if (!main || !img) return;
    main.src = img.src;
    main.alt = img.alt || main.alt;
    $$('.gallery-thumb', modal).forEach((b) => {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // ---------- 事件 ----------
  function bind() {
    document.addEventListener('click', (e) => {
      const open = e.target.closest('[data-open]');
      if (open) { openDetail(open.dataset.open); return; }
      const thumb = e.target.closest('[data-thumb]');
      if (thumb) { switchThumb(thumb); return; }
      const info = e.target.closest('[data-info]');
      if (info) { openInfo(info.dataset.info); return; }
      if (e.target.closest('.modal-close')) { closeModal(); return; }
      if (e.target === backdrop) { closeModal(); return; }
      const menuBtn = e.target.closest('.menu-toggle');
      if (menuBtn) {
        const nav = $('#mainNav');
        const opened = nav.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', String(opened));
        return;
      }
      const navLink = e.target.closest('#mainNav a');
      if (navLink) {
        $('#mainNav').classList.remove('open');
        const m = $('.menu-toggle');
        if (m) m.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (backdrop.hidden) return;
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.key === 'Tab') {
        const focusables = $$('button, a[href], input, select, textarea, [tabindex="0"]', modal).filter((el) => !el.disabled && el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    if ('IntersectionObserver' in window) {
      const links = $$('.main-nav a');
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
        });
      }, { rootMargin: '-25% 0px -65% 0px' });
      $$('main section[id]').forEach((sec) => observer.observe(sec));
    }
  }

  async function init() {
    await loadData();
    renderHero();
    renderLatest();
    renderPool();
    bind();
    if (PREVIEW) {
      const bar = $('#previewBar');
      if (bar) bar.hidden = false;
    }
    reveal();
  }
  init().catch((e) => { reveal(); toast('页面数据加载失败，请刷新重试'); });
  setTimeout(reveal, 3500);
})();
