"""Publica en el tablero de la comunidad las ilustraciones de comics-inbox/ilustraciones/.

A diferencia de las obras (que se importan por consola), una ilustración la publica una cuenta registrada por la
API y la aprueba el admin (RN-22, contrato del bloque 6). Este script hace exactamente eso, con la app arrancada:

  1. Recorre la carpeta. Las subcarpetas son etiquetas (ilustraciones/fantasia/dragon.png → fantasia), salvo
     «pendientes»: lo que haya dentro se sube pero no se aprueba, para tener algo que revisar en /admin.
  2. Título, descripción y etiquetas de una ficha junto a la imagen (dragon.txt o dragon.json) o de un
     ilustraciones.csv (archivo;titulo;descripcion;etiquetas). Sin ficha, el título sale del nombre del archivo
     («dragon_rojo.png» → «Dragon rojo»); si el nombre no significa nada (IMG_1234, img09302932, capturas,
     WhatsApp…), lo pregunta. Las etiquetas, si la ficha no las trae, se preguntan SIEMPRE (también con --si),
     con las de las carpetas como propuesta. Libres: de 0 a 5, de 2 a 30 caracteres, normalizadas como el servidor.
  3. Imagen con las reglas de RN-10 (JPG, PNG o WebP por firma, 5 MB). Una mala se omite con su motivo.
  3b. Autor: del campo «Autor:» de la ficha o del nombre del archivo («Autor - Título.png», o como los de
     ArtStation: «li-moly-11211-quiet_place.jpg» → Li Moly, «Quiet place»), con confirmación en caliente. Cada
     autor publica con su propia cuenta, que lleva su nombre (PATCH /api/me), y la conserva entre pasadas.
  4. Publican las cuentas ilustrador1…10@demo.test, que crea «npm run demo:data» con la misma contraseña (la de
     SEED_READER_PASSWORD): tantas como ilustraciones nuevas, 10 como mucho, con las ilustraciones repartidas a
     partes iguales. Si falta alguna, la registra por la API (el registro admite 3 altas por hora, RN-13).
  5. Sube cada ilustración y la aprueba como admin enseguida (así nunca choca con el tope de 5 pendientes por
     cuenta). Contraseñas ocultas por la terminal o de KOMA_ADMIN_PASSWORD y KOMA_PASSWORD.
  6. Apunta lo subido en ilustraciones/.koma-subidas.json (por URL de la app): otra pasada no repite nada y
     reintenta las aprobaciones que fallaron.

Uso (desde la raíz, con la app arrancada: npm run dev, y npm run demo:data hecho):
  python tools/import_illustrations.py --simular          # enseña qué haría, sin tocar la web
  python tools/import_illustrations.py                    # sube y aprueba (salvo «pendientes»)
  python tools/import_illustrations.py --dejar-pendientes 3   # además, las 3 últimas quedan pendientes
  python tools/import_illustrations.py --sin-aprobar      # todo pendiente (como mucho 5 por cuenta)
  python tools/import_illustrations.py --url http://koma.local   # otra dirección (la de APP_URL)

Solo biblioteca estándar (Python 3.10+). Tests: python -m unittest discover -s tools -p "test_*.py"
"""

from __future__ import annotations

import argparse
import csv
import getpass
import io
import json
import os
import re
import sys
import unicodedata
import uuid
from dataclasses import dataclass, field
from http.cookiejar import CookieJar
from pathlib import Path
from typing import Callable, TextIO
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPCookieProcessor, Request, build_opener

sys.path.insert(0, str(Path(__file__).resolve().parent))

import import_comics as ic  # noqa: E402

DEFAULT_FOLDER = ic.DEFAULT_INBOX / 'ilustraciones'
DEFAULT_URL = 'http://localhost:3000'
DEFAULT_ADMIN = 'admin@demo.test'
MAX_ACCOUNTS = 10

# Las cuentas que crea `npm run demo:data` (DEMO_ILLUSTRATORS de server/src/scripts/demo-data.ts), duplicadas de
# forma explícita; un test comprueba que son las mismas.
ILLUSTRATOR_ACCOUNTS: list[dict] = [
    {'email': 'ilustrador1@demo.test', 'displayName': 'Luna Trazos'},
    {'email': 'ilustrador2@demo.test', 'displayName': 'Mar Acuarela'},
    {'email': 'ilustrador3@demo.test', 'displayName': 'Tinta Roja'},
    {'email': 'ilustrador4@demo.test', 'displayName': 'Pablo Bocetos'},
    {'email': 'ilustrador5@demo.test', 'displayName': 'Sara Pincel'},
    {'email': 'ilustrador6@demo.test', 'displayName': 'Leo Viñetas'},
    {'email': 'ilustrador7@demo.test', 'displayName': 'Nora Lápiz'},
    {'email': 'ilustrador8@demo.test', 'displayName': 'Iván Color'},
    {'email': 'ilustrador9@demo.test', 'displayName': 'Alba Grafito'},
    {'email': 'ilustrador10@demo.test', 'displayName': 'Hugo Sketch'},
]
REGISTRY = '.koma-subidas.json'
CSV_NAMES = {'ilustraciones.csv', 'fichas.csv'}
PENDING_FOLDERS = {'pendientes', 'pendiente'}

