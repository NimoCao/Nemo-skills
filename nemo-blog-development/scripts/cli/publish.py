"""Narrow deployment: existing index.html only; credentials stay on this device."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import sys
import urllib.request
import uuid


class PublishError(RuntimeError):
    """Safe user-visible deployment error, without SDK request details."""


def publish(root, deployment, state_writer=None, dry_run=False):
    # The adapter creates only the existing production Bucket client.
    bucket = deployment.bucket()
    info = bucket.get_bucket_info()
    if info.owner.id != '1475215374036194' or info.location != 'oss-cn-hongkong':
        raise PublishError('Bucket 身份不符，已停止发布。')
    if bucket.get_bucket_acl().acl != 'private' or bucket.get_object_acl('index.html').acl != 'public-read':
        raise PublishError('Bucket / index.html 权限与现有部署不符，已停止发布。')
    path = root / 'output/blog-deploy/index.html'
    payload = path.read_bytes()  # Immutable snapshot used for upload and verification.
    digest = hashlib.sha256(payload).hexdigest()
    old = bucket.get_object('index.html').read()
    state_path = root / '.nemo-state.json'
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    baseline = state.get('last_published_sha256')
    if old != payload and (not baseline or hashlib.sha256(old).hexdigest() != baseline):
        raise PublishError('线上版本已更新或缺少发布基线，已停止覆盖。请从持有最新源码的电脑运行 nemo workspace export <目录>，传输后用 nemo init <新目录> --from <导出目录> 导入。')
    if dry_run:
        print('账号、香港 Bucket 和文件权限核对通过。')
        print('将更新：nemocao-web/index.html（' + str(len(payload)) + ' 字节）')
        print('线上文件与构建结果' + ('相同，无需上传。' if old == payload else '不同；此检查未上传。'))
        return
    if old != payload:
        backup = root / '.nemo-backups/remote'
        backup.mkdir(parents=True, exist_ok=True)
        (backup / (dt.datetime.now().strftime('%Y%m%d-%H%M%S-%f') + '.html')).write_bytes(old)
        for item in sorted(backup.glob('*.html'))[:-10]:
            item.unlink()
        # Recheck after the local backup too; OSS PutObject has no If-Match support.
        # This narrows the race window, but callers must still serialize publications.
        if bucket.get_object('index.html').read() != old:
            raise PublishError('备份期间线上版本已变化，已停止上传。请接收最新源码后再发布。')
        bucket.put_object('index.html', payload, headers={
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'x-oss-object-acl': 'public-read',
        })
    if hashlib.sha256(bucket.get_object('index.html').read()).hexdigest() != digest:
        raise PublishError('OSS 文件核对失败；请运行 nemo status --live。')
    for domain in ('nemocao.com', 'www.nemocao.com'):
        request = urllib.request.Request(f'https://{domain}/?nemo-check={uuid.uuid4().hex}',
                                         headers={'Cache-Control': 'no-cache'})
        with urllib.request.urlopen(request, timeout=60) as response:
            if response.status != 200 or hashlib.sha256(response.read()).hexdigest() != digest:
                raise PublishError(domain + ' HTTPS 内容核对失败；请运行 nemo status --live。')
    state.update(last_published_sha256=digest, last_published_at=dt.datetime.now().astimezone().isoformat())
    if state_writer:
        state_writer(state_path, state)
    else:
        temporary = state_path.with_suffix('.tmp')
        temporary.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n')
        temporary.replace(state_path)
    print('发布完成，两个域名的 HTTPS 内容已核对。')
    print('https://nemocao.com')


if __name__ == '__main__':
    try:
        import auth
        publish(Path(sys.argv[1]), auth, dry_run='--dry-run' in sys.argv[2:])
    except PublishError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except Exception:
        # SDK/Keychain exceptions can carry request data; keep them out of chat/logs.
        print('发布或验证失败；未更改 DNS、证书或 Bucket 配置。若已上传文件，线上可能已更新，请用 nemo status --live 核对。', file=sys.stderr)
        sys.exit(1)
