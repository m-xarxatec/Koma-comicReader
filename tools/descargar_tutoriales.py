"""Descarga los vídeos de Tutoriales para el respaldo sin internet (solo en la demo local).

Lee los ids de YouTube de TUTORIALS en server/src/config/tutorials.ts y, por cada uno que no esté ya
en <destino>/<id>.mp4, llama a `yt-dlp` (mp4 de 720p como máximo, con audio, fusionado con ffmpeg).
Un fallo no detiene el resto; el código de salida es 1 si hubo fallos y 2 si falta yt-dlp o ffmpeg.

Uso (desde la raíz):
  python tools/descargar_tutoriales.py                    # baja lo que falte en ./videos
  python tools/descargar_tutoriales.py --simular          # solo lista qué bajaría
  python tools/descargar_tutoriales.py --solo XeIR7P82aPU AmoW_LqwQ40
  python tools/descargar_tutoriales.py --destino /ruta/videos

Después: poner TUTORIAL_VIDEOS_DIR=<ruta absoluta del destino> en el archivo de entorno y reiniciar
`npm run dev`.

Solo biblioteca estándar (Python 3.10+). Tests: python -m unittest discover -s tools -p "test_*.py"
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FUENTE = RAIZ / "server" / "src" / "config" / "tutorials.ts"
ID_RE = re.compile(r"""\bid:\s*['"]([A-Za-z0-9_-]{11})['"]""")
FORMATO = "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]"


def leer_ids(texto: str) -> list[str]:
    """Ids de YouTube (11 caracteres) en orden de aparición, sin repetidos."""
    vistos: dict[str, None] = {}
    for m in ID_RE.finditer(texto):
        vistos.setdefault(m.group(1), None)
    return list(vistos)


def separar(ids: list[str], destino: Path, solo: list[str] | None) -> tuple[list[str], list[str]]:
    """Devuelve (pendientes, ya existentes) tras aplicar --solo."""
    if solo:
        ids = [i for i in ids if i in set(solo)]
    existentes = [i for i in ids if (destino / f"{i}.mp4").exists()]
    pendientes = [i for i in ids if i not in existentes]
    return pendientes, existentes


def argumentos_ytdlp(id_: str, destino: Path) -> list[str]:
    return [
        "yt-dlp",
        "-f", FORMATO,
        "--merge-output-format", "mp4",
        "-o", str(destino / f"{id_}.%(ext)s"),
        "--no-playlist",
        f"https://www.youtube.com/watch?v={id_}",
    ]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Descarga los vídeos de Tutoriales (respaldo sin internet).")
    p.add_argument("--destino", default="videos", help="carpeta de destino (por defecto ./videos)")
    p.add_argument("--simular", action="store_true", help="solo lista qué bajaría")
    p.add_argument("--solo", nargs="+", metavar="ID", help="limita a estos ids")
    a = p.parse_args(argv)

    try:
        ids = leer_ids(FUENTE.read_text(encoding="utf-8"))
    except OSError as e:
        print(f"No se puede leer {FUENTE}: {e}", file=sys.stderr)
        return 2
    if not ids:
        print(f"No hay ids en {FUENTE}.", file=sys.stderr)
        return 2
    if a.solo:
        desconocidos = [i for i in a.solo if i not in ids]
        if desconocidos:
            print(f"Aviso: no están en TUTORIALS: {', '.join(desconocidos)}")

    destino = Path(a.destino).expanduser().resolve()
    pendientes, existentes = separar(ids, destino, a.solo)

    if a.simular:
        for i in pendientes:
            print(f"bajaría: {i}")
        print(f"Simulación: {len(pendientes)} por bajar, {len(existentes)} ya estaban.")
        return 0

    faltan = [b for b in ("yt-dlp", "ffmpeg") if shutil.which(b) is None]
    if faltan:
        print(f"Falta en el PATH: {', '.join(faltan)}. Instálalos (p. ej. `pipx install yt-dlp` y "
              "`sudo apt install ffmpeg`) y vuelve a ejecutar.", file=sys.stderr)
        return 2

    destino.mkdir(parents=True, exist_ok=True)
    bajados: list[str] = []
    fallidos: list[str] = []
    for n, i in enumerate(pendientes, 1):
        print(f"[{n}/{len(pendientes)}] {i}")
        rc = subprocess.run(argumentos_ytdlp(i, destino), check=False).returncode
        if rc == 0 and (destino / f"{i}.mp4").exists():
            bajados.append(i)
        else:
            fallidos.append(i)
            print(f"  Falló {i} (código {rc}).")

    print(f"\nBajados: {len(bajados)} · ya estaban: {len(existentes)} · fallidos: {len(fallidos)}")
    if fallidos:
        print(f"Fallidos: {', '.join(fallidos)}")
        print("Si yt-dlp falla, actualízalo (`yt-dlp -U` o `pipx upgrade yt-dlp`): YouTube cambia a menudo.")
    print(f"\nSiguiente paso: TUTORIAL_VIDEOS_DIR={destino} en .env y reiniciar `npm run dev`.")
    return 1 if fallidos else 0


if __name__ == "__main__":
    sys.exit(main())
