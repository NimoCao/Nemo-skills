"""Locate and transfer portable blog sources without copying machine credentials."""
import datetime as dt
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tempfile


HERE = Path(__file__).resolve().parent
KINDS = frozenset(('articles', 'notes', 'works', 'ai'))
FIXED_FILES = ('content/manifest.json', 'content/site.json', 'content/about.md',
               'blog_cli/theme/shell.html', 'blog_cli/theme/templates.html')
STATE_KEYS = ('last_build_sha256', 'last_published_sha256', 'last_published_at')


class WorkspaceError(Exception):
    """A user-facing failure whose message contains no private source paths."""


def _absolute(value):
    try:
        return Path(value).expanduser().resolve()
    except (OSError, RuntimeError, TypeError, ValueError):
        raise WorkspaceError('工作区路径无效。') from None


def config_dir():
    """Return the per-machine configuration directory without creating it."""
    configured = os.environ.get('NEMO_CONFIG_DIR')
    if configured:
        return _absolute(configured)
    if sys.platform == 'win32':
        base = os.environ.get('APPDATA')
        return _absolute(Path(base) / 'nemo' if base else Path.home() / 'AppData/Roaming/nemo')
    base = os.environ.get('XDG_CONFIG_HOME')
    return _absolute(Path(base) / 'nemo' if base else Path.home() / '.config/nemo')


def _read_json(path, description):
    try:
        value = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, UnicodeError, ValueError):
        raise WorkspaceError(description + '无法读取或格式无效。') from None
    if not isinstance(value, dict):
        raise WorkspaceError(description + '必须是 JSON 对象。')
    return value


def read_config():
    """Read the saved project selection; never read deployment authorization."""
    path = config_dir() / 'project.json'
    if not path.exists() and not path.is_symlink():
        return {}
    value = _read_json(path, '本机工作区配置')
    if not isinstance(value.get('project'), str) or not value['project'].strip():
        raise WorkspaceError('本机工作区配置缺少有效的 project 路径。')
    return value


def _within(path, parent):
    return path == parent or parent in path.parents


def _source_file(root, relative):
    """Require real regular files and reject symlinks in every selected component."""
    path = root
    try:
        for component in PurePosixPath(relative).parts:
            path = path / component
            if path.is_symlink():
                raise WorkspaceError('工作区源文件或目录不能是符号链接。')
        if not path.is_file() or not _within(path.resolve(), root):
            raise WorkspaceError('工作区缺少必需文件：' + relative)
    except (OSError, RuntimeError, ValueError):
        raise WorkspaceError('无法检查工作区源文件。') from None
    return path


def _manifest_file(entry):
    if not isinstance(entry, dict) or not isinstance(entry.get('file'), str):
        raise WorkspaceError('manifest.json 中的内容文件无效。')
    name = entry['file']
    parts = name.split('/')
    if ('\\' in name or '\x00' in name or len(parts) < 2
            or any(part in ('', '.', '..') for part in parts)
            or parts[0] not in KINDS or not name.endswith('.md')
            or PurePosixPath(name).is_absolute()
            or any(':' in part for part in parts)):
        raise WorkspaceError('内容文件必须是受支持内容目录内的 Markdown 文件，不能越过目录。')
    if entry.get('kind') is not None and entry['kind'] != parts[0]:
        raise WorkspaceError('内容类型与文件所在目录不一致。')
    return 'content/' + name


def _selected_files(root):
    paths = {name: _source_file(root, name) for name in FIXED_FILES}
    manifest = _read_json(paths['content/manifest.json'], 'manifest.json')
    if manifest.get('version') != 1 or not isinstance(manifest.get('entries'), list):
        raise WorkspaceError('manifest.json 格式或版本无效。')
    _read_json(paths['content/site.json'], 'site.json')
    for entry in manifest['entries']:
        relative = _manifest_file(entry)
        paths[relative] = _source_file(root, relative)
    return paths


def validate_project(root):
    """Validate the selected source files, including all manifest references."""
    root = _absolute(root)
    _selected_files(root)
    return root


