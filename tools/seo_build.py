#!/usr/bin/env python3
"""SEO build for saregamacarvaansongs.xyz.

Run from anywhere:  python3 tools/seo_build.py
Safe to run again: every change sits between <!-- seo:... --> markers and is
replaced, never duplicated. Nothing on the site is deleted.

What it does
1. Reads the Carvaan song list out of the converted PDF page that is already in
   Retro-Saregama-Carvaan-Songs-List/ and saves it as data/carvaan-songs.json.
2. Builds one page per Carvaan station (singer, composer, lyricist, mood,
   Geetmala) under Saregama-Carvaan-Stations/, plus an index of stations.
3. Adds the full song list as searchable text to the Songs List page.
4. Adds lang, canonical, Open Graph, Twitter and breadcrumb tags to every page,
   adds trailing slashes to internal links, and links pages to the new lists.
5. Rebuilds sitemap.xml.
"""
import datetime
import html
import json
import os
import re
from collections import Counter, OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://saregamacarvaansongs.xyz'
TODAY = datetime.date.today().isoformat()
SRC = os.path.join(
    ROOT, 'Retro-Saregama-Carvaan-Songs-List',
    '9c36fa90-d2aa-11eb-a980-0cc47a792c0a_id_9c36fa90-d2aa-11eb-a980-0cc47a792c0a.html')
STATIONS_DIR = 'Saregama-Carvaan-Stations'
OG_IMAGE = SITE + '/share-card.jpg'
OG_IMAGE_ALT = 'A vintage 3D radio with the words 5000 old Hindi songs, play them free in your browser'
SKIP_PAGES = {'google5bde59f7e5854d9c.html', 'dmca-validation.html'}
LEGAL = {'about-us', 'contact', 'dmca', 'disclaimer', 'privacy-policy'}

esc = lambda s: html.escape(s, quote=True)


# ---------------------------------------------------------------- 1. parse --
def parse_song_list():
    src = open(SRC, encoding='utf-8', errors='ignore').read()
    pages = re.split(
        r'<div style="position:absolute;left:50%;margin-left:-238px;top:\d+px;'
        r'width:476px;height:\d+px;border-style:outset;overflow:hidden">', src)[1:]
    item_re = re.compile(
        r'<div style="position:absolute;left:([\d.]+)px;top:([\d.]+)px" '
        r'class="(cls_\d+)"><span class="cls_\d+">(.*?)</span></div>')
    heading_classes = {'cls_002', 'cls_003', 'cls_005', 'cls_006', 'cls_009', 'cls_010'}
    colof = lambda left: 0 if left < 150 else 1 if left < 300 else 2
    entries, section = [], [None, None, None]
    for page in pages:
        items = [(float(l), float(t), c, html.unescape(x).strip())
                 for l, t, c, x in item_re.findall(page)]
        heads = [[], [], []]
        for l, t, c, x in sorted(items, key=lambda i: i[1]):
            if c == 'cls_005':  # station name, spans the page
                for k in range(3):
                    heads[k].append((t, x.title()))
            elif c == 'cls_009':  # Geetmala volume, one per column
                vol = re.sub(r'\s+', ' ', x).replace('VOL.', 'Vol.')
                heads[colof(l)].append((t, 'Geetmala ' + vol))

        def section_at(top, ci):
            name = section[ci]
            for t, n in heads[ci]:
                if t <= top + 0.5:
                    name = n
            return name

        cols = [[], [], []]
        for l, t, c, x in items:
            if c not in heading_classes and x:
                cols[colof(l)].append((t, l, x))
        for ci, col in enumerate(cols):
            col.sort()
            entry, last, pending = None, None, None
            for t, l, x in col:
                num_only = re.match(r'^(\d+)\.$', x)
                num_title = re.match(r'^(\d+)\.\s+(.+)$', x)
                if num_only:
                    pending = (int(num_only.group(1)), t)
                    continue
                if pending and abs(pending[1] - t) < 0.6:
                    entry = new_entry(pending[0], x, section_at(t, ci))
                    entries.append(entry)
                    last, pending = 'title', None
                    continue
                if num_title:
                    entry = new_entry(int(num_title.group(1)), num_title.group(2), section_at(t, ci))
                    entries.append(entry)
                    last = 'title'
                    continue
                if entry is None:
                    continue
                field = re.match(r'^(Film|Album|Artistes?):\s*(.*)$', x)
                if field:
                    key = field.group(1).lower()
                    key = 'artistes' if key.startswith('artiste') else key
                    entry[key] = field.group(2)
                    last = key
                else:
                    entry[last] = (entry[last] + ' ' + x).strip()
        for k in range(3):
            if heads[k]:
                section[k] = heads[k][-1][1]
    for e in entries:
        m = re.match(r'^(.*?)\s+Album:\s*(.+)$', e['title'])
        if m and not e['album']:
            e['title'], e['album'] = m.group(1), m.group(2)
        for k in ('title', 'film', 'album', 'artistes'):
            e[k] = re.sub(r'\s*,\s*', ', ', re.sub(r'\s+', ' ', e[k])).strip().strip(',').strip()
    return entries


