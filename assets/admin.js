/* 大宗商品分析 · 管理后台
 * 编辑 7 个品种的图文 → 从 7 个中勾选 5 个作为“今日发布” → 发布更新（提交到 GitHub）
 * 所有修改先自动保存为本机草稿（IndexedDB）；未连接 GitHub 时处于本地预览模式，不会公开。
 */
'use strict';
(function () {
  const S = window.CommodityStore;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const CAT = S.CATALOG, IDS = S.IDS;
  const MAX = S.MAX_IMAGES, DAILY = S.DAILY_COUNT;

  let state = null;
  let pending = {};        // local:xxx -> dataURL
  let dirty = false;
  let baseSha = null;
  let creds = null;        // { token, repo, branch, login }
  let mode = 'local';      // 'github' | 'local'
  let selectedId = null;
  let publishing = false;
  let uploadedMap = {};    // local src -> repo path（本次会话已上传的图片，失败重试时复用）
  let saveTimer = null;
  let savedAt = 0;
  let toastTimer = null;

  // ---------- 通用 ----------
  function toast(msg, ms) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2600);
  }
  function setLoginError(msg) {
    const el = $('#loginError');
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  function setLoginBusy(busy, text) {
    const btn = $('#loginSubmit'), localBtn = $('#localEnterBtn');
    btn.disabled = !!busy;
    localBtn.disabled = !!busy;
    btn.textContent = busy ? (text || '正在连接…') : '连接 GitHub 并进入后台';
  }

  // ---------- 登录门 ----------
  function showLogin(msg, focusToken) {
    $('#loginGate').hidden = false;
    $('#adminShell').hidden = true;
    const saved = S.loadCreds();
    const repoInput = $('#loginRepo'), branchInput = $('#loginBranch');
    if (!repoInput.value) repoInput.value = (saved && saved.repo) || (creds && creds.repo) || S.CFG.repo;
    if (!branchInput.value) branchInput.value = (saved && saved.branch) || (creds && creds.branch) || S.CFG.branch || 'main';
    $('#loginToken').value = '';
    $('#helpRepo').textContent = repoInput.value || S.CFG.repo;
    setLoginBusy(false);
    setLoginError(msg || '');
    $('#logoutBtn').hidden = true;
    if (focusToken !== false) setTimeout(() => { const t = $('#loginToken'); if (t) t.focus(); }, 40);
  }

  async function enterLocal() {
    let base;
    try { base = await S.loadPublished(); } catch (e) { base = S.seedData(); }
    const draft = await S.loadDraft();
    let restored = false;
    if (draft && draft.dirty && draft.state) {
      state = S.normalizeData(draft.state);
      pending = draft.pending && typeof draft.pending === 'object' ? draft.pending : {};
      dirty = true;
      baseSha = typeof draft.baseSha === 'string' ? draft.baseSha : null;
      restored = true;
    } else {
      state = base;
      pending = {};
      dirty = false;
      baseSha = null;
    }
    creds = null;
    mode = 'local';
    uploadedMap = {};
    publishing = false;
    savedAt = 0;
    ensureHeroRecord();
    selectedId = state.featured[0] || IDS[0];
    showWorkspace();
    if (restored) toast('已恢复本机未发布的草稿');
  }

  async function connect(input, opts) {
    opts = opts || {};
    const repo = S.parseRepo(input.repo);
    const branch = String(input.branch || 'main').trim() || 'main';
    const token = String(input.token || '').trim();
    if (!repo) throw new Error('仓库格式应为 owner/repo，例如 dushilouge/commodity-analysis');
    if (!token) throw new Error('请填写 GitHub Token');
    const cinfo = { token: token, repo: repo, branch: branch };
    const info = await S.ghVerify(cinfo);
    const remote = await S.ghGetSite(cinfo);
    const remoteData = remote ? remote.data : S.seedData();

    const draft = await S.loadDraft();
    let keepDraft = false;
    if (draft && draft.dirty && draft.state) {
      if (opts.silent) keepDraft = true;
      else keepDraft = confirm('检测到本机有未发布的草稿：\n\n【确定】保留草稿并继续编辑（之后可发布到 GitHub）\n【取消】丢弃草稿，改用线上最新内容');
    }
    if (keepDraft) {
      state = S.normalizeData(draft.state);
      pending = draft.pending && typeof draft.pending === 'object' ? draft.pending : {};
      dirty = true;
      baseSha = typeof draft.baseSha === 'string' ? draft.baseSha : remote ? remote.sha : null;
    } else {
      state = remoteData;
      pending = {};
      dirty = false;
      baseSha = remote ? remote.sha : null;
      await S.saveDraft({ state: state, pending: {}, dirty: false, baseSha: baseSha, savedAt: Date.now(), mode: 'github' });
    }
    uploadedMap = {};
    publishing = false;
    savedAt = 0;
    creds = { token: token, repo: info.repo, branch: branch, login: info.login };
    mode = 'github';
    S.saveCreds(creds);
    ensureHeroRecord();
    selectedId = state.featured[0] || IDS[0];
    showWorkspace();
    if (keepDraft) {
      scheduleSave(0);
      toast('已连接 GitHub，并恢复了本机草稿；点击“发布更新”即可公开', 3600);
    } else {
      toast('已连接 GitHub：' + creds.repo + ' @ ' + creds.branch, 3000);
    }
    if (info.isPrivate) toast('提示：该仓库是私有的，GitHub Pages 免费版无法公开访问，建议将仓库设为 Public', 5600);
    else if (!remote) toast('仓库里还没有 data/site.json，首次发布会自动创建', 4000);
    return info;
  }

  async function openLoginFromWorkspace() {
    await saveDraftNow();
    showLogin('');
  }

  async function logout() {
    if (dirty && !confirm('还有未发布的修改（已保存在本机草稿）。确定退出登录吗？\n退出后可用“仅本地预览”继续编辑。')) return;
    await saveDraftNow();
    clearTimeout(saveTimer);
    S.clearCreds();
    creds = null;
    mode = 'local';
    uploadedMap = {};
    dirty = false;
    publishing = false;
    state = null;
    pending = {};
    selectedId = null;
    savedAt = 0;
    showLogin('已退出登录');
    toast('已退出登录');
  }

  // ---------- 草稿保存 ----------
  async function saveDraftNow() {
    if (!state) return;
    try {
      await S.saveDraft({ state: state, pending: pending, dirty: dirty, baseSha: baseSha, savedAt: Date.now(), mode: mode });
      savedAt = Date.now();
      if (!publishing && !$('#adminShell').hidden) updatePublishBar();
    } catch (e) {
      console.warn('草稿保存失败', e);
      toast('草稿保存到浏览器失败：可能是图片过多或浏览器空间不足', 3600);
    }
  }
  function scheduleSave(delay) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraftNow, delay == null ? 260 : delay);
  }
  function markDirty() {
    dirty = true;
    updatePublishBar();
    scheduleSave();
  }

  // ---------- 状态辅助 ----------
  function ensureHeroRecord() {
    if (!state) return;
    if (!state.featured.includes(state.hero.recordId)) state.hero.recordId = state.featured[0] || '';
  }
  function renderAll() {
    $('#logoutBtn').hidden = !(creds && creds.token);
    renderSidebar();
    renderHeroPanel();
    renderEditor();
    renderHistory();
    updatePublishBar();
  }
  function showWorkspace() {
    $('#loginGate').hidden = true;
    $('#adminShell').hidden = false;
    setLoginError('');
    renderAll();
  }

  function updatePublishBar() {
    if (!state) return;
    const dot = $('#pubDot'), st = $('#pubStatusText'), sub = $('#pubSub'), btn = $('#publishBtn'), reset = $('#resetBtn');
    const names = state.featured.map((id) => S.catOf(id).name).join('、') || '未选择';
    const countNote = state.featured.length === DAILY ? '' : '（需要正好 ' + DAILY + ' 个，当前 ' + state.featured.length + ' 个）';
    if (mode === 'github' && creds) {
      st.textContent = publishing ? '正在发布…' : dirty ? '有未发布的修改' : '已与线上同步';
      dot.className = 'pub-dot ' + (publishing ? '' : dirty ? 'dirty' : 'synced');
      sub.textContent = '已连接 ' + creds.repo + ' @ ' + creds.branch + ' · 今日发布' + countNote + '：' + names + (savedAt ? ' · 本机草稿已自动保存 ' + S.fmtTime(savedAt) : '');
      btn.textContent = publishing ? '正在发布…' : '发布更新';
      btn.disabled = publishing;
      reset.hidden = false;
      reset.disabled = publishing;
    } else {
      st.textContent = '本地预览模式 · 修改不会公开';
      dot.className = 'pub-dot ' + (dirty ? 'dirty' : '');
      sub.textContent = '今日发布' + countNote + '：' + names + ' · 点击右侧按钮连接 GitHub 后即可发布' + (savedAt ? ' · 本机草稿已自动保存 ' + S.fmtTime(savedAt) : '');
      btn.textContent = '连接 GitHub 发布';
      btn.disabled = publishing;
      reset.hidden = false;
      reset.disabled = publishing;
    }
  }
  function showProgress(msg) {
    const p = $('#pubProgress');
    p.hidden = false;
    p.textContent = msg || '';
  }
  function hideProgress() {
    const p = $('#pubProgress');
    p.hidden = true;
    p.textContent = '';
  }

  // ---------- 侧栏 ----------
  function renderSidebar() {
    const n = state.featured.length;
    $('#sideCount').innerHTML = '已选 <b' + (n === DAILY ? '' : ' style="color:#a94842"') + '>' + n + '</b> / ' + DAILY + ' 个品种';
    $('#sideList').innerHTML = CAT.map((cat) => {
      const on = state.featured.includes(cat.id);
      const active = selectedId === cat.id;
      return (
        '<div class="side-item' + (active ? ' active' : '') + '" data-row="' + cat.id + '">' +
          '<input class="side-check" type="checkbox" data-feature="' + cat.id + '" ' + (on ? 'checked' : '') + ' aria-label="今日发布 ' + S.esc(cat.name) + '">' +
          '<button type="button" class="side-name" data-select="' + cat.id + '">' + S.esc(cat.name) + '<small>' + S.esc(cat.sector) + '</small></button>' +
          '<i class="side-dot' + (on ? ' on' : '') + '" title="' + (on ? '今日发布' : '今日未发布') + '"></i>' +
        '</div>'
      );
    }).join('');
  }
  function selectRecord(id) {
    if (!state.records[id]) return;
    selectedId = id;
    renderSidebar();
    renderEditor();
    renderHistory();
    if (window.matchMedia && window.matchMedia('(max-width: 1020px)').matches) {
      const panel = $('#editorPanel');
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  function toggleFeature(id, checked) {
    if (checked) {
      if (state.featured.length >= DAILY) {
        toast('每天只发布 ' + DAILY + ' 个品种，请先取消一个再勾选');
        renderSidebar();
        return;
      }
      if (!state.featured.includes(id)) state.featured.push(id);
    } else {
      if (state.featured.length <= 1) {
        toast('至少保留 1 个今日发布品种');
        renderSidebar();
        return;
      }
      state.featured = state.featured.filter((x) => x !== id);
    }
    state.featured.sort((a, b) => IDS.indexOf(a) - IDS.indexOf(b));
    ensureHeroRecord();
    markDirty();
    renderSidebar();
    renderHeroPanel();
    renderEditor();
    renderHistory();
  }

  // ---------- 首页设置 ----------
  function renderHeroPanel() {
    $$('#heroPanel [data-hero]').forEach((el) => {
      const k = el.dataset.hero;
      if (el.tagName === 'SELECT') {
        el.innerHTML = state.featured.length
          ? state.featured.map((id) => {
              const r = state.records[id];
              return '<option value="' + id + '">' + S.esc(S.catOf(id).name) + ' · ' + S.esc(r.title || r.direction) + '</option>';
            }).join('')
          : '<option value="">请先勾选今日发布品种</option>';
        el.value = state.featured.includes(state.hero.recordId) ? state.hero.recordId : (state.featured[0] || '');
      } else {
        el.value = state.hero[k] || '';
      }
    });
    renderHeroPreview();
  }
  function renderHeroPreview() {
    const r = state.records[state.hero.recordId] || state.records[state.featured[0]] || null;
    const img = $('#heroPreviewImg');
    const title = $('#heroPreviewTitle');
    const meta = $('#heroPreviewMeta');
    if (!r) {
      img.src = 'assets/charts/chart-range.svg';
      title.textContent = '—';
      meta.textContent = '请先勾选今日发布品种';
      return;
    }
    const cover = S.coverOf(r);
    img.src = cover ? pending[cover.src] || cover.src : 'assets/charts/chart-range.svg';
    img.alt = r.name + ' 首屏卡片预览';
    title.textContent = r.title || r.name + ' · 结构观察';
    meta.innerHTML = '<span class="tone-' + S.directionTone(r.direction) + '">' + S.esc(r.direction) + '</span> · ' + S.esc(r.cycle) + ' · 信心' + S.esc(r.confidence);
  }

  // ---------- 品种编辑 ----------
  function renderEditor() {
    const panel = $('#editorPanel');
    const r = state.records[selectedId];
    if (!r) {
      panel.innerHTML = '<div class="editor-empty">从左侧选择一个品种，开始编辑图文内容。</div>';
      return;
    }
    const cat = S.catOf(r.id);
    const on = state.featured.includes(r.id);
    const imagesHtml = r.images.map((im, i) => {
      const src = pending[im.src] || im.src;
      return (
        '<div class="img-tile' + (i === r.cover ? ' is-cover' : '') + '">' +
          '<img src="' + S.esc(src) + '" alt="' + S.esc(im.name || '图片 ' + (i + 1)) + '">' +
          (i === r.cover ? '<span class="img-cover-tag">封面</span>' : '') +
          '<div class="img-actions">' +
            (i === r.cover ? '' : '<button type="button" class="cover" data-img="cover" data-index="' + i + '">设为封面</button>') +
            '<button type="button" data-img="left" data-index="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="前移">←</button>' +
            '<button type="button" data-img="right" data-index="' + i + '"' + (i === r.images.length - 1 ? ' disabled' : '') + ' aria-label="后移">→</button>' +
            '<button type="button" class="del" data-img="delete" data-index="' + i + '">删除</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    panel.innerHTML =
      '<div class="panel-head">' +
        '<div><h2>' + S.esc(cat.name) + ' · 内容编辑</h2><p>' + S.esc(cat.sector) + ' · ' + S.esc(cat.exchange) + ' · 代码 ' + S.esc(cat.code) + ' · 当前 v' + (r.version || 1) + '</p></div>' +
        '<div class="badges">' +
          '<span class="pill ' + (on ? 'on' : 'off') + '">' + (on ? '今日发布' : '今日未发布') + '</span>' +
          '<span class="pill ' + (r.demo ? 'demo' : 'ok') + '">' + (r.demo ? '示例内容' : '已更新') + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="form-grid" id="editorForm">' +
        '<div class="grid-4">' +
          '<label class="field"><span>研判日期</span><input type="date" data-field="date" value="' + S.esc(r.date) + '"></label>' +
          '<label class="field"><span>周期</span><select data-field="cycle">' + S.CYCLES.map((c) => '<option' + (r.cycle === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
          '<label class="field"><span>方向</span><select data-field="direction">' + S.DIRECTIONS.map((d) => '<option' + (r.direction === d ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></label>' +
          '<label class="field"><span>信心程度</span><select data-field="confidence">' + S.CONFIDENCES.map((c) => '<option' + (r.confidence === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
        '</div>' +
        '<label class="field"><span>研判标题 <em>建议格式：品种 · 周期 + 结构观察</em></span><input type="text" data-field="title" maxlength="80" value="' + S.esc(r.title) + '" placeholder="例如：螺纹钢 · 日线结构观察"></label>' +
        '<label class="field"><span>走势摘要 <em>显示在卡片与详情中，建议 40—100 字</em></span><textarea data-field="summary" maxlength="500" rows="2" placeholder="用一两句话概括当前结构…">' + S.esc(r.summary) + '</textarea></label>' +
        '<div class="grid-2">' +
          '<label class="field"><span>关键支撑 <em>卡片上会显示这一条</em></span><input type="text" data-field="support" maxlength="100" value="' + S.esc(r.support) + '" placeholder="例如：前低附近 / 整数关口区域"></label>' +
          '<label class="field"><span>关键压力</span><input type="text" data-field="resistance" maxlength="100" value="' + S.esc(r.resistance) + '" placeholder="例如：前期反弹高点 / 下降趋势线附近"></label>' +
        '</div>' +
        '<label class="field"><span>未来情景</span><textarea data-field="outlook" maxlength="800" rows="3" placeholder="向上、向下、震荡分别对应什么走势与触发条件…">' + S.esc(r.outlook) + '</textarea></label>' +
        '<label class="field"><span>判断失效条件</span><textarea data-field="invalidation" maxlength="500" rows="2" placeholder="出现什么情况说明当前判断需要暂停或重新评估…">' + S.esc(r.invalidation) + '</textarea></label>' +
        '<label class="field"><span>品种关联逻辑 <em>选填</em></span><textarea data-field="logic" maxlength="500" rows="2" placeholder="该品种与哪些因素或其他品种联动…">' + S.esc(r.logic) + '</textarea></label>' +
        '<div class="image-manager">' +
          '<div class="image-manager-head"><strong>K线图片管理</strong><span>' + r.images.length + ' / ' + MAX + ' 张 · 发布时至少 1 张 · 上传后自动压缩为 JPG</span></div>' +
          '<div class="image-grid">' + imagesHtml +
            (r.images.length < MAX ? '<button type="button" class="img-add" id="addImgBtn"><b>＋</b>添加图片</button>' : '') +
          '</div>' +
          '<input type="file" id="imgInput" accept="image/*" multiple hidden>' +
        '</div>' +
        '<p class="form-note">修改会自动保存为本机草稿；点击顶部“发布更新”后，访客才能看到新内容。可用顶部“预览草稿”查看前台效果。</p>' +
      '</div>';
  }

  async function handleFiles(files) {
    const r = state.records[selectedId];
    if (!r) return;
    const list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    const room = MAX - r.images.length;
    if (room <= 0) { toast('每个品种最多 ' + MAX + ' 张图片'); return; }
    const take = list.slice(0, room);
    if (list.length > room) toast('最多 ' + MAX + ' 张图片，已处理前 ' + room + ' 张');
    let added = 0;
    for (let i = 0; i < take.length; i++) {
      const file = take[i];
      try {
        const dataUrl = await S.compressImage(file);
        const key = 'local:' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
        pending[key] = dataUrl;
        r.images.push({ src: key, name: file.name || '图片 ' + (r.images.length + 1) });
        added++;
      } catch (err) {
        toast((err && err.message) || '图片处理失败', 3600);
      }
    }
    if (added) {
      if (!(r.cover >= 0 && r.cover < r.images.length)) r.cover = 0;
      markDirty();
      renderEditor();
      renderHeroPreview();
      toast('已添加 ' + added + ' 张图片（压缩完成）');
    } else {
      renderEditor();
    }
  }

  function imageAction(action, index) {
    const r = state.records[selectedId];
    if (!r) return;
    const imgs = r.images;
    if (!(index >= 0 && index < imgs.length)) return;
    if (action === 'cover') {
      r.cover = index;
    } else if (action === 'delete') {
      const removed = imgs.splice(index, 1)[0];
      if (removed && S.isLocalSrc(removed.src) && pending[removed.src]) delete pending[removed.src];
      if (!imgs.length) r.cover = 0;
      else if (index < r.cover) r.cover -= 1;
      else if (index === r.cover) r.cover = Math.min(index, imgs.length - 1);
    } else if (action === 'left' && index > 0) {
      const tmp = imgs[index - 1]; imgs[index - 1] = imgs[index]; imgs[index] = tmp;
      if (r.cover === index) r.cover = index - 1;
      else if (r.cover === index - 1) r.cover = index;
    } else if (action === 'right' && index < imgs.length - 1) {
      const tmp = imgs[index + 1]; imgs[index + 1] = imgs[index]; imgs[index] = tmp;
      if (r.cover === index) r.cover = index + 1;
      else if (r.cover === index + 1) r.cover = index;
    }
    markDirty();
    renderEditor();
    renderHeroPreview();
  }

  // ---------- 历史版本 ----------
  function renderHistory() {
    const wrap = $('#historyList');
    const r = state.records[selectedId];
    if (!r) { wrap.innerHTML = '<div class="empty-tip">选择一个品种后查看历史版本。</div>'; return; }
    if (!r.history || !r.history.length) {
      wrap.innerHTML = '<div class="empty-tip">「' + S.esc(S.catOf(r.id).name) + '」还没有历史版本。发布新内容后，被替换的旧版本会保留在这里（最多 5 个）。</div>';
      return;
    }
    wrap.innerHTML = '<div class="history-list">' + r.history.map((h, i) => {
      const snap = h.snapshot || {};
      return (
        '<div class="history-item">' +
          '<div class="history-main">' +
            '<strong>v' + (h.version || '') + ' · ' + S.esc(snap.title || '（无标题）') + '</strong>' +
            '<span>' + S.esc(S.fmtDateTime(h.savedAt)) + ' · ' + S.esc(h.action || '历史版本') + ' · ' + S.esc(snap.direction || '') + ' · ' + (snap.images ? snap.images.length : 0) + ' 张图</span>' +
          '</div>' +
          '<button type="button" class="button button-outline button-small" data-restore="' + i + '">恢复此版本</button>' +
        '</div>'
      );
    }).join('') + '</div>';
  }

  function restoreHistory(index) {
    const r = state.records[selectedId];
    if (!r || !r.history || !r.history[index]) return;
    const h = r.history[index];
    if (!confirm('确定把「' + S.catOf(r.id).name + '」的内容恢复为 v' + h.version + ' 吗？\n\n当前未发布的修改会被替换，恢复后仍是草稿，点击“发布更新”才会公开。')) return;
    const snap = S.clone(h.snapshot || {});
    const imgs = (snap.images || []).filter((im) => im && im.src && (!S.isLocalSrc(im.src) || pending[im.src]));
    if (!imgs.length) { toast('该历史版本没有可用的图片（图片可能已被清理），无法恢复', 3600); return; }
    r.date = snap.date || r.date;
    r.cycle = S.CYCLES.includes(snap.cycle) ? snap.cycle : r.cycle;
    r.direction = S.DIRECTIONS.includes(snap.direction) ? snap.direction : r.direction;
    r.confidence = S.CONFIDENCES.includes(snap.confidence) ? snap.confidence : r.confidence;
    r.title = snap.title || '';
    r.summary = snap.summary || '';
    r.outlook = snap.outlook || '';
    r.support = snap.support || '';
    r.resistance = snap.resistance || '';
    r.invalidation = snap.invalidation || '';
    r.logic = snap.logic || '';
    r.images = imgs;
    r.cover = Math.min(Math.max(0, Number(snap.cover) || 0), imgs.length - 1);
    r.demo = !!snap.demo;
    markDirty();
    renderEditor();
    renderHeroPreview();
    toast('已把 v' + h.version + ' 恢复为草稿，发布后生效');
  }

  // ---------- 发布 ----------
  async function publish() {
    if (publishing) return;
    if (mode !== 'github' || !creds || !creds.token) { await openLoginFromWorkspace(); return; }
    const errs = S.validateForPublish(state);
    if (errs.length) {
      toast(errs[0].msg, 4600);
      if (errs[0].id && errs[0].id !== selectedId) selectRecord(errs[0].id);
      else { renderSidebar(); renderEditor(); }
      return;
    }
    publishing = true;
    hideProgress();
    updatePublishBar();
    try {
      const now = Date.now();
      const payload = S.clone(state);
      const catName = (id) => S.catOf(id).name;

      // 1) 读取线上数据：冲突检测 + 版本号与历史
      showProgress('正在检查线上内容…');
      let remote = null;
      try { remote = await S.ghGetSite(creds); } catch (e) { throw new Error('读取线上数据失败：' + e.message); }
      if (remote && baseSha && remote.sha && remote.sha !== baseSha) {
        const go = confirm('线上内容看起来已被其他设备更新过。\n\n继续发布会用当前草稿覆盖线上内容，确定继续吗？');
        if (!go) { publishing = false; hideProgress(); updatePublishBar(); return; }
      }

      // 2) 上传全部待发布的新图片（所有品种的图片都上传，避免数据里残留本地路径）
      const localSrcs = [];
      Object.keys(payload.records).forEach((id) => {
        (payload.records[id].images || []).forEach((im) => {
          if (S.isLocalSrc(im.src) && localSrcs.indexOf(im.src) === -1) localSrcs.push(im.src);
        });
      });
      const map = {};
      let done = 0;
      for (let i = 0; i < localSrcs.length; i++) {
        const src = localSrcs[i];
        if (uploadedMap[src]) { map[src] = uploadedMap[src]; continue; }
        const dataUrl = pending[src];
        if (!dataUrl) throw new Error('有一张待上传的图片数据已丢失，请重新添加图片后再发布');
        done++;
        showProgress('正在上传图片 ' + done + ' / ' + localSrcs.length + '…');
        const owner = Object.keys(payload.records).find((id) => (payload.records[id].images || []).some((im) => im.src === src));
        const rec = payload.records[owner];
        const b64 = String(dataUrl).split(',')[1] || '';
        const ext = ((String(dataUrl).match(/^data:image\/([a-zA-Z0-9]+)/) || [null, 'jpeg'])[1] || 'jpeg').toLowerCase().replace('jpeg', 'jpg');
        const datePart = (rec && /^\d{4}-\d{2}-\d{2}$/.test(rec.date || '') ? rec.date : S.todayStr()).replace(/-/g, '');
        const path = 'images/' + datePart + '-' + owner + '-' + Date.now().toString(36) + '-' + done + '.' + ext;
        const res = await S.ghPutFile(creds, path, b64, '上传图片：' + catName(owner) + '（' + datePart + '）', null);
        const stored = res && res.content && res.content.path ? res.content.path : path;
        uploadedMap[src] = stored;
        map[src] = stored;
      }
      // 把本地图片地址替换为仓库路径
      Object.keys(payload.records).forEach((id) => {
        const r = payload.records[id];
        r.images = (r.images || []).map((im) => ({ src: map[im.src] || im.src, name: im.name || '' }));
        r.history = (r.history || []).map((h) => {
          const snap = S.clone(h.snapshot || {});
          snap.images = (snap.images || []).filter((im) => im && !S.isLocalSrc(im.src)).map((im) => ({ src: map[im.src] || im.src, name: im.name || '' }));
          snap.cover = Math.min(Math.max(0, Number(snap.cover) || 0), Math.max(0, snap.images.length - 1));
          return Object.assign({}, h, { snapshot: snap });
        });
      });

      // 3) 版本号、历史版本、示例标记
      const coreOf = (rec) => JSON.stringify({
        date: rec.date || '', cycle: rec.cycle || '', direction: rec.direction || '', confidence: rec.confidence || '',
        title: rec.title || '', summary: rec.summary || '', outlook: rec.outlook || '', support: rec.support || '',
        resistance: rec.resistance || '', invalidation: rec.invalidation || '', logic: rec.logic || '',
        images: (rec.images || []).map((im) => im.src), cover: rec.cover || 0, demo: !!rec.demo
      });
      Object.keys(payload.records).forEach((id) => {
        const r = payload.records[id];
        const oldR = remote ? remote.data.records[id] : null;
        const changed = !oldR || coreOf(oldR) !== coreOf(r);
        if (changed) {
          const prev = oldR ? S.snapshotOf(oldR) : null;
          if (prev) {
            prev.images = (prev.images || []).filter((im) => !S.isLocalSrc(im.src));
            prev.cover = Math.min(Math.max(0, Number(prev.cover) || 0), Math.max(0, prev.images.length - 1));
          }
          const oldHist = oldR ? oldR.history || [] : r.history || [];
          r.version = (oldR ? oldR.version : Math.max(1, r.version || 1)) + 1;
          r.history = (prev ? [{ version: oldR.version, action: '上次发布内容', savedAt: oldR.updatedAt || now, snapshot: prev }] : []).concat(oldHist).slice(0, 5);
          r.updatedAt = now;
          r.demo = false;
        } else {
          r.version = oldR.version;
          r.history = oldR.history;
          r.updatedAt = oldR.updatedAt;
          r.demo = oldR.demo;
        }
      });
      payload.updatedAt = new Date(now).toISOString();

      // 4) 提交 data/site.json
      showProgress('正在提交文字与数据到 GitHub…');
      const names = payload.featured.map(catName).join('、');
      const message = '更新研判 ' + S.todayStr(new Date(now)) + '：' + names;
      const putRes = await S.ghPutFile(creds, 'data/site.json', S.b64EncodeUnicode(JSON.stringify(payload, null, 2) + '\n'), message, remote ? remote.sha : null);
      const newSha = putRes && putRes.content && putRes.content.sha ? putRes.content.sha : null;

      // 5) 成功：应用发布结果
      state = S.normalizeData(payload);
      pending = {};
      uploadedMap = {};
      dirty = false;
      baseSha = newSha;
      savedAt = Date.now();
      ensureHeroRecord();
      await S.saveDraft({ state: state, pending: {}, dirty: false, baseSha: baseSha, savedAt: savedAt, mode: 'github' });
      publishing = false;
      hideProgress();
      renderAll();
      toast('发布成功！GitHub Pages 约 1 分钟后自动更新网站', 4800);
    } catch (err) {
      publishing = false;
      hideProgress();
      updatePublishBar();
      toast('发布失败：' + ((err && err.message) || err), 5600);
    }
  }

  async function onPublishClick() {
    if (publishing) return;
    if (mode === 'github' && creds && creds.token) await publish();
    else await openLoginFromWorkspace();
  }

  async function resetFromRemote() {
    if (publishing) return;
    if (!confirm('确定放弃本机未发布的修改，恢复为线上最新内容吗？')) return;
    try {
      let data, sha = null;
      if (mode === 'github' && creds) {
        const remote = await S.ghGetSite(creds);
        data = remote ? remote.data : S.seedData();
        sha = remote ? remote.sha : null;
      } else {
        try { data = await S.loadPublished(); } catch (e) { data = S.seedData(); }
      }
      state = data;
      pending = {};
      uploadedMap = {};
      dirty = false;
      baseSha = sha;
      ensureHeroRecord();
      selectedId = state.featured[0] || IDS[0];
      savedAt = Date.now();
      await S.saveDraft({ state: state, pending: {}, dirty: false, baseSha: baseSha, savedAt: savedAt, mode: mode });
      renderAll();
      toast('已恢复为线上最新内容');
    } catch (err) {
      toast('恢复失败：' + ((err && err.message) || err), 4600);
    }
  }

  // ---------- 备份 ----------
  function exportBackup() {
    if (!state) return;
    const payload = { format: 'commodity-analysis-backup', version: 1, exportedAt: new Date().toISOString(), state: state, pending: pending };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'commodity-analysis-backup-' + S.todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('备份已导出');
  }

  async function importBackup(file) {
    try {
      const text = await file.text();
      const j = JSON.parse(text);
      const st = j && (j.state || (j.records && j.featured ? j : null));
      if (!st || !st.records) throw new Error('文件不是本站的备份格式');
      if (!confirm('导入备份会替换当前全部内容和草稿（尚未发布），确定继续吗？')) return;
      state = S.normalizeData(st);
      pending = j && j.pending && typeof j.pending === 'object' ? j.pending : {};
      uploadedMap = {};
      ensureHeroRecord();
      selectedId = state.featured[0] || IDS[0];
      markDirty();
      renderAll();
      toast('备份已导入为本机草稿，点击“发布更新”才会公开', 3600);
    } catch (err) {
      toast('导入失败：' + ((err && err.message) || err), 4600);
    }
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    $('#loginRepo').addEventListener('input', (e) => { $('#helpRepo').textContent = e.target.value || S.CFG.repo; });

    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const repo = $('#loginRepo').value.trim();
      const branch = $('#loginBranch').value.trim() || 'main';
      const token = $('#loginToken').value.trim();
      if (!S.parseRepo(repo)) { setLoginError('仓库格式应为 owner/repo，例如 dushilouge/commodity-analysis'); return; }
      if (!token) { setLoginError('请填写 GitHub Token'); return; }
      setLoginError('');
      setLoginBusy(true, '正在验证并连接 GitHub…');
      try {
        await connect({ repo: repo, branch: branch, token: token }, { silent: false });
      } catch (err) {
        setLoginBusy(false);
        setLoginError((err && err.message) || String(err));
      }
    });

    $('#localEnterBtn').addEventListener('click', async () => {
      if ($('#localEnterBtn').disabled) return;
      await enterLocal();
    });
    $('#logoutBtn').addEventListener('click', logout);
    const previewLink = $('#previewLink');
    if (previewLink) {
      previewLink.addEventListener('pointerdown', () => { if (state) saveDraftNow(); });
      previewLink.addEventListener('click', () => { if (state) saveDraftNow(); });
    }
    $('#publishBtn').addEventListener('click', onPublishClick);
    $('#resetBtn').addEventListener('click', resetFromRemote);
    $('#exportBtn').addEventListener('click', exportBackup);
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) await importBackup(f);
    });

    // 首页设置
    $('#heroPanel').addEventListener('input', (e) => {
      const k = e.target.dataset.hero;
      if (!k || e.target.tagName === 'SELECT') return;
      state.hero[k] = e.target.value;
      markDirty();
    });
    $('#heroPanel').addEventListener('change', (e) => {
      const k = e.target.dataset.hero;
      if (!k) return;
      if (e.target.tagName === 'SELECT') {
        state.hero.recordId = e.target.value;
        ensureHeroRecord();
        markDirty();
        renderHeroPreview();
      } else {
        state.hero[k] = e.target.value;
        markDirty();
      }
    });

    // 侧栏：品种选择 + 今日发布勾选
    $('#sideList').addEventListener('click', (e) => {
      if (e.target.closest('input[data-feature]')) return;
      const pick = e.target.closest('[data-select]');
      if (pick) { selectRecord(pick.dataset.select); return; }
      const row = e.target.closest('.side-item');
      if (row) selectRecord(row.dataset.row);
    });
    $('#sideList').addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-feature]');
      if (cb) toggleFeature(cb.dataset.feature, cb.checked);
    });

    // 编辑区：文字输入、下拉、图片上传/操作
    $('#editorPanel').addEventListener('input', (e) => {
      const f = e.target.dataset.field;
      if (!f) return;
      const r = state.records[selectedId];
      if (!r) return;
      r[f] = e.target.value;
      markDirty();
      if (selectedId === state.hero.recordId) renderHeroPreview();
    });
    $('#editorPanel').addEventListener('change', async (e) => {
      if (e.target.id === 'imgInput') {
        const files = e.target.files;
        await handleFiles(files);
        e.target.value = '';
        return;
      }
      const f = e.target.dataset.field;
      if (!f) return;
      const r = state.records[selectedId];
      if (!r) return;
      r[f] = e.target.value;
      markDirty();
      if (selectedId === state.hero.recordId) renderHeroPreview();
    });
    $('#editorPanel').addEventListener('click', (e) => {
      if (e.target.closest('#addImgBtn')) {
        const inp = $('#imgInput');
        if (inp) inp.click();
        return;
      }
      const btn = e.target.closest('[data-img]');
      if (btn) imageAction(btn.dataset.img, Number(btn.dataset.index));
    });

    // 历史版本
    $('#historyList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-restore]');
      if (btn) restoreHistory(Number(btn.dataset.restore));
    });

    window.addEventListener('beforeunload', () => {
      if (dirty && state) {
        try { S.saveDraft({ state: state, pending: pending, dirty: dirty, baseSha: baseSha, savedAt: Date.now(), mode: mode }); } catch (e) {}
      }
    });
  }

  // ---------- 启动 ----------
  async function boot() {
    bindEvents();
    const saved = S.loadCreds();
    if (saved && saved.token && saved.repo && saved.branch) {
      $('#loginRepo').value = saved.repo;
      $('#loginBranch').value = saved.branch;
      showLogin('', false);
      setLoginBusy(true, '正在连接 GitHub…');
      try {
        await connect(saved, { silent: true });
      } catch (err) {
        S.clearCreds();
        showLogin('自动连接 GitHub 失败：' + ((err && err.message) || err));
      }
      return;
    }
    if (saved && saved.repo) $('#loginRepo').value = saved.repo;
    if (saved && saved.branch) $('#loginBranch').value = saved.branch;
    await enterLocal();
  }

  boot().catch((err) => {
    console.error(err);
    showLogin('后台初始化失败：' + ((err && err.message) || err));
  });
})();
