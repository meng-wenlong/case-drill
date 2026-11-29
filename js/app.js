import { TRACKS, trackOf, byId, split } from './data.js';
import { store } from './store.js';
import { mountChat, detectProviders } from './chat.js';
import { initGradient } from './gradient.js';

initGradient(document.getElementById('bg'));
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nl2p = (s) => esc(s).split('\n').filter(Boolean).map((l) => `<p>${l}</p>`).join('');
const fmt = (n) => (Math.round(n * 10) / 10).toString();

/* ---------------- 评分 ---------------- */
const asArr = (x) => (Array.isArray(x) ? x : [x]);
const ansText = (b) => asArr(b.a).join('、') + (b.alt ? ' 或 ' + b.alt.join(' 或 ') : '');
function blankRight(b, sel) {
  const a = asArr(b.a), s = sel || [];
  if (b.alt && s.length === 1 && b.alt.includes(s[0])) return true;
  return s.length === a.length && a.every((k) => s.includes(k));
}
function subScore(sq, st) {
  let s = 0;
  if (sq.fill && st.checked) {
    const { per } = split(sq);
    sq.fill.blanks.forEach((b, i) => { if (blankRight(b, st.fill?.[i])) s += per(b); });
  }
  if (sq.pts && st.revealed) (st.ticks || []).forEach((i) => { s += sq.pts[i]?.p || 0; });
  return s;
}
const subDone = (sq, st) => (!sq.fill || st.checked) && (!sq.pts || st.revealed);
function caseStat(C) {
  let score = 0, done = 0, started = false;
  C.qs.forEach((sq, i) => {
    const st = store.sub(C.id, i);
    if (st.text || st.fill || st.checked || st.revealed) started = true;
    if (subDone(sq, st)) done++;
    score += subScore(sq, st);
  });
  return { score, done, total: C.qs.reduce((s, q) => s + q.score, 0), n: C.qs.length, started };
}

/* ---------------- 首页 ---------------- */
function ring(frac, size = 92, stroke = 9) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(14,16,32,.08)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#rg)" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#7c6cf6"/><stop offset="1" stop-color="#12c08f"/></linearGradient></defs></svg>`;
}

