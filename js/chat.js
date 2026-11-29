// AI 老师对话面板：把题干、当前小问、你的作答作为上下文，经本地 server.py 交给 Claude / Codex。
import { store } from './store.js';

let PROVIDERS = null; // { claude: bool, codex: bool } | false（服务器不在）

export async function detectProviders() {
  if (PROVIDERS !== null) return PROVIDERS;
  try {
    const r = await fetch('/api/providers', { cache: 'no-store' });
    PROVIDERS = r.ok ? await r.json() : false;
  } catch { PROVIDERS = false; }
  return PROVIDERS;
}

const QUICK = [
  ['给我一点提示', '我卡住了，给我一个小提示，指出该看题干的哪句话、往哪个方向想。先不要给完整答案。'],
  ['该从哪几个角度答', '这道小题应该从哪几个角度组织答案？只列出角度和每个角度一句话，不用展开。'],
  ['分析我的回答', '请分析我现在写的回答：命中了哪些踩分点、漏了什么、哪里表述不够“考试化”，给个预估得分，再给一句改进示范。'],
  ['直接讲答案', '直接告诉我这道小题的参考答案，并解释为什么这样答、怎么记住。'],
];

const SYSTEM_RULES = `你是软考高级「系统架构设计师」案例分析的辅导老师，正在陪一位刚开始刷案例真题、相关工程经验还不多的学员（本题属于哪个专题见下方【专题】）。
规则：
1. 用简体中文，口语化、简洁。默认 150 字以内；学员要求展开或讲答案时可以更长，但仍要分点、好记。
2. 学员要提示时循序渐进：先指出题干中的关键句（锚点）或思考方向，不要直接给完整答案。只有学员明确要答案，或“状态”显示已看过参考答案时，才完整讲解。
3. 分析学员回答时：对照下面的参考踩分点，说清命中了哪些、漏了哪些、哪里表述不够考试化，给出预估得分（满分见题目），并给一句可以直接写进答卷的改进示范。
4. 解释概念时联系本题场景，多用类比；遇到英文缩写给出全称。
5. 鼓励但不浮夸。学员只是闲聊或问别的，也可以简短回答再拉回题目。
6. 只用 Markdown 的加粗、列表和行内代码，不要用表格和标题。`;

function md(s) {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (x) => x
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  let list = null;
  for (const raw of esc.split('\n')) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-*•]|\d+[.、)])\s+(.*)$/);
    if (li) {
      const ordered = /^\s*\d/.test(line);
      if (!list || list.ordered !== ordered) { if (list) out.push(list.ordered ? '</ol>' : '</ul>'); list = { ordered }; out.push(ordered ? '<ol>' : '<ul>'); }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    if (list) { out.push(list.ordered ? '</ol>' : '</ul>'); list = null; }
    if (!line.trim()) continue;
    const h = line.match(/^#{1,6}\s+(.*)$/);
    out.push(h ? `<p><b>${inline(h[1])}</b></p>` : `<p>${inline(line)}</p>`);
  }
  if (list) out.push(list.ordered ? '</ol>' : '</ul>');
  return out.join('');
}

/**
 * mountChat(el, { caseId, getContext })
 * getContext() → { system: string(题目上下文), summary: string(面板顶部的“已读取”说明) }
 */
