"""Tests del máximo de imágenes por capítulo de tools/import_comics.py (RN-10, RN-18)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import import_comics as ic  # noqa: E402
import test_import_comics as base  # noqa: E402


class MaxPanelsTest(base.TempCase):
    def test_150_paginas_entran_y_151_se_dividen(self) -> None:
        """RN-10: 150 imágenes por capítulo como mucho, también en la importación (RN-18)."""
        comic = self.root / 'Obra'
        page = base.make_png(1, 1)
        for number, total in ((1, 150), (2, 151)):
            for i in range(1, total + 1):
                base.write(comic / f'cap{number}' / f'{i:03}.png', page)
        scan = ic.scan_comic(comic, base.quiet_asker(), self.work)
        self.assertEqual([(c.number, len(c.pages)) for c in scan.chapters], [(1, 150), (2, 76), (3, 75)])
        self.assertTrue(any('tiene 151 páginas' in w and 'dividido en 2 partes' in w for w in scan.warnings), scan.warnings)


if __name__ == '__main__':
    unittest.main()