def new_entry(n, title, section):
    return {'n': n, 'title': title, 'film': '', 'album': '', 'artistes': '', 'section': section}


# -------------------------------------------------------------- stations --
STATION_INFO = OrderedDict([
    # name in the list: (display name, kind)
    ('Lata Mangeshkar', ('Lata Mangeshkar', 'singer')),
    ('Kishore Kumar', ('Kishore Kumar', 'singer')),
    ('Asha Bhosle', ('Asha Bhosle', 'singer')),
    ('Mohammed Rafi', ('Mohammed Rafi', 'singer')),
    ('Mukesh', ('Mukesh', 'singer')),
    ('Hemant Kumar & Geeta Dutt', ('Hemant Kumar & Geeta Dutt', 'singer')),
    ('Manna Dey', ('Manna Dey', 'singer')),
    ('Jagjit Singh', ('Jagjit Singh', 'singer')),
    ('Talat Mahmood', ('Talat Mahmood', 'singer')),
    ('S.D. Burman', ('S.D. Burman', 'composer')),
    ('R.D. Burman', ('R.D. Burman', 'composer')),
    ('Laxmikant-Pyarelal', ('Laxmikant-Pyarelal', 'composer')),
    ('Kalyanji Anand Ji', ('Kalyanji-Anandji', 'composer')),
    ('Naushad', ('Naushad', 'composer')),
    ('Shankar-Jaikishan', ('Shankar-Jaikishan', 'composer')),
    ('O.P. Nayyar', ('O.P. Nayyar', 'composer')),
    ('Gulzar', ('Gulzar', 'lyricist')),
    ('Javed Akhtar & Kaifi Azmi', ('Javed Akhtar & Kaifi Azmi', 'lyricist')),
    ('Sahir Ludhianvi', ('Sahir Ludhianvi', 'lyricist')),
    ('Anand Bakshi', ('Anand Bakshi', 'lyricist')),
    ('Hasrat Jaipuri', ('Hasrat Jaipuri', 'lyricist')),
    ('Majrooh Sultanpuri', ('Majrooh Sultanpuri', 'lyricist')),
    ('Romantic', ('Romantic', 'mood')),
    ('Sad', ('Sad', 'mood')),
    ('Happy', ('Happy', 'mood')),
    ('Ghazal', ('Ghazal', 'genre')),
    ('Shakti', ('Shakti (Devotional)', 'genre')),
    ('Spiritual', ('Spiritual', 'genre')),
    ('Film Instrumental', ('Film Instrumental', 'genre')),
    ('Sufi', ('Sufi', 'genre')),
    ('Hindustani Classical Inst.', ('Hindustani Classical Instrumental', 'genre')),
])
KIND_LABEL = {'singer': 'Singers', 'composer': 'Music directors', 'lyricist': 'Lyricists',
              'mood': 'Moods', 'genre': 'Genres and devotional', 'geetmala': 'Geetmala'}


def slugify(name):
    s = name.replace('&', 'and').replace('(Devotional)', '')
    return re.sub(r'[^A-Za-z0-9]+', '-', s).strip('-')


def station_slug(display, kind):
    if kind == 'geetmala':
        return 'Geetmala-Songs'
    return slugify(display) + '-Songs'


