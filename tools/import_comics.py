"""Importa a Koma las obras de la carpeta de entrada (por defecto, comics-inbox/ en la raíz).

Qué hace, obra por obra (cada carpeta o .cbz/.zip de la entrada es una obra):
  1. Busca los capítulos por el nombre de la carpeta (cap1, Capítulo 01, c3, ch5, ep2, 001 - Título…),
     también anidados (Obra/Capitulos/cap1) o en .cbz/.zip. Si no hay carpetas de capítulo y hay imágenes
     sueltas, son el capítulo 1.
  2. Ordena las páginas por su número (orden natural: 2 antes que 10; una doble página 001-002 va en su
     sitio) y avisa de huecos y repeticiones. Quita una página idéntica con el mismo número (1.png y 01.png).
  3. Busca la portada por el nombre (portada, cover, carátula, tapa, front, poster, folder, thumb…).
  4. Lee la ficha si la hay (comic.json, ficha.json/info.json, ficha.txt/info.txt/.md, autor.txt,
     sinopsis.txt, ComicInfo.xml) y pregunta en caliente lo que falte; sin terminal, usa valores por
     defecto y sigue. Las respuestas se guardan en <obra>/koma-ficha.json (o <obra>.koma-ficha.json junto
     a un .cbz) para no repetirlas.
  5. Comprueba cada imagen con las reglas de RN-10 (JPG, PNG o WebP por firma, 5 MB):
     un capítulo con una imagen mala se omite con su motivo y el resto sigue. Un capítulo de más de
     150 páginas se divide en partes iguales (capítulos consecutivos; los siguientes se renumeran).
  5b. Obras +18 (por el nombre de la carpeta, por una carpeta «+18» que las agrupa, por la ficha o con
     --adultos): se confirman y se apartan en content-adultos/ con isAdult: true, nunca en content/. No se
     importan: Koma no las admite hoy (RN-17, CHECK comics_adult_not_approved; la sección +18 es de fase 3).
  6. Deja la obra en content/<slug>/ con el formato de RN-18 y ejecuta `npm run content:import`, que la
     valida otra vez, sube las imágenes y la registra con su auditoría. El servidor no se salta nada.

Uso (desde la raíz, con la BD levantada y `npm run migrate` hecho):
  python tools/import_comics.py                 # importa comics-inbox/
  python tools/import_comics.py --simular       # solo enseña qué haría
  python tools/import_comics.py --sin-importar  # prepara content/ sin llamar a npm
  python tools/import_comics.py --si --autor "Mike Díez"   # sin preguntas, con autor por defecto
  python tools/import_comics.py --adultos       # todas las obras de esta pasada son +18: se apartan
  python tools/import_comics.py -- --replace mi-obra:2     # lo que va tras -- se pasa a content:import

Solo biblioteca estándar (Python 3.10+). Tests: python -m unittest discover -s tools -p "test_*.py"
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, NamedTuple, TextIO
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INBOX = ROOT / 'comics-inbox'
DEFAULT_CONTENT = ROOT / 'content'

# Mismos valores que server/src/config/limits.ts (RN-10) y que los CHECK de la BD.
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_PANELS_PER_CHAPTER = 150
PG_MAX_INT = 2_147_483_647
SLUG_RE = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$')

MARKER = '.koma-importador'  # import-content.ts ignora los archivos que empiezan por punto
ILLUSTRATION_FOLDERS = {'ilustraciones', 'ilustracion', 'illustrations'}  # comics-inbox/ilustraciones: no son obras
ORIGIN_FILE = '.koma-origen'  # en la carpeta temporal de un .cbz extraído: ruta del .cbz
SAVED_FICHA = 'koma-ficha.json'
DEFAULT_LICENSE = 'Todos los derechos reservados'
DEFAULT_SYNOPSIS = 'Sinopsis pendiente.'
DEFAULT_AUTHOR = 'Autor desconocido'

# Etiquetas base del seed (server/src/scripts/seed.ts); se usan si content/tags.json no existe.
BASE_TAGS: list[dict] = [
    {'slug': 'fantasia', 'name': 'Fantasía', 'type': 'genre'},
    {'slug': 'aventura', 'name': 'Aventura', 'type': 'genre'},
    {'slug': 'comedia', 'name': 'Comedia', 'type': 'genre'},
    {'slug': 'drama', 'name': 'Drama', 'type': 'genre'},
    {'slug': 'horror', 'name': 'Terror', 'type': 'genre'},
    {'slug': 'misterio', 'name': 'Misterio', 'type': 'genre'},
    {'slug': 'romance', 'name': 'Romance', 'type': 'genre'},
    {'slug': 'ciencia-ficcion', 'name': 'Ciencia ficción', 'type': 'genre'},
    {'slug': 'magia', 'name': 'Magia', 'type': 'theme'},
    {'slug': 'psicologico', 'name': 'Psicológico', 'type': 'theme'},
    {'slug': 'sobrenatural', 'name': 'Sobrenatural', 'type': 'theme'},
    {'slug': 'slice-of-life', 'name': 'Slice of Life', 'type': 'theme'},
]

IMAGE_EXTS = {'.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.webp'}
UNSUPPORTED_IMAGE_EXTS = {'.gif', '.bmp', '.tif', '.tiff', '.heic', '.heif', '.avif', '.jxl', '.svg', '.ico'}
ARCHIVE_EXTS = {'.cbz', '.zip'}
JUNK_NAMES = {'thumbs.db', 'desktop.ini', '.ds_store', '__macosx'}


class FatalError(Exception):
    """Error que impide seguir (por ejemplo, un content/tags.json roto)."""


# ---------------------------------------------------------------------------
# Texto
# ---------------------------------------------------------------------------

def _fold_char(ch: str) -> str:
    folded = ''.join(c for c in unicodedata.normalize('NFD', ch) if not unicodedata.combining(c)).lower()
    return folded if len(folded) == 1 else ch.lower()


def fold(text: str) -> str:
    """Minúsculas y sin tildes, carácter a carácter (misma longitud que el original)."""
    return ''.join(_fold_char(ch) for ch in text)


def slugify(text: str) -> str:
    ascii_text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('ascii').lower()
    return re.sub(r'[^a-z0-9]+', '-', ascii_text).strip('-')


def clean_text(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).replace('\x00', '').strip()
    return text or None


def natural_key(name: str) -> tuple:
    """Orden natural: los números se comparan por valor (2 < 10) y van antes que el texto."""
    parts: list[tuple] = []
    for chunk in re.split(r'(\d+)', fold(name)):
        if not chunk:
            continue
        parts.append((0, int(chunk)) if chunk.isdigit() else (1, chunk))
    parts.append((2, name))
    return tuple(parts)


# ---------------------------------------------------------------------------
# Imágenes: misma lógica que server/src/utils/image.ts (firma y medidas de la cabecera)
# ---------------------------------------------------------------------------

class ImageInfo(NamedTuple):
    type: str
    width: int
    height: int


def _result(kind: str, width: int, height: int) -> ImageInfo | None:
    return ImageInfo(kind, width, height) if width > 0 and height > 0 else None


def _read_png(buf: bytes) -> ImageInfo | None:
    if len(buf) < 24 or buf[12:16] != b'IHDR':
        return None
    return _result('png', int.from_bytes(buf[16:20], 'big'), int.from_bytes(buf[20:24], 'big'))


def _read_jpeg(buf: bytes) -> ImageInfo | None:
    i = 2
    while i < len(buf):
        if buf[i] != 0xFF:
            return None
        while i < len(buf) and buf[i] == 0xFF:
            i += 1
        if i >= len(buf):
            return None
        marker = buf[i]
        i += 1
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:
            continue
        if marker in (0xD9, 0xDA) or i + 2 > len(buf):
            return None
        length = int.from_bytes(buf[i:i + 2], 'big')
        if length < 2:
            return None
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            if i + 7 > len(buf):
                return None
            return _result('jpg', int.from_bytes(buf[i + 5:i + 7], 'big'), int.from_bytes(buf[i + 3:i + 5], 'big'))
        i += length
    return None


def _read_webp(buf: bytes) -> ImageInfo | None:
    if len(buf) < 30 or buf[8:12] != b'WEBP':
        return None
    chunk = buf[12:16]
    if chunk == b'VP8 ':
        if buf[23:26] != b'\x9d\x01\x2a':
            return None
        return _result('webp', int.from_bytes(buf[26:28], 'little') & 0x3FFF, int.from_bytes(buf[28:30], 'little') & 0x3FFF)
    if chunk == b'VP8L':
        if buf[20] != 0x2F:
            return None
        bits = int.from_bytes(buf[21:25], 'little')
        return _result('webp', (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1)
    if chunk == b'VP8X':
        return _result('webp', int.from_bytes(buf[24:27], 'little') + 1, int.from_bytes(buf[27:30], 'little') + 1)
    return None


def read_image_info(buf: bytes) -> ImageInfo | None:
    if buf.startswith(b'\x89PNG\r\n\x1a\n'):
        return _read_png(buf)
    if buf.startswith(b'\xff\xd8\xff'):
        return _read_jpeg(buf)
    if buf.startswith(b'RIFF'):
        return _read_webp(buf)
    return None


# ---------------------------------------------------------------------------
# Capítulos, páginas y portada por el nombre
# ---------------------------------------------------------------------------

@dataclass
class ChapterName:
    number: int | None
    title: str | None
    problem: str | None = None


_CHAPTER_KEYWORDS = 'capitulo|capitol|chapter|chap|episodio|episode|parte|part|cap|ch|ep|c'
_KEYWORD_RE = re.compile(rf'(?<![a-z])(?:{_CHAPTER_KEYWORDS})[\s._\-#]*(\d+(?:[.,]\d+)?)(?!\d)')
_LEADING_RE = re.compile(r'^(\d+(?:[.,]\d+)?)(?=$|[\s._\-:)\]])')
_TITLE_STRIP = ' \t-_:.()[]#'


def parse_chapter_name(name: str) -> ChapterName | None:
    """Número (y título) de un capítulo por el nombre de su carpeta; None si no parece un capítulo."""
    folded = fold(name)
    match = _KEYWORD_RE.search(folded) or _LEADING_RE.match(folded.strip())
    if not match:
        return None
    if match.re is _LEADING_RE:
        rest = name.strip()[match.end():]
    else:
        rest = name[match.end():]
    digits = match.group(1)
    title = re.sub(r'\s+', ' ', rest.replace('_', ' ')).strip(_TITLE_STRIP) or None
    if not digits.isdigit():
        return ChapterName(None, title, f'«{name}»: el número {digits.replace(",", ".")} no es entero (Koma solo admite capítulos 1, 2, 3…)')
    number = int(digits)
    if number < 1 or number > PG_MAX_INT:
        return ChapterName(None, title, f'«{name}»: el número de capítulo debe ser 1 o más')
    return ChapterName(number, title)


_PAGE_RE = re.compile(r'^(\d+)(?:\s*(?:[-~&+]|y|a|to)\s*(\d+))?(?!\d)')


def _ranges_text(numbers: list[int]) -> str:
    parts: list[str] = []
    start = prev = numbers[0]
    for n in numbers[1:] + [None]:  # type: ignore[list-item]
        if n is not None and n == prev + 1:
            prev = n
            continue
        parts.append(str(start) if start == prev else f'{start}–{prev}')
        if n is not None:
            start = prev = n
    return ', '.join(parts)


def analyze_pages(names: list[str]) -> list[str]:
    """Avisos sobre la numeración de las páginas: huecos y repeticiones (una doble página 001-002 cubre 1 y 2)."""
    if len(names) < 2:
        return []
    stems = [fold(Path(n).stem) for n in names]
    prefix = os.path.commonprefix(stems)
    while prefix and prefix[-1].isdigit():
        prefix = prefix[:-1]
    covered: dict[int, list[str]] = {}
    for name, stem in zip(names, stems):
        match = _PAGE_RE.match(stem[len(prefix):].strip())
        if not match:
            return []  # páginas sin número: se quedan en orden natural, sin más análisis
        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) else start
        if not (start < end <= start + 10):
            end = start
        for n in range(start, end + 1):
            covered.setdefault(n, []).append(name)
    warnings: list[str] = []
    repeated = sorted(n for n, files in covered.items() if len(files) > 1)
    if repeated:
        detail = '; '.join(f'{n}: {", ".join(covered[n])}' for n in repeated[:5])
        warnings.append(f'Páginas repetidas o solapadas ({_ranges_text(repeated)}): {detail}. Se suben todas, en orden; revisa si sobra alguna.')
    missing = [n for n in range(min(covered), max(covered) + 1) if n not in covered]
    if missing:
        warnings.append(f'Faltan las páginas {_ranges_text(missing)} (hueco en la numeración). Se sube lo que hay, en orden.')
    if min(covered) > 1:
        warnings.append(f'La numeración empieza en {min(covered)}.')
    return warnings


_COVER_WORDS = ['portada', 'cover', 'caratula', 'tapa', 'front', 'poster', 'folder', 'miniatura', 'thumbnail', 'thumb']
_COVER_RE = re.compile(rf'(?<![a-z])({"|".join(_COVER_WORDS)})s?(?![a-z])')


def cover_rank(name: str) -> int | None:
    """Prioridad (0 = la mejor) si el nombre parece de portada; None si no."""
    match = _COVER_RE.search(fold(Path(name).stem if '.' in name else name))
    return _COVER_WORDS.index(match.group(1)) if match else None


_ADULT_RE = re.compile(r'(?<![a-z0-9])(\+18|18\+|r-?18|x-?18|nsfw|xxx|hentai|adultos?|adults?)(?![a-z0-9])')


def is_adult_name(name: str) -> bool:
    """¿El nombre marca la obra como +18? (+18, 18+, R18, NSFW, adultos, hentai…; «Capítulo 18» no)."""
    return _ADULT_RE.search(fold(name)) is not None


# ---------------------------------------------------------------------------
# Ficha
# ---------------------------------------------------------------------------

_FIELD_ALIASES = {
    'title': ['titulo', 'title', 'nombre', 'name', 'series', 'obra'],
    'synopsis': ['sinopsis', 'synopsis', 'descripcion', 'description', 'resumen', 'summary', 'argumento'],
    'authorCredit': ['authorcredit', 'autor', 'autora', 'autores', 'author', 'authors', 'artista', 'artist',
                     'creditos', 'credits', 'writer'],
    'license': ['licencia', 'license', 'licence'],
    'licenseUrl': ['licenseurl', 'urllicencia', 'urldelalicencia', 'licenciaurl', 'enlacelicencia', 'enlacedelalicencia'],
    'contentWarning': ['contentwarning', 'aviso', 'avisodecontenido', 'advertencia', 'warning'],
    'tags': ['tags', 'etiquetas', 'generos', 'genero', 'genre', 'genres', 'temas', 'categorias'],
    'isAdult': ['isadult', 'adulto', 'adultos', 'adult', 'mas18', 'nsfw'],
    'chapters': ['chapters', 'capitulos'],
    'slug': ['slug'],
}
_ALIAS_TO_FIELD = {alias: name for name, aliases in _FIELD_ALIASES.items() for alias in aliases}
_MULTILINE_FIELDS = {'synopsis', 'contentWarning'}
_PLAIN_FILES = {  # archivo sin «clave: valor» → todo su texto es este campo
    'autor': 'authorCredit', 'autora': 'authorCredit', 'author': 'authorCredit', 'autores': 'authorCredit',
    'sinopsis': 'synopsis', 'synopsis': 'synopsis', 'descripcion': 'synopsis', 'description': 'synopsis', 'resumen': 'synopsis',
    'titulo': 'title', 'title': 'title', 'licencia': 'license', 'license': 'license',
}
_TEXT_FICHAS = ['info', 'ficha', 'datos', 'readme', 'leeme', 'metadata']
_JSON_FICHAS = ['info.json', 'ficha.json', 'comic.json']


def _norm_key(key: str) -> str:
    return re.sub(r'[^a-z0-9]', '', fold(key))


def _as_bool(value: object) -> bool:
    if isinstance(value, bool):
        return value
    return fold(str(value).strip()) in {'si', 'true', 'yes', '1', 'x', 'verdadero'}


def _as_list(value: object) -> list[str]:
    if isinstance(value, list):
        items = [str(v) for v in value]
    else:
        items = re.split(r'[,;\n]', str(value))
    return [item.strip() for item in items if item and item.strip()]


def _as_chapters(value: object) -> dict[int, str]:
    result: dict[int, str] = {}
    if not isinstance(value, dict):
        return result
    for key, raw in value.items():
        parsed = parse_chapter_name(str(key))
        if not parsed or parsed.number is None:
            continue
        if isinstance(raw, dict):
            raw = raw.get('title') or raw.get('titulo') or raw.get('título')
        title = clean_text(raw)
        if title:
            result[parsed.number] = title
    return result


def _normalize_ficha(raw: dict) -> dict:
    ficha: dict = {}
    for key, value in raw.items():
        name = _ALIAS_TO_FIELD.get(_norm_key(str(key)))
        if name is None or value is None:
            continue
        if name == 'tags':
            ficha[name] = _as_list(value)
        elif name == 'isAdult':
            ficha[name] = _as_bool(value)
        elif name == 'chapters':
            ficha[name] = _as_chapters(value)
        else:
            text = clean_text(value)
            if text:
                ficha[name] = text
    return ficha


def _read_text(path: Path) -> str:
    data = path.read_bytes()
    for encoding in ('utf-8-sig', 'cp1252'):  # el Bloc de notas antiguo guarda en ANSI
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = data.decode('utf-8', errors='replace')
    return text.replace('\r\n', '\n').replace('\r', '\n')


def _parse_key_values(text: str) -> dict:
    result: dict[str, list[str]] = {}
    current: str | None = None
    for raw_line in text.splitlines():
        line = raw_line.replace('**', '').replace('__', '').strip()
        line = re.sub(r'^[#>*\-+\s]+', '', line).strip()
        key_match = re.match(r'^([^:]{1,40}):\s*(.*)$', line)
        if key_match and _norm_key(key_match.group(1)) in _ALIAS_TO_FIELD:
            current = _ALIAS_TO_FIELD[_norm_key(key_match.group(1))]
            result[current] = [key_match.group(2).strip()] if key_match.group(2).strip() else []
            continue
        if current in _MULTILINE_FIELDS:
            result[current].append(line)
        elif line:
            current = None
    return {key: '\n'.join(lines).strip() for key, lines in result.items() if '\n'.join(lines).strip()}


def _read_comicinfo(path: Path) -> dict:
    root = ElementTree.fromstring(path.read_bytes())
    values: dict[str, str] = {}
    for element in root.iter():
        tag = element.tag.split('}')[-1]
        if element.text and element.text.strip():
            values.setdefault(tag, element.text.strip())
    ficha: dict = {}
    if values.get('Series') or values.get('Title'):
        ficha['title'] = values.get('Series') or values.get('Title')
    if values.get('Summary'):
        ficha['synopsis'] = values['Summary']
    people: list[str] = []
    for tag in ('Writer', 'Penciller', 'Artist', 'Inker'):
        for person in _as_list(values.get(tag, '')):
            if person not in people:
                people.append(person)
    if people:
        ficha['authorCredit'] = ', '.join(people)
    tags = _as_list(values.get('Genre', '')) + _as_list(values.get('Tags', ''))
    if tags:
        ficha['tags'] = tags
    rating = fold(values.get('AgeRating', ''))
    if '18' in rating or 'adult' in rating:
        ficha['isAdult'] = True
    return ficha


def read_ficha(comic_dir: Path) -> tuple[dict, list[str]]:
    """Datos de la obra de los archivos de ficha que haya; los más específicos mandan."""
    files = {p.name.lower(): p for p in comic_dir.iterdir() if p.is_file()} if comic_dir.is_dir() else {}
    ficha: dict = {}
    warnings: list[str] = []

    def merge(data: dict) -> None:
        for key, value in data.items():
            if value not in (None, '', [], {}):
                ficha[key] = value

    if 'comicinfo.xml' in files:
        try:
            merge(_read_comicinfo(files['comicinfo.xml']))
        except ElementTree.ParseError as err:
            warnings.append(f'ComicInfo.xml no se puede leer ({err}); se ignora.')
    for base in _TEXT_FICHAS:
        for ext in ('.txt', '.md'):
            if base + ext in files:
                merge(_normalize_ficha(_parse_key_values(_read_text(files[base + ext]))))
    for base, field_name in _PLAIN_FILES.items():
        path = files.get(base + '.txt') or files.get(base + '.md')
        if not path:
            continue
        text = _read_text(path)
        parsed = _normalize_ficha(_parse_key_values(text))
        if parsed:
            merge(parsed)
        else:
            content = text.strip()
            if field_name != 'synopsis':
                content = next((line.strip() for line in content.splitlines() if line.strip()), '')
            merge({field_name: clean_text(content)})
    for name in _JSON_FICHAS + [SAVED_FICHA]:
        path = files.get(name)
        if not path:
            continue
        try:
            data = json.loads(_read_text(path))
        except json.JSONDecodeError as err:
            warnings.append(f'{path.name} no es un JSON válido (línea {err.lineno}, columna {err.colno}); se ignora.')
            continue
        if not isinstance(data, dict):
            warnings.append(f'{path.name} no es un objeto JSON; se ignora.')
            continue
        merge(_normalize_ficha(data))
    return ficha, warnings


# ---------------------------------------------------------------------------
# Preguntas en caliente
# ---------------------------------------------------------------------------

class Asker:
    """Pregunta por la terminal; sin terminal (o tras un EOF) usa los valores por defecto y sigue.

    interactive: se pregunta todo (no con --si). terminal: hay a quién preguntar; ask(force=True) pregunta aunque
    sea --si (las etiquetas se preguntan siempre que falten en la ficha).
    """

    def __init__(self, interactive: bool, input_fn: Callable[[str], str] = input, out: TextIO | None = None,
                 terminal: bool | None = None):
        self.interactive = interactive
        self.terminal = interactive if terminal is None else terminal
        self.input_fn = input_fn
        self.out = out if out is not None else sys.stdout

    def say(self, message: str = '') -> None:
        print(message, file=self.out, flush=True)

    def _read(self, prompt: str) -> str | None:
        try:
            return self.input_fn(prompt).strip()
        except EOFError:
            self.interactive = False
            self.terminal = False
            self.say('\n  (sin entrada: sigo con los valores por defecto)')
            return None

    def ask(self, question: str, default: str | None, required: bool = False, force: bool = False) -> str | None:
        if not (self.interactive or (force and self.terminal)):
            return default
        shown = f'{question} [{default}]' if default else question
        while True:
            answer = self._read(f'  ? {shown}: ')
            if answer is None:
                return default
            if answer:
                return answer
            if default or not required:
                return default
            self.say('    Este dato es obligatorio.')

    def choose(self, question: str, options: list[str], default: int) -> int:
        if not self.interactive:
            return default
        self.say(f'  ? {question}')
        for i, option in enumerate(options, 1):
            self.say(f'      {i}) {option}')
        while True:
            answer = self._read(f'    Elige 1-{len(options)} [{default + 1}]: ')
            if answer is None or answer == '':
                return default
            if answer.isdigit() and 1 <= int(answer) <= len(options):
                return int(answer) - 1
            self.say('    Opción no válida.')


# ---------------------------------------------------------------------------
# Exploración de una obra
# ---------------------------------------------------------------------------

@dataclass
class Page:
    path: Path
    type: str
    width: int
    height: int
    digest: str


@dataclass
class Chapter:
    number: int
    title: str | None
    source: Path
    pages: list[Page]


@dataclass
class ComicScan:
    name: str
    source: Path  # carpeta que se lee (la temporal, si la obra viene en un .cbz)
    origin: Path | None = None  # carpeta o .cbz de la entrada: identifica la obra entre pasadas
    chapters: list[Chapter] = field(default_factory=list)
    cover: Page | None = None
    ficha: dict = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def _visible(path: Path) -> bool:
    return not path.name.startswith('.') and path.name.lower() not in JUNK_NAMES and not path.is_symlink()


def _sorted_entries(directory: Path) -> list[Path]:
    return sorted((p for p in directory.iterdir() if _visible(p)), key=lambda p: natural_key(p.name))


def load_image(path: Path) -> tuple[Page | None, str | None]:
    """Página válida según RN-10, o el motivo por el que no lo es."""
    try:
        size = path.stat().st_size
        if size > MAX_IMAGE_BYTES:
            return None, f'{path.name} pesa {size / 1024 / 1024:.2f} MB y el máximo es 5 MB (comprímela o pásala a WebP/JPG)'
        data = path.read_bytes()
    except OSError as err:
        return None, f'{path.name} no se puede leer ({err.strerror or err})'
    info = read_image_info(data)
    if info is None:
        ext = path.suffix.lower()
        if ext in UNSUPPORTED_IMAGE_EXTS:
            return None, f'{path.name}: formato {ext[1:].upper()} no admitido (solo JPG, PNG o WebP; conviértela)'
        return None, f'{path.name} no es un JPG, PNG ni WebP válido (¿vacía o dañada?)'
    if info.width > PG_MAX_INT or info.height > PG_MAX_INT:
        return None, f'{path.name} mide {info.width} × {info.height} px, demasiado'
    return Page(path, info.type, info.width, info.height, hashlib.sha1(data).hexdigest()), None


def _is_image_candidate(path: Path) -> bool:
    """¿Hay que tratar este archivo como imagen? Por extensión o, si no la tiene conocida, por su firma."""
    ext = path.suffix.lower()
    if ext in IMAGE_EXTS or ext in UNSUPPORTED_IMAGE_EXTS:
        return True
    if ext in {'', '.img', '.image', '.bin', '.tmp'}:
        try:
            with path.open('rb') as handle:
                return read_image_info(handle.read(64 * 1024)) is not None
        except OSError:
            return False
    return False


def _safe_member_parts(name: str) -> list[str]:
    parts = []
    for part in name.replace('\\', '/').split('/'):
        part = re.sub(r'[<>:"|?*\x00-\x1f]', '_', part).rstrip(' .')
        if part and part not in ('.', '..'):
            parts.append(part)
    return parts


def extract_archive(archive: Path, work_dir: Path, name: str | None = None) -> Path:
    """Extrae un .cbz/.zip en una carpeta temporal, sin salir de ella (zip slip) y con 5 MB + 1 byte por archivo como mucho."""
    base = Path(tempfile.mkdtemp(prefix='zip-', dir=work_dir))
    dest = base / (name or archive.stem)
    dest.mkdir()
    with zipfile.ZipFile(archive) as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            parts = _safe_member_parts(member.filename)
            if not parts or any(p.lower() == '__macosx' or p.startswith('._') for p in parts):
                continue
            target = dest.joinpath(*parts)
            if dest.resolve() not in target.resolve().parents:
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(member) as src, target.open('wb') as dst:
                dst.write(src.read(MAX_IMAGE_BYTES + 1))
    return dest


@dataclass
class _ChapterLoad:
    pages: list[Page]
    errors: list[str]
    warnings: list[str]
    covers: list[Page]


def _load_pages(directory: Path, label: str, allow_nested: bool = True) -> _ChapterLoad:
    load = _ChapterLoad([], [], [], [])
    entries = _sorted_entries(directory)
    files = [p for p in entries if p.is_file() and _is_image_candidate(p)]
    others = [p.name for p in entries if p.is_file() and not _is_image_candidate(p)]
    subdirs = [p for p in entries if p.is_dir()]

    if not files and allow_nested:
        with_images = [d for d in subdirs if any(p.is_file() and _is_image_candidate(p) for p in _sorted_entries(d))]
        if len(with_images) == 1:
            nested = _load_pages(with_images[0], label, allow_nested=False)
            nested.warnings.insert(0, f'{label}: las páginas están en la subcarpeta «{with_images[0].name}»; uso esas.')
            return nested
        if len(with_images) > 1:
            load.errors.append(f'{label}: no tiene imágenes y sí varias subcarpetas con imágenes '
                               f'({", ".join(d.name for d in with_images)}); no sé cuál es el capítulo.')
            return load
    elif subdirs:
        load.warnings.append(f'{label}: subcarpetas ignoradas: {", ".join(d.name for d in subdirs)}.')
    if others:
        load.warnings.append(f'{label}: archivos que no son páginas, ignorados: {", ".join(others)}.')

    seen: dict[tuple, Page] = {}  # (números del nombre, contenido): 1.png y 01.png iguales son la misma página
    for path in files:
        page, error = load_image(path)
        if error:
            load.errors.append(f'{label}: {error}')
            continue
        assert page is not None
        if cover_rank(path.name) is not None:
            load.covers.append(page)
            continue
        key = (tuple(int(n) for n in re.findall(r'\d+', path.stem)), page.digest)
        if key in seen:
            load.warnings.append(f'{label}: {path.name} es idéntica a {seen[key].path.name} y tiene el mismo número; se sube una sola vez.')
            continue
        seen[key] = page
        load.pages.append(page)

    if load.pages:
        load.warnings.extend(f'{label}: {w}' for w in analyze_pages([p.path.name for p in load.pages]))
    return load


def split_sizes(total: int) -> list[int]:
    """Reparte `total` páginas en ceil(total/150) partes lo más iguales posible, en orden (RN-10)."""
    parts = max(1, -(-total // MAX_PANELS_PER_CHAPTER))
    size, extra = divmod(total, parts)
    return [size + (1 if i < extra else 0) for i in range(parts)]


def split_long_chapters(scan: ComicScan) -> None:
    """Divide los capítulos de más de 150 páginas en capítulos consecutivos y renumera los siguientes."""
    if all(len(c.pages) <= MAX_PANELS_PER_CHAPTER for c in scan.chapters):
        return
    ficha_titles: dict[int, str] = scan.ficha.get('chapters', {}) or {}
    result: list[Chapter] = []
    new_titles: dict[int, str] = {}
    for chapter in scan.chapters:
        base_title = ficha_titles.get(chapter.number) or chapter.title
        sizes = split_sizes(len(chapter.pages))
        first = len(result) + 1
        if len(sizes) == 1:
            if chapter.number in ficha_titles:
                new_titles[first] = ficha_titles[chapter.number]
            result.append(Chapter(first, chapter.title, chapter.source, chapter.pages))
            continue
        start = 0
        for k, size in enumerate(sizes, 1):
            title = f'{base_title} (parte {k})' if base_title else f'Parte {k}'
            result.append(Chapter(first + k - 1, title, chapter.source, chapter.pages[start:start + size]))
            if chapter.number in ficha_titles:
                new_titles[first + k - 1] = title
            start += size
        detail = ', '.join(f'capítulo {first + k} con {size} páginas' for k, size in enumerate(sizes))
        scan.warnings.append(f'Obra «{scan.name}»: el capítulo {chapter.number} tiene {len(chapter.pages)} páginas '
                             f'(máximo {MAX_PANELS_PER_CHAPTER}); dividido en {len(sizes)} partes: {detail}. Los siguientes se '
                             f'renumeran: si la obra ya estaba importada con la numeración antigua, usa '
                             f'`-- --replace <slug>:<n>,…` con los capítulos afectados.')
    scan.chapters = result
    if ficha_titles:
        scan.ficha['chapters'] = new_titles


def _collect_chapter_dirs(directory: Path, work_dir: Path, scan: ComicScan, depth: int = 0) -> list[tuple[ChapterName, Path]]:
    found: list[tuple[ChapterName, Path]] = []
    for entry in _sorted_entries(directory):
        if entry.is_dir():
            parsed = parse_chapter_name(entry.name)
            if parsed:
                found.append((parsed, entry))
            elif depth < 2 and cover_rank(entry.name) is None:
                found.extend(_collect_chapter_dirs(entry, work_dir, scan, depth + 1))
        elif entry.is_file() and entry.suffix.lower() in ARCHIVE_EXTS:
            parsed = parse_chapter_name(entry.stem)
            if not parsed:
                scan.warnings.append(f'{entry.name}: no parece un capítulo por el nombre; se ignora.')
                continue
            try:
                found.append((parsed, extract_archive(entry, work_dir)))
            except (zipfile.BadZipFile, OSError) as err:
                scan.errors.append(f'{entry.name}: no se puede abrir el archivo comprimido ({err}); capítulo omitido.')
    return found


def _rel(path: Path, base: Path) -> str:
    try:
        return str(path.relative_to(base))
    except ValueError:
        return path.name


def scan_comic(comic_dir: Path, asker: Asker, work_dir: Path) -> ComicScan:
    origin_file = comic_dir / ORIGIN_FILE
    origin = Path(origin_file.read_text(encoding='utf-8').strip()) if origin_file.is_file() else comic_dir
    scan = ComicScan(name=comic_dir.name, source=comic_dir, origin=origin)
    scan.ficha, scan.warnings = read_ficha(comic_dir)
    sidecar = saved_ficha_path(scan)
    if origin.is_file() and sidecar.is_file():
        try:
            data = json.loads(_read_text(sidecar))
            if isinstance(data, dict):
                scan.ficha.update(_normalize_ficha(data))
        except json.JSONDecodeError:
            scan.warnings.append(f'{sidecar.name} no es un JSON válido; se ignora.')
    covers: list[tuple[int, int, Page]] = []  # (lugar, prioridad del nombre, página)

    def add_covers(pages: list[Page], place: int) -> None:
        for page in pages:
            covers.append((place, cover_rank(page.path.name) if cover_rank(page.path.name) is not None else 99, page))

    # Portadas en la raíz y en carpetas que no son capítulos.
    root_images = [p for p in _sorted_entries(comic_dir) if p.is_file() and _is_image_candidate(p)]
    for path in root_images:
        if cover_rank(path.name) is not None:
            page, error = load_image(path)
            if page:
                add_covers([page], 0)
            else:
                scan.warnings.append(f'Portada descartada: {error}')
    for sub in (p for p in _sorted_entries(comic_dir) if p.is_dir() and parse_chapter_name(p.name) is None):
        folder_is_cover = cover_rank(sub.name) is not None
        for path in (p for p in _sorted_entries(sub) if p.is_file() and _is_image_candidate(p)):
            if folder_is_cover or cover_rank(path.name) is not None:
                page, error = load_image(path)
                if page:
                    add_covers([page], 1)
                else:
                    scan.warnings.append(f'Portada descartada: {error}')

    # Capítulos.
    loaded: dict[int, list[tuple[Path, ChapterName, _ChapterLoad]]] = {}
    for parsed, directory in _collect_chapter_dirs(comic_dir, work_dir, scan):
        label = _rel(directory, comic_dir) if comic_dir in directory.parents else directory.name
        if parsed.number is None:
            scan.warnings.append(f'Carpeta omitida: {parsed.problem}')
            continue
        load = _load_pages(directory, label)
        add_covers(load.covers, 2)
        scan.warnings.extend(load.warnings)
        if not load.pages and not load.errors:
            scan.warnings.append(f'{label}: no tiene imágenes; capítulo omitido.')
            continue
        loaded.setdefault(parsed.number, []).append((directory, parsed, load))

    loose = [p for p in root_images if cover_rank(p.name) is None]
    if not loaded and loose:
        scan.warnings.append('No hay carpetas de capítulo: las imágenes sueltas de la obra son el capítulo 1.')
        load = _load_pages(comic_dir, 'capítulo 1 (imágenes sueltas)', allow_nested=False)
        load.warnings = [w for w in load.warnings if 'archivos que no son páginas' not in w]
        scan.warnings.extend(load.warnings)
        loaded[1] = [(comic_dir, ChapterName(1, None), load)]
    elif loose:
        scan.warnings.append(f'Imágenes sueltas en la obra, ignoradas: {", ".join(p.name for p in loose)}.')

    for number in sorted(loaded):
        candidates = loaded[number]
        if len(candidates) > 1:
            names = [_rel(d, comic_dir) for d, _, _ in candidates]
            index = asker.choose(f'{scan.name}: hay {len(candidates)} carpetas para el capítulo {number}. ¿Cuál uso?',
                                 names + ['Ninguna (omitir el capítulo)'], default=len(names))
            if index >= len(names):
                scan.errors.append(f'Capítulo {number} omitido: varias carpetas con ese número ({", ".join(names)}). '
                                   f'Renombra una o ejecuta el script en una terminal para elegir.')
                continue
            candidates = [candidates[index]]
        directory, parsed, load = candidates[0]
        if load.errors:
            scan.errors.append(f'Capítulo {number} omitido. ' + ' '.join(load.errors))
            continue
        scan.chapters.append(Chapter(number, parsed.title, directory, load.pages))

    split_long_chapters(scan)
    scan.cover = _pick_cover(scan, covers, asker)
    return scan


def _pick_cover(scan: ComicScan, covers: list[tuple[int, int, Page]], asker: Asker) -> Page | None:
    unique: list[tuple[int, int, Page]] = []
    for item in sorted(covers, key=lambda c: (c[0], c[1], natural_key(c[2].path.name))):
        if all(item[2].digest != other[2].digest for other in unique):
            unique.append(item)
    if len(unique) == 1:
        return unique[0][2]
    if len(unique) > 1:
        options = [_rel(c[2].path, scan.source) for c in unique]
        return unique[asker.choose(f'{scan.name}: hay varias portadas posibles. ¿Cuál uso?', options, default=0)][2]
    if not scan.chapters:
        return None
    first = scan.chapters[0].pages[0]
    answer = asker.ask(f'{scan.name}: no encontré portada. Ruta de una imagen, «p» = la primera página '
                       f'({first.path.name}), «n» = sin portada', 'p') or 'p'
    answer = answer.strip().strip('"\'')
    if answer.lower() == 'p':
        return first
    if answer.lower() in ('n', 'no', 'ninguna'):
        return None
    page, error = load_image(Path(answer).expanduser())
    if page:
        return page
    scan.warnings.append(f'Portada indicada no válida ({error}); uso la primera página.')
    return first


def _is_group(directory: Path) -> bool:
    """Una carpeta que agrupa obras: sin imágenes ni capítulos propios, solo carpetas o .cbz de obras."""
    entries = _sorted_entries(directory)
    if any(p.is_file() and _is_image_candidate(p) for p in entries):
        return False
    containers = [p for p in entries if p.is_dir() or p.suffix.lower() in ARCHIVE_EXTS]
    if any(parse_chapter_name(p.name if p.is_dir() else p.stem) for p in containers):
        return False
    return bool(containers)


def adult_hint(scan: ComicScan, inbox: Path) -> str | None:
    """Motivo por el que el nombre de la obra (o de una carpeta que la agrupa) parece +18."""
    origin = scan.origin or scan.source
    names = [scan.name, origin.stem if origin.is_file() else origin.name]
    parent = origin.parent
    while parent != inbox and inbox in parent.parents:
        names.append(parent.name)
        parent = parent.parent
    for name in names:
        if is_adult_name(name):
            return f'la carpeta «{name}»'
    return None


def decide_adult(scan: ComicScan, asker: Asker, inbox: Path, force: bool) -> bool:
    """¿Se aparta como +18? --adultos manda; luego la ficha; luego el nombre, con confirmación (sin terminal, sí)."""
    if force:
        return True
    if 'isAdult' in scan.ficha:
        return bool(scan.ficha['isAdult'])
    reason = adult_hint(scan, inbox)
    if not reason:
        return False
    answer = asker.ask(f'«{scan.name}» parece +18 por {reason}. ¿Apartarla como +18 en content-adultos/ '
                       f'(no se publica)? (S/n)', 's') or 's'
    return not fold(answer).strip().startswith('n')


def find_comics(inbox: Path, work_dir: Path) -> tuple[list[Path], list[str]]:
    comics: list[Path] = []
    warnings: list[str] = []
    for entry in _sorted_entries(inbox):
        if entry.is_dir() and fold(entry.name).strip() in ILLUSTRATION_FOLDERS:
            continue  # la de tools/import_illustrations.py
        if entry.is_dir() and is_adult_name(entry.name) and _is_group(entry):
            # Carpeta «+18» que agrupa obras: cada hija es una obra (y será +18 por su carpeta).
            for child in _sorted_entries(entry):
                if child.is_dir():
                    comics.append(child)
                elif child.suffix.lower() in ARCHIVE_EXTS:
                    try:
                        extracted = extract_archive(child, work_dir, child.stem)
                        (extracted / ORIGIN_FILE).write_text(str(child), encoding='utf-8')
                        comics.append(extracted)
                    except (zipfile.BadZipFile, OSError) as err:
                        warnings.append(f'{child.name}: no se puede abrir ({err}); se ignora.')
            continue
        if entry.is_dir():
            has_images = any(p.is_file() and _is_image_candidate(p) for p in _sorted_entries(entry))
            if parse_chapter_name(entry.name) and has_images:
                warnings.append(f'«{entry.name}» parece un capítulo suelto: mételo en una carpeta con el nombre de la obra. Se ignora.')
                continue
            comics.append(entry)
        elif entry.suffix.lower() in ARCHIVE_EXTS:
            try:
                extracted = extract_archive(entry, work_dir, entry.stem)
                (extracted / ORIGIN_FILE).write_text(str(entry), encoding='utf-8')
                comics.append(extracted)
            except (zipfile.BadZipFile, OSError) as err:
                warnings.append(f'{entry.name}: no se puede abrir ({err}); se ignora.')
        elif _is_image_candidate(entry):
            warnings.append(f'{entry.name}: imagen suelta en la entrada; mete las obras en carpetas. Se ignora.')
    return comics, warnings


# ---------------------------------------------------------------------------
# Ficha completa
# ---------------------------------------------------------------------------

@dataclass
class Metadata:
    slug: str
    title: str
    synopsis: str
    author_credit: str
    license: str
    license_url: str | None
    content_warning: str | None
    tags: list[str]
    new_tags: list[dict]
    chapter_titles: dict[int, str]
    is_adult: bool = False


def _resolve_tag(raw: str, known: dict[str, dict]) -> str | None:
    slug = slugify(raw)
    if not slug:
        return None
    if slug in known:
        return slug
    for tag in known.values():
        if slugify(tag['name']) == slug:
            return tag['slug']
    return None


def complete_metadata(scan: ComicScan, asker: Asker, known_tags: dict[str, dict], defaults: dict) -> Metadata | None:
    """Ficha lista para comic.json. Una obra +18 (ficha['isAdult']) sale con is_adult y main() la aparta.

    known_tags y defaults se actualizan: las etiquetas creadas y el último autor sirven para las siguientes obras.
    """
    ficha = scan.ficha
    default_title = re.sub(r'\s+', ' ', scan.name.replace('_', ' ')).strip() or 'Obra sin título'
    title = ficha.get('title') or asker.ask('Título de la obra', default_title) or default_title
    synopsis = ficha.get('synopsis') or asker.ask('Sinopsis', None, required=True) or DEFAULT_SYNOPSIS
    author = ficha.get('authorCredit')
    if not author:
        # Solo se recuerda el autor que se pregunta: el de una ficha es de esa obra y no pasa a la siguiente.
        author = asker.ask('Autor (crédito que se muestra)', defaults.get('author'), required=True) or DEFAULT_AUTHOR
        defaults['author'] = author
    license_text = (ficha.get('license') or asker.ask('Licencia', defaults.get('license') or DEFAULT_LICENSE)
                    or DEFAULT_LICENSE)

    license_url = ficha.get('licenseUrl')
    if license_url and not re.match(r'^https?://[^\s]+$', license_url, re.IGNORECASE):
        scan.warnings.append(f'URL de la licencia descartada (solo http o https): {license_url}')
        license_url = None

    if 'tags' in ficha:
        raw_tags = ficha['tags']
    else:
        available = ', '.join(sorted(known_tags))
        raw_tags = _as_list(asker.ask(f'«{title}»: etiquetas separadas por comas (hay: {available})', '', force=True) or '')

    tags: list[str] = []
    new_tags: list[dict] = []
    for raw in raw_tags:
        slug = _resolve_tag(raw, known_tags)
        if slug is None and slugify(raw):
            kind = (asker.ask(f'La etiqueta «{raw}» no existe. ¿Crearla como género (g), tema (t) o descartarla (Enter)?', '', force=True) or '').lower()
            if kind in ('g', 'genero', 'género', 'genre', 't', 'tema', 'theme'):
                tag = {'slug': slugify(raw), 'name': raw.strip()[:60], 'type': 'genre' if kind[0] == 'g' else 'theme'}
                known_tags[tag['slug']] = tag
                new_tags.append(tag)
                slug = tag['slug']
            else:
                scan.warnings.append(f'Etiqueta descartada: {raw}')
        elif slug is None:
            scan.warnings.append(f'Etiqueta descartada: {raw}')
        if slug and slug not in tags:
            tags.append(slug)

    slug = ficha.get('slug') if SLUG_RE.match(ficha.get('slug') or '') else slugify(title)
    if not slug:
        fallback = slugify(scan.name) or 'obra-' + hashlib.sha1(scan.name.encode()).hexdigest()[:6]
        slug = slugify(asker.ask(f'El título no sirve para la URL. Nombre para la URL (letras, números y guiones)', fallback) or '') or fallback

    chapter_numbers = {c.number for c in scan.chapters}
    chapter_titles = {c.number: c.title for c in scan.chapters if c.title}
    for number, chapter_title in ficha.get('chapters', {}).items():
        if number in chapter_numbers:
            chapter_titles[number] = chapter_title

    return Metadata(slug=slug, title=title, synopsis=synopsis, author_credit=author, license=license_text,
                    license_url=license_url, content_warning=ficha.get('contentWarning'), tags=tags,
                    new_tags=new_tags, chapter_titles=chapter_titles, is_adult=bool(ficha.get('isAdult')))


# ---------------------------------------------------------------------------
# content/
# ---------------------------------------------------------------------------

def load_tags(content_dir: Path) -> list[dict]:
    path = content_dir / 'tags.json'
    if not path.exists():
        return [dict(tag) for tag in BASE_TAGS]
    try:
        data = json.loads(_read_text(path))
    except json.JSONDecodeError as err:
        raise FatalError(f'{path} no es un JSON válido (línea {err.lineno}); arréglalo o bórralo y vuelve a ejecutar.') from err
    if not isinstance(data, list) or not all(isinstance(t, dict) and {'slug', 'name', 'type'} <= set(t) for t in data):
        raise FatalError(f'{path} debe ser una lista de {{"slug", "name", "type"}}.')
    return data


def save_tags(content_dir: Path, tags: list[dict]) -> None:
    content_dir.mkdir(parents=True, exist_ok=True)
    unique: dict[str, dict] = {}
    for tag in tags:
        unique.setdefault(tag['slug'], {'slug': tag['slug'], 'name': tag['name'], 'type': tag['type']})
    (content_dir / 'tags.json').write_text(json.dumps(list(unique.values()), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def _yes(answer: str | None) -> bool:
    return fold(answer or '').strip() in {'s', 'si', 'y', 'yes'}


def saved_ficha_path(scan: ComicScan) -> Path:
    origin = scan.origin or scan.source
    return origin.with_name(f'{origin.stem}.{SAVED_FICHA}') if origin.is_file() else origin / SAVED_FICHA


def write_comic(scan: ComicScan, meta: Metadata, content_dir: Path, asker: Asker, adult_dir: bool = False) -> Path | None:
    if meta.is_adult != adult_dir:
        # Una obra +18 nunca va a content/ (la importaría a la parte pública) ni una normal a content-adultos/.
        raise ValueError(f'{meta.slug}: obra {"+18" if meta.is_adult else "normal"} en la carpeta equivocada')
    target = content_dir / meta.slug
    source_id = str((scan.origin or scan.source).resolve())
    if target.exists():
        marker = target / MARKER
        owned = marker.is_file() and marker.read_text(encoding='utf-8').strip() == source_id
        if not owned:
            answer = asker.ask(f'content/{meta.slug} ya existe y no la preparó este script desde esta obra. ¿Sobrescribirla? (s/N)', 'n')
            if not _yes(answer):
                scan.errors.append(f'content/{meta.slug} ya existe; no se toca. Bórrala o cambia el slug en {SAVED_FICHA}.')
                return None
        shutil.rmtree(target)

    target.mkdir(parents=True)
    (target / MARKER).write_text(source_id, encoding='utf-8')
    comic_json = {
        'title': meta.title,
        'synopsis': meta.synopsis,
        'authorCredit': meta.author_credit,
        'license': meta.license,
        'licenseUrl': meta.license_url,
        'isAdult': meta.is_adult,
        'contentWarning': meta.content_warning,
        'tags': meta.tags,
        'chapters': {str(n): {'title': t} for n, t in sorted(meta.chapter_titles.items())},
    }
    (target / 'comic.json').write_text(json.dumps(comic_json, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if scan.cover:
        shutil.copyfile(scan.cover.path, target / f'cover.{scan.cover.type}')
    for chapter in scan.chapters:
        chapter_dir = target / f'{chapter.number:03d}'
        chapter_dir.mkdir()
        for position, page in enumerate(chapter.pages, 1):
            shutil.copyfile(page.path, chapter_dir / f'{position:03d}.{page.type}')

    saved = {
        'slug': meta.slug, 'title': meta.title, 'synopsis': meta.synopsis, 'authorCredit': meta.author_credit,
        'license': meta.license, 'licenseUrl': meta.license_url, 'contentWarning': meta.content_warning,
        'tags': meta.tags, 'isAdult': meta.is_adult,
    }
    try:
        saved_ficha_path(scan).write_text(json.dumps(saved, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    except OSError as err:
        scan.warnings.append(f'No pude guardar {SAVED_FICHA} en la carpeta de la obra ({err.strerror or err}).')
    return target


# ---------------------------------------------------------------------------
# Programa
# ---------------------------------------------------------------------------

def run_npm_import(extra: list[str], content_dir: Path) -> int:
    npm = shutil.which('npm') or 'npm'
    # Siempre (es incremental): con un dist viejo, por ejemplo tras un git pull, se importaría con código antiguo.
    print('Compilando (npm run build)…', flush=True)
    if subprocess.run([npm, 'run', 'build'], cwd=ROOT).returncode != 0:
        print('No compila: no se importa nada.', flush=True)
        return 1
    env = os.environ.copy()
    env['CONTENT_DIR'] = str(content_dir)  # el entorno manda sobre --env-file
    command = [npm, 'run', 'content:import'] + (['--', *extra] if extra else [])
    print(f'\nEjecutando: {" ".join(command[1:])}', flush=True)
    return subprocess.run(command, cwd=ROOT, env=env).returncode


def _parse_args(argv: list[str]) -> tuple[argparse.Namespace, list[str]]:
    extra: list[str] = []
    if '--' in argv:
        index = argv.index('--')
        argv, extra = argv[:index], argv[index + 1:]
    parser = argparse.ArgumentParser(prog='import_comics.py', description='Importa a Koma las obras de la carpeta de entrada.')
    parser.add_argument('--entrada', type=Path, default=DEFAULT_INBOX, help='carpeta con las obras (por defecto, comics-inbox/)')
    parser.add_argument('--contenido', type=Path, default=DEFAULT_CONTENT, help='carpeta content/ que lee content:import')
    parser.add_argument('--simular', action='store_true', help='solo enseña qué haría; no escribe ni importa')
    parser.add_argument('--sin-importar', action='store_true', help='prepara content/ pero no ejecuta npm run content:import')
    parser.add_argument('--si', '--no-preguntar', dest='no_preguntar', action='store_true', help='no pregunta: usa los valores por defecto')
    parser.add_argument('--autor', help='autor por defecto de las obras sin ficha')
    parser.add_argument('--licencia', help=f'licencia por defecto (si no, «{DEFAULT_LICENSE}»)')
    parser.add_argument('--adultos', action='store_true', help='todas las obras de esta pasada son +18: se apartan sin importarlas')
    parser.add_argument('--contenido-adultos', type=Path, help='dónde se apartan las obras +18 (por defecto, content-adultos/ junto a content/)')
    return parser.parse_args(argv), extra


def _print_scan(asker: Asker, scan: ComicScan, verbose: bool) -> None:
    for chapter in scan.chapters:
        title = f' «{chapter.title}»' if chapter.title else ''
        asker.say(f'    capítulo {chapter.number}{title}: {len(chapter.pages)} páginas ({chapter.source.name})')
        if verbose:
            asker.say(f'      orden: {", ".join(p.path.name for p in chapter.pages)}')
    asker.say(f'    portada: {scan.cover.path.name if scan.cover else "ninguna"}')
    for warning in scan.warnings:
        asker.say(f'    [aviso] {warning}')
    for error in scan.errors:
        asker.say(f'    [error] {error}')


def main(argv: list[str] | None = None, input_fn: Callable[[str], str] = input, out: TextIO | None = None,
         run_import: Callable[[list[str], Path], int] | None = None, interactive: bool | None = None) -> int:
    args, extra = _parse_args(list(sys.argv[1:] if argv is None else argv))
    if interactive is None:
        interactive = sys.stdin.isatty()
    asker = Asker(interactive=interactive and not args.no_preguntar, input_fn=input_fn, out=out, terminal=interactive)
    inbox: Path = args.entrada.resolve()
    content: Path = args.contenido.resolve()
    adult_content: Path = (args.contenido_adultos or content.parent / 'content-adultos').resolve()

    if not inbox.is_dir():
        inbox.mkdir(parents=True)
        asker.say(f'Creada la carpeta {inbox}. Copia ahí tus obras (una carpeta o un .cbz por obra) y vuelve a ejecutar.')
        return 0

    try:
        file_tags = load_tags(content)
        adult_file_tags = load_tags(adult_content)
    except FatalError as err:
        asker.say(f'[error] {err}')
        return 2
    known_tags = {t['slug']: t for t in BASE_TAGS} | {t['slug']: t for t in adult_file_tags} | {t['slug']: t for t in file_tags}
    defaults: dict = {'author': args.autor, 'license': args.licencia}

    written: list[tuple[str, Metadata]] = []  # a content/: se importan
    adults: list[tuple[str, Metadata]] = []  # a content-adultos/: no se importan
    skipped: list[str] = []
    used_slugs: set[str] = set()
    with tempfile.TemporaryDirectory(prefix='koma-import-') as work_name:
        comics, warnings = find_comics(inbox, Path(work_name))
        for warning in warnings:
            asker.say(f'[aviso] {warning}')
        if not comics:
            asker.say(f'No hay obras en {inbox}.')
            return 0
        asker.say(f'Obras encontradas en {inbox}: {len(comics)}' + ('  (simulación: no se escribe nada)' if args.simular else ''))

        for comic_dir in comics:
            asker.say(f'\n== {comic_dir.name} ==')
            scan = scan_comic(comic_dir, asker, Path(work_name))
            if not scan.chapters:
                scan.errors.append('Sin capítulos que se puedan importar: obra omitida.')
                _print_scan(asker, scan, args.simular)
                skipped.append(scan.name)
                continue
            question_asker = Asker(False, out=asker.out) if args.simular else asker
            scan.ficha['isAdult'] = decide_adult(scan, question_asker, inbox, args.adultos)
            if args.simular:
                meta = complete_metadata(scan, question_asker, dict(known_tags), dict(defaults))
            else:
                meta = complete_metadata(scan, asker, known_tags, defaults)
            if meta is None:
                _print_scan(asker, scan, args.simular)
                skipped.append(scan.name)
                continue
            base_slug, n = meta.slug, 2
            while meta.slug in used_slugs:
                meta.slug = f'{base_slug}-{n}'
                n += 1
            if meta.slug != base_slug:
                scan.warnings.append(f'Otra obra ya usa «{base_slug}»: esta irá como «{meta.slug}».')
            used_slugs.add(meta.slug)
            destination = adult_content if meta.is_adult else content
            bucket = adults if meta.is_adult else written
            label = ' (+18: se aparta, no se importa)' if meta.is_adult else ''

            if args.simular:
                asker.say(f'  -> {destination.name}/{meta.slug}{label}  «{meta.title}» de {meta.author_credit}; '
                          f'etiquetas: {", ".join(meta.tags) or "ninguna"}')
                _print_scan(asker, scan, True)
                bucket.append((scan.name, meta))
                continue
            target = write_comic(scan, meta, destination, asker, adult_dir=meta.is_adult)
            _print_scan(asker, scan, False)
            if target is None:
                skipped.append(scan.name)
                continue
            asker.say(f'  -> {target}{label}')
            bucket.append((scan.name, meta))

    asker.say(f'\nResumen: {len(written)} obra(s) para importar, {len(adults)} +18 apartada(s), {len(skipped)} omitida(s)'
              + (f': {", ".join(skipped)}' if skipped else '') + '.')
    if adults:
        asker.say(f'Las +18 quedan en {adult_content} con isAdult: true. No se importan: Koma aún no tiene la '
                  f'sección +18 (RN-17, fase 3).')
    if args.simular:
        return 0

    def tags_for(group: list[tuple[str, Metadata]], existing: list[dict]) -> list[dict]:
        used = {slug for _, meta in group for slug in meta.tags}
        return existing + [known_tags[slug] for slug in sorted(used) if slug in known_tags]

    if adults:
        save_tags(adult_content, tags_for(adults, adult_file_tags))
    if not written:
        return 0 if adults or not skipped else 1
    save_tags(content, tags_for(written, file_tags))

    if args.sin_importar:
        asker.say(f'Listo en {content}. Para subirlo: npm run content:import')
        return 0
    return (run_import or run_npm_import)(extra, content)

if __name__ == '__main__':
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='replace')
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print('\nCancelado.')
        sys.exit(130)
