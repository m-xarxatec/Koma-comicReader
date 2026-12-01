"""Tests de la compilación previa a content:import de tools/import_comics.py (RN-18).

Con un dist viejo (por ejemplo, tras un git pull), el importador usaría código antiguo: se compila siempre.
Ejecutar desde la raíz:  python -m unittest discover -s tools -p "test_*.py"   (en Linux, python3)
"""

from __future__ import annotations

import contextlib
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import import_comics as ic  # noqa: E402


class CompilarAntesDeImportar(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        compiled = self.root / 'server' / 'dist' / 'scripts' / 'import-content.js'
        compiled.parent.mkdir(parents=True)
        compiled.write_text('// compilado antiguo', encoding='utf-8')

    def run_import(self, build_code: int = 0, import_code: int = 0) -> tuple[int, list[list[str]]]:
        calls: list[list[str]] = []

        def fake_run(command: list[str], **_: object) -> subprocess.CompletedProcess:
            calls.append(list(command[1:]))
            return subprocess.CompletedProcess(command, build_code if command[2] == 'build' else import_code)

        with mock.patch.object(ic, 'ROOT', self.root), mock.patch.object(ic.subprocess, 'run', fake_run), \
                contextlib.redirect_stdout(io.StringIO()):
            return ic.run_npm_import(['--replace', 'obra:2'], self.root / 'content'), calls

    def test_rn18_compila_aunque_ya_exista_dist(self) -> None:
        code, calls = self.run_import()
        self.assertEqual(code, 0)
        self.assertEqual(calls, [['run', 'build'], ['run', 'content:import', '--', '--replace', 'obra:2']])

    def test_rn18_si_no_compila_no_importa_nada(self) -> None:
        code, calls = self.run_import(build_code=2)
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, [['run', 'build']])

    def test_rn18_devuelve_el_codigo_del_importador(self) -> None:
        code, _ = self.run_import(import_code=3)
        self.assertEqual(code, 3)


if __name__ == '__main__':
    unittest.main()