def build_stations(entries):
    stations = []
    for key, (display, kind) in STATION_INFO.items():
        songs = sorted([e for e in entries if e['section'] == key], key=lambda e: e['n'])
        if songs:
            stations.append({'key': key, 'name': display, 'kind': kind,
                             'slug': station_slug(display, kind), 'songs': songs})
    geet = [e for e in entries if (e['section'] or '').startswith('Geetmala')]
    if geet:
        stations.append({'key': 'Geetmala', 'name': 'Geetmala', 'kind': 'geetmala',
                         'slug': 'Geetmala-Songs', 'songs': geet})
    return stations


def split_people(s):
    return [p.strip() for p in s.split(',') if p.strip() and p.strip().lower() not in ('party', 'chorus')]


def nice_list(items):
    items = list(items)
    if len(items) <= 1:
        return ''.join(items)
    return ', '.join(items[:-1]) + ' and ' + items[-1]


# ------------------------------------------------------- shared markup --
GA = '''    <!-- Global site tag (gtag.js) - Google Analytics -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-R2REG2WZ01"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-R2REG2WZ01');
</script>
<script data-ad-client="ca-pub-8593167285005923" async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>'''


def page_shell(rel, title, description, body):
    """A new page in the same layout as the site's other inner pages."""
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>{esc(title)}</title>
	<meta name="description" content="{esc(description)}">
	<link rel="icon" sizes="57x57" href="{rel}favicon.jpg">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.14.0/css/all.min.css" rel="stylesheet">
    <link href="{rel}style.css" rel="stylesheet">
{GA}
</head>
<body>
<div class="nav">
  <input type="checkbox" id="nav-check">
  <div class="nav-header">
    <div class="nav-title" style="font-weight: bold;">
      Retro Saregama Carvaan Songs
    </div>
  </div>
  <div class="nav-btn">
    <label for="nav-check">
      <span></span>
      <span></span>
      <span></span>
    </label>
  </div>

  <div class="nav-links">
    <a href="{rel}">Home</a>
    <a href="{rel}about-us/">About Us</a>
    <a href="{rel}dmca/">DMCA</a>
    <a href="{rel}contact/">Contact Us</a>
  </div>
</div>

<main class="seo-page">
{body}
</main>

<footer style="background-color: #FFE9CD; padding-top: 3px; padding-bottom: 3px;">
  <p style="font-weight: bold;">Saregama Carvaan Songs - Since 2020</p>
  <p class="fan-note">Unofficial fan site, not affiliated with Saregama.</p>
  <p style="padding: 10px; font-size: 14px;">Disclaimer: All credits goes to official Copyright Owners. This is an un-official site built for Entertainment Purposes Only. All the information here is collected from various sources and are belived to be in 'Public Domain'. If you have any queries feel free to Contact Us. </p>
  <div class="Nav-Links"><a href="{rel}disclaimer/">Disclaimer</a><a href="{rel}privacy-policy/">Privacy Policy</a><a href="{rel}contact/">Contact Us</a></div>
</footer>

<script src="{rel}js/song-filter.js" defer></script>
</body>
</html>
'''


def filter_box(label, total):
    return f'''<div class="song-search">
  <label for="song-filter"><i class="fas fa-search" aria-hidden="true"></i> {esc(label)}</label>
  <input id="song-filter" type="search" data-song-filter placeholder="Type a song, film or singer" autocomplete="off">
  <p class="song-count" data-song-count aria-live="polite">{total} songs</p>
</div>'''


def song_rows(songs, numbered=True):
    rows = []
    for e in songs:
        src = e['film'] or e['album']
        num = f'<td>{e["n"]}' if numbered else ''
        rows.append(f'<tr>{num}<td>{esc(e["title"])}<td>{esc(src)}<td>{esc(e["artistes"])}')
    return '\n'.join(rows)


def song_table(songs, caption, numbered=True):
    num = '<th scope="col">#</th>' if numbered else ''
    return f'''<div class="song-table-wrap">
