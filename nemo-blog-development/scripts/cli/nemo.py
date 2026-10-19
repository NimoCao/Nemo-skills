#!/usr/bin/env python3
"""Local Markdown publishing for the single-file Nemo blog."""
import argparse
import base64
import datetime as dt
import hashlib
import html
from html.parser import HTMLParser
import http.server
import json
import math
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import uuid
import webbrowser
import importlib.util

import workspace
import auth

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'vendor'))
import mistune

ROOT = HERE.parent
KINDS = ('articles', 'notes', 'works', 'ai')
ROUTES = {'articles': 'writing', 'works': 'works'}
LABELS = {'articles': '文章', 'notes': '短想法', 'works': '作品', 'ai': 'AI 简报'}
PUBLIC_URL = 'https://nemocao.com'


class UserError(Exception):
    pass


def esc(value):
    return html.escape(str(value), quote=True)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = data.encode('utf-8') if isinstance(data, str) else data
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        handle.write(payload)
        handle.flush()
        os.fsync(handle.fileno())
    try:
        os.chmod(temporary, 0o644)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def read_json(path):
    try:
        return json.loads(path.read_text('utf-8'))
    except (OSError, ValueError):
        raise UserError(f'无法读取配置：{path}') from None


def write_json(path, value):
    atomic(path, json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def backup(root, path):
    if not path.exists():
        return
    directory = root / '.nemo-backups' / path.name
    directory.mkdir(parents=True, exist_ok=True)
    name = dt.datetime.now().strftime('%Y%m%d-%H%M%S-%f') + path.suffix
    atomic(directory / name, path.read_bytes())
    for old in sorted(directory.iterdir())[:-10]:
        old.unlink()


def content_path(root, name):
    base = (root / 'content').resolve()
    path = (base / name).resolve()
    if base not in path.parents:
        raise UserError('内容路径必须在 content 目录里。')
    return path


def safe_url(value, internal=True):
    if not value:
        return ''
    if re.search(r'[\x00-\x20\x7f]', value):
        raise UserError('链接不能包含空白或控制字符。')
    if internal and value.startswith('#/'):
        return value
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme not in ('https', 'http') or not parsed.hostname or parsed.username or parsed.password:
        raise UserError('链接必须是 http(s) 网址，或站内 #/ 链接。')
    return value


class Renderer(mistune.HTMLRenderer):
    def link(self, text, url, title=None):
        safe_url(url)
        attrs = f' href="{esc(url)}"'
        if not url.startswith('#/'):
            attrs += ' target="_blank" rel="noopener noreferrer"'
        if title:
            attrs += f' title="{esc(title)}"'
        return f'<a{attrs}>{text}</a>'

    def image(self, text, url, title=None):
        # Keep output self-contained: reuse the existing embedded image dictionary.
        if url.startswith('asset:'):
            asset = url[6:]
            if not re.fullmatch(r'[A-Za-z0-9_.-]+', asset):
                raise UserError('内嵌图片名无效。')
            return (f'<figure class="article-photo"><img data-asset="{esc(asset)}" '
                    f'alt="{esc(text)}" loading="lazy"><figcaption>{esc(text)}</figcaption></figure>')
        raise UserError('请先用 nemo image 导入图片，再使用命令给出的 asset: 写法。')


MARKDOWN = mistune.create_markdown(renderer=Renderer(escape=True), plugins=['table', 'strikethrough'])


def load(root):
    manifest = read_json(root / 'content/manifest.json')
    if manifest.get('version') != 1 or not isinstance(manifest.get('entries'), list):
        raise UserError('manifest.json 格式或版本无效。')
    ids = set()
    for entry in manifest['entries']:
        slug = entry.get('slug', '')
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug) or slug in ids:
            raise UserError('内容 ID 重复或无效：' + slug)
        ids.add(slug)
        if entry.get('kind') not in KINDS or entry.get('status') not in ('draft', 'published'):
            raise UserError('内容类型或状态无效：' + slug)
        if not isinstance(entry.get('title'), str) or not entry['title'].strip():
            raise UserError('内容标题不能为空：' + slug)
        for key in ('url', 'source', 'download'):
            safe_url(entry.get(key, ''))
        if entry.get('date'):
            try:
                dt.date.fromisoformat(entry['date'])
            except ValueError:
                raise UserError('日期请写成 YYYY-MM-DD：' + slug) from None
        path = content_path(root, entry['file'])
        if not path.is_file():
            raise UserError('找不到内容文件：' + str(path))
    return manifest


