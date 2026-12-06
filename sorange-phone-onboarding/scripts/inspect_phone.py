#!/usr/bin/env python3
"""Read-only onboarding facts for one explicitly identified Android handset."""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess


DEFAULT_ADB = Path.home() / '.local/share/talentcontrol-android-sdk/platform-tools/adb'
IME = 'io.appium.settings/.UnicodeIME'
SETTINGS = {
    'system': ['screen_brightness', 'screen_brightness_mode', 'screen_off_timeout',
               'volume_system', 'volume_ring', 'volume_music', 'volume_alarm',
               'volume_notification', 'volume_dtmf', 'volume_voice'],
    'global': ['stay_on_while_plugged_in', 'zen_mode'],
    'secure': ['default_input_method', 'enabled_input_methods'],
}
PROPERTIES = ['ro.serialno', 'ro.boot.serialno', 'ro.product.model',
              'ro.product.manufacturer', 'ro.build.version.release',
              'ro.build.version.sdk', 'ro.build.version.security_patch',
              'ro.build.fingerprint']


def audio_summary(text):
    streams = {}
    for block in re.finditer(r'^- (STREAM_\w+)[^\n]*\n(.*?)(?=^- STREAM_|\Z)', text, re.M | re.S):
        body = block.group(2)
        muted = re.search(r'^\s+Muted:\s*(true|false)', body, re.M)
        current = re.search(r'^\s+Current:\s*(.*)', body, re.M)
        streams[block.group(1)] = {
            'muted': muted.group(1) == 'true' if muted else None,
            'current': current.group(1).strip() if current else None,
        }
    return streams


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True, help='Expected hardware ro.serialno, not an IP')
    parser.add_argument('--transport', required=True, help='Current exact adb devices transport')
    parser.add_argument('--adb', help='Explicit existing adb executable')
    parser.add_argument('--out', required=True, type=Path, help='New absolute private JSON path')
    args = parser.parse_args()
    if not args.out.is_absolute() or args.out.exists():
        parser.error('--out must be an absolute path that does not already exist')
    adb = args.adb or (str(DEFAULT_ADB) if DEFAULT_ADB.is_file() else shutil.which('adb'))
    if not adb:
        parser.error('ADB not found; select the existing phone node executable with --adb')
    errors = []

    def read(label, *argv, required=False):
        try:
            result = subprocess.run([adb, '-s', args.transport, *argv],
                                    capture_output=True, text=True, timeout=15, check=True)
            return result.stdout.strip()
        except (subprocess.SubprocessError, OSError) as error:
            errors.append({'step': label, 'error': type(error).__name__})
            if required:
                raise RuntimeError('Required device identity read failed: ' + label) from None
            return ''

    if read('connection', 'get-state', required=True) != 'device':
        raise RuntimeError('The selected transport is not an authorized online device')
    raw = read('properties', 'shell', 'getprop', required=True)
    properties = dict(re.findall(r'^\[([^]]+)\]: \[(.*)\]$', raw, re.M))
    serial_property = 'ro.serialno' if properties.get('ro.serialno') else 'ro.boot.serialno'
    if properties.get(serial_property) != args.serial:
        raise RuntimeError('Hardware serial mismatch; no phone settings or installation were changed')

    settings = {}
    for namespace, keys in SETTINGS.items():
        for key in keys:
            value = read(namespace + '.' + key, 'shell', 'settings', 'get', namespace, key)
            settings[namespace + '.' + key] = None if value in ('', 'null') else value
    ime_list = read('input-methods', 'shell', 'ime', 'list', '-a', '-s').splitlines()
    package = read('ime-package', 'shell', 'dumpsys', 'package', 'io.appium.settings')
    version = re.search(r'\bversionName=([^\s]+)', package)
    code = re.search(r'\bversionCode=(\d+)', package)
    power = read('power', 'shell', 'dumpsys', 'power')
    audio = audio_summary(read('audio', 'shell', 'dumpsys', 'audio'))
    displays = read('displays', 'shell', 'dumpsys', 'display')
    geometry = {key: read(key, 'shell', 'wm', key) for key in ['size', 'density']}
    if read('final-identity', 'shell', 'getprop', serial_property, required=True) != args.serial:
        raise RuntimeError('Transport identity changed during inspection; discard these observations')

    report = {
        'schemaVersion': 1, 'observedAt': datetime.now(timezone.utc).isoformat(),
        'readOnly': True, 'serialNumber': args.serial, 'transport': args.transport,
        'adbExecutable': str(adb),
        'properties': {key: properties.get(key) for key in PROPERTIES},
        'geometry': geometry, 'settings': settings,
        'inputMethod': {'available': ime_list, 'unicodeImeInstalled': IME in ime_list,
            'unicodeImeEnabled': IME in (settings.get('secure.enabled_input_methods') or '').split(':'),
            'packageVersion': version.group(1) if version else None,
            'packageVersionCode': int(code.group(1)) if code else None},
        'audioStreams': audio,
        'power': dict(re.findall(r'\b(mWakefulness|mIsPowered|mPlugType|mStayOn)=(\w+)', power)),
        'brightnessConfiguration': [line.strip() for line in displays.splitlines()
            if re.search(r'mScreenBrightnessRangeMinimum|config_screenBrightnessSettingMinimum', line)],
        'virtualScreenCapability': 'not_tested_requires_existing_product_control_path',
        'cloudRegistration': 'not_tested', 'errors': errors,
    }
    args.out.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    with os.fdopen(os.open(args.out, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as output:
        json.dump(report, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print(json.dumps({'report': str(args.out), 'serialNumber': args.serial,
        'android': properties.get('ro.build.version.release'),
        'inputMethod': report['inputMethod'], 'readErrors': len(errors)}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except RuntimeError as error:
        raise SystemExit(str(error)) from None