# Mismos valores que server/src/config/limits.ts (RN-22).
TITLE_MAX = 100
DESCRIPTION_MAX = 500
TAGS_MAX = 5
TAG_MIN = 2
TAG_MAX = 30
LOGIN_ATTEMPTS = 3  # el servidor admite 5 por cada 15 min (RN-13)

CONTENT_TYPES = {'jpg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp'}


class FatalError(Exception):
    """Error que impide seguir: la app no responde o rechaza el origen (CSRF)."""


# ---------------------------------------------------------------------------
# Nombres, títulos y etiquetas
# ---------------------------------------------------------------------------

_GENERIC_WORDS = {
    'img', 'image', 'imagen', 'imagenes', 'dsc', 'dscn', 'dscf', 'pxl', 'photo', 'foto', 'pic', 'picture', 'scan',
    'escaneo', 'screenshot', 'captura', 'pantalla', 'whatsapp', 'telegram', 'wa', 'untitled', 'sin', 'titulo',
    'download', 'descarga', 'file', 'archivo', 'copy', 'copia', 'edited', 'editado', 'ilustracion', 'illustration',
    'dibujo', 'drawing', 'nuevo', 'new', 'de', 'at', 'a', 'las', 'am', 'pm', 'jpg', 'jpeg', 'png', 'webp',
}
_PREFIX_DIGITS_RE = re.compile(r'^(img|image|imagen|dsc[nf]?|pxl|wa|vid|pic|photo|foto|scan|screenshot)\d+$')
_HEX_RE = re.compile(r'^[0-9a-f]+$')


def _generic_token(token: str) -> bool:
    if token.isdigit() or token in _GENERIC_WORDS or _PREFIX_DIGITS_RE.match(token):
        return True
    digits = sum(c.isdigit() for c in token)
    if len(token) >= 4 and digits and _HEX_RE.match(token):
        return True  # trozos de un hash o de un UUID
    return len(token) >= 6 and digits / len(token) >= 0.4  # cadenas aleatorias como a8s7d6f5g4h3j2


def is_generic_name(stem: str) -> bool:
    """¿El nombre del archivo no dice nada (cámara, captura, WhatsApp, hash, solo números…)?"""
    tokens = re.findall(r'[a-z0-9]+', ic.fold(stem))
    return not tokens or all(_generic_token(t) for t in tokens)


def _single_line(text: str) -> str:
    return re.sub(r'\s+', ' ', ''.join(' ' if unicodedata.category(c) == 'Cc' else c for c in text)).strip()


def title_from_name(stem: str) -> str:
    text = re.sub(r'^\d+\s*[-_.)]*\s*(?=\D)', '', stem.strip())  # «01 - Atardecer» → «Atardecer»
    text = _single_line(text.replace('_', ' ').replace('-', ' '))
    if not text:
        return ''
    return (text[0].upper() + text[1:])[:TITLE_MAX]


_TITLE_NOISE = {'screenshot', 'captura', 'ilustracion', 'ilustration', 'illustration', 'artwork', 'wip'}


def _pretty_author(text: str) -> str:
    words = [w for w in re.split(r'[\s_-]+', text.strip()) if w]
    if any(c.isupper() for c in text):
        return ' '.join(words)
    return ' '.join(w[0].upper() + w[1:] for w in words)


def parse_author_title(stem: str) -> tuple[str | None, str | None]:
    """Autor y título de un nombre como «Autor - Título» o «li-moly-11211-quiet_place» (ArtStation y similares).

    Detrás del autor (1 a 3 palabras) va un número, una palabra de relleno (screenshot, ilustración…) o, si el
    nombre mezcla guiones y espacios, el primer espacio. Si no encaja, (None, None): el título sale del nombre.
    """
    text = stem.strip()
    if is_generic_name(text):
        return None, None
    if ' - ' in text:
        left, right = (part.strip() for part in text.split(' - ', 1))
        if left and right and re.search(r'[^\W\d_]', left) and not left.isdigit():
            return _pretty_author(left), title_from_name(right) or None
        return None, None
    pieces = re.split(r'([\s-]+)', text)
    tokens = pieces[0::2]
    separators = [''] + pieces[1::2]
    mixed = '-' in text and ' ' in text
    boundary = None
    for index in range(1, len(tokens)):
        token = tokens[index]
        if token.isdigit() or ic.fold(token) in _TITLE_NOISE or (mixed and ' ' in separators[index]):
            boundary = index
            break
    if boundary is None or not 1 <= boundary <= 3:
        return None, None
    author_tokens = tokens[:boundary]
    if not all(re.fullmatch(r'[^\W\d_]+', t) for t in author_tokens):
        return None, None
    words = [w for t in tokens[boundary:] for w in t.split('_')
             if w and not w.isdigit() and ic.fold(w) not in _TITLE_NOISE]
    if not words:
        return None, None
    return _pretty_author(' '.join(author_tokens)), title_from_name(' '.join(words)) or None


