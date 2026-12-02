"""Tests de tools/descargar_tutoriales.py (solo biblioteca estándar, sin red).

Ejecutar desde la raíz:  python -m unittest discover -s tools -p "test_*.py" -v
"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import descargar_tutoriales as dt  # noqa: E402

EJEMPLO = """
export const TUTORIALS = [
  {
    id: 'XeIR7P82aPU', // uno
    title: 'A',
  },
  { id: "AmoW_LqwQ40", title: 'B' },
  { id: 'k2BB-SxsYP0' },
  { id: 'corto' },
];
interface T { id: string; // id de YouTube
}
"""


class IdsTest(unittest.TestCase):
    def test_parsea_ids_de_11_caracteres(self) -> None:
        self.assertEqual(dt.leer_ids(EJEMPLO), ["XeIR7P82aPU", "AmoW_LqwQ40", "k2BB-SxsYP0"])

    def test_sin_duplicados(self) -> None:
        self.assertEqual(dt.leer_ids("id: 'XeIR7P82aPU'\nid: 'XeIR7P82aPU'"), ["XeIR7P82aPU"])


class FiltroTest(unittest.TestCase):
    def test_filtra_existentes_y_solo(self) -> None:
        ids = ["XeIR7P82aPU", "AmoW_LqwQ40", "k2BB-SxsYP0"]
        with tempfile.TemporaryDirectory() as d:
            destino = Path(d)
            (destino / "AmoW_LqwQ40.mp4").write_bytes(b"x")
            pendientes, existentes = dt.separar(ids, destino, None)
            self.assertEqual(pendientes, ["XeIR7P82aPU", "k2BB-SxsYP0"])
            self.assertEqual(existentes, ["AmoW_LqwQ40"])
            pendientes, existentes = dt.separar(ids, destino, ["k2BB-SxsYP0", "AmoW_LqwQ40"])
            self.assertEqual(pendientes, ["k2BB-SxsYP0"])
            self.assertEqual(existentes, ["AmoW_LqwQ40"])


class ArgumentosTest(unittest.TestCase):
    def test_argumentos_yt_dlp(self) -> None:
        args = dt.argumentos_ytdlp("XeIR7P82aPU", Path("/tmp/v"))
        self.assertEqual(args[0], "yt-dlp")
        self.assertIn("--no-playlist", args)
        self.assertEqual(args[args.index("--merge-output-format") + 1], "mp4")
        self.assertEqual(args[args.index("-o") + 1], str(Path("/tmp/v") / "XeIR7P82aPU.%(ext)s"))
        self.assertIn("bv*[height<=720][ext=mp4]+ba[ext=m4a]", args[args.index("-f") + 1])
        self.assertEqual(args[-1], "https://www.youtube.com/watch?v=XeIR7P82aPU")


if __name__ == "__main__":
    unittest.main()
