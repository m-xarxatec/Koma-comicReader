"""Tests de tools/import_illustrations.py (solo biblioteca estándar).

Ejecutar desde la raíz:  python -m unittest discover -s tools -p "test_*.py" -v
Las pruebas de red usan un servidor Koma falso en 127.0.0.1 que imita el contrato del bloque 6 (RN-22).
"""

from __future__ import annotations

import io
import json
import os
import subprocess
import re
import sys
import threading
import unittest
from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
ROOT = Path(__file__).resolve().parent.parent

import import_comics as ic  # noqa: E402
import import_illustrations as ii  # noqa: E402
from test_import_comics import GIF, TempCase, make_png, quiet_asker, scripted, write  # noqa: E402


# ---------------------------------------------------------------------------
# Servidor Koma falso
# ---------------------------------------------------------------------------

class FakeKoma:
    """Imita /api/health, /api/auth/login, POST /api/illustrations y /api/admin/illustrations/:id/approve."""

    def __init__(self, users: dict[str, tuple[str, str]]):
        self.users = dict(users)  # email -> (contraseña, rol)
        self.sessions: dict[str, str] = {}  # cookie -> email
        self.illustrations: list[dict] = []
        self.origin = ''
        self.logins: list[str] = []
        self.registered: list[str] = []
        self.display_names: dict[str, str] = {}
        self.register_limit = 3
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), self._handler())
        self.url = f'http://127.0.0.1:{self.server.server_port}'
        self.origin = self.url
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    def __enter__(self) -> 'FakeKoma':
        self.thread.start()
        return self

    def __exit__(self, *exc: object) -> None:
        self.server.shutdown()
        self.server.server_close()

    def pending(self, email: str) -> int:
        return sum(1 for i in self.illustrations if i['owner'] == email and i['status'] == 'pending')

    def _handler(self):
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: object) -> None:  # silencio
                pass

            def send(self, status: int, body: dict, cookie: str | None = None) -> None:
                data = json.dumps(body).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                if cookie:
                    self.send_header('Set-Cookie', f'koma_session={cookie}; Path=/; HttpOnly; SameSite=Lax')
                self.end_headers()
                self.wfile.write(data)

            def user(self) -> str | None:
                match = re.search(r'koma_session=([^;]+)', self.headers.get('Cookie', ''))
                return fake.sessions.get(match.group(1)) if match else None

            def body(self) -> bytes:
                return self.rfile.read(int(self.headers.get('Content-Length', '0')))

            def do_GET(self) -> None:
                if self.path == '/api/health':
                    return self.send(200, {'status': 'ok', 'db': 'ok'})
                self.send(404, {'code': 'NOT_FOUND', 'message': 'No existe'})

            def do_PATCH(self) -> None:
                raw = self.body()
                if self.headers.get('Origin') != fake.origin:
                    return self.send(403, {'code': 'CSRF', 'message': 'Origen no permitido'})
                email = self.user()
                if email is None:
                    return self.send(401, {'code': 'UNAUTHENTICATED', 'message': 'Inicia sesión'})
                if self.path != '/api/me':
                    return self.send(404, {'code': 'NOT_FOUND', 'message': 'No existe'})
                name = json.loads(raw).get('displayName', '').strip()
                if not 3 <= len(name) <= 30:
                    return self.send(400, {'code': 'VALIDATION', 'message': 'Nombre no válido'})
                fake.display_names[email] = name
                return self.send(200, {'user': {'email': email, 'displayName': name}})

            def do_POST(self) -> None:
                raw = self.body()
                if self.headers.get('Origin') != fake.origin:
                    return self.send(403, {'code': 'CSRF', 'message': 'Origen no permitido'})
                if self.path == '/api/auth/login':
                    data = json.loads(raw)
                    fake.logins.append(data['email'])
                    user = fake.users.get(data['email'])
                    if not user or user[0] != data['password']:
                        return self.send(401, {'code': 'INVALID_CREDENTIALS', 'message': 'Correo o contraseña incorrectos'})
                    cookie = f'c{len(fake.sessions)}'
                    fake.sessions[cookie] = data['email']
                    return self.send(200, {'user': {'email': data['email'], 'role': user[1]}}, cookie)
                if self.path == '/api/auth/register':
                    data = json.loads(raw)
                    if data['email'] in fake.users:
                        return self.send(409, {'code': 'CONFLICT', 'message': 'Ya existe una cuenta con ese correo'})
                    if len(fake.registered) >= fake.register_limit:
                        return self.send(429, {'code': 'RATE_LIMITED', 'message': 'Demasiadas altas'})
                    if not data.get('displayName') or len(data.get('password', '')) < 8:
                        return self.send(400, {'code': 'VALIDATION', 'message': 'Datos no válidos'})
                    fake.users[data['email']] = (data['password'], 'reader')
                    fake.registered.append(data['email'])
                    cookie = f'c{len(fake.sessions)}'
                    fake.sessions[cookie] = data['email']
                    return self.send(201, {'user': {'email': data['email'], 'role': 'reader'}}, cookie)
                email = self.user()
                if email is None:
                    return self.send(401, {'code': 'UNAUTHENTICATED', 'message': 'Inicia sesión'})
                role = fake.users[email][1]
                if self.path == '/api/illustrations':
                    if role == 'admin':
                        return self.send(403, {'code': 'FORBIDDEN', 'message': 'Un administrador no publica ilustraciones'})
                    if fake.pending(email) >= 5:
                        return self.send(409, {'code': 'CONFLICT', 'message': 'Ya tienes 5 ilustraciones pendientes'})
                    ctype = self.headers.get('Content-Type', '')
                    message = BytesParser(policy=email_policy).parsebytes(
                        f'Content-Type: {ctype}\r\nMIME-Version: 1.0\r\n\r\n'.encode() + raw)
                    fields: dict[str, str] = {}
                    image: bytes | None = None
                    for part in message.iter_parts():
                        name = part.get_param('name', header='content-disposition')
                        if name == 'image':
                            image = part.get_payload(decode=True)
                        else:
                            fields[name] = part.get_content()
                    if not image or ic.read_image_info(image) is None:
                        return self.send(415, {'code': 'UNSUPPORTED_FILE', 'message': 'Imagen no válida'})
                    if not fields.get('title', '').strip():
                        return self.send(400, {'code': 'VALIDATION', 'message': 'Faltan datos', 'fields': {'title': 'Obligatorio'}})
                    item = {'id': len(fake.illustrations) + 1, 'owner': email, 'status': 'pending', 'image': image,
                            'author': fake.display_names.get(email, ''),
                            'title': fields['title'], 'description': fields.get('description') or None,
                            'tags': [t for t in fields.get('tags', '').split(',') if t]}
                    fake.illustrations.append(item)
                    return self.send(201, {'illustration': {'id': item['id'], 'status': 'pending', 'title': item['title']}})
                match = re.fullmatch(r'/api/admin/illustrations/(\d+)/approve', self.path)
                if match:
                    if role != 'admin':
                        return self.send(403, {'code': 'FORBIDDEN', 'message': 'Solo el admin'})
                    item = next((i for i in fake.illustrations if i['id'] == int(match.group(1))), None)
                    if item is None:
                        return self.send(404, {'code': 'NOT_FOUND', 'message': 'La ilustración no existe'})
                    if item['status'] != 'pending':
                        return self.send(409, {'code': 'CONFLICT', 'message': 'La ilustración ya se revisó'})
                    item['status'] = 'approved'
                    return self.send(204, {})
                self.send(404, {'code': 'NOT_FOUND', 'message': 'No existe'})

        return Handler


