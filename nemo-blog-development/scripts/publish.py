#!/usr/bin/env python3
"""Compatibility entrypoint. New workflows should use the installed nemo CLI."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / 'cli'))
import nemo

if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['--publish']:
        args = ['publish']
    elif args == ['--verify']:
        args = ['status', '--live']
    elif not args:
        args = ['build']
    raise SystemExit(nemo.main(args))
