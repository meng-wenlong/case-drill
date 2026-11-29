"""软考架构案例真题刷题 · 本地服务器

python3 server.py [port]   然后打开 http://localhost:8770

- 提供静态页面（不缓存，改了代码刷新即可）。
- /api/providers：检测本机能用的 AI 命令行（claude / codex）。
- /api/chat：把题目、你的作答和对话交给本机已登录的 Claude Code 或 Codex CLI，
  逐段把回答流回页面。只监听 127.0.0.1，且只接受来自本页面的请求。
"""
import http.server
import json
import os
import shutil
import subprocess
import sys
import threading

ROOT = os.path.dirname(os.path.abspath(__file__))
SANDBOX = os.path.join(ROOT, ".ai-sandbox")  # 空目录：AI 在这里运行，读不到你的其他文件
os.makedirs(SANDBOX, exist_ok=True)
os.chdir(ROOT)

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
ALLOWED_ORIGINS = {f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"}


def providers():
    return {"claude": bool(shutil.which("claude")), "codex": bool(shutil.which("codex"))}


def build_prompt(system, messages):
    lines = []
    for m in messages[:-1]:
        who = "学员" if m["role"] == "user" else "老师"
        lines.append(f"{who}：{m['content']}")
    history = "\n\n".join(lines)
    last = messages[-1]["content"] if messages else ""
    parts = []
    if history:
        parts.append("【之前的对话】\n" + history)
    parts.append("【学员现在说】\n" + last)
    parts.append("请以老师身份直接回复学员。不要运行命令、不要读写文件。")
    return "\n\n".join(parts), system


def run_claude(system, prompt, emit, alive):
    cmd = [
        "claude", "-p",
        "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--tools", "",
        "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
        "--no-session-persistence",
        "--effort", "low",
        "--system-prompt", system,
    ]
    p = subprocess.Popen(cmd, cwd=SANDBOX, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True, encoding="utf-8")
    p.stdin.write(prompt)
    p.stdin.close()
    got = False
    try:
        for line in p.stdout:
            if not alive():
                p.kill()
                return
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            t = ev.get("type")
            if t == "stream_event":
                e = ev.get("event", {})
                d = e.get("delta", {})
                if e.get("type") == "content_block_delta" and d.get("type") == "text_delta":
                    got = True
                    emit({"t": "delta", "text": d.get("text", "")})
            elif t == "result":
                if ev.get("is_error"):
                    emit({"t": "error", "text": str(ev.get("result") or ev.get("subtype"))})
                elif not got and ev.get("result"):
                    emit({"t": "delta", "text": ev["result"]})
        p.wait()
        if p.returncode not in (0, None) and not got:
            emit({"t": "error", "text": (p.stderr.read() or "claude 运行失败")[-600:]})
    finally:
        if p.poll() is None:
            p.kill()


def run_codex(system, prompt, emit, alive):
    cmd = [
        "codex", "exec", "--skip-git-repo-check", "-s", "read-only", "--ephemeral", "--json",
        "-c", 'model_reasoning_effort="low"', "-",
    ]
    p = subprocess.Popen(cmd, cwd=SANDBOX, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True, encoding="utf-8")
    p.stdin.write(f"【你的角色与规则】\n{system}\n\n{prompt}")
    p.stdin.close()
    got = False
    try:
        for line in p.stdout:
            if not alive():
                p.kill()
                return
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            item = ev.get("item") or {}
            if ev.get("type") == "item.completed" and item.get("type") == "agent_message":
                got = True
                emit({"t": "delta", "text": item.get("text", "")})
            elif ev.get("type") in ("error", "turn.failed"):
                msg = ev.get("message") or (ev.get("error") or {}).get("message") or "codex 出错"
                emit({"t": "error", "text": msg})
        p.wait()
        if p.returncode not in (0, None) and not got:
            emit({"t": "error", "text": (p.stderr.read() or "codex 运行失败")[-600:]})
    finally:
        if p.poll() is None:
            p.kill()


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if "/api/" in (self.path or ""):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def origin_ok(self):
        origin = self.headers.get("Origin")
        return origin is None or origin in ALLOWED_ORIGINS

    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/providers"):
            return self.send_json(200, providers())
        if self.path.startswith("/.ai-sandbox") or self.path.endswith(".py"):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        if not self.path.startswith("/api/chat"):
            return self.send_error(404)
        if not self.origin_ok() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.send_error(403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(min(n, 400_000)))
            provider = req.get("provider", "claude")
            system = str(req.get("system", ""))[:20_000]
            messages = [m for m in req.get("messages", []) if m.get("role") in ("user", "assistant")][-24:]
        except Exception:
            return self.send_error(400)
        if provider not in ("claude", "codex") or not providers().get(provider) or not messages:
            return self.send_json(400, {"error": f"本机没有可用的 {provider} 命令"})

        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

        state = {"alive": True}
        lock = threading.Lock()

        def emit(obj):
            if not state["alive"]:
                return
            try:
                with lock:
                    self.wfile.write((json.dumps(obj, ensure_ascii=False) + "\n").encode())
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                state["alive"] = False

        prompt, system = build_prompt(system, messages)
        emit({"t": "start", "provider": provider})
        try:
            (run_claude if provider == "claude" else run_codex)(system, prompt, emit, lambda: state["alive"])
        except FileNotFoundError:
            emit({"t": "error", "text": f"找不到 {provider} 命令"})
        emit({"t": "done"})


if __name__ == "__main__":
    print(f"案例真题刷题：http://localhost:{PORT}   AI：{providers()}")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