def fingerprint(root, entry):
    payload = {k: v for k, v in entry.items() if k != 'original_digest'}
    payload['body'] = content_path(root, entry['file']).read_text('utf-8')
    return sha(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode())


def unchanged(root, entries):
    return all(e.get('original_digest') == fingerprint(root, e) for e in entries)


def entry_route(entry):
    return f'/{ROUTES[entry["kind"]]}/{entry["slug"]}/'


def wrap(templates, route, title, main, active):
    template = templates['/' + active + '/']
    prefix, rest = template.split('<main id="main">', 1)
    suffix = rest.split('</main>', 1)[1]
    prefix = re.sub(r'data-route="[^"]*"', f'data-route="{esc(route)}"', prefix, count=1)
    prefix = re.sub(r'data-title="[^"]*"', f'data-title="{esc(title)} · Nemo"', prefix, count=1)
    return prefix + '<main id="main">' + main + '</main>' + suffix


def reading_time(body):
    return max(1, math.ceil(len(re.sub(r'\s', '', body)) / 500))


class ArticleImage(HTMLParser):
    """Find an actual Markdown image; code examples and escaped HTML don't count."""
    def __init__(self):
        super().__init__()
        self.asset = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'img' and self.asset is None and attrs.get('data-asset'):
            self.asset = attrs['data-asset']


def shelf_entry(root, entry, index):
    body = content_path(root, entry['file']).read_text('utf-8')
    image = ArticleImage()
    image.feed(MARKDOWN(body))
    # Vary size, placement and vertical offset without changing on every reload.
    poses = ('upper-right', 'lower-left', 'below-right', 'inset-right', 'inset-left')
    classes = 'shelf-entry'
    picture = ''
    if image.asset:
        classes += ' has-picture shelf-entry--' + poses[(index - 1) % len(poses)]
        picture = (f'<span class="shelf-picture"><img data-asset="{esc(image.asset)}" '
                   'alt="" loading="lazy"></span>')
    meta = ' · '.join(filter(None, [entry.get('date'), f'约 {reading_time(body)} 分钟']))
    summary = f'<p>{esc(entry["excerpt"])}</p>' if entry.get('excerpt') else ''
    return (f'<a class="{classes}" href="#{entry_route(entry)}"><div class="shelf-story">'
            f'<h2>{esc(entry["title"])}</h2>{summary}<span class="shelf-meta">{esc(meta)}</span>'
            f'</div>{picture}<span class="shelf-arrow" aria-hidden="true">→</span></a>')


def render_article(root, entry, index, templates):
    route = entry_route(entry)
    if entry.get('original_digest') == fingerprint(root, entry) and route in templates:
        return templates[route]
    body = content_path(root, entry['file']).read_text('utf-8')
    active = ROUTES[entry['kind']]
    label = '文章' if active == 'writing' else '作品'
    category = entry.get('category') or LABELS[entry['kind']]
    meta = ' · '.join(filter(None, [entry.get('date'), f'约 {reading_time(body)} 分钟']))
    actions = ''
    for key, text in [('url', '打开作品'), ('download', '下载安装包')]:
        if entry.get(key):
            actions += f'<p><a class="quiet-link" href="{esc(entry[key])}" target="_blank" rel="noopener noreferrer">{text} ↗</a></p>'
    main = (f'<div class="article-layout"><aside class="article-side"><a href="#/{active}/">返回{label}</a>'
            f'<span class="eyebrow">{index:02d} / {esc(category)}</span></aside><article class="article">'
            f'<div class="article-head"><h1>{esc(entry["title"])}</h1><p class="article-dek">{esc(entry.get("excerpt", ""))}</p>'
            f'<span class="eyebrow">{esc(meta)}</span></div><div class="prose">{MARKDOWN(body)}{actions}</div>'
            f'<div class="article-end"><a href="#/{active}/">返回{label}</a><a href="#/">回到首页</a></div></article></div>')
    return wrap(templates, route, entry['title'], main, active)