<table class="song-table" data-song-table>
<caption>{esc(caption)}</caption>
<thead><tr>{num}<th scope="col">Song</th><th scope="col">Film / Album</th><th scope="col">Artistes</th></tr></thead>
<tbody>
{song_rows(songs, numbered)}
</tbody>
</table>
</div>'''


# --------------------------------------------------------- 2. stations --
def station_intro(st):
    songs, name, kind = st['songs'], st['name'], st['kind']
    n = len(songs)
    films = Counter(e['film'] for e in songs if e['film'])
    albums = Counter(e['album'] for e in songs if e['album'])
    people = Counter(p for e in songs for p in split_people(e['artistes']))
    for own in re.split(r'\s*&\s*', name):
        people.pop(own, None)
    top_films = [f for f, _ in films.most_common(4)]
    top_albums = [a for a, _ in albums.most_common(3)]
    top_people = [p for p, _ in people.most_common(4)]
    lead = {
        'singer': f'The {name} station on Saregama Carvaan plays {n} songs sung by {name}.',
        'composer': f'The {name} station on Saregama Carvaan plays {n} songs composed by {name}.',
        'lyricist': f'The {name} station on Saregama Carvaan plays {n} songs written by {name}.',
        'mood': f'The {name} station on Saregama Carvaan plays {n} {name.lower()} Hindi film songs.',
        'genre': f'The {name} station on Saregama Carvaan has {n} tracks.',
        'geetmala': f'Geetmala on Saregama Carvaan is a countdown of hit songs by era, from 1952 to 2000, in {n} tracks.',
    }[kind]
    parts = [lead]
    if top_films:
        parts.append(f'The films that come up most often are {nice_list(top_films)}.')
    elif top_albums:
        parts.append(f'Albums on it include {nice_list(top_albums)}.')
    if top_people and kind != 'geetmala':
        who = 'with' if kind == 'singer' else 'by'
        parts.append(f'You will hear it most {who} {nice_list(top_people)}.')
    return ' '.join(parts), top_films or top_albums


def station_page(st, stations):
    rel = '../../'
    name, n = st['name'], len(st['songs'])
    intro, top = station_intro(st)
    if st['kind'] == 'geetmala':
        title = 'Saregama Carvaan Geetmala Songs List (1952 to 2000)'
        h1 = 'Saregama Carvaan Geetmala songs list'
        desc = (f'Every Geetmala track on Saregama Carvaan, volume by volume from 1952 to 2000. '
                f'{n} tracks with film and singers, searchable.')
    elif st['kind'] in ('mood', 'genre'):
        title = f'{name} Songs on Saregama Carvaan: Full List of {n}'
        h1 = f'{name} songs on Saregama Carvaan'
        desc = f'All {n} songs on the {name} station of Saregama Carvaan, with film or album and singers. Search the full list.'
    else:
        title = f'{name} Songs on Saregama Carvaan: Full List of {n}'
        h1 = f'{name} songs on Saregama Carvaan'
        tail = f' from {nice_list(top[:3])}' if top else ''
        desc = f'All {n} songs on the {name} station of Saregama Carvaan, with film and singers, including songs{tail}. Search the full list.'
    if len(title) > 70:
        title = f'{name} Songs on Saregama Carvaan ({n})'

    if st['kind'] == 'geetmala':
        vols = OrderedDict()
        for e in sorted(st['songs'], key=lambda e: (e['section'][9:18], int(e['section'][-1]), e['n'])):
            vols.setdefault(e['section'].replace('Geetmala ', ''), []).append(e)
        tables = '\n'.join(
            f'<section class="song-group"><h2>Geetmala {esc(v)}</h2>\n{song_table(s, "Geetmala " + v)}\n</section>'
            for v, s in vols.items())
    else:
        tables = song_table(st['songs'], f'{name} station, Saregama Carvaan: {n} songs')

    related = [s for s in stations if s['kind'] == st['kind'] and s is not st] or \
              [s for s in stations if s is not st][:8]
    related_html = '\n'.join(f'<li><a href="../{s["slug"]}/">{esc(s["name"])} songs</a></li>' for s in related)
    body = f'''<nav class="crumbs" aria-label="Breadcrumb"><a href="{rel}">Home</a> &rsaquo; <a href="../">Carvaan stations</a> &rsaquo; <span>{esc(name)}</span></nav>