def tag_slug(text: str) -> str:
    """La regla del slug de RN-09 (toSlug de comics.rules.ts), con la que el servidor normaliza las etiquetas."""
    no_marks = ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.category(c).startswith('M'))
    return re.sub(r'^-+|-+$', '', re.sub(r'[^a-z0-9]+', '-', no_marks.lower()))


def clean_tags(raw: list[str]) -> tuple[list[str], list[str]]:
    tags: list[str] = []
    warnings: list[str] = []
    for item in raw:
        tag = tag_slug(item)
        if not tag or tag in tags:
            continue
        if not TAG_MIN <= len(tag) <= TAG_MAX:
            warnings.append(f'etiqueta «{item}» descartada (de {TAG_MIN} a {TAG_MAX} caracteres)')
            continue
        tags.append(tag)
    if len(tags) > TAGS_MAX:
        warnings.append(f'como mucho {TAGS_MAX} etiquetas: se quedan {", ".join(tags[:TAGS_MAX])}')
        tags = tags[:TAGS_MAX]
    return tags, warnings


# ---------------------------------------------------------------------------
# Exploración
# ---------------------------------------------------------------------------

@dataclass
class Item:
    path: Path
    rel: str
    title: str
    description: str | None
    tags: list[str]
    pending: bool
    digest: str
    type: str
    warnings: list[str] = field(default_factory=list)
    author: str | None = None


def _norm(key: str) -> str:
    return re.sub(r'[^a-z0-9]', '', ic.fold(key))


_CSV_COLUMNS = {
    'file': {'archivo', 'file', 'imagen', 'image', 'nombre', 'filename'},
    'title': {'titulo', 'title'},
    'description': {'descripcion', 'description', 'sinopsis', 'texto'},
    'tags': {'etiquetas', 'tags'},
    'author': {'autor', 'autora', 'author', 'artista', 'artist'},
}


def _read_csv(path: Path) -> dict[str, dict]:
    text = ic._read_text(path)
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=';,\t')
    except csv.Error:
        dialect = csv.excel
    rows: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(text), dialect=dialect):
        record: dict = {}
        for key, value in row.items():
            if key is None or value is None:
                continue
            for name, aliases in _CSV_COLUMNS.items():
                if _norm(key) in aliases and value.strip():
                    record[name] = value.strip()
        if record.get('file'):
            rows[record.pop('file').replace('\\', '/').lower()] = record
    return rows


class _Fichas:
    """Fichas de cada imagen: <nombre>.json, <nombre>.txt/.md y los ilustraciones.csv de su carpeta y las de encima."""

    def __init__(self, base: Path):
        self.base = base
        self.csv_cache: dict[Path, list[tuple[Path, dict[str, dict]]]] = {}
        self.warnings: list[str] = []

    def _csvs(self, directory: Path) -> list[tuple[Path, dict[str, dict]]]:
        if directory not in self.csv_cache:
            found = []
            for entry in directory.iterdir():
                if entry.is_file() and entry.name.lower() in CSV_NAMES:
                    try:
                        found.append((directory, _read_csv(entry)))
                    except (csv.Error, OSError) as err:
                        self.warnings.append(f'{entry.name}: no se puede leer ({err}); se ignora.')
            self.csv_cache[directory] = found
        return self.csv_cache[directory]

    def get(self, image: Path) -> dict:
        data: dict = {}
        directory = image.parent
        chain = [directory, *[p for p in directory.parents if self.base == p or self.base in p.parents]]
        for folder in reversed(chain):  # la más cercana manda
            for csv_dir, rows in self._csvs(folder):
                key = image.relative_to(csv_dir).as_posix().lower()
                row = rows.get(key) or rows.get(image.name.lower())
                if row:
                    data.update(row)
                    if 'tags' in data and isinstance(data['tags'], str):
                        data['tags'] = ic._as_list(data['tags'])
        for ext in ('.txt', '.md'):
            sidecar = image.with_suffix(ext)
            if sidecar.is_file():
                text = ic._read_text(sidecar)
                parsed = ic._normalize_ficha(ic._parse_key_values(text))
                if parsed:
                    data.update(_from_ficha(parsed))
                elif text.strip():
                    data['description'] = text.strip()
        sidecar = image.with_suffix('.json')
        if sidecar.is_file():
            try:
                raw = json.loads(ic._read_text(sidecar))
                if isinstance(raw, dict):
                    data.update(_from_ficha(ic._normalize_ficha(raw)))
            except json.JSONDecodeError as err:
                self.warnings.append(f'{sidecar.name} no es un JSON válido (línea {err.lineno}); se ignora.')
        return data


