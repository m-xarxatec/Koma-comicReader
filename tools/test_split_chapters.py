"""Tests de la división de capítulos de más de 150 páginas de tools/import_comics.py (RN-10, RN-18)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import import_comics as ic  # noqa: E402
import test_import_comics as base  # noqa: E402


class SplitChaptersTest(base.TempCase):
    def _comic(self, chapters: list[tuple[str, int]]) -> ic.ComicScan:
        comic = self.root / 'Obra'
        page = base.make_png(1, 1)
        for folder, total in chapters:
            for i in range(1, total + 1):
                base.write(comic / folder / f'{i:03}.png', page)
        return ic.scan_comic(comic, base.quiet_asker(), self.work)

    def test_140_paginas_no_se_divide(self) -> None:
        """RN-10: con 150 o menos, el capítulo queda igual."""
        scan = self._comic([('cap1', 140), ('cap2', 3)])
        self.assertEqual([(c.number, len(c.pages), c.title) for c in scan.chapters], [(1, 140, None), (2, 3, None)])
        self.assertFalse(any('divid' in w for w in scan.warnings))

    def test_151_paginas_se_dividen_en_76_y_75_y_se_renumera(self) -> None:
        """RN-10: 151 → 76 + 75; los siguientes se renumeran."""
        scan = self._comic([('cap1 - El viaje', 151), ('cap2 - Vuelta', 2)])
        self.assertEqual([(c.number, len(c.pages), c.title) for c in scan.chapters],
                         [(1, 76, 'El viaje (parte 1)'), (2, 75, 'El viaje (parte 2)'), (3, 2, 'Vuelta')])
        self.assertEqual(scan.chapters[1].pages[0].path.name, '077.png')
        self.assertFalse(scan.errors)
        warning = next(w for w in scan.warnings if 'divid' in w)
        self.assertIn('151', warning)
        self.assertIn('--replace', warning)

    def test_320_paginas_en_3_partes_sin_titulo(self) -> None:
        """RN-10: 320 → 107 + 107 + 106; sin título, «Parte k»."""
        scan = self._comic([('cap1', 2), ('cap2', 320), ('cap3', 1)])
        self.assertEqual([(c.number, len(c.pages), c.title) for c in scan.chapters],
                         [(1, 2, None), (2, 107, 'Parte 1'), (3, 107, 'Parte 2'), (4, 106, 'Parte 3'), (5, 1, None)])

    def test_reparto_de_paginas(self) -> None:
        self.assertEqual(ic.split_sizes(140), [140])
        self.assertEqual(ic.split_sizes(151), [76, 75])
        self.assertEqual(ic.split_sizes(320), [107, 107, 106])
        self.assertEqual(ic.split_sizes(300), [150, 150])


if __name__ == '__main__':
    unittest.main()
