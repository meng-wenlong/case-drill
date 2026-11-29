// 进度保存在浏览器 localStorage。
const KEY = 'scd-v1';
export const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  set(fn) { const s = this.get(); fn(s); localStorage.setItem(KEY, JSON.stringify(s)); return s; },
  sub(caseId, i) { return this.get().ans?.[caseId]?.[i] || {}; },
  setSub(caseId, i, fn) {
    return this.set((s) => {
      s.ans = s.ans || {}; s.ans[caseId] = s.ans[caseId] || {};
      const cur = s.ans[caseId][i] || {};
      fn(cur); s.ans[caseId][i] = cur;
    });
  },
};
