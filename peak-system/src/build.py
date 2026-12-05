import re, json, pathlib, sys
D = pathlib.Path(__file__).parent
guide = (D.parent / "guide.md").read_text() if (D.parent / "guide.md").exists() else ""  # the owner's guide export; optional (adds source links)
data = (D / "data.js").read_text()

# source lookup: first URL in the guide table row whose first cell matches the verdict's name (or its k override)
rows = {}
for line in guide.split("\n"):
    if line.startswith("| "):
        cells = [c.strip() for c in line.strip("|").split("|")]
        first = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", cells[0]).replace("’", "'").lower()
        m = re.search(r"\((https?://[^)\s>]+)\)", line) or re.search(r"\(<(https?://[^>]+)>\)", line)
        if m and first not in rows: rows[first] = m.group(1)
def norm(s): return s.encode().decode("unicode_escape").encode("latin1", "ignore").decode("utf8", "ignore") if "\\u" in s else s
miss = []
def patch(m):
    body = m.group(1)
    try: arr = json.loads("[" + body + "]")
    except Exception as e: sys.exit("bad row: " + body[:80] + " " + str(e))
    name, k = arr[0], (arr[4] if len(arr) > 4 else 0)
    added = arr[5] if len(arr) > 5 else 0
    url = "" if added else rows.get((k or name).replace("’", "'").lower(), "")
    if not url and not added: miss.append(name)
    out = arr[:4] + [0, added, url]
    return " " + json.dumps(out, ensure_ascii=False) + ("," if m.group(2) else "")
seg_start = data.index("const VERDICTS = [") + len("const VERDICTS = [")
seg_end = data.index("\n];", seg_start)
seg = re.sub(r"^ \[(.*)\](,?)$", patch, data[seg_start:seg_end], flags=re.M)
data = data[:seg_start] + seg + data[seg_end:]
print("verdicts without a source link:", len(miss), miss, file=sys.stderr)

head = '''<title>Peak System</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap">
'''
page = head + "<style>\n" + (D / "style.css").read_text() + "</style>\n" + (D / "body.html").read_text() + "<script>\n" + data + "\n" + "(() => {\n" + (D / "app_a.js").read_text() + (D / "part_vis.js").read_text() + (D / "part_char.js").read_text() + (D / "part_log.js").read_text() + (D / "part_run.js").read_text() + (D / "part_gym.js").read_text() + (D / "part_links.js").read_text() + (D / "part_cap.js").read_text() + (D / "part_adapt.js").read_text() + (D / "part_week.js").read_text() + (D / "part_exp.js").read_text() + (D / "part_system.js").read_text() + (D / "part_cal.js").read_text() + (D / "part_sim.js").read_text() + (D / "part_twin.js").read_text() + (D / "part_skin.js").read_text() + (D / "part_people.js").read_text() + (D / "part_claim.js").read_text() + (D / "part_water.js").read_text() + (D / "part_lib.js").read_text() + (D / "app_z.js").read_text() + "})();\n" + "</script>\n"
(D / "peak-system.html").write_text(page)
skel = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>'
(D / (__import__("os").environ.get("HARNESS") or "harness.html")).write_text(skel + page + "</body></html>")
print(len(page), "bytes")