def replace_region(template, pattern, replacement):
    result, count = re.subn(pattern, lambda _: replacement, template, count=1, flags=re.S)
    if count != 1:
        raise UserError('页面模板结构发生了变化，请先更新 CLI 模板。')
    return result


def replace_section(template, section_id, content):
    pattern = r'(<section id="' + section_id + r'"[^>]*>).*?(</section>)'
    result, count = re.subn(pattern, lambda m: m[1] + content + m[2], template, count=1, flags=re.S)
    if count != 1:
        raise UserError('页面缺少内容区域：' + section_id)
    return result


def render(root, include_drafts=False):
    manifest = load(root)
    template_text = (root / 'blog_cli/theme/templates.html').read_text('utf-8')
    templates = {re.search(r'data-route="([^"]+)"', t).group(1): t
                 for t in re.findall(r'<template\b.*?</template>', template_text, re.S)}
    all_entries = manifest['entries']
    visible = [e for e in all_entries if e['status'] == 'published' or include_drafts]
    groups = {k: [e for e in visible if e['kind'] == k] for k in KINDS}
    def pristine(kind):
        return ([e['slug'] for e in groups[kind]] == manifest['original_ids'][kind]
                and unchanged(root, groups[kind]))
    # Untouched legacy templates are preserved byte for byte during initial migration.
    writing = templates['/writing/']
    separate_thoughts = '/thoughts/' in templates
    thoughts = templates.get('/thoughts/')
    if 'class="reading-shelf"' in writing:
        essays = [shelf_entry(root, entry, i) for i, entry in enumerate(groups['articles'], 1)]
        writing = replace_section(writing, 'essays', ''.join(essays))
        writing = replace_region(writing, r'<p class="shelf-count">.*?</p>',
                                 f'<p class="shelf-count">共 {len(essays)} 篇</p>')
    elif not pristine('articles'):
        essays = []
        for i, entry in enumerate(groups['articles'], 1):
            body = content_path(root, entry['file']).read_text('utf-8')
            meta = (entry['date'] + '<br>' if entry.get('date') else '') + f'约 {reading_time(body)} 分钟'
            essays.append(f'<a class="entry" href="#{entry_route(entry)}"><div class="entry-number">{i:02d}</div>'
                          f'<div><h2>{esc(entry["title"])}</h2><p>{esc(entry.get("excerpt", ""))}</p></div>'
                          f'<span class="entry-meta">{esc(meta).replace("&lt;br&gt;", "<br>")}</span></a>')
        writing = replace_section(writing, 'essays', ''.join(essays))
        writing = re.sub(r'(>文章 <span>)\d+(</span>)', lambda m: m[1] + f'{len(essays):02d}' + m[2], writing)
    if not pristine('notes'):
        notes = []
        for i, entry in enumerate(groups['notes'], 1):
            body = content_path(root, entry['file']).read_text('utf-8')
            link = f'<a href="{esc(entry["url"])}">继续看看 ↗</a>' if entry.get('url') else ''
            notes.append(f'<article class="note"><span class="eyebrow">{i:02d} / {esc(entry["title"])}'
                         f'{(" · " + esc(entry["date"])) if entry.get("date") else ""}</span>{MARKDOWN(body)}{link}</article>')
        if separate_thoughts:
            thoughts = replace_section(thoughts, 'notes', ''.join(notes))
        else:
            writing = replace_section(writing, 'notes', ''.join(notes))
            writing = re.sub(r'(>短想法 <span>)\d+(</span>)', lambda m: m[1] + f'{len(notes):02d}' + m[2], writing)
    works = templates['/works/']
    if not pristine('works'):
        rows = []
        for i, entry in enumerate(groups['works'], 1):
            rows.append(f'<a class="work-row" href="#{entry_route(entry)}"><span class="entry-number">{i:02d}</span>'
                        f'<div><span class="eyebrow">{esc(entry.get("category") or "个人作品")}</span>'
                        f'<h2>{esc(entry["title"])}</h2><p>{esc(entry.get("excerpt", ""))}</p>'
                        '<span class="quiet-link">看看详情 →</span></div></a>')
        works = replace_region(works, r'<a class="work-row".*?</main>', ''.join(rows) + '</main>')
    ai = templates['/ai/']
    if groups['ai']:
        rows = []
        for entry in groups['ai']:
            source = entry.get('source')
            if not source:
                raise UserError('AI 简报需要来源链接：' + entry['slug'])
            body = content_path(root, entry['file']).read_text('utf-8')
            rows.append(f'<article class="note"><span class="eyebrow">{esc(entry.get("date", ""))} / 手动整理</span>'
                        f'<h2>{esc(entry["title"])}</h2>{MARKDOWN(body)}<a href="{esc(source)}" '
                        'target="_blank" rel="noopener noreferrer">原始来源 ↗</a></article>')
        ai = replace_region(ai, r'<section class="digest-empty">.*?</section>', '<section>' + ''.join(rows) + '</section>')
    about = templates['/about/']
    about_body = content_path(root, 'about.md').read_text('utf-8')
    if sha(about_body.encode()) != manifest['about_original_sha256']:
        about = replace_region(about, r'<div class="prose">.*?</div>', '<div class="prose">' + MARKDOWN(about_body) + '</div>')
    # Render every template and keep the established route order.
    pages = dict(templates)
    pages.update({'/about/': about, '/writing/': writing, '/works/': works, '/ai/': ai})
    if separate_thoughts:
        pages['/thoughts/'] = thoughts
    for route in list(pages):
        if route.startswith('/writing/') and route != '/writing/' or route.startswith('/works/') and route != '/works/':
            del pages[route]
    for kind in ('articles', 'works'):
        for i, entry in enumerate(groups[kind], 1):
            pages[entry_route(entry)] = render_article(root, entry, i, templates)
    ordered = [pages[r] for r in templates if r in pages]
    ordered += [v for r, v in pages.items() if r not in templates]
    site = read_json(root / 'content/site.json')
    for key in ('brand', 'greeting', 'intro', 'dogs'):
        if not isinstance(site.get(key), str) or not site[key].strip():
            raise UserError('首页文案不能为空：' + key)
    merged = ''.join(ordered)
    merged = merged.replace('Nemo’s Blog', esc(site['brand']))
    merged = merged.replace('<h1>你好呀，我是Nemo</h1>', '<h1>' + esc(site['greeting']) + '</h1>')
    merged = merged.replace('<p>这是我的个人博客，我在这里记录履历、爱好、想法</p>', '<p>' + esc(site['intro']) + '</p>')
    merged = merged.replace('<figcaption>泽泽（柴犬），刚子（金毛）</figcaption>', '<figcaption>' + esc(site['dogs']) + '</figcaption>')
    shell = (root / 'blog_cli/theme/shell.html').read_text('utf-8')
    if shell.count('<!-- NEMO_CONTENT -->') != 1:
        raise UserError('HTML 模板缺少唯一的内容插槽。')
    output = shell.replace('<!-- NEMO_CONTENT -->', merged)
    referenced = set(re.findall(r'data-asset="([^"]+)"', merged))
    image_start = shell.index('const images=') + len('const images=')
    asset_keys = set(json.JSONDecoder().raw_decode(shell, image_start)[0])
    if referenced - asset_keys:
        raise UserError('找不到内嵌图片：' + ', '.join(sorted(referenced - asset_keys)))
    # Reject broken internal routes, including links to entries returned to draft.
    for target in re.findall(r'href="#(/[^"#]*)', merged):
        if target not in pages:
            raise UserError('站内链接指向不存在或未发布的页面：' + target)
    return output.encode('utf-8')