def resolve_project(explicit=None, legacy=None):
    """Select explicit path, environment, saved selection, then a valid legacy root."""
    if explicit is not None:
        if not str(explicit).strip():
            raise WorkspaceError('显式指定的工作区路径不能为空。')
        return validate_project(explicit)
    environment = os.environ.get('NEMO_PROJECT')
    if environment:
        return validate_project(environment)
    saved = read_config()
    if saved:
        return validate_project(saved['project'])
    if legacy is not None:
        return validate_project(legacy)
    raise WorkspaceError('尚未选择博客工作区；请先使用 nemo init 或指定 --project。')


def save_project(path):
    """Save a canonical local selection outside the source workspace."""
    root = validate_project(path)
    directory = config_dir()
    if _within(directory, root):
        raise WorkspaceError('本机配置目录必须位于博客工作区之外。')
    temporary = None
    try:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if os.name != 'nt':
            os.chmod(directory, 0o700)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=directory,
                                         prefix='.project-', delete=False) as handle:
            temporary = Path(handle.name)
            json.dump({'project': str(root)}, handle, ensure_ascii=False, indent=2)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, directory / 'project.json')
    except OSError:
        raise WorkspaceError('无法保存本机工作区配置。') from None
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return root


def seed_dir():
    """Find the seed bundled beside scripts in an installed Skill."""
    for ancestor in (HERE, *HERE.parents):
        candidate = ancestor / 'assets/workspace'
        if candidate.exists() or candidate.is_symlink():
            return validate_project(candidate)
    raise WorkspaceError('安装包缺少工作区模板；请重新安装 Skill，或用 --from 指定来源。')


def _state(root):
    path = root / '.nemo-state.json'
    if not path.exists() and not path.is_symlink():
        return {}
    _source_file(root, '.nemo-state.json')
    source = _read_json(path, '构建状态')
    result = {}
    for key in STATE_KEYS:
        if key not in source:
            continue
        value = source[key]
        if not isinstance(value, str):
            raise WorkspaceError('构建状态中的指纹或发布时间无效。')
        if key.endswith('_sha256') and not re.fullmatch(r'[0-9a-fA-F]{64}', value):
            raise WorkspaceError('构建状态中的指纹无效。')
        if key == 'last_published_at':
            try:
                dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
            except ValueError:
                raise WorkspaceError('构建状态中的发布时间无效。') from None
        result[key] = value
    return result


def _copy_project(source, destination):
    source = validate_project(source)
    paths = _selected_files(source)
    state = _state(source)
    try:
        original_target = Path(destination).expanduser().absolute()
        if original_target.exists() or original_target.is_symlink():
            raise WorkspaceError('目标目录已存在；请选择一个新目录。')
        target = _absolute(original_target)
        if _within(target, source) or _within(source, target):
            raise WorkspaceError('来源与目标目录不能相互包含。')
    except (OSError, RuntimeError, TypeError, ValueError):
        raise WorkspaceError('目标工作区路径无效。') from None
    stage = None
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        stage = Path(tempfile.mkdtemp(prefix='.nemo-workspace-', dir=target.parent))
        for relative in paths:
            source_path = _source_file(source, relative)
            copied = stage / relative
            copied.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source_path, copied)
        (stage / '.nemo-state.json').write_text(
            json.dumps(state, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        validate_project(stage)
        if target.exists() or target.is_symlink():
            raise WorkspaceError('目标目录已存在；请选择一个新目录。')
        stage.rename(target)
        return target
    except (OSError, UnicodeError):
        raise WorkspaceError('无法创建工作区；没有写入不完整的目标目录。') from None
    finally:
        if stage is not None and stage.exists():
            shutil.rmtree(stage)


def init_project(destination, source=None):
    """Create a workspace from an explicit source or the installed Skill seed."""
    return _copy_project(source if source is not None else seed_dir(), destination)


def export_project(root, destination):
    """Export all manifest content, including drafts, without machine settings."""
    return _copy_project(root, destination)
