"""Behavior checks use temporary content and fake OSS; never publish test posts."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

import nemo
import publish as publisher


class BlogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        environment = patch.dict(os.environ, {'NEMO_PROJECT': '',
                                             'NEMO_CONFIG_DIR': str(self.root / '.test-config')})
        environment.start()
        self.addCleanup(environment.stop)
        source = nemo.ROOT if (nemo.ROOT / 'content').is_dir() else nemo.workspace.seed_dir()
        shutil.copytree(source / 'content', self.root / 'content')
        shutil.copytree(source / 'blog_cli/theme', self.root / 'blog_cli/theme')
        # Keep the fixture stable as the author's real articles and drafts change.
        manifest = nemo.load(self.root)
        manifest['entries'] = [e for e in manifest['entries'] if e['kind'] != 'articles']
        for slug, title, body in (
                ('time', '时间很漫长', '![晨光](asset:morning-study.png)\n\n### 斯多葛主义\n\n自由地思考。\n'),
                ('meaning', '无意义中，一点点有意义', '只有文字。\n\n[读时间](#/writing/time/)\n')):
            path = self.root / 'content/articles' / (slug + '.md')
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body, encoding='utf-8')
            manifest['entries'].append(dict(kind='articles', slug=slug, title=title,
                                           file='articles/' + slug + '.md', status='published',
                                           date='', excerpt='测试简介', category='文章',
                                           url='', source='', download=''))
        nemo.write_json(self.root / 'content/manifest.json', manifest)
        baseline = nemo.render(self.root)
        (self.root / 'nemocao.html').write_bytes(baseline)
        nemo.write_json(self.root / '.nemo-state.json', {
            'last_build_sha256': nemo.sha(baseline),
            'last_published_sha256': nemo.sha(baseline),
        })

    def tearDown(self):
        self.temp.cleanup()

    def run_cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return nemo.main(list(args), root=self.root)

    def assert_same_html(self, actual, expected):
        self.assertEqual(nemo.sha(actual), nemo.sha(expected))

    def test_lossless_migration_and_repeatable_build(self):
        original = (self.root / 'nemocao.html').read_bytes()
        self.assert_same_html(nemo.render(self.root), original)
        self.assert_same_html(nemo.build(self.root), nemo.build(self.root))
        self.assert_same_html((self.root / 'output/blog-deploy/index.html').read_bytes(), original)

    def test_drafts_are_not_in_public_file_but_preview_includes_them(self):
        original = nemo.render(self.root)
        self.assertEqual(self.run_cli('new', '测试草稿', '--slug', 'private-draft', '--text', '草稿秘密内容'), 0)
        self.assert_same_html(nemo.render(self.root), original)
        draft_preview = nemo.render(self.root, include_drafts=True)
        self.assertTrue('草稿秘密内容'.encode() in draft_preview, 'draft body missing from preview')
        self.assertEqual(self.run_cli('ready', 'private-draft'), 0)
        public = nemo.render(self.root)
        self.assertTrue(b'href="#/writing/private-draft/"' in public)
        self.assertTrue(b'data-route="/writing/private-draft/"' in public)
        self.assertTrue('测试草稿'.encode() in public)
        self.assertEqual(self.run_cli('draft', 'private-draft'), 0)
        self.assert_same_html(nemo.render(self.root), original)

    def test_all_content_types_and_home_updates(self):
        self.assertEqual(self.run_cli('note', '小想法', '--slug', 'little-note', '--text', '一些正文', '--ready'), 0)
        self.assertEqual(self.run_cli('work', '我的工具', '--slug', 'my-tool', '--text', '## 简介\n\n做点东西',
                                      '--url', 'https://example.com/?x=1&y=2', '--download', 'https://example.com/app.zip', '--ready'), 0)
        self.assertEqual(self.run_cli('ai', '一则资讯', '--slug', 'ai-news', '--text', '来源的摘要',
                                      '--source', 'https://example.com/news', '--ready'), 0)
        self.assertEqual(self.run_cli('set', 'greeting', '你好 <Nemo>'), 0)
        output = nemo.build(self.root).decode()
        for expected in ['小想法', 'data-route="/thoughts/"', 'data-route="/works/my-tool/"', 'https://example.com/app.zip',
                         '原始来源 ↗', '你好 &lt;Nemo&gt;', '手动整理', 'dog-stage']:
            self.assertTrue(expected in output, expected)
        self.assertFalse('第一份简报，' in output)

    def test_bad_urls_ids_and_metadata_do_not_persist(self):
        before = (self.root / 'content/manifest.json').read_bytes()
        cases = [('new', '坏链接', '--slug', 'bad-link', '--text', '[坏](javascript:alert(1))'),
                 ('work', '坏作品', '--url', 'javascript:alert(1)'),
                 ('new', '越界', '--slug', '../escape'), ('new', ''),
                 ('new', '重复', '--slug', 'time'), ('ai', '无来源'),
                 ('update', 'time', '--date', '2026-99-99')]
        for args in cases:
            self.assertEqual(self.run_cli(*args), 1, args)
            self.assertEqual((self.root / 'content/manifest.json').read_bytes(), before)

    def test_markdown_escapes_scripts_and_validates_assets(self):
        self.assertEqual(self.run_cli('new', '<script>标题</script>', '--slug', 'safe-text',
                                      '--text', '<script>alert(1)</script>\n\n**粗体**', '--ready'), 0)
        output = nemo.render(self.root).decode()
        self.assertTrue('&lt;script&gt;alert(1)&lt;/script&gt;' in output)
        self.assertFalse('<script>alert(1)</script>' in output)
        self.assertTrue('<strong>粗体</strong>' in output)
        self.assertEqual(self.run_cli('new', '图片', '--slug', 'missing-image', '--text', '![图](asset:missing.png)', '--ready'), 0)
        with self.assertRaisesRegex(nemo.UserError, '找不到内嵌图片'):
            nemo.render(self.root)

    def test_manual_html_changes_and_broken_routes_stop_build(self):
        source = self.root / 'nemocao.html'
        source.write_bytes(source.read_bytes() + b'<!-- manual edit -->')
        with self.assertRaisesRegex(nemo.UserError, 'CLI 之外'):
            nemo.build(self.root)
        self.assertEqual(self.run_cli('draft', 'time'), 0)
        with self.assertRaisesRegex(nemo.UserError, '不存在或未发布'):
            nemo.render(self.root)

    def test_about_and_metadata_edit_rebuild_existing_article(self):
        (self.root / 'content/about.md').write_text('## 新介绍\n\n你好。\n')
        self.assertEqual(self.run_cli('update', 'time', '--title', '时间更慢一点', '--summary', '新的简介'), 0)
        output = nemo.render(self.root).decode()
        self.assertTrue('<h2>新介绍</h2>' in output)
        self.assertTrue('<h1>时间更慢一点</h1>' in output)
        self.assertTrue('data-asset="morning-study.png"' in output)
        self.assertTrue('<h3>斯多葛主义</h3>' in output)

    def test_local_image_is_embedded_and_duplicate_name_rejected(self):
        import base64
        path = self.root / 'one-pixel.png'
        data = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6m0AAAAASUVORK5CYII=')
        path.write_bytes(data)
        self.assertEqual(self.run_cli('image', str(path), '--name', 'test.png'), 0)
        self.assertEqual(self.run_cli('image', str(path), '--name', 'test.png'), 1)
        self.assertEqual(self.run_cli('new', '带图文章', '--slug', 'with-image', '--text', '![一个像素](asset:test.png)', '--ready'), 0)
        result = nemo.render(self.root)
        self.assertTrue(b'data-asset="test.png"' in result)
        self.assertTrue(b'"test.png":"data:image/png;base64,' + base64.b64encode(data) in result)

    def test_article_index_uses_own_image_and_collapses_when_removed(self):
        output = nemo.render(self.root).decode()
        index = re.search(r'<template[^>]*data-route="/writing/".*?</template>', output, re.S).group()
        self.assertIn('data-asset="morning-study.png"', index)
        self.assertNotIn('two-companions-pencil.png', index)
        plain = re.search(r'<a class="shelf-entry" href="#/writing/meaning/">.*?</a>', index, re.S).group()
        self.assertNotIn('<img', plain)
        self.assertNotIn('shelf-picture', plain)
        path = self.root / 'content/articles/time.md'
        path.write_text('只有文字。\n\n```markdown\n![代码示例](asset:morning-study.png)\n```\n')
        output = nemo.render(self.root).decode()
        index = re.search(r'<template[^>]*data-route="/writing/".*?</template>', output, re.S).group()
        self.assertNotIn('<img', index)
        self.assertNotIn('shelf-picture', index)

    def test_new_article_thumbnail_ignores_code_and_uses_first_real_image(self):
        body = ('```markdown\n![示例](asset:two-companions-pencil.png)\n```\n\n'
                '![晨光](asset:morning-study.png)\n\n![另一张](asset:two-companions-pencil.png)')
        self.assertEqual(self.run_cli('new', '新文章', '--slug', 'own-image', '--text', body, '--ready'), 0)
        output = nemo.render(self.root).decode()
        index = re.search(r'<template[^>]*data-route="/writing/".*?</template>', output, re.S).group()
        entry = re.search(r'<a class="shelf-entry[^"]*" href="#/writing/own-image/">.*?</a>', index, re.S).group()
        self.assertEqual(entry.count('<img'), 1)
        self.assertIn('data-asset="morning-study.png"', entry)
        self.assertNotIn('data-asset="two-companions-pencil.png"', entry)
        self.assertIn('共 3 篇', index)

    def test_preview_serves_only_html_not_project_files(self):
        script = f'import sys;sys.path.insert(0,{str(nemo.HERE)!r});import nemo;from pathlib import Path;nemo.main(["preview","--no-open"],root=Path({str(self.root)!r}))'
        process = subprocess.Popen([sys.executable, '-u', '-c', script], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            line = process.stdout.readline()
            url = line.split('：', 1)[1].strip()
            with urllib.request.urlopen(url, timeout=10) as response:
                self.assertEqual(response.status, 200)
                self.assert_same_html(response.read(), nemo.render(self.root))
            for private in ('content/manifest.json', 'blog_cli/nemo.py', '../AGENTS.md'):
                with self.assertRaises(urllib.error.HTTPError) as error:
                    urllib.request.urlopen(url + private, timeout=10)
                self.assertEqual(error.exception.code, 404)
        finally:
            process.terminate()
            process.communicate(timeout=5)


class FakeBucket:
    def __init__(self, owner='1475215374036194'):
        self.owner = owner
        self.payload = b'old HTML'
        self.uploads = []

    def get_bucket_info(self):
        return types.SimpleNamespace(owner=types.SimpleNamespace(id=self.owner), location='oss-cn-hongkong')

    def get_bucket_acl(self):
        return types.SimpleNamespace(acl='private')

    def get_object_acl(self, key):
        return types.SimpleNamespace(acl='public-read')

    def get_object(self, key):
        return io.BytesIO(self.payload)

    def put_object(self, key, payload, headers):
        self.uploads.append((key, headers))
        self.payload = payload


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / 'output/blog-deploy').mkdir(parents=True)
        (self.root / 'output/blog-deploy/index.html').write_bytes(b'new HTML')
        self.initial_state = json.dumps({'last_published_sha256': hashlib.sha256(b'old HTML').hexdigest()})
        (self.root / '.nemo-state.json').write_text(self.initial_state)

    def tearDown(self):
        self.temp.cleanup()

    def test_change_during_backup_stops_before_upload(self):
        bucket = FakeBucket()
        calls = 0
        original = bucket.get_object
        def changing_remote(key):
            nonlocal calls
            calls += 1
            if calls == 2:
                bucket.payload = b'published by another computer'
            return original(key)
        bucket.get_object = changing_remote
        with self.assertRaises(publisher.PublishError):
            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket))
        self.assertFalse(bucket.uploads)
        self.assertEqual(bucket.payload, b'published by another computer')

    def test_wrong_account_and_dry_run_never_upload(self):
        bucket = FakeBucket(owner='wrong-account')
        with self.assertRaises(RuntimeError):
            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket))
        self.assertFalse(bucket.uploads)
        bucket = FakeBucket()
        with contextlib.redirect_stdout(io.StringIO()):
            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket), dry_run=True)
        self.assertFalse(bucket.uploads)
        self.assertEqual((self.root / '.nemo-state.json').read_text(), self.initial_state)

    def test_verify_failure_does_not_record_success(self):
        bucket = FakeBucket()
        with patch('publish.urllib.request.urlopen', side_effect=OSError('network unavailable')):
            with self.assertRaises(OSError):
                publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket))
        self.assertEqual(bucket.payload, b'new HTML')
        self.assertEqual((self.root / '.nemo-state.json').read_text(), self.initial_state)
        self.assertEqual(next((self.root / '.nemo-backups/remote').glob('*.html')).read_bytes(), b'old HTML')

    def test_stale_or_missing_baseline_blocks_upload_and_dry_run(self):
        for baseline in (None, hashlib.sha256(b'earlier HTML').hexdigest()):
            for dry_run in (False, True):
                with self.subTest(baseline=baseline, dry_run=dry_run):
                    state = {} if baseline is None else {'last_published_sha256': baseline}
                    original_state = json.dumps(state)
                    (self.root / '.nemo-state.json').write_text(original_state)
                    bucket = FakeBucket()
                    with patch('publish.urllib.request.urlopen') as request:
                        with self.assertRaisesRegex(publisher.PublishError, '基线'):
                            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket), dry_run=dry_run)
                    self.assertFalse(bucket.uploads)
                    self.assertEqual(bucket.payload, b'old HTML')
                    request.assert_not_called()
                    self.assertEqual((self.root / '.nemo-state.json').read_text(), original_state)
                    self.assertFalse((self.root / '.nemo-backups/remote').exists())

    def test_identical_remote_can_recover_missing_state_without_upload(self):
        bucket = FakeBucket()
        bucket.payload = b'new HTML'
        (self.root / '.nemo-state.json').unlink()
        def response(*args, **kwargs):
            result = io.BytesIO(b'new HTML')
            result.status = 200
            return result
        with patch('publish.urllib.request.urlopen', side_effect=response) as request, contextlib.redirect_stdout(io.StringIO()):
            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket))
        self.assertFalse(bucket.uploads)
        self.assertEqual(request.call_count, 2)
        state = json.loads((self.root / '.nemo-state.json').read_text())
        self.assertEqual(state['last_published_sha256'], hashlib.sha256(b'new HTML').hexdigest())
        self.assertIn('last_published_at', state)
        self.assertFalse((self.root / '.nemo-backups/remote').exists())

    def test_success_verifies_both_domains_and_preserves_acl(self):
        bucket = FakeBucket()
        def response(*args, **kwargs):
            result = io.BytesIO(b'new HTML')
            result.status = 200
            return result
        with patch('publish.urllib.request.urlopen', side_effect=response) as request, contextlib.redirect_stdout(io.StringIO()):
            publisher.publish(self.root, types.SimpleNamespace(bucket=lambda: bucket))
        self.assertEqual(request.call_count, 2)
        self.assertEqual(bucket.uploads[0][0], 'index.html')
        self.assertEqual(bucket.uploads[0][1]['x-oss-object-acl'], 'public-read')
        self.assertEqual(json.loads((self.root / '.nemo-state.json').read_text())['last_published_sha256'], hashlib.sha256(b'new HTML').hexdigest())


if __name__ == '__main__':
    unittest.main()
