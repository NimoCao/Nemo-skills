"""Portable Nemo publication credentials; never use unrelated Alibaba defaults."""
import getpass
import importlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import warnings


SERVICE = 'codex.nemo.aliyun.accesskey'
USERNAME = 'nemo-blog-deployment'
OWNER = '1475215374036194'
LOCATION = 'oss-cn-hongkong'
REGION = 'cn-hongkong'
ENDPOINT = 'https://oss-cn-hongkong.aliyuncs.com'
BUCKET = 'nemocao-web'
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
_configured_project = None
_MAX_JSON = 32768
_ENV_KEYS = {
    'access_key_id': 'NEMO_ACCESS_KEY_ID',
    'access_key_secret': 'NEMO_ACCESS_KEY_SECRET',
    'security_token': 'NEMO_SECURITY_TOKEN',
}


class AuthError(Exception):
    """A safe user-facing error; messages never contain supplied credentials."""


def configure_project(root):
    """Let the CLI protect its explicitly selected source workspace from auth writes."""
    global _configured_project
    try:
        _configured_project = Path(root).expanduser().resolve() if root is not None else None
    except (OSError, RuntimeError, TypeError, ValueError):
        raise AuthError('博客工作区路径无效；请检查 --project。') from None


def _project_roots():
    roots = {_PROJECT_ROOT}
    if _configured_project is not None:
        roots.add(_configured_project)
    environment = os.environ.get('NEMO_PROJECT')
    if environment:
        try:
            roots.add(Path(environment).expanduser().resolve())
        except (OSError, RuntimeError, ValueError):
            raise AuthError('博客工作区路径无效；请检查 NEMO_PROJECT。') from None
    try:
        import workspace
        roots.add(workspace.resolve_project(legacy=_PROJECT_ROOT))
    except Exception:
        # Authentication management must also work before a workspace is selected.
        pass
    return roots


def _validate(value):
    allowed = set(_ENV_KEYS)
    if not isinstance(value, dict) or set(value) - allowed:
        raise AuthError('认证 JSON 只能包含 access_key_id、access_key_secret 和可选的 security_token。')
    if not {'access_key_id', 'access_key_secret'} <= set(value):
        raise AuthError('认证信息不完整；请同时提供 AccessKey ID 和 Secret，再运行 nemo auth login。')
    for item in value.values():
        if not isinstance(item, str) or not item or len(item) > 16384 or any(c.isspace() or ord(c) < 32 for c in item):
            raise AuthError('认证字段不能为空、包含空白或控制字符；请重新运行 nemo auth login。')
    return {key: value[key] for key in _ENV_KEYS if key in value}


def _decode(payload):
    try:
        if isinstance(payload, bytes):
            payload = payload.decode('utf-8')
        if not isinstance(payload, str) or len(payload) > _MAX_JSON:
            raise ValueError
        return _validate(json.loads(payload))
    except AuthError:
        raise
    except (ValueError, UnicodeError, TypeError):
        raise AuthError('无法读取认证 JSON；请通过 nemo auth login --stdin 重新配置。') from None


def _config_dir(create=False):
    try:
        configured = os.environ.get('NEMO_CONFIG_DIR')
        if configured:
            raw = Path(configured).expanduser()
        elif sys.platform == 'win32':
            base = os.environ.get('APPDATA')
            raw = Path(base) / 'nemo' if base else Path.home() / 'AppData/Roaming/nemo'
        else:
            base = os.environ.get('XDG_CONFIG_HOME')
            raw = Path(base) / 'nemo' if base else Path.home() / '.config/nemo'
        directory = Path(os.path.abspath(raw))
        resolved = directory.resolve()
    except (OSError, RuntimeError, TypeError, ValueError):
        raise AuthError('认证配置目录无效；请检查 NEMO_CONFIG_DIR。') from None
    if any(resolved == root or root in resolved.parents for root in _project_roots()):
        raise AuthError('认证配置必须保存在博客项目之外；请调整 NEMO_CONFIG_DIR。')
    if directory.is_symlink():
        raise AuthError('认证配置目录不能是符号链接；请调整 NEMO_CONFIG_DIR。')
    if create and not directory.exists():
        try:
            directory.mkdir(mode=0o700, parents=True)
        except OSError:
            raise AuthError('无法创建认证配置目录；请检查 NEMO_CONFIG_DIR。') from None
    if directory.exists():
        try:
            info = directory.lstat()
            if not stat.S_ISDIR(info.st_mode) or (os.name == 'posix' and stat.S_IMODE(info.st_mode) != 0o700):
                raise AuthError('认证配置目录权限必须为 0700；请修正权限后重试。')
        except OSError:
            raise AuthError('无法检查认证配置目录；请检查 NEMO_CONFIG_DIR。') from None
    return directory