def _from_ficha(ficha: dict) -> dict:
    data: dict = {}
    if ficha.get('title'):
        data['title'] = ficha['title']
    if ficha.get('synopsis'):
        data['description'] = ficha['synopsis']
    if ficha.get('tags'):
        data['tags'] = ficha['tags']
    if ficha.get('authorCredit'):
        data['author'] = ficha['authorCredit']
    return data


def scan_illustrations(base: Path, asker: ic.Asker) -> tuple[list[Item], list[str]]:
    warnings: list[str] = []
    fichas = _Fichas(base)

    # 1.ª pasada: imágenes válidas, con sus etiquetas de carpeta y si quedan pendientes.
    found: list[tuple[Path, list[str], bool, ic.Page]] = []

    def walk(directory: Path, folder_tags: list[str], pending: bool, depth: int) -> None:
        for entry in ic._sorted_entries(directory):
            if entry.is_file():
                if entry.name == REGISTRY or not ic._is_image_candidate(entry):
                    continue
                page, error = ic.load_image(entry)
                if error or page is None:
                    warnings.append(f'{entry.relative_to(base).as_posix()}: omitida. {error}')
                else:
                    found.append((entry, folder_tags, pending, page))
            elif entry.is_dir() and depth < 6:
                if ic.fold(entry.name).strip() in PENDING_FOLDERS:
                    walk(entry, folder_tags, True, depth + 1)
                else:
                    walk(entry, folder_tags + [entry.name], pending, depth + 1)

    if base.is_dir():
        walk(base, [], False, 0)

    # Entre imágenes idénticas se sube una: la que tiene ficha y, si no, la de nombre con significado.
    groups: dict[str, list[tuple[Path, list[str], bool, ic.Page]]] = {}
    for entry in found:
        groups.setdefault(entry[3].digest, []).append(entry)
    chosen: dict[str, Path] = {}
    for digest, group in groups.items():
        best = min(group, key=lambda e: (not fichas.get(e[0]).get('title'), is_generic_name(e[0].stem)))
        chosen[digest] = best[0]
        for other in group:
            if other is not best:
                warnings.append(f'{other[0].relative_to(base).as_posix()} es idéntica a '
                                f'{best[0].relative_to(base).as_posix()}; se sube una sola vez.')

    # 2.ª pasada, en el orden de la carpeta: título (preguntado si el nombre no dice nada), descripción y
    # etiquetas (preguntadas siempre que la ficha no las traiga, también con --si).
    items: list[Item] = []
    counter = 0
    for path, folder_tags, pending, page in found:
        if chosen[page.digest] != path:
            continue
        rel = path.relative_to(base).as_posix()
        ficha = fichas.get(path)
        item_warnings: list[str] = []
        title = _single_line(ficha.get('title') or '')
        if not title:
            if is_generic_name(path.stem):
                counter += 1
                default = f'Ilustración {counter}'
                title = _single_line(asker.ask(f'«{rel}» no tiene un nombre que sirva de título. Título', default) or default)
            else:
                title = title_from_name(path.stem) or f'Ilustración {counter + 1}'
        author = _single_line(ficha.get('author') or '') or None
        if not ficha.get('title'):
            guess_author, guess_title = parse_author_title(path.stem)
            if guess_author and author:
                title = guess_title or title  # autor de la ficha: del nombre solo se toma el título
            elif guess_author:
                answer = (asker.ask(f'«{rel}»: ¿autor «{guess_author}» y título «{guess_title}»? (Enter = sí; '
                                    f'«Autor - Título» para corregir; «-» = sin autor)', '') or '').strip()
                if answer == '-':
                    pass  # sin autor; el título sale del nombre entero
                elif ' - ' in answer:
                    author, title = (_single_line(part) for part in answer.split(' - ', 1))
                elif answer:
                    author, title = guess_author, _single_line(answer)
                else:
                    author, title = guess_author, guess_title or title
        if len(title) > TITLE_MAX:
            item_warnings.append(f'título recortado a {TITLE_MAX} caracteres')
            title = title[:TITLE_MAX].rstrip()
        description = ic.clean_text(ficha.get('description'))
        if description:
            description = ''.join(c for c in description.replace('\r\n', '\n') if c == '\n' or unicodedata.category(c) != 'Cc')
            if len(description) > DESCRIPTION_MAX:
                item_warnings.append(f'descripción recortada a {DESCRIPTION_MAX} caracteres')
                description = description[:DESCRIPTION_MAX].rstrip()
        if ficha.get('tags'):
            raw_tags = list(ficha['tags']) + folder_tags
        else:
            suggested = ', '.join(clean_tags(folder_tags)[0])
            answer = asker.ask(f'«{title}» ({rel}): etiquetas separadas por comas («-» = ninguna)', suggested, force=True) or ''
            raw_tags = [] if answer.strip() == '-' else ic._as_list(answer)
        tags, tag_warnings = clean_tags(raw_tags)
        item_warnings.extend(tag_warnings)
        warnings.extend(f'{rel}: {w}' for w in item_warnings)
        items.append(Item(path, rel, title, description, tags, pending, page.digest, page.type, item_warnings, author))

    warnings.extend(fichas.warnings)
    return items, warnings


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

