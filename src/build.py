"""Bangun situs statis GetWise (Bahasa Indonesia + English) ke folder dist/.

Pemakaian:  python src/build.py
Ubah CONFIG di bawah (domain, ID AdSense, GA, email) lewat variabel lingkungan saat build.
"""
import copy
import json
import os
import re
import shutil
import time
from pathlib import Path

from jinja2 import Environment, FileSystemLoader

from articles import ARTICLES, CHARTS
from articles_en import ART_EN, CHARTS_EN
from articles_more import CLOSE, EXTRA
from articles_more_en import CLOSE_EN, EXTRA_EN
from articles_new import NEW
from articles_new_en import NEW_EN

ARTICLES = ARTICLES + NEW   # artikel gelombang 3
ART_EN.update(NEW_EN)
from content import CALCS, CATS, PAGES
from content_en import CALC_EN, CATS_EN, PAGES_EN
from i18n import CALC_SLUG_EN, GUIDES, LANGS, PAGE_SLUG, PREFIX, T
from photos import photo

ROOT = Path(__file__).resolve().parent
DIST = ROOT.parent / "dist"

CONFIG = dict(
    name1="Get", name2="Wise",
    base=os.environ.get("SITE_BASE", "https://wise.getcomput.com").rstrip("/"),   # alamat GetWise
    stock=os.environ.get("STOCK_BASE", "https://stock.getcomput.com").rstrip("/"),   # alamat GetStock (subdomain, disajikan worker yang sama)
    comput=os.environ.get("COMPUT_BASE", "https://getcomput.com").rstrip("/"),       # situs induk GetComput (Render)
    adsense=os.environ.get("ADSENSE", ""),          # contoh: ca-pub-7815801753925125
    ga=os.environ.get("GA_ID", ""),                 # contoh: G-XXXXXXXXXX
    gsc=os.environ.get("GSC_VERIFY", ""),           # kode verifikasi Google Search Console (meta tag)
    # `or` juga menangani variabel yang ada tetapi kosong (mis. vars.CONTACT_EMAIL belum diisi di GitHub)
    email=(os.environ.get("CONTACT_EMAIL") or "").strip(),
)
RULES_UPDATED = {"id": "27 November 2026", "en": "27 November 2026"}
# Tanggal isi situs terakhir diubah (ISO). Dipakai untuk <lastmod> sitemap dan dateModified, jadi ubah hanya saat isi benar-benar berubah.
SITE_UPDATED = "2026-11-27"
PUBLISHED = "2026-11-01"   # perkiraan tanggal terbit pertama artikel bila artikel tidak punya `published`
MONTHS = {m: i + 1 for i, m in enumerate("januari februari maret april mei juni juli agustus september oktober november desember".split())}
MONTHS.update({m: i + 1 for i, m in enumerate("january february march april may june july august september october november december".split())})


def iso(date):
    """'27 November 2026' -> '2026-11-27' (kosong bila tidak terbaca)."""
    try:
        d, m, y = date.split()
        return f"{int(y):04d}-{MONTHS[m.lower()]:02d}-{int(d):02d}"
    except (ValueError, KeyError, AttributeError):
        return ""


# Deskripsi halaman statis (Tentang, Kontak, dst.) supaya tidak sekadar "Judul – GetWise".
PAGE_DESC = {
    "id": {
        "tentang": "Tentang GetWise: kalkulator keuangan gratis untuk orang Indonesia, dibuat sesuai aturan resmi PPh 21, BPJS, dan perbankan, dengan rumus yang selalu ditampilkan.",
        "kontak": "Hubungi tim GetWise untuk saran, laporan kesalahan hitung, atau usulan kalkulator keuangan baru. Cara tercepat lewat formulir masukan.",
        "privasi": "Kebijakan privasi GetWise: angka yang Anda isi di kalkulator tidak dikirim ke server, plus penjelasan cookie, Google Analytics, dan iklan AdSense.",
        "syarat": "Syarat penggunaan dan penafian GetWise: hasil kalkulator adalah simulasi dan informasi umum, bukan nasihat keuangan, pajak, atau hukum.",
    },
    "en": {
        "tentang": "About GetWise: free personal finance calculators for Indonesia, built on the official PPh 21, BPJS, and banking rules, with every formula shown.",
        "kontak": "Contact the GetWise team with suggestions, calculation error reports, or ideas for new finance calculators. The quickest way is the feedback form.",
        "privasi": "GetWise privacy policy: numbers you enter in the calculators never leave your device, plus how cookies, Google Analytics, and AdSense ads work.",
        "syarat": "GetWise terms of use and disclaimer: calculator results are simulations and general information, not financial, tax, or legal advice.",
    },
}
CH = re.compile(r"\[\[(CH_\w+)\]\]")