function renderHome(T) {
  document.body.classList.remove('calm');
  const CASES = T.cases;
  const stats = CASES.map((C) => ({ C, ...caseStat(C) }));
  const doneCases = stats.filter((s) => s.done === s.n).length;
  const total = stats.reduce((a, s) => a + s.total, 0);
  const got = stats.reduce((a, s) => a + s.score, 0);
  const next = stats.find((s) => s.done < s.n) || stats[0];
  const resume = stats.some((s) => s.started);

  app.innerHTML = `
  <section class="hero">
    <div class="hero-l">
      <a class="tagpill" href="#list"><span class="new">真题</span>2023.11 – 2026.10 · ${T.name} ${CASES.length} 道 <span class="arr">→</span></a>
      <h1>万事开头难，<br>先刷这 ${CASES.length} 道。</h1>
      <p class="lead">每道题旁边都有一位 AI 老师。卡住了先要一点提示，写完了让它对照踩分点帮你看漏了什么。</p>
      <div class="ctas">
        <a class="btn dark" href="#/q/${next.C.id}">${resume ? '继续刷题' : '从最新一题开始'} <span>→</span></a>
        <a class="btn ghost" href="#how">怎么刷</a>
      </div>
      <p class="micro">接入本机的 Claude / Codex · 进度存在浏览器里 · 不需要登录</p>
    </div>
    <div class="hero-r" aria-hidden="true">
      <div class="float f1">
        <div class="f-h"><i class="dot g"></i>刷题进度</div>
        <div class="f-ring">${ring(doneCases / CASES.length)}<div class="f-ring-t"><b>${doneCases}/${CASES.length}</b><small>道题已完成</small></div></div>
        <div class="f-meta">自评得分 <b>${fmt(got)}</b> / ${total}</div>
      </div>
      <div class="float f2">
        <div class="f-h"><i class="dot v"></i>${esc(next.C.ym)} · 第 ${next.C.no} 题</div>
        ${next.C.qs.map((q, i) => { const st = store.sub(next.C.id, i); const d = subDone(q, st);
          return `<div class="f-row"><i class="ck ${d ? 'on' : ''}">${d ? '✓' : ''}</i>问题 ${i + 1}<span>${q.score} 分</span><em class="${d ? 'ok' : st.text || st.fill ? 'wip' : ''}">${d ? '已完成' : st.text || st.fill ? '作答中' : '未开始'}</em></div>`; }).join('')}
      </div>
      <div class="float f3">
        <div class="bub me">${T.sample[0]}</div>
        <div class="bub ai"><span class="av">AI</span><span>${T.sample[1]}</span></div>
      </div>
    </div>
  </section>

  <section class="list" id="list">
    <div class="sec-h"><span class="eyebrow">真题</span><h2>${T.name}案例 · ${CASES.length} 道</h2><p>${T.blurb}</p></div>
    <div class="cards">
      ${stats.map(({ C, score, done, total: t, n }) => `
        <a class="qcard-l" href="#/q/${C.id}">
          <div class="qc-top"><span class="pill">${C.ym} · 第 ${C.no} 题</span><span class="pill ${C.tier === 'core' ? 'mint' : 'soft'}">${C.tier === 'core' ? '核心' : '延伸'}</span></div>
          <h3>${esc(C.title)}</h3>
          <p>${esc(C.short)}</p>
          <div class="qc-foot">
            <div class="bars">${C.qs.map((q, i) => `<i class="${subDone(q, store.sub(C.id, i)) ? 'on' : ''}" style="flex:${q.score}"></i>`).join('')}</div>
            <span>${done === n ? `<b>${fmt(score)}</b> / ${t} 分` : done ? `${done}/${n} 问` : `${t} 分 · ${n} 问`}</span>
          </div>
        </a>`).join('')}
    </div>
  </section>

  <section class="how" id="how">
    <div class="sec-h"><span class="eyebrow">方法</span><h2>每一问都走这三步</h2></div>
    <div class="steps">
      <div class="stepc"><b>01</b><h4>读题找锚点</h4><p>题干里高亮的句子就是出题人埋的得分线索，答案要一条条回应它们。</p></div>
      <div class="stepc"><b>02</b><h4>先写，卡住再问</h4><p>哪怕只写出两条也行。没思路时点“给我一点提示”，AI 只指方向，不直接剧透。</p></div>
      <div class="stepc"><b>03</b><h4>对照踩分点</h4><p>勾出自己写到的点，再让 AI 帮你分析漏项和措辞。</p></div>
    </div>
  </section>
  <footer class="foot">题目整理自芝士架构历年真题；文字题的踩分点为重新整理的要点，每题都附原题链接。</footer>`;

  app.querySelectorAll('a[href^="#"]:not([href^="#/"])').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' });
  }));
}

/* ---------------- 做题页 ---------------- */
let chat = null, mounted = null, curI = 0;

function highlight(stem, anchors) {
  let h = esc(stem);
  for (const a of anchors || []) h = h.split(esc(a)).join(`<mark>${esc(a)}</mark>`);
  return h.split('\n').filter(Boolean).map((l) => `<p>${l}</p>`).join('');
}

