#!/usr/bin/env python3
"""Extrai a tabela da Wikipédia ("Lista dos 500 maiores discos da música brasileira pelo Discoteca Básica")
para scripts/data/br2022.json: [{rank, title, year, artist}].

Uso: python3 -I scripts/parse-br-list.py <wikitext.txt> scripts/data/br2022.json
O wikitext vem de https://pt.wikipedia.org/w/api.php?action=parse&page=<título>&prop=wikitext
"""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
t = open(src, encoding="utf-8").read()
table = t[t.index('{| class="wikitable'):]
table = table[: table.index("\n|}")]

def clean(cell: str) -> str:
    cell = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", cell)
    cell = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", cell)  # [[alvo|texto]] -> texto
    cell = cell.replace("'''", "").replace("''", "")
    cell = re.sub(r"\{\{[^}]*\}\}", "", cell)
    return re.sub(r"\s+", " ", cell).strip()

rows = []
for block in table.split("\n|-")[1:]:
    cells = [c[1:] for c in block.strip().split("\n") if c.startswith("|")]
    if len(cells) < 4:
        continue
    rank, title, year, artist = (clean(c) for c in cells[:4])
    rows.append({"rank": int(rank), "title": title, "year": int(re.sub(r"\D", "", year)[:4]), "artist": artist})

ranks = [r["rank"] for r in rows]
assert ranks == list(range(1, 501)), f"posições fora de ordem/faltando: {len(rows)} linhas"
json.dump(rows, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{len(rows)} discos -> {out}")
