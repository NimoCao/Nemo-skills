#!/usr/bin/env python3
"""Install the bundled Nemo CLI without machine-specific source paths."""
import argparse
import os
from pathlib import Path
import shlex
import subprocess
import sys
import venv


SKILL = Path(__file__).resolve().parent.parent
CLI = SKILL / 'scripts/cli'
MARKER = '# Nemo CLI managed launcher'


def legacy_launcher(text):
    lines = text.strip().splitlines()
    if len(lines) != 2 or lines[0] != '#!/bin/sh':
        return False
    try:
        parts = shlex.split(lines[1])
        return (len(parts) == 4 and parts[0] == 'exec'
                and Path(parts[1]).name.startswith('python')
                and Path(parts[2]).parts[-2:] == ('blog_cli', 'nemo.py')
                and parts[3] == '$@')
    except ValueError:
        return False


def install(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', type=Path, help='Use an existing blog source directory')
    parser.add_argument('--bin-dir', type=Path, help='Command installation directory')
    parser.add_argument('--offline', action='store_true', help='Skip dependency downloads; local content commands remain available')
    args = parser.parse_args(argv)
    if sys.version_info < (3, 9):
        parser.error('Python 3.9 or newer is required.')
    env = SKILL / '.venv'
    python = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    if not python.is_file():
        venv.EnvBuilder(with_pip=not args.offline, system_site_packages=args.offline).create(env)
    if not args.offline:
        # A previously offline venv may not have pip yet.
        subprocess.run([str(python), '-m', 'ensurepip', '--upgrade'], check=True, stdout=subprocess.DEVNULL)
        subprocess.run([str(python), '-m', 'pip', '--disable-pip-version-check', 'install',
                        '-r', str(SKILL / 'requirements.txt')], check=True)
    sys.path.insert(0, str(CLI))
    import workspace
    if args.project:
        project = workspace.save_project(args.project)
    elif (workspace.config_dir() / 'project.json').exists() or os.environ.get('NEMO_PROJECT'):
        project = workspace.resolve_project()
    else:
        if os.name == 'nt':
            project = Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData/Local')) / 'nemo/blog'
        else:
            project = Path(os.environ.get('XDG_DATA_HOME', Path.home() / '.local/share')) / 'nemo/blog'
        if project.exists():
            workspace.validate_project(project)
        else:
            workspace.init_project(project)
        workspace.save_project(project)
    if args.bin_dir:
        bindir = args.bin_dir.expanduser().resolve()
    elif os.name == 'nt':
        bindir = Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData/Local')) / 'nemo/bin'
    else:
        bindir = Path.home() / '.local/bin'
    bindir.mkdir(parents=True, exist_ok=True)
    target = bindir / ('nemo.cmd' if os.name == 'nt' else 'nemo')
    if target.is_symlink():
        raise RuntimeError('Command path is a symlink; choose another --bin-dir.')
    if target.exists():
        old = target.read_text('utf-8')
        if MARKER not in old and not legacy_launcher(old):
            raise RuntimeError('Another nemo command exists; choose another --bin-dir.')
    if os.name == 'nt':
        text = '@echo off\r\nrem ' + MARKER + '\r\n"' + str(python).replace('%', '%%') + '" "' + str(CLI / 'nemo.py').replace('%', '%%') + '" %*\r\n'
    else:
        text = '#!/bin/sh\n' + MARKER + '\nexec ' + shlex.quote(str(python)) + ' ' + shlex.quote(str(CLI / 'nemo.py')) + ' "$@"\n'
    target.write_text(text, encoding='utf-8')
    if os.name != 'nt':
        target.chmod(0o755)
    print('Installed Nemo CLI: ' + str(target))
    print('Blog source: ' + str(project))
    print('Add this directory to PATH if needed: ' + str(bindir))
    print('Next: nemo auth login; nemo doctor --check-auth; nemo publish --dry-run')
    if args.offline:
        print('Offline installation: publishing needs oss2; rerun installer without --offline when online.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(install())
    except Exception:
        # Dependency tooling may carry environment credentials in its exception.
        print('Installation incomplete. Check Python/venv, network, target directory, or use --project/--bin-dir.', file=sys.stderr)
        raise SystemExit(1)
