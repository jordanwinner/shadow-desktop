#!/usr/bin/env python3
"""
Hook Claude Code → shadow-desktop.
Reçoit le JSON d'un évènement de hook sur stdin, écrit un statut compact que
l'extension Dynamic Island surveille et affiche en direct.

Appel : shadow-cc-hook.py <EVENT>
Règle d'or : ce hook ne doit JAMAIS bloquer ni ralentir Claude Code → il attrape
tout, n'écrit rien sur stderr et sort toujours avec le code 0.
"""
import sys, os, json, time

OUT = os.path.expanduser("~/.local/share/shadow-desktop/claude-status.json")

STATE = {
    "UserPromptSubmit": "thinking",
    "PreToolUse": "running",
    "PostToolUse": "running",
    "Notification": "waiting",
    "Stop": "done",
    "SubagentStop": "running",
    "SessionStart": "idle",
    "SessionEnd": "ended",
}


def detail_for(tool, ti):
    if not isinstance(ti, dict):
        return ""
    if tool in ("Edit", "Write", "Read", "NotebookEdit"):
        return os.path.basename(ti.get("file_path", "") or "")
    if tool == "Bash":
        return (ti.get("command", "") or "").strip().splitlines()[0][:48] if ti.get("command") else ""
    if tool in ("Grep", "Glob"):
        return (ti.get("pattern", "") or "")[:40]
    if tool == "Task":
        return (ti.get("description", "") or ti.get("subagent_type", ""))[:40]
    if tool in ("WebFetch", "WebSearch"):
        return (ti.get("query", "") or ti.get("url", ""))[:40]
    return ""


def tags_for(cwd):
    tags = []
    if not cwd or not os.path.isdir(cwd):
        return tags
    j = os.path.join
    try:
        if os.path.exists(j(cwd, "package.json")):
            tags.append("node")
        if os.path.exists(j(cwd, "vercel.json")):
            tags.append("vercel")
        if os.path.exists(j(cwd, "docker-compose.yml")) or os.path.exists(j(cwd, "docker-compose.yaml")) or os.path.exists(j(cwd, "Dockerfile")):
            tags.append("docker")
        if os.path.exists(j(cwd, "pyproject.toml")) or os.path.exists(j(cwd, "requirements.txt")):
            tags.append("python")
        if os.path.exists(j(cwd, "Cargo.toml")):
            tags.append("rust")
        try:
            with open(j(cwd, ".git", "config"), "r", errors="ignore") as f:
                cfg = f.read()
            if "github.com" in cfg:
                tags.append("github")
            elif "gitlab" in cfg:
                tags.append("gitlab")
        except OSError:
            pass
    except Exception:
        pass
    return tags[:5]


def main():
    event = sys.argv[1] if len(sys.argv) > 1 else "?"
    try:
        data = json.load(sys.stdin)
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    cwd = data.get("cwd") or ""
    tool = data.get("tool_name", "") or ""
    detail = detail_for(tool, data.get("tool_input", {}))
    out = {
        "event": event,
        "state": STATE.get(event, "running"),
        "ts": int(time.time()),
        "cwd": cwd,
        "project": os.path.basename(cwd.rstrip("/")) if cwd else "",
        "session": (data.get("session_id", "") or "")[:8],
        "tool": tool,
        "detail": detail,
        "msg": (data.get("message", "") or "")[:80],
        "prompt": (data.get("prompt", "") or "")[:70],
        "tags": tags_for(cwd),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f:
        json.dump(out, f)
    os.replace(tmp, OUT)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
