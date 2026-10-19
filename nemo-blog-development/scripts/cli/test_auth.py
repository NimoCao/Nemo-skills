"""Portable authentication checks with fake keys and no network or real keychain."""
import contextlib
import io
import json
import os
from pathlib import Path
import stat
import tempfile
import types
import unittest
from unittest.mock import Mock, patch
import warnings

import auth


FAKE = {'access_key_id': 'test-id', 'access_key_secret': 'test-secret-never-display'}
LEGACY_READ = auth._legacy_password


class AuthTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.directory = Path(self.temporary.name) / 'private'
        self.env = patch.dict(os.environ, {'NEMO_CONFIG_DIR': str(self.directory)}, clear=True)
        self.env.start()
        self.keyring = Mock()
        self.keyring.get_password.return_value = None
        self.ring_patch = patch('auth._keyring', return_value=self.keyring)
        self.ring_patch.start()
        self.legacy_patch = patch('auth._legacy_password', return_value=None)
        self.legacy = self.legacy_patch.start()

    def tearDown(self):
        auth.configure_project(None)
        self.legacy_patch.stop()
        self.ring_patch.stop()
        self.env.stop()
        self.temporary.cleanup()

    def file_login(self, value=FAKE):
        with patch('auth.check_access') as check, contextlib.redirect_stdout(io.StringIO()):
            auth.login(io.StringIO(json.dumps(value)), storage='file')
        check.assert_called_once_with(value)

    def test_explicit_environment_takes_priority_without_reading_local_stores(self):
        self.keyring.get_password.return_value = json.dumps({'access_key_id': 'old', 'access_key_secret': 'old'})
        with patch.dict(os.environ, {'NEMO_ACCESS_KEY_ID': FAKE['access_key_id'], 'NEMO_ACCESS_KEY_SECRET': FAKE['access_key_secret']}):
            self.assertEqual(auth.credentials(), FAKE)
        self.keyring.get_password.assert_not_called()
        self.legacy.assert_not_called()
        self.assertFalse(self.directory.exists())

    def test_partial_or_empty_environment_fails_closed(self):
        self.keyring.get_password.return_value = json.dumps(FAKE)
        for variables in ({'NEMO_ACCESS_KEY_ID': 'test-id'}, {'NEMO_SECURITY_TOKEN': 'temporary-token'},
                          {'NEMO_ACCESS_KEY_ID': 'test-id', 'NEMO_ACCESS_KEY_SECRET': ''}):
            with self.subTest(variables=tuple(variables)), patch.dict(os.environ, variables), self.assertRaises(auth.AuthError):
                auth.credentials()
        self.keyring.get_password.assert_not_called()
        self.legacy.assert_not_called()

    def test_file_login_validates_before_saving_and_uses_private_permissions(self):
        self.file_login()
        self.assertEqual(auth.credentials(), FAKE)
        self.assertEqual(json.loads((self.directory / 'auth.json').read_text()), {'storage': 'file'})
        if os.name == 'posix':
            self.assertEqual(stat.S_IMODE(self.directory.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE((self.directory / 'credentials.json').stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE((self.directory / 'auth.json').stat().st_mode), 0o600)
        self.keyring.set_password.assert_not_called()

    def test_invalid_login_preserves_previous_credentials_and_selection(self):
        self.file_login()
        before = {item.name: item.read_bytes() for item in self.directory.iterdir()}
        with patch('auth.check_access', side_effect=auth.AuthError('认证权限不符。')), self.assertRaises(auth.AuthError):
            auth.login(io.StringIO(json.dumps({'access_key_id': 'new-id', 'access_key_secret': 'new-secret'})), storage='file')
        self.assertEqual({item.name: item.read_bytes() for item in self.directory.iterdir()}, before)
        self.keyring.set_password.assert_not_called()

    def test_invalid_json_unknown_fields_and_bad_values_never_reach_sdk_or_store(self):
        cases = ['not JSON', '[]', json.dumps({**FAKE, 'other': 'unrecognized'}),
                 json.dumps({'access_key_id': 'id', 'access_key_secret': 123}),
                 json.dumps({'access_key_id': 'id', 'access_key_secret': 'secret\nvalue'}),
                 'x' * (auth._MAX_JSON + 1)]
        with patch('auth.check_access') as check:
            for payload in cases:
                with self.subTest(case=len(payload)), self.assertRaises(auth.AuthError):
                    auth.login(io.StringIO(payload), storage='file')
            check.assert_not_called()
        self.assertFalse(self.directory.exists())

    def test_interactive_login_hides_all_fields_and_omits_empty_optional_token(self):
        with (patch('auth.getpass.getpass', side_effect=[FAKE['access_key_id'], FAKE['access_key_secret'], '']) as hidden,
              patch('auth.check_access') as check, contextlib.redirect_stdout(io.StringIO()) as output):
            auth.login(storage='keyring')
        self.assertEqual(hidden.call_count, 3)
        check.assert_called_once_with(FAKE)
        self.keyring.set_password.assert_called_once_with(auth.SERVICE, auth.USERNAME, json.dumps(FAKE))
        self.assertNotIn(FAKE['access_key_secret'], output.getvalue())
        self.assertEqual(json.loads((self.directory / 'auth.json').read_text()), {'storage': 'keyring'})

    def test_interactive_login_refuses_echo_fallback(self):
        def unavailable(prompt):
            warnings.warn('Cannot control echo', auth.getpass.GetPassWarning)
        with (patch('auth.getpass.getpass', side_effect=unavailable), patch('auth.check_access') as check,
              self.assertRaisesRegex(auth.AuthError, '--stdin')):
            auth.login()
        check.assert_not_called()
        self.assertFalse(self.directory.exists())

    @unittest.skipUnless(os.name == 'posix', 'POSIX permissions')
    def test_unsafe_file_directory_and_symlink_are_rejected(self):
        self.file_login()
        path = self.directory / 'credentials.json'
        path.chmod(0o644)
        with self.assertRaises(auth.AuthError):
            auth.credentials()
        path.chmod(0o600)
        self.directory.chmod(0o755)
        with self.assertRaises(auth.AuthError):
            auth.credentials()
        self.directory.chmod(0o700)
        secret = self.directory / 'other.json'
        path.rename(secret)
        path.symlink_to(secret)
        with self.assertRaises(auth.AuthError):
            auth.credentials()
        path.unlink()
        secret.rename(path)
        renamed = self.directory.with_name('renamed')
        self.directory.rename(renamed)
        self.directory.symlink_to(renamed, target_is_directory=True)
        with self.assertRaises(auth.AuthError):
            auth.credentials()

    def test_config_cannot_be_written_inside_blog_project(self):
        with (patch.dict(os.environ, {'NEMO_CONFIG_DIR': str(auth._PROJECT_ROOT / '.test-credentials-forbidden')}),
              patch('auth.check_access'), self.assertRaisesRegex(auth.AuthError, '项目之外')):
            auth.login(io.StringIO(json.dumps(FAKE)), storage='file')
        self.assertFalse((auth._PROJECT_ROOT / '.test-credentials-forbidden').exists())

    def test_selected_external_project_also_blocks_embedded_credentials(self):
        project = Path(self.temporary.name) / 'content-project'
        project.mkdir()
        auth.configure_project(project)
        with (patch.dict(os.environ, {'NEMO_CONFIG_DIR': str(project / 'private')}),
              patch('auth.check_access'), self.assertRaisesRegex(auth.AuthError, '项目之外')):
            auth.login(io.StringIO(json.dumps(FAKE)), storage='file')
        self.assertFalse((project / 'private').exists())

    def test_unselected_credential_file_is_ignored(self):
        self.directory.mkdir(mode=0o700)
        file = self.directory / 'credentials.json'
        file.write_text(json.dumps(FAKE))
        file.chmod(0o600)
        with self.assertRaisesRegex(auth.AuthError, '尚未配置'):
            auth.credentials()

    def test_legacy_keychain_only_read_without_selection_marker(self):
        self.legacy.return_value = json.dumps(FAKE)
        self.assertEqual(auth.credentials(), FAKE)
        self.legacy.assert_called_once_with()
        self.legacy.reset_mock()
        self.directory.mkdir(mode=0o700)
        auth._private_write(self.directory / 'auth.json', {'storage': 'keyring'})
        with self.assertRaises(auth.AuthError):
            auth.credentials()
        self.legacy.assert_not_called()

    def test_legacy_keychain_capture_never_forwards_secret_output(self):
        result = types.SimpleNamespace(returncode=0, stdout=json.dumps(FAKE) + '\n', stderr='')
        with (patch('auth.sys.platform', 'darwin'), patch('auth.subprocess.run', return_value=result) as run,
              contextlib.redirect_stdout(io.StringIO()) as output):
            self.assertEqual(json.loads(LEGACY_READ()), FAKE)
        self.assertEqual(output.getvalue(), '')
        self.assertTrue(run.call_args.kwargs['capture_output'])
        self.assertNotIn(FAKE['access_key_secret'], ' '.join(run.call_args.args[0]))

    def test_logout_removes_stores_and_blocks_legacy_fallback_even_with_env(self):
        self.file_login()
        self.keyring.get_password.return_value = json.dumps(FAKE)
        with patch.dict(os.environ, {'NEMO_ACCESS_KEY_ID': 'incomplete-env'}), contextlib.redirect_stdout(io.StringIO()):
            auth.logout()
        self.keyring.delete_password.assert_called_once_with(auth.SERVICE, auth.USERNAME)
        self.assertFalse((self.directory / 'credentials.json').exists())
        self.assertEqual(json.loads((self.directory / 'auth.json').read_text()), {'storage': 'logged_out'})
        self.legacy.return_value = json.dumps(FAKE)
        self.legacy.reset_mock()
        with self.assertRaisesRegex(auth.AuthError, '已退出'):
            auth.credentials()
        self.legacy.assert_not_called()

    def test_status_and_sdk_errors_do_not_expose_credentials(self):
        self.file_login()
        fake_bucket = Mock()
        fake_bucket.get_bucket_info.side_effect = RuntimeError('request contained ' + FAKE['access_key_secret'])
        with patch('auth.bucket', return_value=fake_bucket), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertFalse(auth.status(check=True))
        self.assertNotIn(FAKE['access_key_secret'], output.getvalue())
        self.assertNotIn(FAKE['access_key_id'], output.getvalue())
        self.assertIn('无法验证', output.getvalue())

    def test_bucket_uses_fixed_production_destination_and_v4_for_sts(self):
        sdk = Mock()
        with patch('auth.importlib.import_module', return_value=sdk):
            auth.bucket(FAKE)
            sdk.AuthV4.assert_called_once_with(FAKE['access_key_id'], FAKE['access_key_secret'])
            sdk.Bucket.assert_called_once_with(sdk.AuthV4.return_value, auth.ENDPOINT, 'nemocao-web', region='cn-hongkong', connect_timeout=20)
            auth.bucket({**FAKE, 'security_token': 'temporary-test-token'})
            sdk.StsAuth.assert_called_once_with(FAKE['access_key_id'], FAKE['access_key_secret'], 'temporary-test-token', auth_version='v4')

    def test_permission_check_rejects_wrong_owner_region_and_acls(self):
        for owner, region, name, bucket_acl, object_acl in [
            ('wrong-owner', auth.LOCATION, auth.BUCKET, 'private', 'public-read'),
            (auth.OWNER, 'oss-cn-shanghai', auth.BUCKET, 'private', 'public-read'),
            (auth.OWNER, auth.LOCATION, 'other-bucket', 'private', 'public-read'),
            (auth.OWNER, auth.LOCATION, auth.BUCKET, 'public-read', 'public-read'),
            (auth.OWNER, auth.LOCATION, auth.BUCKET, 'private', 'private'),
        ]:
            selected = Mock()
            selected.get_bucket_info.return_value = types.SimpleNamespace(owner=types.SimpleNamespace(id=owner), location=region, name=name)
            selected.get_bucket_acl.return_value = types.SimpleNamespace(acl=bucket_acl)
            selected.get_object_acl.return_value = types.SimpleNamespace(acl=object_acl)
            with self.subTest(owner=owner, region=region, bucket_acl=bucket_acl, object_acl=object_acl), patch('auth.bucket', return_value=selected), self.assertRaises(auth.AuthError):
                auth.check_access(FAKE)
            selected.put_object.assert_not_called()


if __name__ == '__main__':
    unittest.main()
