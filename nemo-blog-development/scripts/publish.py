#!/usr/bin/env python3
"""Validate Nemo's canonical HTML; explicitly publish only its OSS index object."""
import argparse
from datetime import datetime, timezone
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

ROOT = Path('/Users/gangzi/Desktop/Nemo')
SOURCE = ROOT / 'nemocao.html'
OUTPUT = ROOT / 'output/blog-deploy'
ACCOUNT = '1475215374036194'
BUCKET = 'nemocao-web'
REGION = 'oss-cn-hongkong'
DOMAINS = ('nemocao.com', 'www.nemocao.com')


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.routes = []
        self.links = []
        self.scripts = []
        self.in_script = False
        self.external_scripts = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'template':
            self.routes.append(attrs.get('data-route'))
        if tag == 'a':
            self.links.append(attrs.get('href', ''))
        if tag == 'script':
            self.in_script = True
            self.scripts.append('')
            if attrs.get('src'):
                self.external_scripts += 1

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_script = False

    def handle_data(self, data):
        if self.in_script:
            self.scripts[-1] += data


def validate(data):
    text = data.decode('utf-8')
    if '<!doctype html' not in text.lower() or '</html>' not in text.lower():
        raise RuntimeError('Incomplete HTML document')
    page = Page()
    page.feed(text)
    if '/' not in page.routes or None in page.routes or len(set(page.routes)) != len(page.routes):
        raise RuntimeError('Missing or duplicated template routes')
    # Hash routing also supports a section fragment, e.g. #/about/#influences.
    linked_routes = {h[1:].split('#', 1)[0] for h in page.links if h.startswith('#/')}
    broken = sorted(linked_routes.difference(page.routes))
    if broken:
        raise RuntimeError('Unresolved internal routes: ' + ', '.join(broken))
    if page.external_scripts:
        raise RuntimeError('External scripts require separate dependency verification')
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node is needed for JavaScript syntax verification')
    for script in page.scripts:
        with tempfile.TemporaryDirectory(prefix='nemo-js-check-') as directory:
            path = Path(directory) / 'script.js'
            path.write_text(script)
            result = subprocess.run([node, '--check', str(path)], capture_output=True, text=True)
            if result.returncode:
                # Syntax error output can contain the whole minified source line.
                raise RuntimeError('JavaScript syntax verification failed; inspect script locally')
    return {'routes': page.routes, 'scripts_checked': len(page.scripts),
            'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def connection():
    import oss2
    result = subprocess.run(['security', 'find-generic-password', '-s',
                             'codex.nemo.aliyun.accesskey', '-a', 'nemo-blog-deployment', '-w'],
                            capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError('Unable to retrieve Nemo deployment credential from Keychain')
    credential = json.loads(result.stdout)
    return oss2.Bucket(oss2.Auth(credential['access_key_id'], credential['access_key_secret']),
                       'https://' + REGION + '.aliyuncs.com', BUCKET, connect_timeout=20)


def publish(data, report):
    b = connection()
    info = b.get_bucket_info()
    if info.owner.id != ACCOUNT or info.location != REGION:
        raise RuntimeError('Target account or region mismatch')
    if b.get_bucket_acl().acl != 'private' or b.get_object_acl('index.html').acl != 'public-read':
        raise RuntimeError('Unexpected Bucket/object ACL; no upload performed')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backups = OUTPUT / 'backups'
    backups.mkdir(parents=True, exist_ok=True)
    old = b.get_object('index.html')
    previous = old.read()
    backup = backups / (stamp + '-remote-index.html')
    backup.write_bytes(previous)
    metadata = {k: v for k, v in old.headers.items()
                if k.lower() in ('content-type', 'cache-control', 'content-disposition',
                                 'content-encoding', 'expires') or k.lower().startswith('x-oss-meta-')}
    backup.with_suffix('.json').write_text(json.dumps({
        'sha256': hashlib.sha256(previous).hexdigest(), 'headers': metadata,
        'bucket': BUCKET, 'object': 'index.html'}, ensure_ascii=False, indent=2))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    target = OUTPUT / 'index.html'
    target.write_bytes(data)
    if target.read_bytes() != SOURCE.read_bytes():
        raise RuntimeError('Source changed during preparation; retry after editing completes')
    headers = {'Content-Type': 'text/html; charset=utf-8',
               'Cache-Control': 'public, max-age=300', 'x-oss-object-acl': 'public-read'}
    b.put_object_from_file('index.html', str(target), headers=headers)
    print(json.dumps({'uploaded': True, 'backup': str(backup), 'sha256': report['sha256']}), flush=True)
    if b.get_bucket_acl().acl != 'private' or b.get_object_acl('index.html').acl != 'public-read':
        raise RuntimeError('Post-upload ACL verification failed')
    return backup


def verify(report, backup=None):
    verified = {}
    for domain in DOMAINS:
        url = 'https://' + domain + '/?v=' + report['sha256'][:16]
        req = urllib.request.Request(url, headers={'Cache-Control': 'no-cache',
                                                   'User-Agent': 'NemoDeploy/1.0'})
        with urllib.request.urlopen(req, timeout=45) as response:
            online = response.read()
            if response.status != 200 or 'text/html' not in response.headers.get('Content-Type', ''):
                raise RuntimeError('Unexpected public response for ' + domain)
        if hashlib.sha256(online).hexdigest() != report['sha256']:
            raise RuntimeError('Public HTML hash mismatch for ' + domain)
        verified[domain] = {'status': 200, 'sha256_matches': True}
        print(json.dumps({'verified': domain, 'status': 200, 'sha256_matches': True}), flush=True)
    state_path = OUTPUT / 'aliyun-deployment-state.json'
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    state.update({'domain': DOMAINS[0], 'domains': list(DOMAINS), 'bucket': BUCKET,
                  'region': REGION, 'account_id': ACCOUNT, 'acl': 'private',
                  'object_acl': {'index.html': 'public-read'}, 'source': str(SOURCE),
                  'upload_file': str(OUTPUT / 'index.html'), 'uploaded': True, 'source_sha256': report['sha256'],
                  'public_get_status': 200, 'public_html_matches_source': True,
                  'last_verified_at': datetime.now(timezone.utc).isoformat(),
                  'public_domain_verification': verified,
                  'status': 'Live: both HTTPS domains GET verified with full source SHA-256.'})
    if backup is not None:
        state['last_remote_backup'] = str(backup)
        state['last_deployed_at'] = datetime.now(timezone.utc).isoformat()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--publish', action='store_true', help='Upload after validation and remote backup')
    mode.add_argument('--verify', action='store_true', help='Verify both public domains without uploading')
    args = parser.parse_args()
    data = SOURCE.read_bytes()
    report = validate(data)
    print(json.dumps({'local_validation': report}, ensure_ascii=False), flush=True)
    if args.publish:
        verify(report, publish(data, report))
    elif args.verify:
        verify(report)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Avoid SDK traceback, request headers or secret-bearing subprocess arguments.
        message = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        print(json.dumps({'failed': True, 'reason': message}), flush=True)
        raise SystemExit(1)