def calc_url(lang, cid, slug_id):
    return f"/{slug_id}/" if lang == "id" else f"/en/{CALC_SLUG_EN[cid]}/"


def art_url(lang, slug_id):
    return f"/panduan/{slug_id}/" if lang == "id" else f"/en/guides/{ART_EN[slug_id]['slug']}/"


def page_url(lang, key):
    return f"/{key}/" if lang == "id" else f"/en/{PAGE_SLUG[key]}/"


def localized(lang):
    """Kembalikan salinan kategori, kalkulator, artikel, dan halaman untuk satu bahasa."""
    cats = copy.deepcopy(CATS)
    calcs = copy.deepcopy(CALCS)
    arts = copy.deepcopy(ARTICLES)
    charts = CHARTS if lang == "id" else CHARTS_EN
    if lang == "en":
        for c in cats:
            c.update(CATS_EN[c["id"]])
        for c in calcs:
            c.update(CALC_EN[c["id"]])
        for a in arts:
            a["id_slug"] = a["slug"]
            a.update({k: v for k, v in ART_EN[a["slug"]].items() if k != "slug"})
    catmap = {c["id"]: c for c in cats}
    byid = {c["id"]: c for c in calcs}
    for c in calcs:
        c["url"] = calc_url(lang, c["id"], CALCS_BY_ID[c["id"]]["slug"])
        c["alt"] = {lg: calc_url(lg, c["id"], CALCS_BY_ID[c["id"]]["slug"]) for lg in LANGS}
        c["photo"] = photo(c["id"])
        if lang == "id":
            c["chip"] = c["short"].replace("Kalkulator ", "").replace("Simulasi ", "")
    extra = EXTRA if lang == "id" else EXTRA_EN
    for a in arts:
        sid = a.get("id_slug", a["slug"])
        add = extra.get(sid, [])
        if add:  # sisipkan bagian tambahan sebelum bagian tips (terakhir)
            a["body"] = list(a["body"][:-1]) + list(add) + [a["body"][-1]]
        close = (CLOSE if lang == "id" else CLOSE_EN).get(sid)
        if close:  # penutup + FAQ tambahan
            a["body"] = list(a["body"]) + [("Kesimpulan" if lang == "id" else "Conclusion", close[0])]
            a["faq"] = list(a.get("faq", [])) + list(close[1])
        a["url"] = art_url(lang, sid)
        a["alt"] = {lg: art_url(lg, sid) for lg in LANGS}
        a["cat"] = byid[a["calc"]]["cat"]
        a["cat_name"] = catmap[a["cat"]]["short"]
        keys = [k for _, b in a["body"] for k in CH.findall(b)]
        a["chart"] = charts[keys[0]] if keys else ""
        a["body"] = [(h, CH.sub(lambda m: charts[m.group(1)], b)) for h, b in a["body"]]
        words = len(re.sub(r"<[^>]+>", " ", " ".join(b for _, b in a["body"])).split())
        a["minutes"] = max(3, round(words / 200))
        key = a.get("photo") if isinstance(a.get("photo"), str) else None
        a["photo"] = photo(key or ("a-" + a["calc"]))
        if lang == "en":
            a["photo"]["credit"] = "Photo"
    if lang == "en":
        for c in calcs:
            c["photo"]["credit"] = "Photo"
    pages = PAGES if lang == "id" else PAGES_EN
    return cats, catmap, calcs, byid, arts, pages


CALCS_BY_ID = {c["id"]: c for c in CALCS}


