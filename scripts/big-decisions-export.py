#!/usr/bin/env python3
"""Export entries of docs/big-decisions.md as docs for the big-decisions artifact's `questions` collection.

Usage: python3 scripts/big-decisions-export.py <out dir> [ID ...]   (no IDs = all entries)
Writes <out dir>/<ID>.json; then write them with ArtifactData batch (collection "questions").
"""
import json, re, sys, pathlib

out = pathlib.Path(sys.argv[1]); want = set(sys.argv[2:])
text = pathlib.Path("docs/big-decisions.md").read_text()
out.mkdir(parents=True, exist_ok=True)
for m in re.finditer(r"^### (\d+)\. (Q-[A-Z]+-\d+) · (.+?)\n(.*?)(?=^### |\Z)", text, re.S | re.M):
    order, qid, q, body = int(m.group(1)), m.group(2), m.group(3).strip(), m.group(4)
    if want and qid not in want:
        continue
    opts, default = [], 0
    for i, o in enumerate(re.findall(r"^- [A-Z]\. (.+)$", body, re.M)):
        if "(recommended)" in o:
            default = i
        opts.append(re.sub(r"\s*\*\*\(recommended\)\*\*\s*$", "", o).replace("`", ""))
    field = lambda name: (re.search(rf"\*\*{name}:\*\*\s*(.+)", body) or [None, ""])[1].strip().replace("`", "")
    status = field("Status")
    doc = {"order": order, "area": "Reports and payment tracking (M9+M49)" if qid.startswith("Q-RPT") else (field("Area") or "Other"),
           "q": q, "ctx": f"Why it is big: {field('Why it is big')} Recommendation: {field('Recommendation')}",
           "options": opts, "def": default, "blocks": field("Affects"),
           "status": "Already built on the recommended option — confirm or change" if "built" in status else "Blocked — skipped until you answer"}
    (out / f"{qid}.json").write_text(json.dumps(doc, ensure_ascii=False)); print(qid)