<h1>{esc(h1)}</h1>
<p class="seo-lede">{esc(intro)}</p>
<p class="seo-note">The list is typed from Saregama&rsquo;s official Carvaan song list. Songs on your player may differ by model and edition. Looking for one song across every station? Use the <a href="{rel}Retro-Saregama-Carvaan-Songs-List/">full Saregama Carvaan songs list</a>.</p>
{filter_box('Search this station', n)}
{tables}
<section class="related-stations">
<h2>More {esc(KIND_LABEL[st['kind']].lower())} on Carvaan</h2>
<ul>
{related_html}
</ul>
<p><a class="button" href="../">All Carvaan stations</a> <a class="button" href="{rel}">Play songs</a></p>
</section>'''
    return title, desc, page_shell(rel, title, desc, body)


def stations_index(stations, total_unique):
    rel = '../'
    title = 'Saregama Carvaan Stations: Song Lists by Singer, Composer & Mood'
    desc = (f'Every station on Saregama Carvaan, from Lata Mangeshkar and Kishore Kumar to R.D. Burman, '
            f'Gulzar and Geetmala, with the full song list for each. {total_unique} songs in all.')
    groups = OrderedDict()
    for s in stations:
        groups.setdefault(s['kind'], []).append(s)
    blocks = []
    for kind, items in groups.items():
        lis = '\n'.join(f'<li><a href="./{s["slug"]}/"><strong>{esc(s["name"])}</strong> <span>{len(s["songs"])} songs</span></a></li>'
                        for s in items)
        blocks.append(f'<section class="station-group"><h2>{esc(KIND_LABEL[kind])}</h2>\n<ul class="station-grid">\n{lis}\n</ul></section>')
    body = f'''<nav class="crumbs" aria-label="Breadcrumb"><a href="{rel}">Home</a> &rsaquo; <span>Carvaan stations</span></nav>
<h1>Saregama Carvaan stations and song lists</h1>
<p class="seo-lede">Saregama Carvaan groups its {total_unique} preloaded songs into stations by singer, music director, lyricist and mood, plus the Geetmala countdowns. Pick a station to see every song on it, with the film and the singers.</p>
<p class="seo-note">Lists are typed from Saregama&rsquo;s official Carvaan song list. To find one song across all stations, use the <a href="{rel}Retro-Saregama-Carvaan-Songs-List/">full Saregama Carvaan songs list</a>.</p>
{chr(10).join(blocks)}'''
    return title, desc, page_shell(rel, title, desc, body)


# ------------------------------------------------- 3. full list page --
def full_list_block(entries, stations):
    key = lambda e: (re.sub(r'\W', '', e['title'].lower()), re.sub(r'\W', '', (e['film'] or e['album']).lower()))
    unique = OrderedDict()
    for e in entries:
        unique.setdefault(key(e), e)
    songs = sorted(unique.values(), key=lambda e: (e['title'].lower(), (e['film'] or e['album']).lower()))
    groups = OrderedDict()
    for e in songs:
        c = e['title'][:1].upper()
        groups.setdefault(c if c.isalpha() else '#', []).append(e)
    jump = ' '.join(f'<a href="#letter-{"num" if c == "#" else c}">{c}</a>' for c in groups)
    sections = []
    for c, items in groups.items():
        anchor = 'num' if c == '#' else c
        sections.append(
            f'<section class="song-group" id="letter-{anchor}"><h3>{esc(c)}</h3>\n'
            f'{song_table(items, f"Carvaan songs starting with {c}", numbered=False)}\n</section>')
    station_links = ' &middot; '.join(
        f'<a href="../{STATIONS_DIR}/{s["slug"]}/">{esc(s["name"])}</a>' for s in stations)
    block = f'''<!-- seo:songlist:start -->