def build(root):
    data = render(root)
    source = root / 'nemocao.html'
    state_file = root / '.nemo-state.json'
    state = read_json(state_file) if state_file.exists() else {}
    if source.exists() and sha(source.read_bytes()) != state.get('last_build_sha256'):
        raise UserError('nemocao.html 有 CLI 之外的修改，已停止覆盖。请先将改动合入 blog_cli/theme 模板。')
    if not source.exists() or source.read_bytes() != data:
        backup(root, source)
        atomic(source, data)
    atomic(root / 'output/blog-deploy/index.html', data)
    state['last_build_sha256'] = sha(data)
    write_json(state_file, state)
    return data


def find(manifest, slug):
    for entry in manifest['entries']:
        if entry['slug'] == slug:
            return entry
    raise UserError('找不到内容 ID：' + slug)


def save_manifest(root, manifest):
    path = root / 'content/manifest.json'
    backup(root, path)
    write_json(path, manifest)


def open_editor(path):
    editor = os.environ.get('VISUAL') or os.environ.get('EDITOR')
    if editor:
        subprocess.run(shlex.split(editor) + [str(path)], check=True)
    elif sys.platform == 'darwin':
        subprocess.run(['open', '-e', str(path)], check=True)
    else:
        print(f'请用文本编辑器打开：{path}')