function fillHTML(C, i, sq, st) {
  const F = sq.fill;
  const sel = st.fill || {};
  const checked = !!st.checked;
  const legend = F.legend ? `<div class="legend">${Object.entries(F.legend).map(([k, v]) => `<span><b>${k}</b>${esc(v)}</span>`).join('')}</div>` : '';
  const fig = F.fig ? `<div class="fig">${F.fig.replace(/\{(\d+)\}/g, (_, n) => {
    const bi = F.blanks.findIndex((b) => b.l.includes(`（${n}）`));
    const v = (sel[bi] || []).join('、');
    const cls = checked ? (blankRight(F.blanks[bi], sel[bi]) ? 'ok' : 'bad') : v ? 'set' : '';
    return `<span class="slot ${cls}" data-b="${bi}">（${n}）${v ? `<b>${esc(F.legend?.[v] ? `${v} ${F.legend[v]}` : v)}</b>` : ''}</span>`;
  })}</div>` : '';
  const rows = F.blanks.map((b, bi) => {
    const s = sel[bi] || [];
    const right = blankRight(b, s);
    return `<div class="frow ${checked ? (right ? 'ok' : 'bad') : ''}">
      <span class="fl">${esc(b.l)}</span>
      <div class="chips">${F.opts.map((o) => `<button class="chip ${s.includes(o) ? 'on' : ''}" data-b="${bi}" data-k="${esc(o)}" ${checked ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
      ${checked ? `<span class="fx">${right ? '✓' : `✗ ${ansText(b)}`}</span>` : ''}
    </div>`;
  }).join('');
  const filled = F.blanks.filter((_, bi) => (sel[bi] || []).length).length;
  return `<div class="fill">${fig}${legend}<div class="frows ${F.fig ? 'compact' : ''}">${rows}</div>
    ${checked && F.note ? `<div class="note">${esc(F.note)}</div>` : ''}
    <div class="fbar"><span class="mini">已填 ${filled} / ${F.blanks.length}</span></div></div>`;
}

function ptsHTML(sq, st) {
  if (!st.revealed) return '';
  const ticks = new Set(st.ticks || []);
  return `<div class="pts">
    <div class="pts-h"><b>参考踩分点</b><span class="mini">勾出你写到的要点（意思对即可）</span></div>
    ${sq.pts.map((x, k) => `<button class="pt ${ticks.has(k) ? 'on' : ''}" data-k="${k}"><i>${ticks.has(k) ? '✓' : ''}</i><span><b>${esc(x.k)}</b>${esc(x.t)}</span><em>${x.p} 分</em></button>`).join('')}
    ${sq.note ? `<div class="note">${esc(sq.note)}</div>` : ''}
  </div>`;
}

function renderPractice(C, i) {
  document.body.classList.add('calm');
  i = Math.max(0, Math.min(C.qs.length - 1, i));
  store.set((s) => { s.last = { id: C.id, i }; });
  const sq = C.qs[i];
  const st = store.sub(C.id, i);
  const sc = caseStat(C);
  curI = i;

  // 同一道题内切换小问 / 重绘时，AI 面板保持不动（不打断正在生成的回答）
  if (mounted !== C.id || !app.querySelector('.prac')) {
    if (chat) chat.destroy();
    app.innerHTML = `<div class="prac"><div class="pmain" id="pmain"></div><aside class="chat" id="chat"></aside><button class="chat-fab" id="fab">问 AI</button></div>`;
    chat = mountChat(app.querySelector('#chat'), { caseId: C.id, getContext: () => context(C, curI) });
    const fab = app.querySelector('#fab');
    fab.addEventListener('click', () => { fab.textContent = document.body.classList.toggle('chat-open') ? '收起' : '问 AI'; });
    mounted = C.id;
  }
  const main = app.querySelector('#pmain');
  main.innerHTML = `
      <div class="phead">
        <a class="back" href="#/t/${C.track}">← ${trackOf[C.track].name} · 全部题目</a>
        <div class="pmeta"><span class="pill">${C.ym} · 第 ${C.no} 题</span><span class="pill soft">${esc(C.kp)}</span>
          <a class="pill link" href="${C.src}" target="_blank" rel="noopener">原题与解析 ↗</a></div>
        <h2>${esc(C.title)}</h2>
      </div>
      <details class="card stem" ${store.get().stemClosed?.[C.id] ? '' : 'open'}>
        <summary><b>题干</b><span class="mini">高亮的是答题要回应的句子</span><span class="chev">⌄</span></summary>
        <div class="stem-body">${highlight(C.stem, C.anchors)}</div>
      </details>
      <div class="qtabs">${C.qs.map((q, k) => { const d = subDone(q, store.sub(C.id, k));
        return `<a href="#/q/${C.id}/${k + 1}" class="${k === i ? 'on' : ''} ${d ? 'done' : ''}">问题 ${k + 1}<small>${d ? '✓ ' + fmt(subScore(q, store.sub(C.id, k))) + '/' : ''}${q.score} 分</small></a>`; }).join('')}
        <span class="qsum">本题 ${fmt(sc.score)} / ${sc.total}</span></div>
      <div class="card qcard">
        <div class="qtext">${nl2p(sq.q)}</div>
        <div class="hintline">
          <button class="hintbtn ${st.hint ? 'on' : ''}" id="hint">思路提示</button>
          ${st.hint ? `<span class="hinttxt">${esc(sq.hint)}</span>` : '<span class="mini">没思路？先看一句提示，或在右边问 AI。</span>'}
        </div>
        ${sq.fill ? fillHTML(C, i, sq, st) : ''}
        ${sq.pts ? `<div class="write">
            <textarea id="ans" placeholder="${sq.fill ? '写下文字部分的答案…' : '在这里写你的答案…  按考试的样子分点写：要点 + 一句解释。'}">${esc(st.text || '')}</textarea>
            <div class="wbar"><span class="mini" id="cnt">${(st.text || '').length} 字</span></div>
          </div>` : ''}
        <div class="actions">
          ${subDone(sq, st)
            ? `<span class="got">本问得分 <b>${fmt(subScore(sq, st))}</b> / ${sq.score}</span>
               <button class="btn ghost small" id="redo">重做</button>
               <button class="btn ai small" id="review">让 AI 分析我的回答</button>`
            : `<button class="btn dark small" id="check">${sq.fill && sq.pts ? '检查并对照踩分点' : sq.fill ? '检查答案' : '对照踩分点'}</button>
               ${sq.pts ? '<span class="mini">写完再对照，效果最好</span>' : ''}`}
        </div>
        ${sq.pts ? ptsHTML(sq, st) : ''}
      </div>
      <div class="pnav">
        ${i > 0 ? `<a class="btn ghost small" href="#/q/${C.id}/${i}">← 问题 ${i}</a>` : '<span></span>'}
        ${i < C.qs.length - 1 ? `<a class="btn dark small" href="#/q/${C.id}/${i + 2}">问题 ${i + 2} →</a>`
          : nextCaseLink(C)}
      </div>`;

  const rerender = () => { const y = scrollY; renderPractice(C, i); scrollTo(0, y); };

  // 题干折叠记忆
  app.querySelector('details.stem').addEventListener('toggle', (e) => {
    store.set((s) => { s.stemClosed = s.stemClosed || {}; s.stemClosed[C.id] = !e.target.open; });
  });
  app.querySelector('#hint').addEventListener('click', () => { store.setSub(C.id, i, (x) => { x.hint = !x.hint; }); rerender(); });

  // 填空
  app.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    const bi = +b.dataset.b, k = b.dataset.k, blank = sq.fill.blanks[bi];
    const max = asArr(blank.a).length;
    store.setSub(C.id, i, (x) => {
      x.fill = x.fill || {};
      let s = x.fill[bi] || [];
      if (s.includes(k)) s = s.filter((v) => v !== k);
      else s = max === 1 ? [k] : [...s, k].slice(-max);
      x.fill[bi] = s;
    });
    rerender(); chat?.refreshCtx();
  }));

  // 文字作答
  const ta = app.querySelector('#ans');
  if (ta) {
    let t;
    ta.addEventListener('input', () => {
      app.querySelector('#cnt').textContent = ta.value.length + ' 字';
      clearTimeout(t);
      t = setTimeout(() => { store.setSub(C.id, i, (x) => { x.text = ta.value; }); chat?.refreshCtx(); }, 250);
    });
    ta.addEventListener('blur', () => store.setSub(C.id, i, (x) => { x.text = ta.value; }));
  }
  const flushText = () => { if (ta) store.setSub(C.id, i, (x) => { x.text = ta.value; }); };

  app.querySelector('#check')?.addEventListener('click', () => {
    flushText();
    store.setSub(C.id, i, (x) => { if (sq.fill) x.checked = true; if (sq.pts) x.revealed = true; });
    rerender();
  });
  app.querySelector('#redo')?.addEventListener('click', () => {
    store.setSub(C.id, i, (x) => { x.checked = false; x.revealed = false; x.ticks = []; if (sq.fill) x.fill = {}; });
    rerender();
  });
  app.querySelectorAll('.pt').forEach((b) => b.addEventListener('click', () => {
    const k = +b.dataset.k;
    store.setSub(C.id, i, (x) => { const s = new Set(x.ticks || []); s.has(k) ? s.delete(k) : s.add(k); x.ticks = [...s]; });
    rerender();
  }));
  app.querySelector('#review')?.addEventListener('click', () => {
    flushText();
    document.body.classList.add('chat-open');
    chat?.ask(`请分析我对问题 ${i + 1} 的作答：命中了哪些踩分点、漏了什么、措辞怎么改得更像考试答案，给个预估得分。`);
  });

  chat.refreshCtx();
}

function nextCaseLink(C) {
  const list = trackOf[C.track].cases;
  const N = list[list.indexOf(C) + 1];
  return N ? `<a class="btn dark small" href="#/q/${N.id}">下一道：${N.ym} 第 ${N.no} 题 →</a>` : `<a class="btn dark small" href="#/t/${C.track}">回到题目列表</a>`;
}

/* 给 AI 的上下文：题干 + 当前小问 + 作答 + 状态 + 参考要点 */
function context(C, i) {
  const sq = C.qs[i];
  const st = store.sub(C.id, i);
  const ta = app.querySelector('#ans');
  const text = (ta ? ta.value : st.text || '').trim();
  const lines = [];
  lines.push(`【专题】${trackOf[C.track].name}\n【题目】${C.ym} 系统架构设计师案例题 第${C.no}题（${C.kp}）：${C.title}`);
  lines.push(`【题干】\n${C.stem}`);
  lines.push(`【本题各小问】\n${C.qs.map((q, k) => `问题${k + 1}（${q.score}分）：${q.q.split('\n')[0].slice(0, 80)}${k === i ? '  ← 学员正在做这一问' : ''}`).join('\n')}`);
  lines.push(`【当前小问】问题${i + 1}（${sq.score}分）\n${sq.q}`);
  let filled = 0;
  if (sq.fill) {
    const F = sq.fill;
    if (F.legend) lines.push(`【选项】${Object.entries(F.legend).map(([k, v]) => `${k}=${v}`).join('；')}`);
    const sel = st.fill || {};
    filled = F.blanks.filter((_, bi) => (sel[bi] || []).length).length;
    lines.push(`【学员的填空】\n${F.blanks.map((b, bi) => `${b.l} → ${(sel[bi] || []).join('、') || '（未填）'}`).join('\n')}`);
  }
  if (sq.pts) lines.push(`【学员写的文字答案】\n${text || '（还没写）'}`);
  const seen = (sq.fill ? st.checked : true) && (sq.pts ? st.revealed : true);
  lines.push(`【状态】${seen ? `学员已看过参考答案，自评得分 ${fmt(subScore(sq, st))}/${sq.score}` : '学员还没看参考答案'}`);
  const ref = [];
  if (sq.pts) ref.push(sq.pts.map((x) => `- ${x.k}（${x.p}分）：${x.t}`).join('\n'));
  if (sq.fill) ref.push('填空答案：' + sq.fill.blanks.map((b) => `${b.l}${ansText(b)}`).join('；') + (sq.fill.note ? `\n${sq.fill.note}` : ''));
  if (sq.note) ref.push(sq.note);
  lines.push(`【参考踩分点（仅供你判断；学员没看答案前不要整段透露）】\n${ref.join('\n')}`);

  const parts = ['题干', `问题 ${i + 1}`];
  if (sq.pts) parts.push(text ? `你的作答 ${text.length} 字` : '你还没写');
  if (sq.fill) parts.push(`填了 ${filled}/${sq.fill.blanks.length} 空`);
  return { system: lines.join('\n\n'), summary: '已读取：' + parts.join(' · ') };
}

/* ---------------- 路由 ---------------- */
function route() {
  const [, a, b, c] = location.hash.split('/');
  document.body.classList.remove('chat-open');
  const fab = document.getElementById('fab'); if (fab) fab.textContent = '问 AI';
  if (a === 'q' && byId[b]) {
    const C = byId[b];
    setTrack(C.track);
    renderPractice(C, (parseInt(c, 10) || firstOpen(C)) - 1); scrollTo(0, 0); return;
  }
  if (chat) { chat.destroy(); chat = null; }
  mounted = null;
  const key = a === 't' && trackOf[b] ? b : store.get().track || TRACKS[0].key;
  setTrack(key);
  renderHome(trackOf[key]); scrollTo(0, 0);
}
// 顶栏专题切换
function setTrack(key) {
  store.set((s) => { s.track = key; });
  const nav = document.getElementById('tracks');
  nav.innerHTML = TRACKS.map((T) => `<a href="#/t/${T.key}" class="${T.key === key ? 'on' : ''}">${T.name}<small>${T.cases.length}</small></a>`).join('');
}
function firstOpen(C) {
  const k = C.qs.findIndex((q, i) => !subDone(q, store.sub(C.id, i)));
  return k < 0 ? 1 : k + 1;
}
addEventListener('hashchange', route);
route();

/* 顶栏 AI 状态 */
detectProviders().then((p) => {
  const pill = document.getElementById('aiPill');
  if (!p) { pill.classList.add('off'); pill.querySelector('span').textContent = 'AI 未连接'; pill.title = '运行 python3 server.py 后可用'; return; }
  const names = [p.claude && 'Claude', p.codex && 'Codex'].filter(Boolean);
  pill.classList.toggle('off', !names.length);
  pill.querySelector('span').textContent = names.length ? `${names.join(' · ')} 已连接` : '未找到 AI 命令';
});