# ---------------------------------------------------------------------------
# Nombres: título del archivo y nombres sin significado
# ---------------------------------------------------------------------------

class NamesTest(unittest.TestCase):
    def test_nombres_genericos(self) -> None:
        for stem in ('img09302932', 'IMG_1234', 'IMG-20240101-WA0001', 'DSC0001', 'DSCN1234', 'PXL_20240501_123456789',
                     'Screenshot 2024-01-01 at 10.00.00', 'Captura de pantalla 2024-01-01 a las 10.00.00',
                     'WhatsApp Image 2024-01-01 at 10.00.00', '001', '20240101_101010', 'image (3)', 'imagen 2',
                     'e8f3c2a1-9b7d-4c1e-8f2a-1234567890ab', '3f2a9c8d7e6b', 'untitled', 'Sin título 2', 'download (1)',
                     'ilustracion 3', 'a8s7d6f5g4h3j2'):
            with self.subTest(stem=stem):
                self.assertTrue(ii.is_generic_name(stem))

    def test_nombres_con_significado(self) -> None:
        for stem in ('dragon_rojo', 'Fan art Koma', 'bosque-nocturno', 'dragon01', 'La Torre 2', 'retrato de Ana',
                     'gato', 'mapa del reino v2'):
            with self.subTest(stem=stem):
                self.assertFalse(ii.is_generic_name(stem))

    def test_titulo_desde_el_nombre(self) -> None:
        cases = {
            'dragon_rojo': 'Dragon rojo',
            'bosque-nocturno': 'Bosque nocturno',
            '01 - Atardecer en la playa': 'Atardecer en la playa',
            '003_gato  negro': 'Gato negro',
            'retrato de Ana': 'Retrato de Ana',
        }
        for stem, title in cases.items():
            with self.subTest(stem=stem):
                self.assertEqual(ii.title_from_name(stem), title)

    def test_titulo_largo_se_recorta_a_100(self) -> None:
        self.assertEqual(len(ii.title_from_name('a' * 150)), 100)