def add(root, args):
    manifest = load(root)
    if not args.title.strip():
        raise UserError('标题不能为空。')
    slug = args.slug or f'{args.command}-{dt.date.today():%Y%m%d}-{uuid.uuid4().hex[:6]}'
    if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug):
        raise UserError('ID 只能包含小写英文字母、数字和连字符。')
    if any(e['slug'] == slug for e in manifest['entries']):
        raise UserError('ID 已存在：' + slug)
    kind = {'new': 'articles', 'note': 'notes', 'work': 'works', 'ai': 'ai'}[args.command]
    for value in (args.url, args.download, args.source):
        safe_url(value or '')
    if kind == 'ai' and not args.source:
        raise UserError('AI 简报请加 --source 原始来源网址。')
    if args.file:
        body = Path(args.file).expanduser().read_text('utf-8')
    else:
        body = args.text or ''
    if args.ready and not body.strip():
        raise UserError('正文为空时不能标为待发布；请先写内容。')
    if args.ready and not args.summary and kind in ('articles', 'works'):
        args.summary = re.sub(r'\s+', ' ', body).strip()[:80]
    MARKDOWN(body)  # Validate links and image references before recording the new entry.
    file = f'{kind}/{slug}.md'
    path = content_path(root, file)
    if path.exists():
        raise UserError('同名内容文件已经存在：' + str(path))
    entry = dict(kind=kind, slug=slug, title=args.title, file=file,
                 status='published' if args.ready else 'draft', date=dt.date.today().isoformat(),
                 excerpt=args.summary or '', category=args.category or '', url=args.url or '',
                 source=args.source or '', download=args.download or '')
    atomic(path, body.rstrip() + '\n')
    manifest['entries'].insert(0, entry)
    save_manifest(root, manifest)
    print(f'已创建{LABELS[kind]}：{slug}（' + ('待发布' if args.ready else '草稿') + '）')
    print(f'正文：{path}')
    if args.edit:
        open_editor(path)


def add_image(root, args):
    path = Path(args.file).expanduser()
    payload = path.read_bytes()
    if len(payload) > 15 * 1024 * 1024:
        raise UserError('单张图片请控制在 15 MB 内；压缩后再导入。')
    if payload.startswith(b'\x89PNG\r\n\x1a\n'):
        mime, extension = 'image/png', 'png'
    elif payload.startswith(b'\xff\xd8\xff'):
        mime, extension = 'image/jpeg', 'jpg'
    elif payload[:6] in (b'GIF87a', b'GIF89a'):
        mime, extension = 'image/gif', 'gif'
    elif payload.startswith(b'RIFF') and payload[8:12] == b'WEBP':
        mime, extension = 'image/webp', 'webp'
    else:
        raise UserError('支持 PNG、JPEG、GIF 和 WebP 图片。')
    name = args.name or f'image-{sha(payload)[:12]}.{extension}'
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*\.(png|jpg|jpeg|gif|webp)', name):
        raise UserError('图片名请用英文字母、数字、连字符和正确的图片后缀。')
    theme = root / 'blog_cli/theme/shell.html'
    shell = theme.read_text('utf-8')
    start = shell.index('const images=') + len('const images=')
    images, end = json.JSONDecoder().raw_decode(shell, start)
    if name in images:
        raise UserError('图片名已经存在，请换一个 --name。')
    encoded = f'data:{mime};base64,' + base64.b64encode(payload).decode('ascii')
    shell = shell[:end - 1] + ',' + json.dumps(name) + ':' + json.dumps(encoded) + shell[end - 1:]
    backup(root, theme)
    atomic(theme, shell)
    print('图片已内嵌到单文件模板；在 Markdown 中粘贴：')
    print(f'![图片说明](asset:{name})')