class Session:
    """Una sesión HTTP con sus cookies y el Origin de la app (control CSRF)."""

    def __init__(self, base_url: str):
        self.base = base_url.rstrip('/')
        parts = urlsplit(self.base)
        self.origin = f'{parts.scheme}://{parts.netloc}'
        self.opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def request(self, method: str, path: str, body: dict | None = None,
                multipart: tuple[dict[str, str], bytes, str] | None = None, timeout: float = 30) -> tuple[int, dict]:
        headers = {'Origin': self.origin, 'Accept': 'application/json'}
        data: bytes | None = None
        if body is not None:
            data = json.dumps(body).encode()
            headers['Content-Type'] = 'application/json'
        elif multipart is not None:
            fields, image, image_type = multipart
            boundary = f'----koma{uuid.uuid4().hex}'
            chunks: list[bytes] = []
            for name, value in fields.items():  # los textos antes que la imagen
                chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n'
                              f'Content-Type: text/plain; charset=utf-8\r\n\r\n'.encode() + value.encode() + b'\r\n')
            chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="image.{image_type}"\r\n'
                          f'Content-Type: {CONTENT_TYPES[image_type]}\r\n\r\n'.encode() + image + b'\r\n')
            chunks.append(f'--{boundary}--\r\n'.encode())
            data = b''.join(chunks)
            headers['Content-Type'] = f'multipart/form-data; boundary={boundary}'
        elif method == 'POST':
            data = b''
        request = Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with self.opener.open(request, timeout=timeout) as response:
                status, raw = response.status, response.read()
        except HTTPError as err:
            status, raw = err.code, err.read()
        except (URLError, OSError) as err:
            raise FatalError(f'No responde {self.base} ({getattr(err, "reason", err)}). Arranca la app (npm run dev) '
                             f'o indica su dirección con --url.') from err
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        if status == 403 and payload.get('code') == 'CSRF':
            raise FatalError(f'La app rechaza el origen {self.origin} (CSRF). Usa --url con la dirección de APP_URL de tu '
                             f'.env (por defecto, http://localhost:3000) o añade este origen a ALLOWED_ORIGINS.')
        return status, payload


def _message(status: int, payload: dict) -> str:
    detail = payload.get('message') or ''
    fields = payload.get('fields')
    if isinstance(fields, dict) and fields:
        detail += ' (' + '; '.join(f'{k}: {v}' for k, v in fields.items()) + ')'
    return f'{status} {payload.get("code", "")} {detail}'.strip()


# Si no hay KOMA_*, las del seed: `npm run ilustraciones` (tools/ilustraciones.mjs) las carga con node --env-file,
# como demo:data. Este script no lee ningún archivo de variables y nunca imprime una contraseña.
SEED_FALLBACK = {'KOMA_ADMIN_PASSWORD': 'SEED_ADMIN_PASSWORD', 'KOMA_PASSWORD': 'SEED_READER_PASSWORD'}


class Passwords:
    """Contraseñas: primero la variable de entorno; si no hay o falla, oculta por la terminal (hasta 3 intentos).

    Va aparte de las preguntas de títulos: --si o un EOF al preguntar un título no impiden pedir una contraseña.
    """

    def __init__(self, asker: ic.Asker, password_fn: Callable[[str], str], terminal: bool):
        self.asker = asker
        self.password_fn = password_fn
        self.terminal = terminal

    def get(self, env_name: str, label: str, attempt: int) -> str | None:
        from_env = os.environ.get(env_name) or os.environ.get(SEED_FALLBACK.get(env_name, ''))
        if from_env and attempt == 0:
            return from_env
        if not self.terminal:
            return None
        try:
            return self.password_fn(f'  ? Contraseña de {label}: ') or None
        except EOFError:
            self.terminal = False
            return None


def open_admin(url: str, email: str, passwords: Passwords, asker: ic.Asker) -> Session | None:
    for attempt in range(LOGIN_ATTEMPTS):
        password = passwords.get('KOMA_ADMIN_PASSWORD', email, attempt)
        if not password:
            return None
        session = Session(url)
        status, payload = session.request('POST', '/api/auth/login', {'email': email, 'password': password})
        if status == 200:
            return session
        asker.say(f'    {email}: no se pudo entrar ({_message(status, payload)}).')
        if status != 401:
            return None
    return None