class AuthorTitleTest(unittest.TestCase):
    def test_autor_y_obra_en_el_nombre(self) -> None:
        cases = {
            'li-moly-11211-quiet_place': ('Li Moly', 'Quiet place'),
            'neoko-screenshot-9009-nice_witch': ('Neoko', 'Nice witch'),
            'sergey-tsvelykh atum_ilustration-1': ('Sergey Tsvelykh', 'Atum'),
            'sergey-tsvelykh-5-arpias': ('Sergey Tsvelykh', 'Arpias'),
            'Ana López - El faro del norte': ('Ana López', 'El faro del norte'),
        }
        for stem, expected in cases.items():
            with self.subTest(stem=stem):
                self.assertEqual(ii.parse_author_title(stem), expected)

    def test_sin_autor_en_el_nombre(self) -> None:
        for stem in ('dragon_rojo', 'bosque-nocturno', 'retrato 3', 'dibujo de prueba 1', 'mapa del reino v2',
                     '01 - Atardecer en la playa', 'luna llena', 'boceto final', 'IMG-20240101-WA0001', 'img09302932'):
            with self.subTest(stem=stem):
                self.assertEqual(ii.parse_author_title(stem), (None, None))


class TagsTest(unittest.TestCase):
    def test_normaliza_como_el_servidor(self) -> None:
        self.assertEqual(ii.tag_slug('Fantasía Épica'), 'fantasia-epica')
        self.assertEqual(ii.tag_slug('  Ñandú!! '), 'nandu')

    def test_clean_tags(self) -> None:
        tags, warnings = ii.clean_tags(['Fantasía', 'fantasia', 'x', 'a' * 31, 'dragones', 'noche', 'luna', 'mar', 'cielo'])
        self.assertEqual(tags, ['fantasia', 'dragones', 'noche', 'luna', 'mar'])  # sin repetidas, 2-30, como mucho 5
        self.assertTrue(any('x' in w for w in warnings))
        self.assertTrue(any('5' in w for w in warnings))


ILLUSTRATORS = [a['email'] for a in ii.ILLUSTRATOR_ACCOUNTS]
COMMON = 'common-pass'


def users(existing_illustrators: int = 10) -> dict[str, tuple[str, str]]:
    base = {'admin@demo.test': ('admin-pass', 'admin'), 'author@demo.test': ('author-pass', 'author')}
    base.update({email: (COMMON, 'reader') for email in ILLUSTRATORS[:existing_illustrators]})
    return base


# ---------------------------------------------------------------------------
# Las 10 cuentas: las mismas que crea npm run demo:data
# ---------------------------------------------------------------------------

class AccountsTest(unittest.TestCase):
    def test_lista_igual_que_demo_data(self) -> None:
        source = (ROOT / 'server' / 'src' / 'scripts' / 'demo-data.ts').read_text(encoding='utf-8')
        block = source[source.index('export const DEMO_ILLUSTRATORS'):]
        block = block[:block.index('];')]
        pairs = re.findall(r"email: '([^']+)', displayName: '([^']+)'", block)
        self.assertEqual(pairs, [(a['email'], a['displayName']) for a in ii.ILLUSTRATOR_ACCOUNTS])
        self.assertEqual(len(pairs), 10)

    def test_reparto(self) -> None:
        self.assertEqual(ii.split_among(list(range(3)), 10), [[0], [1], [2]])
        self.assertEqual([len(g) for g in ii.split_among(list(range(25)), 10)], [3, 3, 3, 3, 3, 2, 2, 2, 2, 2])
        self.assertEqual(ii.split_among([], 10), [])


