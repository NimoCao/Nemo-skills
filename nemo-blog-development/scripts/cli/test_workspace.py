"""Portable project tests use synthetic content and never read real authorization."""
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

import workspace


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name).resolve()
        self.config = self.base / 'machine'
        self.environment = patch.dict(os.environ, {'NEMO_CONFIG_DIR': str(self.config)}, clear=True)
        self.environment.start()
        self.source = self.project(self.base / 'original')

    def tearDown(self):
        self.environment.stop()
        self.temp.cleanup()

    def project(self, root):
        (root / 'content/articles').mkdir(parents=True)
        (root / 'blog_cli/theme').mkdir(parents=True)
        manifest = {'version': 1, 'entries': [
            {'kind': 'articles', 'file': 'articles/public.md', 'status': 'published'},
            {'kind': 'articles', 'file': 'articles/private.md', 'status': 'draft'}]}
        (root / 'content/manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
        (root / 'content/site.json').write_text('{"brand": "Nemo"}', encoding='utf-8')
        (root / 'content/about.md').write_text('关于我。', encoding='utf-8')
        (root / 'content/articles/public.md').write_text('已发布。', encoding='utf-8')
        (root / 'content/articles/private.md').write_text('本地草稿。', encoding='utf-8')
        for name in ('shell.html', 'templates.html'):
            (root / 'blog_cli/theme' / name).write_text('<html>' + name + '</html>', encoding='utf-8')
        return root

    def set_manifest_path(self, path):
        file = self.source / 'content/manifest.json'
        manifest = json.loads(file.read_text(encoding='utf-8'))
        manifest['entries'][0]['file'] = path
        file.write_text(json.dumps(manifest), encoding='utf-8')

    def test_configuration_directory_platforms_and_override(self):
        self.assertEqual(workspace.config_dir(), self.config.resolve())
        with patch.dict(os.environ, {'XDG_CONFIG_HOME': str(self.base / 'xdg')}, clear=True), patch.object(workspace.sys, 'platform', 'linux'):
            self.assertEqual(workspace.config_dir(), self.base / 'xdg/nemo')
        with patch.dict(os.environ, {'APPDATA': str(self.base / 'roaming')}, clear=True), patch.object(workspace.sys, 'platform', 'win32'):
            self.assertEqual(workspace.config_dir(), self.base / 'roaming/nemo')
        with patch.dict(os.environ, {}, clear=True), patch.object(workspace.sys, 'platform', 'darwin'), patch.object(workspace.Path, 'home', return_value=self.base):
            self.assertEqual(workspace.config_dir(), self.base / '.config/nemo')

    def test_selection_precedence_and_invalid_selection_never_falls_back(self):
        saved = self.project(self.base / 'saved')
        environment = self.project(self.base / 'environment')
        explicit = self.project(self.base / 'explicit')
        workspace.save_project(saved)
        self.assertEqual(workspace.resolve_project(legacy=self.source), saved)
        with patch.dict(os.environ, {'NEMO_PROJECT': str(environment)}):
            self.assertEqual(workspace.resolve_project(legacy=self.source), environment)
            self.assertEqual(workspace.resolve_project(explicit, legacy=self.source), explicit)
            with self.assertRaises(workspace.WorkspaceError):
                workspace.resolve_project(self.base / 'missing', legacy=self.source)
        with patch.dict(os.environ, {'NEMO_PROJECT': str(self.base / 'missing')}):
            with self.assertRaises(workspace.WorkspaceError):
                workspace.resolve_project(legacy=self.source)
        (self.config / 'project.json').write_text('{"project": "missing"}', encoding='utf-8')
        with self.assertRaises(workspace.WorkspaceError):
            workspace.resolve_project(legacy=self.source)

    def test_legacy_selection_and_corrupt_saved_config(self):
        self.assertEqual(workspace.resolve_project(legacy=self.source), self.source)
        with self.assertRaises(workspace.WorkspaceError):
            workspace.resolve_project()
        self.config.mkdir()
        (self.config / 'project.json').write_text('{broken', encoding='utf-8')
        with self.assertRaises(workspace.WorkspaceError):
            workspace.resolve_project(legacy=self.source)
        self.assertEqual(workspace.resolve_project(self.source), self.source)

    def test_save_is_canonical_and_machine_configuration_stays_outside_project(self):
        alias = self.base / 'alias'
        alias.symlink_to(self.source, target_is_directory=True)
        self.assertEqual(workspace.save_project(alias), self.source)
        self.assertEqual(json.loads((self.config / 'project.json').read_text()), {'project': str(self.source)})
        if os.name != 'nt':
            self.assertEqual(self.config.stat().st_mode & 0o777, 0o700)
            self.assertEqual((self.config / 'project.json').stat().st_mode & 0o777, 0o600)
            self.config.chmod(0o755)
            workspace.save_project(self.source)
            self.assertEqual(self.config.stat().st_mode & 0o777, 0o700)
        with patch.dict(os.environ, {'NEMO_CONFIG_DIR': str(self.source / 'settings')}):
            with self.assertRaises(workspace.WorkspaceError):
                workspace.save_project(self.source)
        self.assertFalse((self.source / 'settings').exists())

    def test_export_is_relocatable_and_copies_only_selected_sources_and_safe_state(self):
        expected_state = {'last_build_sha256': 'a' * 64, 'last_published_sha256': 'b' * 64,
                          'last_published_at': '2026-10-19T10:11:12+08:00'}
        (self.source / '.nemo-state.json').write_text(json.dumps({**expected_state, 'access_key_secret': 'FIXTURE-SECRET'}))
        for relative in ('content/secret.json', 'content/articles/unlisted.md', 'blog_cli/theme/private.key',
                         'nemocao.html', 'credentials.json', 'output/blog-deploy/index.html', '.nemo-backups/private.txt'):
            path = self.source / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('FIXTURE-SECRET')
        target = self.base / 'other-computer'
        self.assertEqual(workspace.export_project(self.source, target), target)
        self.assertEqual(json.loads((target / '.nemo-state.json').read_text()), expected_state)
        names = {str(path.relative_to(target)) for path in target.rglob('*') if path.is_file()}
        self.assertEqual(names, set(workspace.FIXED_FILES) | {
            'content/articles/public.md', 'content/articles/private.md', '.nemo-state.json'})
        self.assertTrue(all(b'FIXTURE-SECRET' not in path.read_bytes() for path in target.rglob('*') if path.is_file()))
        shutil.rmtree(self.source)
        self.assertEqual(workspace.save_project(target), target)
        self.assertEqual(workspace.resolve_project(), target)
        self.assertEqual((target / 'content/articles/private.md').read_text(), '本地草稿。')

    def test_init_uses_skill_seed_and_missing_state_becomes_empty_object(self):
        skill = self.base / 'skill'
        seed = skill / 'assets/workspace'
        shutil.copytree(self.source, seed)
        with patch.object(workspace, 'HERE', skill / 'scripts/cli'):
            self.assertEqual(workspace.seed_dir(), seed)
            target = workspace.init_project(self.base / 'initialized')
        self.assertEqual(json.loads((target / '.nemo-state.json').read_text()), {})
        self.assertEqual(workspace.validate_project(target), target)

    def test_existing_targets_and_overlapping_paths_are_refused(self):
        destinations = [self.source, self.source / 'nested', self.base]
        existing = self.base / 'existing'
        existing.mkdir()
        destinations.append(existing)
        dangling = self.base / 'dangling'
        dangling.symlink_to(self.base / 'absent')
        destinations.append(dangling)
        for destination in destinations:
            with self.subTest(destination=destination.name), self.assertRaises(workspace.WorkspaceError):
                workspace.export_project(self.source, destination)
        self.assertFalse((self.source / 'nested').exists())

    def test_manifest_traversal_absolute_paths_and_unapproved_files_are_refused(self):
        for name in ('../credentials.json', '/etc/passwd', 'articles/../../secret.md',
                     'articles/./public.md', 'articles//public.md', 'articles\\public.md',
                     'credentials.json', 'articles/secret.json', 'unknown/secret.md',
                     'articles/C:/secret.md'):
            self.set_manifest_path(name)
            with self.subTest(name=name), self.assertRaises(workspace.WorkspaceError) as error:
                workspace.init_project(self.base / 'blocked', self.source)
            self.assertNotIn(str(self.source), str(error.exception))
            self.assertFalse((self.base / 'blocked').exists())

    def test_symlink_sources_in_files_directories_and_state_are_refused(self):
        for relative in ('content/articles/public.md', 'blog_cli/theme/shell.html',
                         'content/articles', '.nemo-state.json'):
            source = self.project(self.base / ('symlink-' + str(len(list(self.base.iterdir())))))
            path = source / relative
            if relative == '.nemo-state.json':
                external = self.base / 'state.json'
                external.write_text('{}')
            else:
                external = self.base / ('external-' + str(len(list(self.base.iterdir()))))
                path.rename(external)
            path.symlink_to(external, target_is_directory=external.is_dir())
            with self.subTest(relative=relative), self.assertRaises(workspace.WorkspaceError):
                workspace.export_project(source, self.base / 'blocked')
            self.assertFalse((self.base / 'blocked').exists())

    def test_copy_failure_removes_stage_and_does_not_leave_partial_target(self):
        target = self.base / 'failed'
        real_copy = workspace.shutil.copyfile
        count = 0
        def failing_copy(source, destination):
            nonlocal count
            count += 1
            if count == 3:
                raise OSError('secret absolute source path must not leak')
            return real_copy(source, destination)
        with patch('workspace.shutil.copyfile', side_effect=failing_copy):
            with self.assertRaises(workspace.WorkspaceError) as error:
                workspace.export_project(self.source, target)
        self.assertNotIn('secret absolute', str(error.exception))
        self.assertFalse(target.exists())
        self.assertEqual(list(self.base.glob('.nemo-workspace-*')), [])

    def test_invalid_state_does_not_create_target(self):
        for value in ({'last_build_sha256': 'not-a-fingerprint'}, {'last_published_at': 'secret'}, []):
            (self.source / '.nemo-state.json').write_text(json.dumps(value))
            with self.assertRaises(workspace.WorkspaceError):
                workspace.export_project(self.source, self.base / 'blocked')
            self.assertFalse((self.base / 'blocked').exists())


if __name__ == '__main__':
    unittest.main()