def _private_read(path):
    try:
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or (os.name == 'posix' and stat.S_IMODE(info.st_mode) != 0o600):
            raise AuthError('认证配置文件必须是权限为 0600 的普通文件，不能使用符号链接。')
        flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0)
        with os.fdopen(os.open(path, flags), 'r', encoding='utf-8') as handle:
            opened = os.fstat(handle.fileno())
            if ((opened.st_dev, opened.st_ino) != (info.st_dev, info.st_ino)
                    or not stat.S_ISREG(opened.st_mode)
                    or (os.name == 'posix' and stat.S_IMODE(opened.st_mode) != 0o600)):
                raise AuthError('认证配置文件发生变化；请重试。')
            payload = handle.read(_MAX_JSON + 1)
        if len(payload) > _MAX_JSON:
            raise AuthError('认证配置文件过大；请重新运行 nemo auth login。')
        return payload
    except AuthError:
        raise
    except (OSError, UnicodeError):
        raise AuthError('无法安全读取认证配置；请重新运行 nemo auth login。') from None


def _private_write(path, value):
    # Never replace a symlink or an unexpectedly public credential file.
    if path.exists() or path.is_symlink():
        _private_read(path)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            os.chmod(temporary, 0o600)
            json.dump(value, handle, ensure_ascii=False)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except OSError:
        raise AuthError('无法保存认证配置；请检查配置目录权限后重试。') from None
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def _marker(directory):
    path = directory / 'auth.json'
    if not path.exists() and not path.is_symlink():
        return None
    try:
        marker = json.loads(_private_read(path))
        if not isinstance(marker, dict) or set(marker) != {'storage'} or marker['storage'] not in ('keyring', 'file', 'logged_out'):
            raise ValueError
        return marker['storage']
    except (ValueError, TypeError):
        raise AuthError('认证存储配置无效；请重新运行 nemo auth login。') from None


def _keyring(required=False):
    try:
        return importlib.import_module('keyring')
    except Exception:
        if required:
            raise AuthError('系统钥匙串依赖不可用；请安装 CLI 依赖，或使用 nemo auth login --storage file。') from None
        return None


def _legacy_password():
    if sys.platform != 'darwin':
        return None
    try:
        result = subprocess.run(
            ['/usr/bin/security', 'find-generic-password', '-s', SERVICE, '-a', USERNAME, '-w'],
            capture_output=True, text=True, timeout=20, check=False,
        )
        if result.returncode == 44:  # Keychain item not found.
            return None
        if result.returncode:
            raise AuthError('无法读取 macOS 钥匙串；请解锁钥匙串或运行 nemo auth login。')
        return result.stdout.rstrip('\r\n')
    except AuthError:
        raise
    except Exception:
        raise AuthError('无法读取 macOS 钥匙串；请解锁钥匙串或运行 nemo auth login。') from None


def credentials():
    """Resolve explicit Nemo environment, then the explicitly selected local store."""
    if any(name in os.environ for name in _ENV_KEYS.values()):
        return _validate({key: os.environ[name] for key, name in _ENV_KEYS.items() if name in os.environ})
    directory = _config_dir()
    storage = _marker(directory)
    if storage == 'logged_out':
        raise AuthError('Nemo 发布认证已退出；请运行 nemo auth login。')
    if storage == 'file':
        return _decode(_private_read(directory / 'credentials.json'))
    keyring = _keyring(required=storage == 'keyring')
    payload = None
    if keyring is not None:
        try:
            payload = keyring.get_password(SERVICE, USERNAME)
        except Exception:
            if storage == 'keyring':
                raise AuthError('无法读取系统钥匙串；请解锁钥匙串或运行 nemo auth login。') from None
    if payload is None and storage is None:
        payload = _legacy_password()
    if payload is None:
        raise AuthError('尚未配置 Nemo 发布认证；请运行 nemo auth login。')
    return _decode(payload)


def bucket(credential=None):
    """Create only the fixed production Bucket, with lazy optional SDK import."""
    value = credentials() if credential is None else _validate(credential)
    try:
        oss2 = importlib.import_module('oss2')
    except Exception:
        raise AuthError('阿里云 OSS SDK 不可用；请重新安装 Nemo CLI 依赖。') from None
    try:
        if value.get('security_token'):
            authentication = oss2.StsAuth(value['access_key_id'], value['access_key_secret'], value['security_token'], auth_version='v4')
        else:
            authentication = oss2.AuthV4(value['access_key_id'], value['access_key_secret'])
        return oss2.Bucket(authentication, ENDPOINT, BUCKET, region=REGION, connect_timeout=20)
    except Exception:
        raise AuthError('无法初始化 OSS 认证；请检查认证是否有效并重新运行 nemo auth login。') from None


