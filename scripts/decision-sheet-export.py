#!/usr/bin/env python3
"""Export one section of docs/product-questions.md as decision-sheet question docs.

Usage: python3 scripts/decision-sheet-export.py "<section heading prefix, e.g. 12h>" <area label> <start order> <added label> <out dir>
Writes one JSON file per question (<out dir>/<Q-ID>.json) in the shape the decision sheet's
`questions` db collection expects, for `ArtifactData` batch writes with `file_path`.
"""
import json, re, sys, pathlib

prefix, area, order, added, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], pathlib.Path(sys.argv[5])
text = pathlib.Path("docs/product-questions.md").read_text()
m = re.search(rf"^## {re.escape(prefix)}\b.*?$(.*?)(?=^## )", text, re.S | re.M)
if not m:
    sys.exit(f"section {prefix} not found")
out.mkdir(parents=True, exist_ok=True)
blocks = re.split(r"^\*\*(Q-[A-Z]+-\d+) · ", m.group(1), flags=re.M)[1:]
for qid, body in zip(blocks[::2], blocks[1::2]):
    head, _, rest = body.partition("**")
    ctx = rest.split("\n", 1)[0].strip()
    opts, default = [], 0
    for i, (mark, opt) in enumerate(re.findall(r"^- \[( |x)\] [A-Z]\. (.+)$", body, re.M)):
        if mark == "x":
            default = i
        opts.append(re.sub(r"\s*\*\*\(default\)\*\*\s*$", "", opt).replace("`", ""))
    blk = re.search(r"\*Blocks:\*\s*(.*?)\s*\*PO answer", body)
    doc = {"order": order, "area": area, "added": added, "q": head.strip().rstrip("."), "ctx": ctx.replace("`", ""),
           "options": opts, "def": default, "blocks": blk.group(1).rstrip(".") if blk else ""}
    order += 1
    if opts:
        (out / f"{qid}.json").write_text(json.dumps(doc, ensure_ascii=False))
        print(qid)
