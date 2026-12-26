"""Builds the Every Noise tab from saved copies of two everynoise.com pages.  usage: build.py <folder with index.html + list.html>"""
import re, sys, html, json, os
src, here = sys.argv[1], os.path.dirname(os.path.abspath(__file__))
read = lambda f: open(os.path.join(src, f), encoding='utf-8', errors='replace').read()
items = re.findall(r'<div id=item\d+ (?:preview_url="[^"]*" )?class="genre[^"]*"[^>]*?style="color: (#\w+); top: (-?\d+)px; left: (-?\d+)px; font-size: (\d+)%"[^>]*?onclick="playx\(&quot;(\w*)&quot;, &quot;.*?&quot;, this\);" title="(?:e\.g\. )?(.*?)">(.*?)<a class=navlink href="engenremap-([^"]*)\.html"', read('index.html'))
lists = {html.unescape(n): p for p, n in re.findall(r'playlist:(\w{22})" class=note.*?style="color: #\w+">(.*?)</a>', read('list.html'))}
rank = {p: int(r) for r, p in re.findall(r'>(\d+)</td><td[^>]*>\s*<a href="[^"]*playlist:(\w{22})', read('list.html'))}   # 1 = most popular
rows = sorted(([html.unescape(n), int(x), int(y), int(s), c, t, html.unescape(e), slug, lists.get(html.unescape(n), ''), rank.get(lists.get(html.unescape(n), ''))] for c, y, x, s, t, e, n, slug in items), key=lambda r: r[2])
print(len(rows), 'genres,', sum(not r[8] for r in rows), 'without a playlist,', sum(r[9] is None for r in rows), 'without a rank')
if len(rows) < 6000: sys.exit('page layout changed, not building')
out = os.path.expanduser('~/.config/spicetify/CustomApps/everynoise'); os.makedirs(out, exist_ok=True)
icon = lambda r: '<svg height="24" width="24" viewBox="0 0 24 24" fill="currentColor">' + ''.join(f'<circle cx="{x}" cy="{y}" r="{q*r}"/>' for x, y, q in [(6, 6, 2), (13, 4, 1.2), (19, 8, 2.2), (11, 11, 2.8), (4, 14, 1.3), (18, 15, 1.4), (8, 19, 2), (15, 20, 1.6)]) + '</svg>'
json.dump({'name': 'Every Noise', 'icon': icon(1), 'active-icon': icon(1.25), 'subfiles': [], 'subfiles_extension': []}, open(out + '/manifest.json', 'w'))
open(out + '/index.js', 'w').write('const EN_DATA = ' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n' + open(here + '/app.js').read())
open(out + '/style.css', 'w').write(open(here + '/style.css').read())