def check_access(credential=None):
    """Validate account, region and existing ACLs before any credential is saved."""
    selected = bucket(credential)
    try:
        info = selected.get_bucket_info()
        if info.owner.id != OWNER or info.location != LOCATION or getattr(info, 'name', BUCKET) != BUCKET:
            raise AuthError('认证账号、Bucket 或地区与 Nemo 正式博客不符；请使用博客部署账号重新登录。')
        if selected.get_bucket_acl().acl != 'private' or selected.get_object_acl('index.html').acl != 'public-read':
            raise AuthError('Bucket 或 index.html 权限与现有博客不符；认证未保存，请核对部署配置。')
    except AuthError:
        raise
    except Exception:
        raise AuthError('无法验证博客发布权限；请检查网络、AccessKey 权限或临时令牌有效期后重试。') from None
    return selected


def login(input_stream=None, storage='keyring'):
    if storage not in ('keyring', 'file'):
        raise AuthError('认证存储必须选择 keyring 或 file。')
    if input_stream is not None:
        try:
            value = _decode(input_stream.read(_MAX_JSON + 1))
        except AuthError:
            raise
        except Exception:
            raise AuthError('无法读取认证输入；请通过 nemo auth login --stdin 提供 JSON。') from None
    else:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('error', getpass.GetPassWarning)
                value = {
                    'access_key_id': getpass.getpass('AccessKey ID（隐藏输入）：'),
                    'access_key_secret': getpass.getpass('AccessKey Secret（隐藏输入）：'),
                }
                token = getpass.getpass('STS Security Token（可选，直接回车跳过）：')
            if token:
                value['security_token'] = token
            value = _validate(value)
        except (EOFError, KeyboardInterrupt):
            raise AuthError('认证输入已取消；未保存任何新认证。') from None
        except getpass.GetPassWarning:
            raise AuthError('当前终端无法隐藏输入；请改用 nemo auth login --stdin 提供认证 JSON。') from None
    check_access(value)
    directory = _config_dir(create=True)
    if storage == 'keyring':
        keyring = _keyring(required=True)
        try:
            keyring.set_password(SERVICE, USERNAME, json.dumps(value))
        except Exception:
            raise AuthError('无法保存到系统钥匙串；请解锁钥匙串，或使用 nemo auth login --storage file。') from None
    else:
        _private_write(directory / 'credentials.json', value)
    _private_write(directory / 'auth.json', {'storage': storage})
    if storage == 'keyring':
        file = directory / 'credentials.json'
        if file.exists() or file.is_symlink():
            _private_read(file)
            file.unlink()
    print('认证已验证并保存到' + ('系统钥匙串。' if storage == 'keyring' else '本机私有配置文件。'))


def status(check=False):
    try:
        value = credentials()
        if check:
            check_access(value)
        print('Nemo 发布认证已配置' + ('，账号、地区及权限核对通过。' if check else '；运行 nemo auth status --check 可验证权限。'))
        return True
    except AuthError as error:
        print(str(error))
        return False


def logout():
    """Disable legacy lookup first, then remove managed stores; ignore env overrides."""
    directory = _config_dir(create=True)
    previous_storage = _marker(directory)
    _private_write(directory / 'auth.json', {'storage': 'logged_out'})
    file = directory / 'credentials.json'
    if file.exists() or file.is_symlink():
        _private_read(file)
        file.unlink()
    keyring = _keyring()
    deleted = False
    if keyring is not None:
        try:
            if keyring.get_password(SERVICE, USERNAME) is not None:
                keyring.delete_password(SERVICE, USERNAME)
            deleted = True
        except Exception:
            pass
    if not deleted and sys.platform == 'darwin':
        try:
            result = subprocess.run(
                ['/usr/bin/security', 'delete-generic-password', '-s', SERVICE, '-a', USERNAME],
                capture_output=True, text=True, timeout=20, check=False,
            )
            if result.returncode not in (0, 44):
                raise OSError
        except Exception:
            raise AuthError('已退出并禁用旧认证回退；钥匙串记录未能删除，请解锁钥匙串后重试 nemo auth logout。') from None
    elif not deleted and (keyring is not None or previous_storage == 'keyring'):
        raise AuthError('已退出并禁用旧认证回退；钥匙串记录未能删除，请解锁钥匙串后重试 nemo auth logout。')
    print('已退出 Nemo 发布认证；环境变量认证请在当前终端单独移除。')