# ---------------------------------------------------------------------------
# Exploración de la carpeta
# ---------------------------------------------------------------------------

class ScanTest(TempCase):
    def setUp(self) -> None:
        super().setUp()
        self.base = self.root / 'ilustraciones'

    def scan(self, *answers: str, interactive: bool = True) -> tuple[list[ii.Item], list[str]]:
        return ii.scan_illustrations(self.base, quiet_asker(*answers, interactive=interactive))

    def asker(self, *answers: str, interactive: bool = True, terminal: bool = True):
        fake = scripted(*answers)
        return ic.Asker(interactive, fake, io.StringIO(), terminal=terminal), fake

    def test_etiquetas_por_carpeta_y_pendientes(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png(1, 1))
        write(self.base / 'fantasia' / 'bosque.png', make_png(2, 2))
        write(self.base / 'fantasia' / 'pendientes' / 'boceto final.png', make_png(3, 3))
        write(self.base / 'paisajes' / 'Noche' / 'luna.png', make_png(4, 4))
        items, _ = self.scan(interactive=False)
        by_name = {i.path.name: i for i in items}
        self.assertEqual(by_name['dragon_rojo.png'].title, 'Dragon rojo')
        self.assertEqual(by_name['dragon_rojo.png'].tags, [])
        self.assertEqual(by_name['bosque.png'].tags, ['fantasia'])
        self.assertFalse(by_name['bosque.png'].pending)
        self.assertTrue(by_name['boceto final.png'].pending)
        self.assertEqual(by_name['boceto final.png'].tags, ['fantasia'])  # «pendientes» no es una etiqueta
        self.assertEqual(by_name['luna.png'].tags, ['paisajes', 'noche'])

    def test_ficha_txt_json_y_csv(self) -> None:
        write(self.base / 'a.png', make_png(1, 1))
        write(self.base / 'a.txt', 'Título: El faro\nDescripción: Un faro\nen la niebla.\nEtiquetas: mar, Niebla')
        write(self.base / 'b.png', make_png(2, 2))
        write(self.base / 'b.json', json.dumps({'titulo': 'Bruma', 'etiquetas': ['gris']}))
        write(self.base / 'c.png', make_png(3, 3))
        write(self.base / 'ilustraciones.csv', 'archivo;titulo;descripcion;etiquetas\nc.png;Cometa;Cruza el cielo;cielo, noche\n')
        asker, fake = self.asker()
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual(fake.asked, [])  # todas traen etiquetas en su ficha: no pregunta
        by_name = {i.path.name: i for i in items}
        self.assertEqual(by_name['a.png'].title, 'El faro')
        self.assertEqual(by_name['a.png'].description, 'Un faro\nen la niebla.')
        self.assertEqual(by_name['a.png'].tags, ['mar', 'niebla'])
        self.assertEqual(by_name['b.png'].title, 'Bruma')
        self.assertEqual(by_name['b.png'].tags, ['gris'])
        self.assertEqual(by_name['c.png'].title, 'Cometa')
        self.assertEqual(by_name['c.png'].description, 'Cruza el cielo')
        self.assertEqual(by_name['c.png'].tags, ['cielo', 'noche'])

    def test_etiquetas_de_la_ficha_y_de_la_carpeta_se_suman(self) -> None:
        write(self.base / 'fantasia' / 'a.png', make_png())
        write(self.base / 'fantasia' / 'a.txt', 'Etiquetas: dragones')
        items, _ = self.scan()
        self.assertEqual(items[0].tags, ['dragones', 'fantasia'])

    def test_sin_etiquetas_en_la_ficha_las_pregunta(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png())
        asker, fake = self.asker('fuego, Rojo')
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual(items[0].tags, ['fuego', 'rojo'])
        self.assertEqual(len(fake.asked), 1)
        self.assertIn('etiquetas', fake.asked[0].lower())

    def test_pregunta_las_etiquetas_aunque_sea_si(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png())
        asker, _ = self.asker('fuego', interactive=False, terminal=True)
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual(items[0].tags, ['fuego'])

    def test_enter_acepta_las_de_la_carpeta_y_guion_ninguna(self) -> None:
        write(self.base / 'fantasia' / 'luna.png', make_png(1, 1))
        write(self.base / 'fantasia' / 'sol.png', make_png(2, 2))
        asker, _ = self.asker('', '-')
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual([i.tags for i in items], [['fantasia'], []])

    def test_sin_terminal_etiquetas_de_la_carpeta(self) -> None:
        write(self.base / 'fantasia' / 'a.png', make_png())
        asker, fake = self.asker('no se usa', interactive=False, terminal=False)
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual(items[0].tags, ['fantasia'])
        self.assertEqual(fake.asked, [])

    def test_nombre_generico_pregunta_el_titulo(self) -> None:
        write(self.base / 'img09302932.png', make_png())
        items, _ = self.scan('Gato en la ventana', 'gatos')
        self.assertEqual(items[0].title, 'Gato en la ventana')
        self.assertEqual(items[0].tags, ['gatos'])

    def test_nombre_generico_sin_terminal_titulo_por_defecto(self) -> None:
        write(self.base / 'fantasia' / 'IMG_1234.png', make_png())
        items, _ = self.scan(interactive=False)
        self.assertTrue(items[0].title)
        self.assertNotIn('IMG', items[0].title)

    def test_nombre_con_significado_no_pregunta_el_titulo(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png())
        asker, fake = self.asker()
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertFalse(any('título' in a.lower() for a in fake.asked), fake.asked)
        self.assertEqual(items[0].title, 'Dragon rojo')

    def test_autor_del_nombre_se_confirma(self) -> None:
        write(self.base / 'li-moly-11211-quiet_place.png', make_png(1, 1))
        write(self.base / 'sergey-tsvelykh-5-arpias.png', make_png(2, 2))
        write(self.base / 'neoko-screenshot-9009-nice_witch.png', make_png(3, 3))
        asker, fake = self.asker('', 'paisaje', '-', '', 'Serguéi Tsvelykh - Arpías', '')  # li-moly, neoko, sergey
        items, _ = ii.scan_illustrations(self.base, asker)
        by_name = {i.path.stem: (i.author, i.title, i.tags) for i in items}
        self.assertEqual(by_name['li-moly-11211-quiet_place'], ('Li Moly', 'Quiet place', ['paisaje']))
        self.assertEqual(by_name['sergey-tsvelykh-5-arpias'], ('Serguéi Tsvelykh', 'Arpías', []))
        self.assertEqual(by_name['neoko-screenshot-9009-nice_witch'][0], None)  # «-» = sin autor
        self.assertTrue(any('autor' in q.lower() for q in fake.asked))

    def test_autor_sin_terminal_se_acepta(self) -> None:
        write(self.base / 'li-moly-11211-quiet_place.png', make_png())
        items, _ = self.scan(interactive=False)
        self.assertEqual((items[0].author, items[0].title), ('Li Moly', 'Quiet place'))

    def test_autor_de_la_ficha_no_pregunta(self) -> None:
        write(self.base / 'faro.png', make_png())
        write(self.base / 'faro.txt', 'Título: El faro\nAutor: Ana López\nEtiquetas: mar')
        asker, fake = self.asker()
        items, _ = ii.scan_illustrations(self.base, asker)
        self.assertEqual((items[0].author, items[0].title), ('Ana López', 'El faro'))
        self.assertEqual(fake.asked, [])

    def test_imagenes_malas_se_omiten_con_aviso(self) -> None:
        write(self.base / 'bien.png', make_png())
        write(self.base / 'mal.gif', GIF)
        write(self.base / 'rota.png', b'')
        write(self.base / 'grande.png', make_png() + b'\0' * (5 * 1024 * 1024))
        write(self.base / 'notas.txt', 'x')
        items, warnings = self.scan()
        self.assertEqual([i.path.name for i in items], ['bien.png'])
        self.assertEqual(len([w for w in warnings if 'omitida' in w]), 3)

    def test_imagen_repetida_se_sube_una_vez(self) -> None:
        write(self.base / 'dragon.png', make_png(5, 5))
        write(self.base / 'copia' / 'dragon copia.png', make_png(5, 5))
        items, warnings = self.scan()
        self.assertEqual(len(items), 1)
        self.assertTrue(any('idéntica' in w for w in warnings))

    def test_entre_repetidas_gana_la_que_tiene_ficha_o_buen_nombre(self) -> None:
        write(self.base / 'copia.png', make_png(5, 5))  # va antes por orden y su nombre no dice nada
        write(self.base / 'dragon_rojo.png', make_png(5, 5))
        write(self.base / 'dragon_rojo.txt', 'Título: Dragón rojo\nEtiquetas: dragones')
        write(self.base / 'img001.png', make_png(6, 6))
        write(self.base / 'gato.png', make_png(6, 6))
        asker, fake = self.asker()
        items, warnings = ii.scan_illustrations(self.base, asker)
        self.assertEqual(sorted(i.title for i in items), ['Dragón rojo', 'Gato'])
        self.assertFalse(any('título' in a.lower() for a in fake.asked))  # no pregunta por las descartadas
        self.assertEqual(len([w for w in warnings if 'idéntica' in w]), 2)

    def test_descripcion_larga_se_recorta(self) -> None:
        write(self.base / 'a.png', make_png())
        write(self.base / 'a.txt', 'Título: A\nDescripción: ' + 'x' * 600)
        items, warnings = self.scan()
        self.assertEqual(len(items[0].description or ''), 500)
        self.assertTrue(any('500' in w for w in warnings))

    def test_carpeta_vacia(self) -> None:
        self.base.mkdir()
        self.assertEqual(self.scan(), ([], []))