def contact(body, lang, fb):
    """Tanpa CONTACT_EMAIL, ganti tautan email kosong (mailto:) dengan tautan ke formulir masukan."""
    if CONFIG["email"]:
        return body
    body = re.sub(r"<p>📧 Email: <a href=\"mailto:\{email\}\">\{email\}</a></p>\n?", "", body)
    form = "formulir masukan" if lang == "id" else "feedback form"
    return body.replace('<a href="mailto:{email}">{email}</a>', f'<a href="{fb}">{form}</a>')


def og(lang, name):
    """Alamat gambar pratinjau per halaman (dibuat oleh tools/make_og.py); kosong bila belum ada."""
    return f"/static/og/{lang}/{name}.jpg" if (ROOT / "static/og" / lang / f"{name}.jpg").exists() else ""


def main():
    env = Environment(loader=FileSystemLoader(ROOT / "templates"), autoescape=True)
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(ROOT / "static", DIST / "static")
    shutil.copy(ROOT / "static/img/favicon.ico", DIST / "favicon.ico")
    shutil.copytree(ROOT / "getstock", DIST / "getstock")   # dashboard saham GetStock (data lewat worker/getstock.js)
    v = str(int(time.time()))
    # versi di URL aset GetStock supaya browser langsung memuat kode terbaru setelah deploy
    gs = DIST / "getstock" / "index.html"
    html = re.sub(r'(/getstock/[\w-]+\.(?:js|css))"', rf'\1?v={v}"', gs.read_text(encoding="utf-8"))
    # GetStock tayang di subdomain sendiri: tautan ke halaman GetWise dibuat absolut, plus alamat kanonis
    html = re.sub(r'href="/(?!getstock/|static/|saham/|belajar/)', f'href="{CONFIG["base"]}/', html)   # /saham/ & /belajar/ milik stock.
    html = html.replace("</head>", f'<link rel="canonical" href="{CONFIG["stock"]}/">\n</head>', 1)
    html = html.replace("__STOCK__", CONFIG["stock"]).replace("__WISE__", CONFIG["base"]).replace("__COMPUT__", CONFIG["comput"])
    gs.write_text(html, encoding="utf-8")
    # daftar saham untuk halaman /saham/ dan sitemap stock. (dibaca worker dari aset)
    feat = (ROOT / "getstock" / "features.js").read_text(encoding="utf-8")
    syms = []
    for var, mkt in (("UNI_ID", "id"), ("UNI_US", "us")):
        block = re.search(var + r" = \[(.*?)\n\];", feat, re.S).group(1)
        syms += [dict(code=c, name=n, sector=sec, market=mkt, pop=True) for c, n, sec in re.findall(r"\['([A-Z0-9.]+)', '((?:[^'\\]|\\.)*)', '([^']*)'\]", block)]
    # emiten IDX tambahan (hanya untuk halaman SEO /saham/ dan sitemap, tidak masuk screener)
    known = {x["code"] for x in syms}
    extra = json.loads((ROOT / "getstock" / "emiten-id.json").read_text(encoding="utf-8"))
    syms += [dict(code=x["code"], name=x["name"], sector=x["sector"], market="id") for x in extra if x["code"] not in known]
    (DIST / "getstock" / "symbols.json").write_text(json.dumps(syms, ensure_ascii=False), encoding="utf-8")
    name = CONFIG["name1"] + CONFIG["name2"]
    urls, alts, mods = [], {}, {}

    def write(path, html):
        out = DIST / path.strip("/") / "index.html" if path != "/" else DIST / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding="utf-8")
        urls.append(path)
        alts[path] = dict(re.findall(r'<link rel="alternate" hreflang="(\w+)" href="' + re.escape(CONFIG["base"]) + r'([^"]*)"', html))
        m = re.search(r'"dateModified": "([\d-]+)"', html)
        if m:
            mods[path] = m.group(1)

    for lang in LANGS:
        t = T[lang]
        inlang = "id-ID" if lang == "id" else "en"
        cats, catmap, calcs, byid, arts, pages = localized(lang)
        guide_of, guides_of = {}, {}
        for a in arts:
            guide_of.setdefault(a["calc"], a)
            guides_of.setdefault(a["calc"], []).append(a)
        home_url = PREFIX[lang] + "/"
        purl = {k: page_url(lang, k) for k in PAGE_SLUG}
        word = "panduan tips" if lang == "id" else "guide tips"
        search = json.dumps([dict(t=c["short"], k=c["title"] + " " + c["desc"], d=c["card"], u=c["url"]) for c in calcs]
                            + [dict(t=a["h1"], k=a["title"] + " " + a["desc"] + " " + word, d=t["guides"] + " · " + a["cat_name"], u=a["url"]) for a in arts],
                            ensure_ascii=False)
        common = dict(cfg=CONFIG, cats=cats, v=v, rules_updated=RULES_UPDATED[lang], search=search, all_calcs=calcs, all_articles=arts,
                      foot_articles=arts[::-1][:6], t=t, lang=lang, home_url=home_url, guides_url=GUIDES[lang], purl=purl)
        org = {"@context": "https://schema.org", "@type": "WebSite", "name": name, "url": CONFIG["base"] + home_url, "inLanguage": inlang,
               "publisher": {"@type": "Organization", "name": name, "url": CONFIG["base"] + "/", "logo": CONFIG["base"] + "/static/img/icon-512.png",
                             "parentOrganization": {"@type": "Organization", "name": "GetComput", "url": CONFIG["comput"] + "/"}}}

        write(home_url, env.get_template("index.html").render(
            **common, calcs=calcs, articles=arts[::-1][:8], n_articles=len(arts), p=photo("home") | ({"credit": "Photo"} if lang == "en" else {}),
            city=photo("city") | ({"credit": "Photo"} if lang == "en" else {}), thp_url=byid["gaji-bersih"]["url"],
            path=home_url, alt={lg: PREFIX[lg] + "/" for lg in LANGS}, page_cat=None, jsonld=[json.dumps(org, ensure_ascii=False)], og_img=og(lang, "home"),
            title=t["home_title"], description=t["home_desc"]))

        for c in calcs:
            path, cat = c["url"], catmap[c["cat"]]
            ld_app = {"@context": "https://schema.org", "@type": "WebApplication", "name": c["h1"], "url": CONFIG["base"] + path, "applicationCategory": "FinanceApplication",
                      "operatingSystem": "Any", "inLanguage": inlang, "description": c["desc"], "offers": {"@type": "Offer", "price": "0", "priceCurrency": "IDR"}}
            ld_faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
                {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in c["faq"]]}
            ld_bc = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": t["home"], "item": CONFIG["base"] + home_url},
                {"@type": "ListItem", "position": 2, "name": cat["name"], "item": CONFIG["base"] + home_url + "#" + cat["id"]},
                {"@type": "ListItem", "position": 3, "name": c["short"], "item": CONFIG["base"] + path}]}
            g = guide_of.get(c["id"])
            write(path, env.get_template("calc.html").render(
                **common, c=c, cat=cat, related=[byid[r] for r in c["related"] if r in byid], guide=g, guides=guides_of.get(c["id"], []),
                p=c["photo"], chart=g["chart"] if g else "", path=path, og_img=og(lang, "calc-" + c["id"]), alt=c["alt"], page_cat=c["cat"],
                title=c["title"], description=c["desc"], jsonld=[json.dumps(x, ensure_ascii=False) for x in (ld_app, ld_faq, ld_bc)]))

        pg = photo("panduan") | ({"credit": "Photo"} if lang == "en" else {})
        write(GUIDES[lang], env.get_template("guides.html").render(
            **common, articles=arts, p=pg, path=GUIDES[lang], og_img=og(lang, "guides"), alt=GUIDES, page_cat="panduan", jsonld=[],
            title=f"{t['guides_title']} – {name}", description=t["guides_desc"]))
        for a in arts:
            path = a["url"]
            ld = {"@context": "https://schema.org", "@type": "Article", "headline": a["title"], "description": a["desc"], "inLanguage": inlang,
                  "image": CONFIG["base"] + (og(lang, "a-" + a.get("id_slug", a["slug"])) or "/static/img/og.png"), "datePublished": a.get("published", PUBLISHED), "dateModified": iso(a.get("date", "")) or SITE_UPDATED,
                  "author": {"@type": "Organization", "name": name, "url": CONFIG["base"] + purl["tentang"]},
                  "publisher": {"@type": "Organization", "name": name, "logo": {"@type": "ImageObject", "url": CONFIG["base"] + "/static/img/icon-512.png"}},
                  "mainEntityOfPage": CONFIG["base"] + path}
            ld_bc = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": t["home"], "item": CONFIG["base"] + home_url},
                {"@type": "ListItem", "position": 2, "name": t["guides"], "item": CONFIG["base"] + GUIDES[lang]},
                {"@type": "ListItem", "position": 3, "name": a["h1"], "item": CONFIG["base"] + path}]}
            others = ([x for x in arts if x is not a and x["cat"] == a["cat"]] + [x for x in arts if x is not a and x["cat"] != a["cat"]])[:5]
            write(path, env.get_template("article.html").render(
                **common, a=a, p=a["photo"], calc=byid[a["calc"]], others=others, path=path, og_img=og(lang, "a-" + a.get("id_slug", a["slug"])), alt=a["alt"], page_cat="panduan",
                title=a["title"], description=a["desc"], jsonld=[json.dumps(x, ensure_ascii=False) for x in (ld, ld_bc)],
                og_type="article", published=ld["datePublished"], modified=ld["dateModified"]))

        pc = photo("city") | ({"credit": "Photo"} if lang == "en" else {})
        for key, (h1, body) in pages.items():
            path = purl[key]
            desc = PAGE_DESC[lang].get(key) or f"{h1} – {name}, " + ("kalkulator keuangan Indonesia." if lang == "id" else "Indonesian finance calculators.")
            write(path, env.get_template("page.html").render(
                **common, p=pc, path=path, alt={lg: page_url(lg, key) for lg in LANGS}, page_cat=None, jsonld=[], h1=h1,
                title=f"{h1} – {name}", description=desc,
                body=contact(body, lang, purl["masukan"]).format(name=name, email=CONFIG["email"], updated=RULES_UPDATED[lang], fb=purl["masukan"], home=home_url)))

        path = purl["masukan"]
        write(path, env.get_template("masukan.html").render(
            **common, p=pg, path=path, alt={lg: page_url(lg, "masukan") for lg in LANGS}, page_cat="masukan", jsonld=[],
            title=f"{t['fb_title']} – {name}", description=f"{t['fb_desc']} {name}."))

        html = env.get_template("page.html").render(**common, p=pc, path=PREFIX[lang] + "/404.html", alt={lg: PREFIX[lg] + "/" for lg in LANGS}, page_cat=None,
                                                     jsonld=[], h1=t["nf_h1"], title=f"{t['nf_h1']} – {name}", description=t["nf_h1"], body=t["nf_body"], noindex=True)
        (DIST / PREFIX[lang].strip("/") / "404.html").write_text(html, encoding="utf-8")

    # lastmod = tanggal isi terakhir berubah, bukan tanggal build (Google mengabaikan lastmod yang selalu "hari ini")
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for u in urls:
        links = "".join(f'<xhtml:link rel="alternate" hreflang="{lg}" href="{CONFIG["base"]}{x}"/>' for lg, x in alts[u].items())
        links += f'<xhtml:link rel="alternate" hreflang="x-default" href="{CONFIG["base"]}{alts[u]["id"]}"/>'
        sm.append(f"<url><loc>{CONFIG['base']}{u}</loc><lastmod>{mods.get(u, SITE_UPDATED)}</lastmod>{links}</url>")
    sm.append("</urlset>")
    (DIST / "sitemap.xml").write_text("\n".join(sm), encoding="utf-8")
    (DIST / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {CONFIG['base']}/sitemap.xml\n", encoding="utf-8")
    if CONFIG["adsense"]:
        pub = CONFIG["adsense"].replace("ca-", "")
        (DIST / "ads.txt").write_text(f"google.com, {pub}, DIRECT, f08c47fec0942fa0\n", encoding="utf-8")
    # JS/CSS GetStock selalu dipanggil dengan ?v=<waktu build> (lihat di atas), jadi aman disimpan lama di browser:
    # kunjungan ulang tidak perlu mengecek ulang ±35 file ke server
    (DIST / "_headers").write_text("/static/*\n  Cache-Control: public, max-age=604800\n"
                                   "/getstock/*.js\n  Cache-Control: public, max-age=31536000, immutable\n"
                                   "/getstock/*.css\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n", encoding="utf-8")
    print(f"OK: {len(urls)} halaman -> {DIST}")


if __name__ == "__main__":
    main()