<section class="carvaan-full-list" aria-labelledby="full-list-title">
<h2 id="full-list-title">Full Saregama Carvaan songs list: all {len(songs)} songs</h2>
<p class="seo-lede">Every song preloaded on Saregama Carvaan, A to Z, with the film or album and the singers. Type in the box to find a song, a film or a singer. The list is typed from Saregama&rsquo;s official Carvaan song list, and your model may differ.</p>
<p class="station-links"><strong>Browse by station:</strong> {station_links}</p>
{filter_box('Search all Carvaan songs', len(songs))}
<p class="letter-jump">{jump}</p>
{chr(10).join(sections)}
</section>
<!-- seo:songlist:end -->'''
    return block, len(songs)


# ------------------------------------------------------ 4. head tags --
def html_pages():
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith('.') and d not in ('tools', 'data', 'js')
                       and not d.endswith('_files')]
        for f in filenames:
            if f == 'index.html':
                out.append(os.path.relpath(os.path.join(dirpath, f), ROOT))
    return sorted(out)


def url_for(relpath):
    d = os.path.dirname(relpath)
    return SITE + '/' + (d + '/' if d else '')


def get_title(text):
    m = re.search(r'<title>(.*?)</title>', text, re.S)
    return html.unescape(m.group(1).strip()) if m else ''


def get_desc(text):
    m = re.search(r'<meta name="description" content="(.*?)"', text, re.S)
    return html.unescape(m.group(1)) if m else ''


def replace_block(text, name, block, before):
    """Insert or replace <!-- seo:name:start -->...<!-- seo:name:end -->."""
    pat = re.compile(rf'<!-- seo:{name}:start -->.*?<!-- seo:{name}:end -->\n?', re.S)
    if pat.search(text):
        return pat.sub(lambda m: block + '\n', text, count=1)
    i = text.find(before)
    if i < 0:
        return text
    return text[:i] + block + '\n' + text[i:]


def head_block(relpath, text, crumbs):
    url = url_for(relpath)
    title, desc = get_title(text), get_desc(text)
    tags = []
    base = strip_block(text, 'head')
    if 'rel="canonical"' not in base:
        tags.append(f'<link rel="canonical" href="{url}">')
    if 'og:title' not in base:
        tags += [
            '<meta property="og:type" content="website">',
            '<meta property="og:site_name" content="Retro Saregama Carvaan Songs">',
            f'<meta property="og:title" content="{esc(title)}">',
            f'<meta property="og:description" content="{esc(desc)}">',
            f'<meta property="og:url" content="{url}">',
            f'<meta property="og:image" content="{OG_IMAGE}">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            f'<meta property="og:image:alt" content="{OG_IMAGE_ALT}">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:image" content="{OG_IMAGE}">',
            f'<meta name="twitter:image:alt" content="{OG_IMAGE_ALT}">',
        ]
    if crumbs:
        items = [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]
        ld = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': items}
        tags.append('<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + '</script>')
    if not tags:
        return None
    return '<!-- seo:head:start -->\n\t' + '\n\t'.join(tags) + '\n\t<!-- seo:head:end -->'


def strip_block(text, name):
    return re.sub(rf'<!-- seo:{name}:start -->.*?<!-- seo:{name}:end -->', '', text, flags=re.S)


def crumb_name(text):
    m = re.search(r'<h1[^>]*>(.*?)</h1>', text, re.S)
    name = re.sub(r'<[^>]+>', '', m.group(1)) if m else get_title(text)
    return html.unescape(re.sub(r'\s+', ' ', name)).strip()


def breadcrumbs(relpath, texts):
    d = os.path.dirname(relpath)
    if not d:
        return None
    parts = d.split('/')
    crumbs = [('Home', SITE + '/')]
    for i in range(1, len(parts) + 1):
        p = '/'.join(parts[:i]) + '/index.html'
        name = crumb_name(texts[p]) if p in texts else parts[i - 1].replace('-', ' ')
        crumbs.append((name, SITE + '/' + '/'.join(parts[:i]) + '/'))
    return crumbs


SLASH_RE = re.compile(r'href="((?:\.\./|\./)+[A-Za-z0-9][A-Za-z0-9-]*(?:/[A-Za-z0-9][A-Za-z0-9-]*)*)"')


def add_slashes(text):
    return SLASH_RE.sub(lambda m: f'href="{m.group(1)}/"', text)


# ------------------------------------------- targeted text changes --
TITLE_DESC = {
    'index.html': (
        'Saregama Carvaan Songs List & Player: 5000 Old Hindi Songs',
        'Play Saregama Carvaan\u2019s 5000 evergreen Hindi songs online and search the full Carvaan songs list '
        'by song, film and singer: Kishore Kumar, Lata Mangeshkar, R.D. Burman and more.'),
    'Retro-Saregama-Carvaan-Songs-List/index.html': (
        'Saregama Carvaan Songs List: All 5000 Songs by Film & Singer',
        'Search the full Saregama Carvaan songs list: every preloaded song with its film and singers, '
        'A to Z, plus song lists for each station from Lata Mangeshkar to Geetmala.'),
    'Retro-Saregama-Carvaan-Songs-Artistes-List/index.html': (
        'Saregama Carvaan Artistes List: Every Singer, Composer & Lyricist',
        'The full list of artistes on Saregama Carvaan, from Lata Mangeshkar and Kishore Kumar to R.D. Burman '
        'and Gulzar, with links to the song list of each Carvaan station.'),
    'Saregama-Carvaan-Review/index.html': (
        'Saregama Carvaan Review: 5000 Songs, Sound, Bluetooth & FM',
        'Our Saregama Carvaan review: the retro radio\u2019s 5000 preloaded songs, speaker sound, Bluetooth, '
        'FM and USB, battery life and the companion app.'),
    'Saregama-Carvaan-On-Gaana/index.html': (
        None,
        'Caravan, the 1971 R.D. Burman album with 9 songs by Lata Mangeshkar, Mohammed Rafi and Kishore Kumar, '
        'and where to listen to it on Gaana.'),
}

ARTIST_PAGE_STATION = {
    'Music-by-Artist/kishore-kumar-songs/index.html': 'Kishore Kumar',
    'Music-by-Artist/asha-bhosle/index.html': 'Asha Bhosle',
    'Music-by-Artist/hemant-kumar/index.html': 'Hemant Kumar & Geeta Dutt',
    'Music-by-Artist/geeta-dutt/index.html': 'Hemant Kumar & Geeta Dutt',
    'Music-by-Artist/jagjit-singh/index.html': 'Jagjit Singh',
}


def set_title_desc(text, title, desc):
    if title:
        text = re.sub(r'<title>.*?</title>', f'<title>{esc(title)}</title>', text, count=1, flags=re.S)
        text = re.sub(r'(<meta property="og:title" content=")[^"]*(")', rf'\g<1>{esc(title)}\2', text)
    if desc:
        text = re.sub(r'(<meta name="description" content=")[^"]*(")', lambda m: m.group(1) + esc(desc) + m.group(2), text, count=1)
        text = re.sub(r'(<meta property="og:description" content=")[^"]*(")', lambda m: m.group(1) + esc(desc) + m.group(2), text)
    return text


def links_block(relpath, by_key):
    depth = relpath.count('/')
    rel = '../' * depth
    top = ['Lata Mangeshkar', 'Kishore Kumar', 'Mohammed Rafi', 'Asha Bhosle', 'R.D. Burman', 'Romantic']
    station = ARTIST_PAGE_STATION.get(relpath)
    lead = ''
    if station and station in by_key:
        s = by_key[station]
        lead = (f'<p><strong>On Saregama Carvaan:</strong> see all {len(s["songs"])} songs on the '
                f'<a href="{rel}{STATIONS_DIR}/{s["slug"]}/">{esc(s["name"])} station</a>, with film and singers.</p>\n')
    lis = ' &middot; '.join(
        f'<a href="{rel}{STATIONS_DIR}/{by_key[k]["slug"]}/">{esc(by_key[k]["name"])}</a>' for k in top if k in by_key)
    return (f'<!-- seo:links:start -->\n<aside class="carvaan-links" aria-label="Saregama Carvaan song lists">\n{lead}'
            f'<p><strong>Saregama Carvaan song lists:</strong> <a href="{rel}Retro-Saregama-Carvaan-Songs-List/">full songs list</a>'
            f' &middot; <a href="{rel}{STATIONS_DIR}/">all stations</a> &middot; {lis}</p>\n</aside>\n<!-- seo:links:end -->')


def home_edits(text, n_stations):
    text = text.replace(
        '<h1 id="hero-title">Listen to <span class="accent">5000 old Hindi songs</span></h1>',
        '<h1 id="hero-title">Listen to <span class="accent">5000 old Hindi songs</span> from Saregama Carvaan</h1>')
    card = f'''<!-- seo:homecard:start -->
  <a href="./{STATIONS_DIR}/"><article>
    <i class="fas fa-broadcast-tower" aria-hidden="true"></i>
    <h3>Carvaan Stations</h3>
    <p>Song lists for all {n_stations} Saregama Carvaan stations, from Lata Mangeshkar and Kishore Kumar to Geetmala.</p>
  </article></a>
