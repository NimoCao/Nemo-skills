#!/usr/bin/env python3
"""Small, observed-step ADB helper for SOrange WeChat sends. Standard library only."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import struct
import subprocess
import sys
import time
from urllib.parse import quote
import xml.etree.ElementTree as ET

PHONE_1 = '60321b4f'
UNICODE_IME = 'io.appium.settings/.UnicodeIME'


def encode_text(text):
    def token(match):
        value = match.group()
        if value == '&':
            return '&-'
        encoded = base64.b64encode(value.encode('utf-16be')).decode()
        return '&' + encoded.rstrip('=').replace('/', ',') + '-'
    return re.sub(r'&|[^\x20-\x7e]+', token, text)


def text_chunks(text):
    # Android input replaces literal %s with a space, even when shell-quoted.
    return re.split(r'(?<=%)(?=s)', encode_text(text))


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def find_adb(explicit=None):
    candidates = [explicit, os.environ.get('SORANGE_ADB_PATH'),
                  '/Users/nemo/.local/share/talentcontrol-android-sdk/platform-tools/adb',
                  shutil.which('adb'),
                  str(Path.home() / 'Library/Android/sdk/platform-tools/adb')]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    raise RuntimeError('ADB not found at configured locations; supply --adb. No disk scan performed.')


def foreground_component(activity_dump):
    for line in activity_dump.splitlines():
        if 'mResumedActivity' in line or 'topResumedActivity' in line:
            match = re.search(r'\bu\d+\s+(\S+/\S+)\s', line)
            if match:
                return match.group(1)
    return None


class Phone:
    def __init__(self, session, serial=PHONE_1, adb=None):
        self.root = Path(session).expanduser().resolve()
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.cache_path = self.root / 'session.json'
        self.data = json.loads(self.cache_path.read_text()) if self.cache_path.exists() else {}
        if self.data.get('serial', serial) != serial:
            raise RuntimeError('Session belongs to a different phone; use a fresh session directory.')
        self.adb = find_adb(adb)
        self.serial = serial
        self.endpoint = self.select_endpoint()
        self.data.update(serial=serial, endpoint=self.endpoint, adb=self.adb)
        self.save()

    def run(self, *args, binary=False, timeout=15):
        result = subprocess.run([self.adb, *map(str, args)], capture_output=True, timeout=timeout)
        if result.returncode:
            detail = result.stderr.decode(errors='replace').strip()[:400]
            raise RuntimeError('ADB command failed: ' + detail)
        return result.stdout if binary else result.stdout.decode(errors='replace')

    def device(self, *args, **kwargs):
        return self.run('-s', self.endpoint, *args, **kwargs)

    def shell(self, *args, **kwargs):
        # adb shell joins arguments remotely: quote for the Android shell, not JSON.
        return self.device('shell', ' '.join(shlex.quote(str(x)) for x in args), **kwargs)

    def select_endpoint(self):
        cached = self.data.get('endpoint')
        if cached:
            try:
                if self.run('-s', cached, 'shell', 'getprop ro.serialno', timeout=4).strip() == self.serial:
                    return cached
            except (RuntimeError, subprocess.TimeoutExpired):
                pass
        endpoints = []
        for line in self.run('devices', '-l').splitlines():
            match = re.match(r'^(\S+)\s+device(?:\s|$)', line)
            if match:
                endpoints.append(match.group(1))
        # Prefer a working IP/USB transport over its duplicate mDNS alias.
        endpoints.sort(key=lambda value: '._adb-tls-' in value)
        for endpoint in endpoints:
            try:
                if self.run('-s', endpoint, 'shell', 'getprop ro.serialno', timeout=4).strip() == self.serial:
                    return endpoint
            except (RuntimeError, subprocess.TimeoutExpired):
                continue
        # Rediscover connection ports, never reuse historical IP/port or auto-pair.
        services = self.run('mdns', 'services', timeout=8)
        for line in services.splitlines():
            if '_adb-tls-connect._tcp' not in line:
                continue
            match = re.search(r'\b(?:\d{1,3}\.){3}\d{1,3}:\d+\b', line)
            if not match:
                continue
            endpoint = match.group()
            try:
                self.run('connect', endpoint, timeout=5)
                if self.run('-s', endpoint, 'shell', 'getprop ro.serialno', timeout=4).strip() == self.serial:
                    return endpoint
            except (RuntimeError, subprocess.TimeoutExpired):
                continue
        raise RuntimeError('Requested fixed phone serial is not online. Connect phone 1; do not substitute phone 2.')

    def save(self):
        temporary = self.cache_path.with_suffix('.tmp')
        temporary.write_text(json.dumps(self.data, ensure_ascii=False, indent=2) + '\n')
        temporary.chmod(0o600)
        temporary.replace(self.cache_path)

    def foreground(self):
        return foreground_component(self.shell('dumpsys', 'activity', 'activities'))

    def expect(self, expected):
        actual = self.foreground()
        matches = actual == expected if '/' in expected else bool(actual and actual.split('/')[0] == expected)
        if not matches:
            raise RuntimeError(f'Foreground changed: expected {expected}, observed {actual}. No input action performed.')

    def snapshot(self, tag='state', xml=False, settle=0):
        if settle:
            time.sleep(settle)
        tag = re.sub(r'[^\w.-]+', '-', tag)[:60] or 'state'
        stem = self.root / f'{time.time_ns()}-{tag}'
        png = self.device('exec-out', 'screencap', '-p', binary=True)
        if png[:8] != b'\x89PNG\r\n\x1a\n':
            raise RuntimeError('Screenshot did not return a PNG.')
        image_path = stem.with_suffix('.png')
        image_path.write_bytes(png)
        width, height = struct.unpack('>II', png[16:24])
        result = {'serial': self.serial, 'endpoint': self.endpoint, 'foreground': self.foreground(),
                  'screenshot': str(image_path), 'width': width, 'height': height}
        if xml:
            remote = '/sdcard/sorange-wechat-window.xml'
            self.shell('uiautomator', 'dump', remote, timeout=15)
            content = self.device('exec-out', 'cat', remote, binary=True)
            xml_path = stem.with_suffix('.xml')
            xml_path.write_bytes(content)
            result['xml'] = str(xml_path)
            result['nodes'] = [{k: node.attrib.get(k, '') for k in
                                ('text', 'content-desc', 'resource-id', 'bounds', 'focused')}
                               for node in ET.fromstring(content).iter('node')
                               if node.attrib.get('text') or node.attrib.get('content-desc')]
        return result

    def stage(self, source, name=None, image=False):
        source = Path(source).expanduser().resolve(strict=True)
        if not source.is_file():
            raise RuntimeError('Attachment must be a file.')
        name = name or source.name
        if name in ('.', '..') or any(c in name for c in ('/', '\\', '\x00', '\n', '\r')):
            raise RuntimeError('Attachment name must be a single filename.')
        if image and source.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic'):
            raise RuntimeError('Unsupported image extension; use the file flow or prepare a supported image.')
        directory = '/sdcard/Pictures/SOrange' if image else '/sdcard/Download'
        remote = directory + '/' + name
        digest = sha256(source)
        self.shell('mkdir', '-p', directory)
        try:
            exists = self.shell('test', '-e', remote) == ''
        except RuntimeError:
            exists = False
        if exists:
            previous = self.shell('sha256sum', remote).split()[0]
            if previous != digest:
                raise RuntimeError('A different attachment already has this phone filename. Choose a unique --as-name.')
        else:
            self.device('push', str(source), remote, timeout=120)
        remote_digest = self.shell('sha256sum', remote).split()[0]
        if remote_digest != digest:
            raise RuntimeError('Phone attachment checksum mismatch; do not send.')
        result = {'filename': name, 'remote': remote, 'bytes': source.stat().st_size,
                  'sha256': digest, 'reused': exists}
        if image:
            result['mediaScan'] = self.shell('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
                                            '-d', 'file://' + quote(remote, safe='/')).strip()
        self.data['attachment'] = result
        self.save()
        return result

    def input_text(self, text, expected):
        if not text:
            raise RuntimeError('Message is empty.')
        self.expect(expected)
        original = self.shell('settings', 'get', 'secure', 'default_input_method').strip()
        if original in ('', 'null'):
            raise RuntimeError('Original input method is unknown; no text entered.')
        methods = self.shell('ime', 'list', '-s').splitlines()
        if UNICODE_IME not in methods:
            raise RuntimeError('UnicodeIME is not installed; no input method installation attempted.')
        if not self.data.get('originalIme'):
            self.data['originalIme'] = original
            self.save()
        elif original not in (UNICODE_IME, self.data['originalIme']):
            raise RuntimeError('Input method changed outside this session; inspect before entering text.')
        self.shell('ime', 'enable', UNICODE_IME)
        self.shell('ime', 'set', UNICODE_IME)
        if self.shell('settings', 'get', 'secure', 'default_input_method').strip() != UNICODE_IME:
            raise RuntimeError('UnicodeIME selection was not confirmed.')
        for chunk in text_chunks(text):
            self.expect(expected)
            self.shell('input', 'text', chunk)
        return {'enteredCharacters': len(text), 'sent': False, 'restoreImeRequired': True}

    def restore_ime(self):
        original = self.data.get('originalIme')
        current = self.shell('settings', 'get', 'secure', 'default_input_method').strip()
        if not original:
            return {'restored': False, 'reason': 'This session did not change the input method.'}
        if current not in (UNICODE_IME, original):
            raise RuntimeError('Another input method is active; not overwriting an outside change.')
        if current != original:
            self.shell('ime', 'set', original)
        restored = self.shell('settings', 'get', 'secure', 'default_input_method').strip() == original
        if not restored:
            raise RuntimeError('Original input method restoration was not confirmed.')
        return {'restored': True, 'inputMethod': original}


def parser():
    root = argparse.ArgumentParser(description=__doc__)
    root.add_argument('--session', required=True, help='Dedicated local directory for this send')
    root.add_argument('--serial', default=PHONE_1)
    root.add_argument('--adb')
    sub = root.add_subparsers(dest='command', required=True)
    sub.add_parser('probe')
    sub.add_parser('restore-ime')
    stage = sub.add_parser('stage')
    stage.add_argument('file')
    stage.add_argument('--as-name')
    stage.add_argument('--image', action='store_true')
    for name in ('snapshot', 'open', 'tap', 'swipe', 'key', 'text'):
        command = sub.add_parser(name)
        command.add_argument('--tag', default=name)
        command.add_argument('--xml', action='store_true', help='Optional, usually useful only in system picker')
        if name in ('tap', 'swipe', 'key', 'text'):
            command.add_argument('--expect', required=True, help='Observed foreground package or exact Activity')
        if name == 'tap':
            command.add_argument('x', type=int)
            command.add_argument('y', type=int)
        elif name == 'swipe':
            for coordinate in ('x1', 'y1', 'x2', 'y2'):
                command.add_argument(coordinate, type=int)
            command.add_argument('--duration', type=int, default=350)
        elif name == 'key':
            command.add_argument('code', help='Android key code, never used to send without authorization')
        elif name == 'text':
            source = command.add_mutually_exclusive_group(required=True)
            source.add_argument('--text')
            source.add_argument('--text-file')
    return root


def main(argv=None):
    args = parser().parse_args(argv)
    phone = Phone(args.session, args.serial, args.adb)
    if args.command == 'probe':
        result = {'serial': phone.serial, 'endpoint': phone.endpoint, 'adb': phone.adb,
                  'foreground': phone.foreground(),
                  'inputMethod': phone.shell('settings', 'get', 'secure', 'default_input_method').strip()}
    elif args.command == 'stage':
        result = phone.stage(args.file, args.as_name, args.image)
    elif args.command == 'restore-ime':
        result = phone.restore_ime()
    else:
        extra = {}
        if args.command == 'open':
            installed = phone.shell('pm', 'list', 'packages', 'com.tencent.mm').splitlines()
            if 'package:com.tencent.mm' not in installed:
                raise RuntimeError('WeChat is not installed on this phone.')
            phone.shell('monkey', '-p', 'com.tencent.mm', '-c', 'android.intent.category.LAUNCHER', '1')
        elif args.command == 'text':
            text = Path(args.text_file).read_text() if args.text_file else args.text
            extra = phone.input_text(text, args.expect)
        elif args.command in ('tap', 'swipe', 'key'):
            phone.expect(args.expect)
            if args.command == 'tap':
                phone.shell('input', 'tap', args.x, args.y)
            elif args.command == 'swipe':
                phone.shell('input', 'swipe', args.x1, args.y1, args.x2, args.y2, args.duration)
            else:
                phone.shell('input', 'keyevent', args.code)
        result = {**extra, **phone.snapshot(args.tag, args.xml, settle=0 if args.command == 'snapshot' else 0.7)}
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, OSError, ValueError, subprocess.TimeoutExpired, ET.ParseError) as error:
        print(json.dumps({'ok': False, 'error': str(error)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