export function mountChat(el, { caseId, getContext }) {
  const key = String(caseId);
  let msgs = store.get().chat?.[key] || [];
  let busy = null; // AbortController

  el.innerHTML = `
    <div class="chat-h">
      <div class="who"><span class="av">AI</span><div><b>AI 老师</b><small class="ctx" id="ctx"></small></div></div>
      <div class="seg" id="prov"></div>
    </div>
    <div class="msgs" id="msgs"></div>
    <div class="quick" id="quick">${QUICK.map(([l], i) => `<button data-i="${i}">${l}</button>`).join('')}</div>
    <form class="ask" id="ask">
      <textarea rows="2" placeholder="问点什么…  Enter 发送 · Shift+Enter 换行"></textarea>
      <button class="send" type="submit" aria-label="发送">↑</button>
    </form>`;
  const $msgs = el.querySelector('#msgs');
  const $ta = el.querySelector('textarea');
  const $send = el.querySelector('.send');
  const $prov = el.querySelector('#prov');
  const $ctx = el.querySelector('#ctx');

  const save = () => store.set((s) => { s.chat = s.chat || {}; s.chat[key] = msgs.slice(-40); });

  function render() {
    if (!msgs.length) {
      $msgs.innerHTML = `<div class="empty">
        <p><b>卡住了就问我。</b></p>
        <p>我能看到这道题的题干、你正在做的小问和你写下的答案，不用复制粘贴。</p>
        <p class="mini">写完一问后点“分析我的回答”，我会对照踩分点帮你看。</p></div>`;
    } else {
      $msgs.innerHTML = msgs.map((m, i) => `
        <div class="msg ${m.role}${m.err ? ' err' : ''}">
          ${m.role === 'assistant' ? `<div class="bubble">${m.content ? md(m.content) : '<span class="typing"><i></i><i></i><i></i></span>'}</div>`
            : `<div class="bubble">${md(m.content)}</div>`}
          ${m.role === 'assistant' && m.by ? `<span class="by">${m.by === 'codex' ? 'Codex' : 'Claude'}</span>` : ''}
        </div>`).join('') + (msgs.length ? `<button class="clear" id="clear">清空对话</button>` : '');
      $msgs.querySelector('#clear')?.addEventListener('click', () => { if (busy) busy.abort(); msgs = []; save(); render(); });
    }
    $msgs.scrollTop = $msgs.scrollHeight;
  }

  function refreshCtx() { $ctx.textContent = getContext().summary; }

  async function renderProviders() {
    const p = await detectProviders();
    if (p === false) {
      $prov.innerHTML = '';
      $msgs.insertAdjacentHTML('afterbegin', `<div class="offline">AI 需要本地服务器。请在终端运行 <code>python3 server.py</code>，再打开 http://localhost:8770 。</div>`);
      $send.disabled = true;
      return;
    }
    const avail = ['claude', 'codex'].filter((k) => p[k]);
    let cur = store.get().provider;
    if (!avail.includes(cur)) cur = avail[0];
    $prov.innerHTML = avail.map((k) => `<button data-k="${k}" class="${k === cur ? 'on' : ''}">${k === 'codex' ? 'Codex' : 'Claude'}</button>`).join('');
    $prov.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      store.set((s) => { s.provider = b.dataset.k; });
      $prov.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    }));
    if (!avail.length) { $send.disabled = true; $msgs.insertAdjacentHTML('afterbegin', '<div class="offline">没找到 claude 或 codex 命令。</div>'); }
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    const p = await detectProviders();
    if (!p) return;
    const provider = (p[store.get().provider] && store.get().provider) || (p.claude ? 'claude' : 'codex');
    const ctx = getContext();
    msgs.push({ role: 'user', content: text });
    const reply = { role: 'assistant', content: '', by: provider };
    msgs.push(reply);
    render();
    busy = new AbortController();
    $send.textContent = '■'; $send.classList.add('stop');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', signal: busy.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          system: SYSTEM_RULES + '\n\n' + ctx.system,
          messages: msgs.slice(0, -1).filter((m) => !m.err).map(({ role, content }) => ({ role, content })),
        }),
      });
      if (!res.ok || !res.body) throw new Error((await res.text()).slice(0, 200) || res.status);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.t === 'delta') { reply.content += ev.text; updateLast(); }
          if (ev.t === 'error') { reply.content += (reply.content ? '\n\n' : '') + '出错了：' + ev.text; reply.err = true; updateLast(); }
        }
      }
      if (!reply.content) { reply.content = '没有收到回答，再试一次？'; reply.err = true; }
    } catch (e) {
      if (e.name === 'AbortError') reply.content = (reply.content || '') + '（已停止）';
      else { reply.content = '连接失败：' + e.message; reply.err = true; }
    }
    busy = null;
    $send.textContent = '↑'; $send.classList.remove('stop');
    save(); render();
  }

  function updateLast() {
    const last = $msgs.querySelector('.msg:last-of-type .bubble');
    if (last) last.innerHTML = md(msgs[msgs.length - 1].content);
    $msgs.scrollTop = $msgs.scrollHeight;
  }

  el.querySelector('#ask').addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) { busy.abort(); return; }
    const t = $ta.value; $ta.value = ''; send(t);
  });
  $ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); el.querySelector('#ask').requestSubmit(); }
  });
  el.querySelectorAll('#quick button').forEach((b) => b.addEventListener('click', () => send(QUICK[+b.dataset.i][1])));

  render(); refreshCtx(); renderProviders();
  return {
    refreshCtx,
    ask: (t) => send(t),
    destroy: () => { if (busy) busy.abort(); },
  };
}