<!-- seo:homecard:end -->'''
    anchor = '  <a href="./Retro-Saregama-Carvaan-Songs-Artistes-List/">'
    return replace_block(text, 'homecard', card, anchor)


# ------------------------------------------------------------ sitemap --
def sitemap(pages):
    pri = lambda p: '1.00' if p == 'index.html' else (
        '0.90' if p.startswith(('Retro-Saregama-Carvaan-Songs-List/', STATIONS_DIR)) else
        '0.30' if p.split('/')[0] in LEGAL else '0.70')
    urls = [(url_for(p), pri(p)) for p in pages]
    urls.append((SITE + '/Retro-Saregama-Carvaan-Songs-List/'
                 '9c36fa90-d2aa-11eb-a980-0cc47a792c0a_id_9c36fa90-d2aa-11eb-a980-0cc47a792c0a.html', '0.40'))
    body = '\n'.join(f'<url>\n  <loc>{esc(u)}</loc>\n  <lastmod>{TODAY}</lastmod>\n  <priority>{p}</priority>\n</url>'
                     for u, p in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n')


# --------------------------------------------------------------- main --
def write(path, text):
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full) or ROOT, exist_ok=True)
    with open(full, 'w', encoding='utf-8') as f:
        f.write(text)


def main():
    entries = parse_song_list()
    os.makedirs(os.path.join(ROOT, 'data'), exist_ok=True)
    write('data/carvaan-songs.json', json.dumps(entries, ensure_ascii=False, indent=1) + '\n')

    stations = build_stations(entries)
    by_key = {s['key']: s for s in stations}
    for st in stations:
        _, _, page = station_page(st, stations)
        write(f'{STATIONS_DIR}/{st["slug"]}/index.html', page)

    list_path = 'Retro-Saregama-Carvaan-Songs-List/index.html'
    text = open(os.path.join(ROOT, list_path), encoding='utf-8').read()
    block, total = full_list_block(entries, stations)
    text = replace_block(text, 'songlist', block, '<p style="text-align: left;padding: 15px; text-align: justify;">\n<iframe')
    text = text.replace('<iframe style=', '<iframe loading="lazy" style=') if 'loading="lazy"' not in text else text
    text = text.replace('<h1>Retro Saregama Carvaan Songs List</h1>', '<h1>Saregama Carvaan Songs List</h1>')
    if 'song-filter.js' not in text:
        text = text.replace('</body>', '<script src="../js/song-filter.js" defer></script>\n</body>', 1)
    write(list_path, text)

    _, _, idx = stations_index(stations, total)
    write(f'{STATIONS_DIR}/index.html', idx)

    pages = html_pages()
    texts = {p: open(os.path.join(ROOT, p), encoding='utf-8').read() for p in pages}
    for p in pages:
        text = texts[p]
        text = re.sub(r'<html>', '<html lang="en">', text, count=1)
        if p in TITLE_DESC:
            text = set_title_desc(text, *TITLE_DESC[p])
        if p == 'index.html':
            text = home_edits(text, len(stations))
        text = add_slashes(text)
        hb = head_block(p, text, breadcrumbs(p, texts))
        if hb:
            text = replace_block(text, 'head', hb, '</head>')
        top = p.split('/')[0]
        if p != 'index.html' and top not in LEGAL and not p.startswith(STATIONS_DIR):
            text = replace_block(text, 'links', links_block(p, by_key), '<footer')
        if p != 'index.html' and not p.startswith(STATIONS_DIR) and 'fan-note' not in text:
            text = text.replace('<p style="font-weight: bold;">Saregama Carvaan Songs - Since 2020</p>',
                                '<p style="font-weight: bold;">Saregama Carvaan Songs - Since 2020</p>\n'
                                '  <p class="fan-note">Unofficial fan site, not affiliated with Saregama.</p>', 1)
        if text != texts[p]:
            write(p, text)

    write('sitemap.xml', sitemap(pages))
    print(f'{len(entries)} entries, {total} unique songs, {len(stations)} station pages, {len(pages)} pages in sitemap')


if __name__ == '__main__':
    main()
