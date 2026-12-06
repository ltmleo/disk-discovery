#!/usr/bin/env python3
"""Applies AI-drafted reviews: python3 -I scripts/apply-reviews.py <drafts.json>

drafts.json = { "<album id>": { "tagline": str, "history": [str], "trivia": [str], "sources": [url],
                                "notes": { "<track title>": str } } }
Writes history/trivia/sources + aiDraft: true into src/data/content/<id>.json (track notes only for
titles that exist in the tracklist) and the tagline into the album's card in src/data/albums*/.
Never overwrites a story that is already there without aiDraft (a reviewed text).
"""
import json, re, sys, glob, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
drafts = json.load(open(sys.argv[1], encoding="utf-8"))
key = lambda t: re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", re.sub(r"\s*[\(\[].*?[\)\]]", "", t).lower()).encode("ascii", "ignore").decode())
cards = {f: open(f, encoding="utf-8").read() for f in glob.glob(str(ROOT / "src/data/albums*/*.ts")) if not f.endswith("index.ts")}
done = 0
for aid, d in drafts.items():
    cf = ROOT / "src/data/content" / f"{aid}.json"
    c = json.load(open(cf, encoding="utf-8"))
    if c.get("history") and not c.get("aiDraft"):
        print(f"skip {aid}: already has a reviewed story"); continue
    c["history"] = d["history"]
    if d.get("trivia"): c["trivia"] = d["trivia"]
    c["aiDraft"] = True
    c["sources"] = d["sources"]
    notes = {key(k): v for k, v in d.get("notes", {}).items()}
    used = set()
    for t in c["tracks"]:
        note = notes.get(key(t["title"]))
        if note:
            t["note"] = note
            used.add(key(t["title"]))
    for k in d.get("notes", {}):
        if key(k) not in used: print(f"note without track in {aid}: {k}")
    ordered = {k: c[k] for k in ("history", "trivia", "aiDraft", "sources", "tracks") if k in c}
    cf.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if d.get("tagline"):
        for f, src in cards.items():
            m = re.search(r'  \{\n    id: ' + re.escape(json.dumps(aid)) + r',\n(.*?)\n  \},', src, re.S)
            if not m: continue
            body = re.sub(r'\n    tagline: "(?:[^"\\]|\\.)*",', '', m.group(1))
            body += f"\n    tagline: {json.dumps(d['tagline'], ensure_ascii=False)},"
            cards[f] = src[: m.start(1)] + body + src[m.end(1):]
            break
        else:
            print(f"warn {aid}: card not found")
    done += 1
for f, src in cards.items():
    open(f, "w", encoding="utf-8").write(src)
print(f"{done} reviews applied")