class Illustrators:
    """Las cuentas ilustrador1…10@demo.test, todas con la misma contraseña (la de SEED_READER_PASSWORD).

    Las crea `npm run demo:data`. Si falta alguna, se registra por la API; el registro admite 3 altas por hora
    (RN-13), así que con el límite agotado se sigue con las que haya.
    """

    def __init__(self, url: str, passwords: Passwords, asker: ic.Asker):
        self.url = url
        self.passwords = passwords
        self.asker = asker
        self.password: str | None = None
        self.attempts = 0
        self.exhausted = False  # sin contraseña válida: no se intenta más
        self.register_blocked = False
        self.notes: list[str] = []

    def _password(self) -> str | None:
        if self.password is None and not self.exhausted:
            if self.attempts >= LOGIN_ATTEMPTS:
                self.exhausted = True
                return None
            self.password = self.passwords.get('KOMA_PASSWORD', 'las cuentas ilustrador1…10@demo.test (la de SEED_READER_PASSWORD)', self.attempts)
            self.attempts += 1
            if self.password is None:
                self.exhausted = True
        return self.password

    def open(self, account: dict) -> Session | None:
        while True:
            password = self._password()
            if password is None:
                return None
            session = Session(self.url)
            status, payload = session.request('POST', '/api/auth/login', {'email': account['email'], 'password': password})
            if status == 200:
                return session
            if status != 401:
                self.notes.append(f'{account["email"]}: no se pudo entrar ({_message(status, payload)}).')
                return None
            # 401: la cuenta no existe (sin demo:data) o la contraseña no es la suya.
            if self.register_blocked:
                return None
            status, payload = session.request('POST', '/api/auth/register', {**account, 'password': password})
            if status == 201:
                self.asker.say(f'    creada la cuenta {account["email"]} ({account["displayName"]})')
                return session
            if status == 409:  # existe: la contraseña es otra
                self.asker.say(f'    {account["email"]}: la contraseña no es la suya.')
                self.password = None
                continue
            if status == 429:
                self.register_blocked = True
                self.notes.append('El registro admite 3 altas por hora (RN-13): ejecuta «npm run demo:data» para crear las '
                                  '10 cuentas de golpe. Mientras tanto, se reparte entre las que hay.')
                return None
            self.notes.append(f'{account["email"]}: no se pudo crear ({_message(status, payload)}).')
            return None


DISPLAY_NAME_MIN = 3  # RN-12, como DISPLAY_NAME_MIN_CHARS y DISPLAY_NAME_MAX_CHARS de auth.schema.ts
DISPLAY_NAME_MAX = 30


def _account(email: str) -> dict:
    return next(a for a in ILLUSTRATOR_ACCOUNTS if a['email'] == email)


def plan_accounts(new: list[Item], authors_map: dict[str, str]) -> tuple[dict[str, str], list[tuple[str, dict, list[Item]]], list[Item], list[dict]]:
    """Cuentas para lo nuevo: una por autor (la que ya tenía, o una libre) y el resto, repartido entre las libres.

    Devuelve el mapa autor → correo actualizado, los grupos por autor, las ilustraciones sin autor (también las de
    autores que ya no caben en las 10 cuentas, con el crédito en la descripción) y las cuentas libres que usarán.
    """
    authors_map = dict(authors_map)
    authors: list[str] = []
    for item in new:
        if item.author and item.author not in authors:
            authors.append(item.author)
    groups: list[tuple[str, dict, list[Item]]] = []
    plain = [i for i in new if not i.author]
    for author in authors:
        if author not in authors_map:
            free = [a for a in ILLUSTRATOR_ACCOUNTS if a['email'] not in authors_map.values()]
            if not free:
                for item in (i for i in new if i.author == author):
                    item.description = f'Obra de {author}.' + (f'\n{item.description}' if item.description else '')
                    item.author = None
                    plain.append(item)
                continue
            authors_map[author] = free[0]['email']
        groups.append((author, _account(authors_map[author]), [i for i in new if i.author == author]))
    taken = set(authors_map.values())
    free = [a for a in ILLUSTRATOR_ACCOUNTS if a['email'] not in taken]
    return authors_map, groups, plain, free[:min(MAX_ACCOUNTS, len(plain))]


def split_among(items: list, count: int) -> list[list]:
    """Reparte en orden entre como mucho `count` grupos, del mismo tamaño o con uno de diferencia."""
    groups = min(count, len(items))
    return [items[i::groups] for i in range(groups)] if groups else []


# ---------------------------------------------------------------------------
# Registro de lo subido
# ---------------------------------------------------------------------------