# ---------------------------------------------------------------------------
# main(): contra el servidor falso
# ---------------------------------------------------------------------------

class MainTest(TempCase):
    def setUp(self) -> None:
        super().setUp()
        self.base = self.root / 'ilustraciones'

    def run_main(self, fake: FakeKoma, *args: str, answers: tuple[str, ...] = (), passwords: tuple[str, ...] = ()) -> tuple[int, str]:
        out = io.StringIO()
        queue = list(passwords)

        def password_fn(prompt: str) -> str:
            if not queue:
                raise EOFError
            return queue.pop(0)

        code = ii.main(['--carpeta', str(self.base), '--url', fake.url, '--si', *args], input_fn=scripted(*answers), out=out,
                       password_fn=password_fn, interactive=bool(answers or passwords))
        return code, out.getvalue()

    def images(self, count: int, folder: str = '') -> None:
        for n in range(1, count + 1):
            write(self.base / folder / f'dibujo de prueba {n}.png', make_png(n, 1))

    def test_reparte_entre_las_cuentas_y_deja_las_pendientes(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png(1, 1))
        write(self.base / 'fantasia' / 'bosque.png', make_png(2, 2))
        write(self.base / 'pendientes' / 'boceto.png', make_png(3, 3))
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(code, 0, text)
            got = {(i['owner'], i['title'], i['status']) for i in fake.illustrations}
            self.assertEqual(got, {(ILLUSTRATORS[0], 'Dragon rojo', 'approved'),
                                   (ILLUSTRATORS[1], 'Bosque', 'approved'),
                                   (ILLUSTRATORS[2], 'Boceto', 'pending')})
            bosque = next(i for i in fake.illustrations if i['title'] == 'Bosque')
            self.assertEqual(bosque['tags'], ['fantasia'])
            self.assertEqual(bosque['image'], make_png(2, 2))
        self.assertIn('/comunidad', text)

    def test_una_cuenta_por_autor_con_su_nombre(self) -> None:
        write(self.base / 'li-moly-11211-quiet_place.png', make_png(1, 1))
        write(self.base / 'sergey-tsvelykh-5-arpias.png', make_png(2, 2))
        write(self.base / 'sergey-tsvelykh atum_ilustration-1.png', make_png(3, 3))
        write(self.base / 'dragon_rojo.png', make_png(4, 4))
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(code, 0, text)
            authors = {i['title']: i['author'] for i in fake.illustrations}
            self.assertEqual(authors['Quiet place'], 'Li Moly')
            self.assertEqual(authors['Arpias'], 'Sergey Tsvelykh')
            self.assertEqual(authors['Atum'], 'Sergey Tsvelykh')
            owners = {i['title']: i['owner'] for i in fake.illustrations}
            self.assertEqual(owners['Arpias'], owners['Atum'])  # el mismo autor, la misma cuenta
            self.assertEqual(len(set(owners.values())), 3)
            self.assertNotIn(authors['Dragon rojo'], ('Li Moly', 'Sergey Tsvelykh'))  # sin autor: nombre por defecto

    def test_el_autor_conserva_su_cuenta_en_otra_pasada(self) -> None:
        write(self.base / 'li-moly-11211-quiet_place.png', make_png(1, 1))
        with FakeKoma(users()) as fake:
            self.run_main(fake, passwords=('admin-pass', COMMON))
            write(self.base / 'li-moly-200-otra_obra.png', make_png(2, 2))
            write(self.base / 'sergey-tsvelykh-5-arpias.png', make_png(3, 3))
            self.run_main(fake, passwords=('admin-pass', COMMON))
            owners = {i['title']: i['owner'] for i in fake.illustrations}
            self.assertEqual(owners['Quiet place'], owners['Otra obra'])
            self.assertNotEqual(owners['Arpias'], owners['Quiet place'])

    def test_mas_de_10_ilustraciones_como_mucho_10_cuentas(self) -> None:
        self.images(25)
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(code, 0, text)
            per_account = sorted((sum(1 for i in fake.illustrations if i['owner'] == e) for e in ILLUSTRATORS), reverse=True)
            self.assertEqual(per_account, [3, 3, 3, 3, 3, 2, 2, 2, 2, 2])
            self.assertEqual({i['status'] for i in fake.illustrations}, {'approved'})

    def test_crea_las_cuentas_que_faltan(self) -> None:
        self.images(2)
        with FakeKoma(users(existing_illustrators=0)) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(code, 0, text)
            self.assertEqual(sorted(fake.registered), ILLUSTRATORS[:2])
            self.assertEqual(sorted({i['owner'] for i in fake.illustrations}), ILLUSTRATORS[:2])

    def test_limite_de_altas_reparte_entre_las_que_hay_y_avisa(self) -> None:
        self.images(5)
        with FakeKoma(users(existing_illustrators=0)) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(len(fake.registered), 3)  # el registro admite 3 altas por hora (RN-13)
            self.assertEqual(len(fake.illustrations), 5)
            self.assertEqual(len({i['owner'] for i in fake.illustrations}), 3)
            self.assertIn('demo:data', text)
            self.assertEqual(code, 0, text)

    def test_contrasena_comun_mal_vuelve_a_preguntar(self) -> None:
        self.images(1)
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass', 'mal', COMMON))
            self.assertEqual(code, 0, text)
            self.assertEqual(len(fake.illustrations), 1)
            self.assertEqual(fake.registered, [])  # «mal» no crea una cuenta que ya existe

    def test_contrasenas_por_variables_de_entorno_sin_terminal(self) -> None:
        self.images(2)
        env = {'KOMA_ADMIN_PASSWORD': 'admin-pass', 'KOMA_PASSWORD': COMMON}
        with unittest.mock.patch.dict('os.environ', env), FakeKoma(users()) as fake:
            code, text = self.run_main(fake)
            self.assertEqual(code, 0, text)
            self.assertEqual([i['status'] for i in fake.illustrations], ['approved', 'approved'])

    def test_contrasenas_del_seed_en_el_entorno(self) -> None:
        # npm run ilustraciones carga el archivo de variables con node --env-file, como demo:data.
        self.images(2)
        env = {'SEED_ADMIN_PASSWORD': 'admin-pass', 'SEED_READER_PASSWORD': COMMON}
        with unittest.mock.patch.dict('os.environ', env), FakeKoma(users()) as fake:
            code, text = self.run_main(fake)
            self.assertEqual(code, 0, text)
            self.assertEqual([i['status'] for i in fake.illustrations], ['approved', 'approved'])
            self.assertNotIn(COMMON, text)  # nunca se imprimen
            self.assertNotIn('admin-pass', text)

    def test_lanzador_de_npm_pasa_las_contrasenas_y_los_argumentos(self) -> None:
        self.images(1)
        env = {**os.environ, 'SEED_ADMIN_PASSWORD': 'admin-pass', 'SEED_READER_PASSWORD': COMMON, 'PYTHON': sys.executable}
        for key in ('KOMA_ADMIN_PASSWORD', 'KOMA_PASSWORD'):
            env.pop(key, None)
        with FakeKoma(users()) as fake:
            result = subprocess.run(['node', str(ROOT / 'tools' / 'ilustraciones.mjs'), '--carpeta', str(self.base),
                                     '--url', fake.url, '--si'], env=env, stdin=subprocess.DEVNULL,
                                    capture_output=True, text=True, encoding='utf-8', timeout=60)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual([i['status'] for i in fake.illustrations], ['approved'])

    def test_sin_contrasena_no_sube_nada_y_lo_dice(self) -> None:
        self.images(1)
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, passwords=('admin-pass',))
            self.assertEqual(fake.illustrations, [])
            self.assertNotEqual(code, 0)
            self.assertIn('KOMA_PASSWORD', text)

    def test_una_cuenta_con_5_pendientes_avisa_y_sigue(self) -> None:
        self.images(2)
        with FakeKoma(users()) as fake:
            fake.illustrations.extend({'id': n, 'owner': ILLUSTRATORS[0], 'status': 'pending'} for n in range(1, 6))
            code, text = self.run_main(fake, '--sin-aprobar', passwords=(COMMON,))
            self.assertEqual(fake.pending(ILLUSTRATORS[1]), 1)
            self.assertIn('5', text)
            self.assertNotEqual(code, 0)

    def test_segunda_pasada_no_repite(self) -> None:
        self.images(3)
        with FakeKoma(users()) as fake:
            self.run_main(fake, passwords=('admin-pass', COMMON))
            self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual(len(fake.illustrations), 3)
        self.assertTrue((self.base / ii.REGISTRY).is_file())

    def test_si_la_aprobacion_fallo_la_reintenta(self) -> None:
        self.images(1)
        with FakeKoma(users()) as fake:
            self.run_main(fake, passwords=('mal-admin', 'mal-admin', 'mal-admin', COMMON))
            self.assertEqual([i['status'] for i in fake.illustrations], ['pending'])
            self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertEqual([i['status'] for i in fake.illustrations], ['approved'])
            self.assertEqual(len(fake.illustrations), 1)

    def test_sin_aprobar(self) -> None:
        self.images(1)
        with FakeKoma(users()) as fake:
            self.run_main(fake, '--sin-aprobar', passwords=(COMMON,))
            self.assertEqual([i['status'] for i in fake.illustrations], ['pending'])
            self.assertNotIn('admin@demo.test', fake.logins)

    def test_dejar_pendientes_n(self) -> None:
        self.images(4)
        with FakeKoma(users()) as fake:
            self.run_main(fake, '--dejar-pendientes', '2', passwords=('admin-pass', COMMON))
            self.assertEqual(sorted(i['status'] for i in fake.illustrations), ['approved', 'approved', 'pending', 'pending'])

    def test_simular_no_toca_la_red(self) -> None:
        write(self.base / 'dragon_rojo.png', make_png())
        with FakeKoma(users()) as fake:
            code, text = self.run_main(fake, '--simular')
            self.assertEqual(code, 0)
            self.assertEqual(fake.logins, [])
            self.assertEqual(fake.illustrations, [])
        self.assertIn('Dragon rojo', text)
        self.assertIn(ILLUSTRATORS[0], text)
        self.assertFalse((self.base / ii.REGISTRY).exists())

    def test_app_apagada_es_un_error_claro(self) -> None:
        self.images(1)
        out = io.StringIO()
        code = ii.main(['--carpeta', str(self.base), '--url', 'http://127.0.0.1:9'], input_fn=scripted(), out=out,
                       password_fn=lambda p: '', interactive=False)
        self.assertNotEqual(code, 0)
        self.assertIn('npm run dev', out.getvalue())

    def test_origen_distinto_avisa_de_app_url(self) -> None:
        self.images(1)
        with FakeKoma(users()) as fake:
            fake.origin = 'http://localhost:3000'
            code, text = self.run_main(fake, passwords=('admin-pass', COMMON))
            self.assertNotEqual(code, 0)
            self.assertIn('APP_URL', text)

    def test_carpeta_inexistente_se_crea(self) -> None:
        with FakeKoma(users()) as fake:
            code, _ = self.run_main(fake)
            self.assertEqual(code, 0)
            self.assertTrue(self.base.is_dir())


class ComicsIgnoreIllustrationsTest(TempCase):
    def test_import_comics_ignora_la_carpeta_ilustraciones(self) -> None:
        inbox = self.root / 'inbox'
        write(inbox / 'ilustraciones' / 'dragon.png', make_png())
        write(inbox / 'Obra' / 'cap1' / '1.png', make_png())
        comics, warnings = ic.find_comics(inbox, self.work)
        self.assertEqual([c.name for c in comics], ['Obra'])
        self.assertEqual(warnings, [])


import unittest.mock  # noqa: E402

if __name__ == '__main__':
    unittest.main()
