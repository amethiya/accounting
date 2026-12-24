#!/usr/bin/env python3
"""Copy BIG questions written in docs/product-questions.md ("**Q-XX-NN · BIG · ... · <question>**") into
docs/big-decisions.md (if missing) and write artifact docs to <out dir>/<ID>.json.

Usage: python3 scripts/big-from-questions.py <out dir> <area label> ID [ID ...]
"""
import json, re, sys, pathlib

out, area, ids = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3:]
pq = pathlib.Path("docs/product-questions.md").read_text()
bdp = pathlib.Path("docs/big-decisions.md"); bd = bdp.read_text()
n = max(int(x) for x in re.findall(r"^### (\d+)\.", bd, re.M))
out.mkdir(parents=True, exist_ok=True)
for qid in ids:
    m = re.search(rf"^\*\*{re.escape(qid)} · BIG · [^·]*· (.+?)\*\*\n(.*?)(?=^\*\*Q-|^## |\Z)", pq, re.S | re.M)
    if not m:
        print("not found", qid); continue
    q, body = m.group(1).strip().rstrip("."), m.group(2)
    opts, default = [], 0
    for i, (mark, o) in enumerate(re.findall(r"^- \[( |x)\] [A-Z]\. (.+)$", body, re.M)):
        if mark == "x": default = i
        opts.append(re.sub(r"\s*\*\*\((recommended|default)\)\*\*\s*$", "", o).replace("**", "").replace("`", ""))
    why = (re.search(r"\*Why it is big:\*\s*(.+?)(?:\*Isolated in|\*Affects|$)", body, re.S) or [None, ""])[1].strip()
    aff = (re.search(r"\*Affects:\*\s*(.+?)(?:\*PO answer|$)", body, re.S) or [None, ""])[1].strip().rstrip(".")
    if f". {qid} ·" not in bd:
        n += 1
        letters = "ABCDEFG"
        bd += f"\n\n### {n}. {qid} · {q}.\n\n" + "\n".join(f"- {letters[i]}. {o}{' **(recommended)**' if i == default else ''}" for i, o in enumerate(opts)) + \
              f"\n\n- **Recommendation:** {letters[default]}.\n- **Why it is big:** {why}\n- **Status:** `built-on-recommendation`\n- **Affects:** {aff}\n"
    doc = {"order": n, "area": area, "q": q, "ctx": f"Why it is big: {why}", "options": opts, "def": default, "blocks": aff,
           "status": "Being built on the recommended option — confirm or change"}
    (out / f"{qid}.json").write_text(json.dumps(doc, ensure_ascii=False)); print(qid)
bdp.write_text(bd)