def load_registry(base: Path) -> dict:
    path = base / REGISTRY
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def save_registry(base: Path, registry: dict) -> None:
    (base / REGISTRY).write_text(json.dumps(registry, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


# ---------------------------------------------------------------------------
# Programa
# ---------------------------------------------------------------------------

def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog='import_illustrations.py', description='Publica en el tablero de la comunidad las ilustraciones de comics-inbox/ilustraciones/.')
    parser.add_argument('--carpeta', type=Path, default=DEFAULT_FOLDER, help='carpeta con las ilustraciones (por defecto, comics-inbox/ilustraciones/)')
    parser.add_argument('--url', default=DEFAULT_URL, help=f'dirección de la app arrancada, la de APP_URL (por defecto, {DEFAULT_URL})')
    parser.add_argument('--admin', default=DEFAULT_ADMIN, help=f'cuenta del admin que aprueba (por defecto, {DEFAULT_ADMIN})')
    parser.add_argument('--sin-aprobar', action='store_true', help='no aprueba nada: todo queda pendiente (como mucho 5 por cuenta)')
    parser.add_argument('--dejar-pendientes', type=int, default=0, metavar='N', help='además de «pendientes», deja sin aprobar las N últimas')
    parser.add_argument('--simular', action='store_true', help='solo enseña qué haría; no toca la web')
    parser.add_argument('--si', '--no-preguntar', dest='no_preguntar', action='store_true', help='no pregunta títulos (las etiquetas que falten, sí)')
    return parser.parse_args(argv)


def main(argv: list[str] | None = None, input_fn: Callable[[str], str] = input, out: TextIO | None = None,
         password_fn: Callable[[str], str] = getpass.getpass, interactive: bool | None = None) -> int:
    args = _parse_args(list(sys.argv[1:] if argv is None else argv))
    if interactive is None:
        interactive = sys.stdin.isatty()
    asker = ic.Asker(interactive=interactive and not args.no_preguntar, input_fn=input_fn, out=out, terminal=interactive)
    base: Path = args.carpeta.resolve()
    url = args.url.rstrip('/')

    if not base.is_dir():
        base.mkdir(parents=True)
        asker.say(f'Creada la carpeta {base}. Copia ahí tus ilustraciones y vuelve a ejecutar.')
        return 0

    items, warnings = scan_illustrations(base, asker)
    for warning in warnings:
        asker.say(f'[aviso] {warning}')
    if not items:
        asker.say(f'No hay ilustraciones en {base}.')
        return 0
    if args.sin_aprobar:
        for item in items:
            item.pending = True
    elif args.dejar_pendientes > 0:
        for item in [i for i in items if not i.pending][-args.dejar_pendientes:]:
            item.pending = True

    asker.say(f'Ilustraciones en {base}: {len(items)}' + ('  (simulación: no se toca la web)' if args.simular else ''))
    if args.simular:
        saved = load_registry(base)
        new = [i for i in items if i.digest not in saved.get(url, {})]
        _, groups, plain, plain_accounts = plan_accounts(new, saved.get('_autores', {}).get(url, {}))
        sections = [(account, author, batch) for author, account, batch in groups]
        sections += [(account, account['displayName'], batch) for account, batch in zip(plain_accounts, split_among(plain, len(plain_accounts)))]
        for account, name, group in sections:
            asker.say(f'\n== {account["email"]} · {name} ==')
            for item in group:
                state = 'pendiente' if item.pending else 'se aprueba'
                asker.say(f'  {item.rel} → «{item.title}» [{", ".join(item.tags) or "sin etiquetas"}] ({state})')
        if len(new) < len(items):
            asker.say(f'\nYa subidas antes: {len(items) - len(new)}.')
        return 0

    try:
        return _publish(items, base, url, args, asker, Passwords(asker, password_fn, interactive))
    except FatalError as err:
        asker.say(f'[error] {err}')
        return 2


def _publish(items: list[Item], base: Path, url: str, args: argparse.Namespace, asker: ic.Asker, passwords: Passwords) -> int:
    status, _ = Session(url).request('GET', '/api/health', timeout=10)
    if status != 200:
        raise FatalError(f'{url}/api/health responde {status}: revisa que la app y la BD están en marcha (npm run dev).')

    registry = load_registry(base)
    uploaded: dict = registry.setdefault(url, {})
    counts = {'approved': 0, 'pending': 0, 'already': 0, 'failed': 0}

    def record(item: Item, illustration_id: int, account: str, state: str) -> None:
        uploaded[item.digest] = {'id': illustration_id, 'cuenta': account, 'estado': state, 'archivo': item.rel}
        save_registry(base, registry)

    retry = [i for i in items if not i.pending and uploaded.get(i.digest, {}).get('estado') == 'pending']
    new = [i for i in items if i.digest not in uploaded]
    counts['already'] = len(items) - len(new) - len(retry)

    admin: Session | None = None
    if any(not i.pending for i in new) or retry:
        asker.say(f'\nAdmin que aprueba: {args.admin}')
        admin = open_admin(url, args.admin, passwords, asker)
        if admin is None:
            asker.say(f'    [aviso] Sin sesión de admin ({args.admin}, KOMA_ADMIN_PASSWORD): lo nuevo queda pendiente y '
                      f'se aprobará en otra pasada.')

    def approve(item: Item, illustration_id: int) -> bool:
        if admin is None:
            return False
        status, payload = admin.request('POST', f'/api/admin/illustrations/{illustration_id}/approve')
        if status in (200, 204) or (status == 409 and 'revis' in str(payload.get('message', ''))):
            return True
        asker.say(f'    [aviso] {item.rel}: no se pudo aprobar ({_message(status, payload)}); queda pendiente.')
        return False

    for item in retry:  # aprobaciones que fallaron en otra pasada
        entry = uploaded[item.digest]
        if approve(item, entry['id']):
            record(item, entry['id'], entry.get('cuenta', ''), 'approved')
            counts['approved'] += 1
            asker.say(f'  aprobada (pendiente de otra pasada): {item.rel}')

    if new:
        authors_map, groups, plain, plain_accounts = plan_accounts(new, registry.setdefault('_autores', {}).get(url, {}))
        registry['_autores'][url] = authors_map
        save_registry(base, registry)
        illustrators = Illustrators(url, passwords, asker)
        plan: list[tuple[dict, Session, list[Item]]] = []

        def rename(account: dict, session: Session, name: str) -> None:
            name = name[:DISPLAY_NAME_MAX].strip()
            if len(name) < DISPLAY_NAME_MIN:
                return
            status, payload = session.request('PATCH', '/api/me', {'displayName': name})
            if status != 200:
                asker.say(f'    [aviso] {account["email"]}: no se pudo poner el nombre «{name}» ({_message(status, payload)}).')

        if groups:
            asker.say(f'\nAutores: {len(groups)} (una cuenta por autor, con su nombre)')
        for author, account, batch in groups:
            session = None if illustrators.exhausted else illustrators.open(account)
            if session is None:
                asker.say(f'    [error] {account["email"]} ({author}): sin sesión; {len(batch)} sin subir.')
                counts['failed'] += len(batch)
                continue
            rename(account, session, author)
            plan.append((account | {'displayName': author}, session, batch))
        if plain:
            asker.say(f'\nSin autor: {len(plain)}, repartidas entre como mucho {len(plain_accounts)} cuenta(s)')
            sessions: list[tuple[dict, Session]] = []
            for account in plain_accounts:
                session = None if illustrators.exhausted else illustrators.open(account)
                if session is not None:
                    rename(account, session, account['displayName'])
                    sessions.append((account, session))
            if not sessions:
                asker.say('    [error] Ninguna cuenta disponible para las ilustraciones sin autor.')
                counts['failed'] += len(plain)
            for (account, session), batch in zip(sessions, split_among(plain, len(sessions))):
                plan.append((account, session, batch))
        for note in illustrators.notes:
            asker.say(f'    [aviso] {note}')
        if illustrators.exhausted and not plan:
            asker.say('    [error] Sin la contraseña común de las cuentas (KOMA_PASSWORD, la de SEED_READER_PASSWORD) '
                      'no se puede publicar. ¿Ejecutaste «npm run demo:data»?')

        for account, session, batch in plan:
            batch.sort(key=lambda i: i.pending)  # primero las que se aprueban, al final las pendientes
            asker.say(f'\n== {account["email"]} · {account["displayName"]} ({len(batch)}) ==')
            for index, item in enumerate(batch):
                fields = {'title': item.title, 'description': item.description or '', 'tags': ','.join(item.tags)}
                status, payload = session.request('POST', '/api/illustrations', multipart=(fields, item.path.read_bytes(), item.type))
                if status == 201:
                    illustration_id = int(payload.get('illustration', {}).get('id', 0))
                    record(item, illustration_id, account['email'], 'pending')
                    if not item.pending and approve(item, illustration_id):
                        record(item, illustration_id, account['email'], 'approved')
                        counts['approved'] += 1
                        asker.say(f'  publicada: {item.rel} → «{item.title}»')
                    else:
                        counts['pending'] += 1
                        asker.say(f'  pendiente de revisión: {item.rel} → «{item.title}»')
                    continue
                if status in (409, 429):
                    left = len(batch) - index
                    reason = ('tiene 5 ilustraciones pendientes (RN-22): apruébalas o retíralas en /admin'
                              if status == 409 else 'el límite de subidas por hora se ha agotado (RN-13)')
                    asker.say(f'    [aviso] {account["email"]} {reason}; {left} sin subir. Vuelve a ejecutar después.')
                    counts['failed'] += left
                    break
                asker.say(f'    [error] {item.rel}: rechazada ({_message(status, payload)}).')
                counts['failed'] += 1

    asker.say(f'\nResumen: {counts["approved"]} publicada(s), {counts["pending"]} pendiente(s) de revisión, '
              f'{counts["already"]} ya subida(s) antes, {counts["failed"]} sin subir.')
    asker.say(f'Tablero: {url}/comunidad   ·   Pendientes: {url}/admin')
    return 1 if counts['failed'] else 0


if __name__ == '__main__':
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='replace')
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print('\nCancelado.')
        sys.exit(130)