def preview(root, args):
    data = render(root, include_drafts=args.drafts)
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if urllib.parse.urlsplit(self.path).path not in ('/', '/index.html'):
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *unused):
            pass
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError:
        raise UserError('预览端口被占用，请换一个 --port。') from None
    url = f'http://127.0.0.1:{server.server_port}/'
    print(f'本地预览：{url}' + ('（包含草稿）' if args.drafts else ''), flush=True)
    print('保存内容后重新运行预览。按 Ctrl+C 结束。', flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def parser():
    p = argparse.ArgumentParser(prog='nemo', description='Nemo 博客：写内容 → 预览 → 发布，继续保留单文件 HTML。')
    p.add_argument('--version', action='version', version='nemo 2.0.0')
    p.add_argument('--project', help='博客源码目录；优先于 NEMO_PROJECT 和已保存配置')
    sub = p.add_subparsers(dest='command', required=True)
    a = sub.add_parser('init', help='从随包公开快照或工作区导出初始化博客目录')
    a.add_argument('path')
    a.add_argument('--from', dest='source', help='已有源码或 nemo workspace export 导出的目录')
    a = sub.add_parser('config', help='配置当前电脑的博客目录')
    c = a.add_subparsers(dest='config_command', required=True)
    a = c.add_parser('set-project')
    a.add_argument('path')
    a = sub.add_parser('auth', help='管理本机阿里云发布授权；不读取默认 aliyun 账号')
    c = a.add_subparsers(dest='auth_command', required=True)
    a = c.add_parser('login', help='在本机隐藏输入或从 stdin 导入授权，验证后保存')
    a.add_argument('--stdin', action='store_true', help='从标准输入读取凭据 JSON')
    a.add_argument('--storage', choices=('keyring', 'file'), default='keyring')
    a = c.add_parser('status', help='查看授权来源，不显示密钥')
    a.add_argument('--check', action='store_true', help='在线检查目标 Bucket 的读取权限')
    c.add_parser('logout', help='删除本机保存的发布授权')
    a = sub.add_parser('doctor', help='检查项目、SDK 和授权，并给出修复命令')
    a.add_argument('--check-auth', action='store_true', help='在线核对账号、地区、ACL')
    a = sub.add_parser('workspace', help='导出可迁移的博客源码，包含草稿')
    c = a.add_subparsers(dest='workspace_command', required=True)
    a = c.add_parser('export')
    a.add_argument('path')
    for name, label in [('new', '文章'), ('note', '短想法'), ('work', '作品'), ('ai', 'AI 简报')]:
        a = sub.add_parser(name, help=f'新增{label}，默认存为草稿')
        a.add_argument('title', help='标题')
        body = a.add_mutually_exclusive_group()
        body.add_argument('--file', help='从 Markdown / UTF-8 文本文件导入正文')
        body.add_argument('--text', help='直接写正文')
        a.add_argument('--slug', help='指定内容 ID，例如 my-first-post')
        a.add_argument('--summary', help='列表中的简介')
        a.add_argument('--category', help='类别，例如 随笔、个人产品')
        a.add_argument('--url', help='作品网址，或短想法附带的链接')
        a.add_argument('--download', help='已有的安装包下载网址（不上传安装包）')
        a.add_argument('--source', help='AI 简报原始来源网址，AI 必填')
        a.add_argument('--ready', action='store_true', help='直接标为待发布，下一次 publish 会上线')
        a.add_argument('--edit', action='store_true', help='创建后打开文本编辑器')
    a = sub.add_parser('list', help='列出内容及其 ID、类型、状态')
    a.add_argument('--kind', choices=KINDS)
    for command, help_text in [('edit', '打开正文；about 是关于页'), ('ready', '草稿标为待发布'), ('draft', '退回草稿，发布时会从网站移除')]:
        a = sub.add_parser(command, help=help_text)
        a.add_argument('slug', help='list 中显示的内容 ID')
    a = sub.add_parser('update', help='修改标题、简介、日期或链接')
    a.add_argument('slug')
    for key in ['title', 'summary', 'category', 'date', 'url', 'download', 'source']:
        a.add_argument('--' + key)
    a = sub.add_parser('set', help='修改首页文案或博客名称')
    a.add_argument('field', choices=['brand', 'greeting', 'intro', 'dogs'])
    a.add_argument('value')
    a = sub.add_parser('image', help='内嵌本地图片，输出 Markdown 写法')
    a.add_argument('file', help='本地 PNG / JPEG / GIF / WebP 文件')
    a.add_argument('--name', help='指定图片名，例如 forest.jpg；默认自动生成')
    sub.add_parser('build', help='生成 nemocao.html 和发布副本，草稿不写入')
    a = sub.add_parser('preview', help='仅本机可见的预览，不发布')
    a.add_argument('--drafts', action='store_true', help='预览包含草稿')
    a.add_argument('--port', type=int, default=0, help='指定端口，默认自动选择')
    a.add_argument('--no-open', action='store_true', help='不自动打开浏览器')
    a = sub.add_parser('publish', help='构建并发布到已有阿里云 Bucket，验证两个域名')
    a.add_argument('--dry-run', action='store_true', help='构建并检查线上 Bucket，但不上传')
    a = sub.add_parser('status', help='查看本地更改及上次发布状态')
    a.add_argument('--live', action='store_true', help='下载正式首页核对 SHA256')
    return p


def main(argv=None, root=None):
    args = parser().parse_args(argv)
    try:
        if args.command == 'auth':
            if args.project:
                auth.configure_project(workspace.resolve_project(args.project))
            if args.auth_command == 'login':
                auth.login(input_stream=sys.stdin if args.stdin else None, storage=args.storage)
            elif args.auth_command == 'status':
                return 0 if auth.status(check=args.check) else 1
            else:
                auth.logout()
            return 0
        if args.command == 'init':
            target = workspace.init_project(args.path, source=args.source)
            print(f'已初始化博客源码：{target}')
            print('运行 nemo config set-project <该目录> 设为默认项目。')
            return 0
        if args.command == 'config':
            target = workspace.save_project(args.path)
            print(f'已保存当前电脑的博客目录：{target}')
            return 0
        if args.command == 'doctor':
            good = True
            print('Nemo CLI 2.0.0；Python ' + sys.version.split()[0])
            try:
                target = workspace.resolve_project(args.project, legacy=root or ROOT)
                auth.configure_project(target)
                print(f'博客源码：{target}')
                render(target)
                print('内容、主题和站内路由：通过')
            except (workspace.WorkspaceError, UserError, OSError, ValueError):
                print('项目不可用；运行 nemo config set-project <博客源码目录>，或 nemo init <新目录>。')
                good = False
            if importlib.util.find_spec('oss2') is None:
                print('缺少发布 SDK；重新运行 Skill 的 python3 scripts/install.py。')
                good = False
            good = auth.status(check=args.check_auth) and good
            return 0 if good else 1
        root = workspace.resolve_project(args.project, legacy=root or ROOT)
        auth.configure_project(root)
        if args.command == 'workspace':
            target = workspace.export_project(root, args.path)
            print(f'已导出内容、草稿、主题和发布版本记录：{target}')
            print('导出包含草稿，请私下传输；未包含授权、备份或生成网页。')
            return 0
        if args.command in ('new', 'note', 'work', 'ai'):
            add(root, args)
        elif args.command == 'image':
            add_image(root, args)
        elif args.command == 'list':
            for e in load(root)['entries']:
                if args.kind and e['kind'] != args.kind:
                    continue
                print(f'{e["slug"]:30} {LABELS[e["kind"]]:6} {"草稿" if e["status"] == "draft" else "待发布/已发布"}  {e["title"]}')
            print('关于页：nemo edit about；状态是否已同步到线上：nemo status')
        elif args.command == 'edit':
            manifest = load(root)
            path = content_path(root, 'about.md' if args.slug == 'about' else find(manifest, args.slug)['file'])
            backup(root, path)
            open_editor(path)
            print('保存后运行 nemo preview 或 nemo publish。')
        elif args.command in ('ready', 'draft', 'update'):
            manifest = load(root)
            e = find(manifest, args.slug)
            if args.command == 'update':
                for key in ('title', 'summary', 'category', 'date', 'url', 'download', 'source'):
                    value = getattr(args, key)
                    if value is not None:
                        if key in ('url', 'download', 'source'):
                            safe_url(value)
                        if key == 'title' and not value.strip():
                            raise UserError('标题不能为空。')
                        if key == 'date' and value:
                            dt.date.fromisoformat(value)
                        e['excerpt' if key == 'summary' else key] = value
            else:
                if args.command == 'ready' and not content_path(root, e['file']).read_text('utf-8').strip():
                    raise UserError('请先填写正文，再标为待发布。')
                e['status'] = 'published' if args.command == 'ready' else 'draft'
            save_manifest(root, manifest)
            print('已更新本地内容，运行 nemo publish 后才会改变线上网站。')
        elif args.command == 'set':
            if not args.value.strip():
                raise UserError('文案不能为空。')
            path = root / 'content/site.json'
            site = read_json(path)
            site[args.field] = args.value
            backup(root, path)
            write_json(path, site)
            print('已更新本地文案，运行 nemo preview 查看效果。')
        elif args.command == 'build':
            data = build(root)
            print(f'已生成单文件 HTML：{root / "nemocao.html"}（{len(data):,} 字节，草稿已排除）')
        elif args.command == 'preview':
            preview(root, args)
        elif args.command == 'publish':
            build(root)
            print('正在检查发布配置…' if args.dry_run else '正在发布到 nemocao.com，并检查 HTTPS 内容…', flush=True)
            import publish as publisher
            try:
                publisher.publish(root, auth, dry_run=args.dry_run)
            except (auth.AuthError, publisher.PublishError):
                raise
            except Exception:
                raise UserError('发布或线上验证未完成，请运行 nemo status --live 核对。') from None
        elif args.command == 'status':
            digest = sha(render(root))
            state_path = root / '.nemo-state.json'
            state = read_json(state_path) if state_path.exists() else {}
            print('正式网站：' + PUBLIC_URL)
            built = root / 'nemocao.html'
            build_status = '尚未生成；运行 nemo build' if not built.exists() else ('已同步' if state.get('last_build_sha256') == digest else '有未构建的更改')
            print('内容 → HTML：' + build_status)
            if (root / 'nemocao.html').exists() and sha((root / 'nemocao.html').read_bytes()) != state.get('last_build_sha256'):
                print('HTML 有尚未合入模板的外部修改；build / publish 会停止覆盖。')
            print('最近 CLI 发布：' + (state.get('last_published_at') or '尚未通过 CLI 发布'))
            if state.get('last_published_sha256'):
                print('内容 → 上次发布：' + ('一致' if state['last_published_sha256'] == digest else '有未发布的更改'))
            if args.live:
                for domain in ('nemocao.com', 'www.nemocao.com'):
                    url = f'https://{domain}/?nemo-check={uuid.uuid4().hex}'
                    with urllib.request.urlopen(url, timeout=60) as response:
                        live = sha(response.read())
                    print(domain + '：' + ('与当前内容一致' if live == digest else '与当前内容不同'))
        return 0
    except (UserError, workspace.WorkspaceError, auth.AuthError, OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        # Never expose stderr or arguments of credential-bearing subprocesses.
        from publish import PublishError
        message = str(error) if isinstance(error, (UserError, workspace.WorkspaceError, auth.AuthError, PublishError)) else '操作失败，请检查文件、编辑器、日期或网络后重试。'
        print('错误：' + message, file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
