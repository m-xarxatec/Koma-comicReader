"""Tests de tools/import_comics.py (solo biblioteca estándar).

Ejecutar desde la raíz:  python -m unittest discover -s tools -p "test_*.py" -v
"""

from __future__ import annotations

import io
import json
import os
import struct
import sys
import tempfile
import unittest
import zipfile
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import import_comics as ic  # noqa: E402


# ---------------------------------------------------------------------------
# Imágenes de prueba (de un solo color, válidas de verdad en el caso de PNG)
# ---------------------------------------------------------------------------

def make_png(width: int = 4, height: int = 6, color: tuple[int, int, int] = (200, 30, 30)) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF)

    raw = b''.join(b'\x00' + bytes(color) * width for _ in range(height))
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def make_jpeg(width: int = 8, height: int = 5) -> bytes:
    # Cabecera mínima: SOI, APP0 y SOF0 con las medidas (basta para leer tipo y medidas).
    app0 = b'\xff\xe0' + struct.pack('>H', 16) + b'JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00'
    sof0 = b'\xff\xc0' + struct.pack('>HBHHB', 11, 8, height, width, 1) + b'\x01\x11\x00'
    return b'\xff\xd8' + app0 + sof0 + b'\xff\xd9'


def make_webp_vp8x(width: int = 10, height: int = 7) -> bytes:
    body = b'WEBP' + b'VP8X' + struct.pack('<I', 10) + b'\x00\x00\x00\x00'
    body += (width - 1).to_bytes(3, 'little') + (height - 1).to_bytes(3, 'little')
    return b'RIFF' + struct.pack('<I', len(body)) + body


def make_webp_vp8l(width: int = 3, height: int = 9) -> bytes:
    bits = (width - 1) | ((height - 1) << 14)
    data = b'\x2f' + struct.pack('<I', bits) + b'\x00' * 6
    body = b'WEBP' + b'VP8L' + struct.pack('<I', len(data)) + data
    return b'RIFF' + struct.pack('<I', len(body)) + body


def make_webp_vp8(width: int = 12, height: int = 4) -> bytes:
    data = b'\x00\x00\x00' + b'\x9d\x01\x2a' + struct.pack('<HH', width, height) + b'\x00' * 4
    body = b'WEBP' + b'VP8 ' + struct.pack('<I', len(data)) + data
    return b'RIFF' + struct.pack('<I', len(body)) + body


GIF = b'GIF89a\x01\x00\x01\x00\x00\x00\x00;'


def write(path: Path, data: bytes | str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, str):
        path.write_text(data, encoding='utf-8')
    else:
        path.write_bytes(data)
    return path


def scripted(*answers: str):
    """input() falso: devuelve las respuestas en orden y, al acabarse, EOFError (como Ctrl+Z/Ctrl+D)."""
    queue = list(answers)
    asked: list[str] = []

    def fake_input(prompt: str = '') -> str:
        asked.append(prompt)
        if not queue:
            raise EOFError
        return queue.pop(0)

    fake_input.asked = asked  # type: ignore[attr-defined]
    return fake_input


def quiet_asker(*answers: str, interactive: bool = True) -> ic.Asker:
    return ic.Asker(interactive=interactive, input_fn=scripted(*answers), out=io.StringIO())


class TempCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.work = self.root / '_work'
        self.work.mkdir()

    def tearDown(self) -> None:
        self._tmp.cleanup()


# ---------------------------------------------------------------------------
# Firma y medidas de imagen (misma lógica que server/src/utils/image.ts)
# ---------------------------------------------------------------------------

class ReadImageInfoTest(unittest.TestCase):
    def test_png(self) -> None:
        self.assertEqual(ic.read_image_info(make_png(4, 6)), ('png', 4, 6))

    def test_jpeg(self) -> None:
        self.assertEqual(ic.read_image_info(make_jpeg(8, 5)), ('jpg', 8, 5))

    def test_webp_vp8x_vp8l_vp8(self) -> None:
        self.assertEqual(ic.read_image_info(make_webp_vp8x(10, 7)), ('webp', 10, 7))
        self.assertEqual(ic.read_image_info(make_webp_vp8l(3, 9)), ('webp', 3, 9))
        self.assertEqual(ic.read_image_info(make_webp_vp8(12, 4)), ('webp', 12, 4))

    def test_rechaza_lo_que_no_es_jpg_png_ni_webp(self) -> None:
        for data in (b'', b'hola', GIF, b'BM' + b'\x00' * 40, make_png()[:20], b'\x89PNG\r\n\x1a\n'):
            self.assertIsNone(ic.read_image_info(data), data[:12])

    def test_rechaza_medidas_cero(self) -> None:
        self.assertIsNone(ic.read_image_info(make_png(0, 5)))


# ---------------------------------------------------------------------------
# Nombres de carpeta de capítulo
# ---------------------------------------------------------------------------

class ParseChapterNameTest(unittest.TestCase):
    def test_patrones_habituales(self) -> None:
        cases = {
            'cap1': 1, 'Cap 01': 1, 'CAP.4': 4, 'cap_3': 3, 'cap-07': 7,
            'capitulo1': 1, 'Capítulo 12': 12, 'CAPITULO_5': 5, 'capitol 2': 2,
            'c1': 1, 'C 07': 7, 'c.9': 9,
            'ch5': 5, 'chap-3': 3, 'chapter 2': 2, 'Chapter_010': 10,
            'ep1': 1, 'Episodio 2': 2, 'episode 3': 3, 'parte 4': 4,
            '1': 1, '001': 1, '0042': 42,
        }
        for name, number in cases.items():
            with self.subTest(name=name):
                parsed = ic.parse_chapter_name(name)
                self.assertIsNotNone(parsed)
                assert parsed is not None
                self.assertEqual(parsed.number, number)
                self.assertIsNone(parsed.problem)

    def test_saca_el_titulo(self) -> None:
        cases = {
            '01 - El inicio': 'El inicio',
            'Cap 1 - El comienzo': 'El comienzo',
            'Capitulo 2: La huida': 'La huida',
            'cap3_la_tormenta': 'la tormenta',
            'Capítulo 4 (final)': 'final',
            'cap5': None,
        }
        for name, title in cases.items():
            with self.subTest(name=name):
                parsed = ic.parse_chapter_name(name)
                assert parsed is not None
                self.assertEqual(parsed.title, title)

    def test_la_palabra_capitulo_manda_sobre_el_tomo(self) -> None:
        parsed = ic.parse_chapter_name('Tomo 1 Capitulo 3')
        assert parsed is not None
        self.assertEqual(parsed.number, 3)

    def test_decimal_o_cero_es_capitulo_con_problema(self) -> None:
        for name in ('cap 1.5', 'capitulo 2,5', 'cap0', '000'):
            with self.subTest(name=name):
                parsed = ic.parse_chapter_name(name)
                assert parsed is not None
                self.assertIsNone(parsed.number)
                self.assertTrue(parsed.problem)

    def test_no_son_capitulos(self) -> None:
        for name in ('portada', 'extras', 'raw', 'cap', 'color 1', 'Bocetos 2', 'arc 2', 'discover', 'capas', 'c', ''):
            with self.subTest(name=name):
                self.assertIsNone(ic.parse_chapter_name(name))


# ---------------------------------------------------------------------------
# Orden de páginas y avisos (huecos, dobles páginas, duplicados)
# ---------------------------------------------------------------------------

class PageOrderTest(unittest.TestCase):
    def order(self, names: list[str]) -> list[str]:
        return sorted(names, key=ic.natural_key)

    def test_orden_numerico_no_alfabetico(self) -> None:
        self.assertEqual(self.order(['10.png', '2.png', '1.png']), ['1.png', '2.png', '10.png'])

    def test_con_prefijo_y_mayusculas(self) -> None:
        self.assertEqual(self.order(['Pag 10.jpg', 'pag 2.jpg', 'PAG 1.jpg']), ['PAG 1.jpg', 'pag 2.jpg', 'Pag 10.jpg'])

    def test_doble_pagina_001_002_va_en_su_sitio(self) -> None:
        self.assertEqual(self.order(['003.png', '001-002.png', '004.png']), ['001-002.png', '003.png', '004.png'])

    def test_mezclar_texto_y_numeros_no_revienta(self) -> None:
        self.assertEqual(self.order(['b.png', '1.png', 'a2.png', 'a10.png']), ['1.png', 'a2.png', 'a10.png', 'b.png'])

    def test_prefijo_con_numero_de_capitulo(self) -> None:
        names = ['cap1_010.png', 'cap1_002.png', 'cap1_001.png']
        self.assertEqual(self.order(names), ['cap1_001.png', 'cap1_002.png', 'cap1_010.png'])


class AnalyzePagesTest(unittest.TestCase):
    def test_sin_avisos_si_todo_cuadra(self) -> None:
        self.assertEqual(ic.analyze_pages(['001.png', '002.png', '003.png']), [])

    def test_doble_pagina_no_cuenta_como_hueco(self) -> None:
        self.assertEqual(ic.analyze_pages(['001-002.png', '003.png', '004-005.png', '006.png']), [])

    def test_avisa_de_huecos(self) -> None:
        warnings = ic.analyze_pages(['001.png', '002.png', '005.png'])
        self.assertEqual(len(warnings), 1)
        self.assertIn('3', warnings[0])
        self.assertIn('4', warnings[0])

    def test_avisa_de_solapes(self) -> None:
        warnings = ic.analyze_pages(['001-002.png', '002.png', '003.png'])
        self.assertTrue(any('2' in w and 'repet' in w.lower() for w in warnings), warnings)

    def test_el_prefijo_comun_no_confunde_capitulo_con_pagina(self) -> None:
        # cap1_002 no es una doble página 1-2: el «1» es del prefijo común.
        self.assertEqual(ic.analyze_pages(['cap1_001.png', 'cap1_002.png', 'cap1_003.png']), [])

    def test_paginas_sin_numero_no_revientan(self) -> None:
        self.assertIsInstance(ic.analyze_pages(['uno.png', 'dos.png']), list)
        self.assertEqual(ic.analyze_pages(['solo.png']), [])


# ---------------------------------------------------------------------------
# Portada, slug
# ---------------------------------------------------------------------------

class CoverAndSlugTest(unittest.TestCase):
    def test_nombres_de_portada(self) -> None:
        for name in ('portada.png', 'Portada_final.jpg', 'cover.webp', 'Cover-Art.png', 'covers.png', 'carátula.jpg',
                     'caratula.png', 'tapa.jpg', 'front.png', 'poster.png', 'folder.jpg', '00_portada.png', 'Portada (1).png'):
            with self.subTest(name=name):
                self.assertIsNotNone(ic.cover_rank(name))

    def test_no_son_portada(self) -> None:
        for name in ('001.png', 'discover.png', 'recovery.png', 'frontera.png', 'pagina.png'):
            with self.subTest(name=name):
                self.assertIsNone(ic.cover_rank(name))

    def test_portada_gana_a_thumb(self) -> None:
        self.assertLess(ic.cover_rank('portada.png'), ic.cover_rank('thumb.png'))

    def test_slugify(self) -> None:
        self.assertEqual(ic.slugify('Mi Cómic ¡Genial!'), 'mi-comic-genial')
        self.assertEqual(ic.slugify('Ñandú_2  --  versión'), 'nandu-2-version')
        self.assertEqual(ic.slugify('   '), '')
        self.assertEqual(ic.slugify('日本'), '')


# ---------------------------------------------------------------------------
# Ficha: comic.json, ficha.txt, ComicInfo.xml, koma-ficha.json
# ---------------------------------------------------------------------------

class ReadFichaTest(TempCase):
    def test_comic_json_de_koma(self) -> None:
        write(self.root / 'comic.json', json.dumps({
            'title': 'Obra', 'synopsis': 'Sinopsis', 'authorCredit': 'Ana', 'license': 'CC BY 4.0',
            'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/', 'tags': ['fantasia'],
            'chapters': {'1': {'title': 'Uno'}},
        }))
        ficha, warnings = ic.read_ficha(self.root)
        self.assertEqual(warnings, [])
        self.assertEqual(ficha['title'], 'Obra')
        self.assertEqual(ficha['authorCredit'], 'Ana')
        self.assertEqual(ficha['tags'], ['fantasia'])
        self.assertEqual(ficha['chapters'], {1: 'Uno'})

    def test_json_con_claves_en_espanol_y_capitulos_como_texto(self) -> None:
        write(self.root / 'ficha.json', json.dumps({
            'título': 'Obra', 'sinopsis': 'Algo', 'autor': 'Ana', 'licencia': 'Todos los derechos reservados',
            'etiquetas': 'fantasía, Terror', 'capitulos': {'2': 'Dos'},
        }))
        ficha, _ = ic.read_ficha(self.root)
        self.assertEqual(ficha['title'], 'Obra')
        self.assertEqual(ficha['synopsis'], 'Algo')
        self.assertEqual(ficha['tags'], ['fantasía', 'Terror'])
        self.assertEqual(ficha['chapters'], {2: 'Dos'})

    def test_ficha_txt_con_markdown_y_sinopsis_de_varias_lineas(self) -> None:
        write(self.root / 'ficha.txt', '\n'.join([
            '# Mi ficha',
            '**Título:** La Torre',
            '- Autor: Mike Díez',
            'Sinopsis:',
            'Una torre que crece',
            'cada noche.',
            'Etiquetas: misterio, fantasia',
            'Aviso: violencia leve',
        ]))
        ficha, _ = ic.read_ficha(self.root)
        self.assertEqual(ficha['title'], 'La Torre')
        self.assertEqual(ficha['authorCredit'], 'Mike Díez')
        self.assertEqual(ficha['synopsis'], 'Una torre que crece\ncada noche.')
        self.assertEqual(ficha['tags'], ['misterio', 'fantasia'])
        self.assertEqual(ficha['contentWarning'], 'violencia leve')

    def test_autor_txt_y_sinopsis_txt_sin_claves(self) -> None:
        write(self.root / 'autor.txt', 'Laura Pérez\n')
        write(self.root / 'sinopsis.txt', 'Una historia.\nEn dos líneas.\n')
        ficha, _ = ic.read_ficha(self.root)
        self.assertEqual(ficha['authorCredit'], 'Laura Pérez')
        self.assertEqual(ficha['synopsis'], 'Una historia.\nEn dos líneas.')

    def test_comicinfo_xml(self) -> None:
        write(self.root / 'ComicInfo.xml', (
            '<?xml version="1.0"?><ComicInfo><Series>Serie</Series><Summary>Resumen</Summary>'
            '<Writer>Ana</Writer><Penciller>Luis</Penciller><Genre>Fantasía, Comedia</Genre></ComicInfo>'
        ))
        ficha, _ = ic.read_ficha(self.root)
        self.assertEqual(ficha['title'], 'Serie')
        self.assertEqual(ficha['synopsis'], 'Resumen')
        self.assertEqual(ficha['authorCredit'], 'Ana, Luis')
        self.assertEqual(ficha['tags'], ['Fantasía', 'Comedia'])

    def test_comicinfo_para_adultos(self) -> None:
        write(self.root / 'ComicInfo.xml', '<ComicInfo><AgeRating>Adults Only 18+</AgeRating></ComicInfo>')
        ficha, _ = ic.read_ficha(self.root)
        self.assertTrue(ficha['isAdult'])

    def test_json_roto_avisa_y_sigue(self) -> None:
        write(self.root / 'comic.json', '{ esto no es json')
        write(self.root / 'autor.txt', 'Ana')
        ficha, warnings = ic.read_ficha(self.root)
        self.assertEqual(ficha['authorCredit'], 'Ana')
        self.assertTrue(any('comic.json' in w for w in warnings))

    def test_koma_ficha_guardada_manda(self) -> None:
        write(self.root / 'comic.json', json.dumps({'title': 'Viejo', 'synopsis': 'S'}))
        write(self.root / ic.SAVED_FICHA, json.dumps({'title': 'Nuevo', 'slug': 'nuevo'}))
        ficha, _ = ic.read_ficha(self.root)
        self.assertEqual(ficha['title'], 'Nuevo')
        self.assertEqual(ficha['synopsis'], 'S')
        self.assertEqual(ficha['slug'], 'nuevo')

    def test_sin_ficha(self) -> None:
        ficha, warnings = ic.read_ficha(self.root)
        self.assertEqual(ficha, {})
        self.assertEqual(warnings, [])


# ---------------------------------------------------------------------------
# Preguntas en caliente
# ---------------------------------------------------------------------------

class AskerTest(unittest.TestCase):
    def test_respuesta_o_valor_por_defecto(self) -> None:
        asker = quiet_asker('Hola', '')
        self.assertEqual(asker.ask('¿?', 'def'), 'Hola')
        self.assertEqual(asker.ask('¿?', 'def'), 'def')

    def test_sin_interaccion_usa_el_defecto_sin_preguntar(self) -> None:
        fake = scripted('no se usa')
        asker = ic.Asker(interactive=False, input_fn=fake, out=io.StringIO())
        self.assertEqual(asker.ask('¿?', 'def'), 'def')
        self.assertEqual(fake.asked, [])  # type: ignore[attr-defined]

    def test_eof_pasa_a_modo_sin_preguntas_y_no_se_para(self) -> None:
        asker = quiet_asker()  # sin respuestas: EOF a la primera
        self.assertEqual(asker.ask('¿?', 'a'), 'a')
        self.assertFalse(asker.interactive)
        self.assertEqual(asker.ask('¿?', 'b'), 'b')

    def test_obligatorio_vuelve_a_preguntar(self) -> None:
        asker = quiet_asker('', '   ', 'Por fin')
        self.assertEqual(asker.ask('¿Título?', None, required=True), 'Por fin')

    def test_obligatorio_sin_interaccion_devuelve_none(self) -> None:
        asker = quiet_asker(interactive=False)
        self.assertIsNone(asker.ask('¿Título?', None, required=True))

    def test_force_pregunta_aunque_sea_si(self) -> None:
        asker = ic.Asker(interactive=False, input_fn=scripted('misterio'), out=io.StringIO(), terminal=True)
        self.assertEqual(asker.ask('¿Etiquetas?', '', force=True), 'misterio')
        self.assertEqual(asker.ask('¿Título?', 'def'), 'def')  # lo demás no se pregunta con --si

    def test_force_sin_terminal_usa_el_defecto(self) -> None:
        fake = scripted('no se usa')
        asker = ic.Asker(interactive=False, input_fn=fake, out=io.StringIO(), terminal=False)
        self.assertEqual(asker.ask('¿Etiquetas?', 'x', force=True), 'x')
        self.assertEqual(fake.asked, [])  # type: ignore[attr-defined]

    def test_choose(self) -> None:
        asker = quiet_asker('7', '2')  # 7 no es válida: vuelve a preguntar
        self.assertEqual(asker.choose('¿Cuál?', ['a', 'b', 'c'], default=0), 1)
        self.assertEqual(quiet_asker('').choose('¿Cuál?', ['a', 'b'], default=1), 1)


# ---------------------------------------------------------------------------
# Exploración de una obra
# ---------------------------------------------------------------------------

class ScanComicTest(TempCase):
    def scan(self, comic: Path, *answers: str, interactive: bool = True) -> ic.ComicScan:
        return ic.scan_comic(comic, quiet_asker(*answers, interactive=interactive), self.work)

    def test_capitulos_con_nombres_distintos_en_orden(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'Capitulo 2' / '1.png', make_png())
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'c3 - Final' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1, 2, 3])
        self.assertEqual(scan.chapters[2].title, 'Final')
        self.assertEqual(scan.errors, [])

    def test_paginas_en_orden_natural_y_doble_pagina(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '003.png', make_png(1, 1))
        write(comic / 'cap1' / '001-002.png', make_png(2, 1))
        write(comic / 'cap1' / '010.png', make_png(3, 1))
        write(comic / 'cap1' / '004.png', make_png(4, 1))
        scan = self.scan(comic)
        pages = [p.path.name for p in scan.chapters[0].pages]
        self.assertEqual(pages, ['001-002.png', '003.png', '004.png', '010.png'])
        self.assertTrue(any('5' in w for w in scan.warnings))  # huecos 5–9

    def test_portada_en_la_raiz(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'Portada.jpg', make_jpeg())
        write(comic / 'cap1' / '1.png', make_png())
        scan = self.scan(comic)
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'Portada.jpg')
        self.assertEqual(scan.cover.type, 'jpg')

    def test_portada_dentro_del_capitulo_no_es_pagina(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / 'portada.png', make_png())
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'cap1' / '2.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([p.path.name for p in scan.chapters[0].pages], ['1.png', '2.png'])
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'portada.png')

    def test_varias_portadas_pregunta_y_por_defecto_la_mejor(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'thumb.png', make_png(1, 1))
        write(comic / 'portada.png', make_png(2, 2))
        write(comic / 'cover.png', make_png(3, 3))
        write(comic / 'cap1' / '1.png', make_png())
        scan = self.scan(comic, '')
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'portada.png')
        scan = self.scan(comic, '2')
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'cover.png')

    def test_carpeta_portada(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'Portada' / 'arte final.png', make_png())
        write(comic / 'cap1' / '1.png', make_png())
        scan = self.scan(comic)
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'arte final.png')

    def test_sin_portada_usa_la_primera_pagina_por_defecto(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png(5, 5))
        write(comic / 'cap1' / '2.png', make_png(6, 6))
        scan = self.scan(comic, '', )
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, '1.png')
        self.assertEqual(len(scan.chapters[0].pages), 2)  # sigue siendo página

    def test_sin_portada_puede_quedarse_sin_ella_o_usar_una_ruta(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png())
        self.assertIsNone(self.scan(comic, 'n').cover)
        other = write(self.root / 'otra.webp', make_webp_vp8x())
        scan = self.scan(comic, str(other))
        assert scan.cover is not None
        self.assertEqual(scan.cover.type, 'webp')

    def test_ignora_archivos_que_no_son_imagen(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'cap1' / 'Thumbs.db', b'xx')
        write(comic / 'cap1' / 'desktop.ini', 'x')
        write(comic / 'cap1' / '.DS_Store', b'x')
        write(comic / 'cap1' / 'notas.txt', 'x')
        write(comic / 'cap1' / 'original.psd', b'8BPS')
        write(comic / 'notas.docx', b'PK')
        scan = self.scan(comic)
        self.assertEqual(len(scan.chapters[0].pages), 1)
        self.assertEqual(scan.errors, [])

    def test_extension_equivocada_o_sin_extension(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.jpg', make_png())  # PNG con nombre .jpg
        write(comic / 'cap1' / '2', make_webp_vp8x())  # sin extensión
        write(comic / 'cap1' / '3.jfif', make_jpeg())
        scan = self.scan(comic)
        self.assertEqual([p.type for p in scan.chapters[0].pages], ['png', 'webp', 'jpg'])

    def test_capitulos_anidados(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'Capitulos' / 'cap1' / '1.png', make_png())
        write(comic / 'Capitulos' / 'cap2' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1, 2])

    def test_paginas_un_nivel_mas_abajo(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / 'paginas' / '1.png', make_png())
        write(comic / 'cap1' / 'paginas' / '2.png', make_png())
        scan = self.scan(comic)
        self.assertEqual(len(scan.chapters[0].pages), 2)
        self.assertTrue(any('paginas' in w for w in scan.warnings), scan.warnings)

    def test_imagenes_sueltas_son_el_capitulo_1(self) -> None:
        comic = self.root / 'Oneshot'
        write(comic / 'portada.png', make_png())
        write(comic / '1.png', make_png())
        write(comic / '2.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1])
        self.assertEqual([p.path.name for p in scan.chapters[0].pages], ['1.png', '2.png'])
        assert scan.cover is not None
        self.assertEqual(scan.cover.path.name, 'portada.png')

    def test_capitulo_vacio_se_omite_con_aviso(self) -> None:
        comic = self.root / 'Obra'
        (comic / 'cap2').mkdir(parents=True)
        write(comic / 'cap1' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1])

    def test_capitulo_decimal_se_omite_con_aviso(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'cap 1.5' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1])
        self.assertTrue(any('1.5' in w for w in scan.warnings + scan.errors))

    def test_numero_de_capitulo_repetido_pregunta(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png(1, 1))
        write(comic / 'Capitulo 01' / '1.png', make_png(2, 2))
        write(comic / 'cap2' / '1.png', make_png())
        scan = self.scan(comic, '2')
        self.assertEqual([c.number for c in scan.chapters], [1, 2])
        # Opciones en orden natural: 1) cap1, 2) Capitulo 01.
        self.assertEqual(scan.chapters[0].source.name, 'Capitulo 01')
        self.assertEqual(scan.chapters[0].pages[0].width, 2)

    def test_numero_repetido_sin_interaccion_omite_ese_capitulo(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'Capitulo 01' / '1.png', make_png())
        write(comic / 'cap2' / '1.png', make_png())
        scan = self.scan(comic, interactive=False)
        self.assertEqual([c.number for c in scan.chapters], [2])
        self.assertTrue(scan.errors)

    def test_mas_de_150_paginas_divide_el_capitulo(self) -> None:
        comic = self.root / 'Obra'
        for i in range(1, 152):
            write(comic / 'cap1' / f'{i:03}.png', make_png(1, 1))
        write(comic / 'cap2' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([(c.number, len(c.pages)) for c in scan.chapters], [(1, 76), (2, 75), (3, 1)])
        self.assertTrue(any('150' in w for w in scan.warnings))

    def test_imagen_de_mas_de_5_mb_omite_el_capitulo(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png() + b'\x00' * (5 * 1024 * 1024))
        write(comic / 'cap2' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [2])
        self.assertTrue(any('5.00 MB' in e and 'máximo es 5 MB' in e for e in scan.errors), scan.errors)

    def test_gif_o_imagen_rota_omite_el_capitulo(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'cap1' / '2.gif', GIF)
        write(comic / 'cap2' / '1.png', b'')  # 0 bytes
        write(comic / 'cap3' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [3])
        self.assertEqual(len(scan.errors), 2)

    def test_paginas_identicas_repetidas_se_quitan(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1' / '1.png', make_png(3, 3))
        write(comic / 'cap1' / '01.png', make_png(3, 3))
        write(comic / 'cap1' / '2.png', make_png(4, 4))
        scan = self.scan(comic)
        self.assertEqual(len(scan.chapters[0].pages), 2)

    def test_paginas_identicas_con_numero_distinto_se_conservan(self) -> None:
        comic = self.root / 'Obra'
        for i in (1, 2, 3):
            write(comic / 'cap1' / f'{i}.png', make_png(1, 1, (0, 0, 0)))  # páginas negras de transición
        self.assertEqual(len(self.scan(comic).chapters[0].pages), 3)

    def test_capitulo_en_cbz(self) -> None:
        comic = self.root / 'Obra'
        comic.mkdir()
        with zipfile.ZipFile(comic / 'Capitulo 1.cbz', 'w') as zf:
            zf.writestr('10.png', make_png(10, 1))
            zf.writestr('2.png', make_png(2, 1))
            zf.writestr('../../escapa.png', make_png(3, 1))  # zip slip: no sale de la carpeta temporal
            zf.writestr('ComicInfo.xml', '<ComicInfo/>')
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [1])
        self.assertEqual([p.width for p in scan.chapters[0].pages], [2, 10, 3])  # 2, 10, escapa
        self.assertFalse((self.root / 'escapa.png').exists())
        self.assertFalse((self.work.parent / 'escapa.png').exists())

    def test_cbz_roto_es_error_y_no_para(self) -> None:
        comic = self.root / 'Obra'
        write(comic / 'cap1.cbz', b'no es un zip')
        write(comic / 'cap2' / '1.png', make_png())
        scan = self.scan(comic)
        self.assertEqual([c.number for c in scan.chapters], [2])
        self.assertTrue(scan.errors)


class FindComicsTest(TempCase):
    def test_carpetas_y_cbz_de_la_entrada(self) -> None:
        inbox = self.root / 'inbox'
        write(inbox / 'Obra A' / 'cap1' / '1.png', make_png())
        inbox.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(inbox / 'Obra B.cbz', 'w') as zf:
            zf.writestr('001.png', make_png())
        write(inbox / 'LEEME.txt', 'x')
        write(inbox / 'cap1' / '1.png', make_png())  # capítulo suelto, sin obra
        comics, warnings = ic.find_comics(inbox, self.work)
        self.assertEqual(sorted(p.name for p in comics), ['Obra A', 'Obra B'])
        self.assertTrue(any('cap1' in w for w in warnings))

    def test_obra_en_cbz_es_la_misma_en_cada_pasada(self) -> None:
        inbox = self.root / 'inbox'
        inbox.mkdir()
        with zipfile.ZipFile(inbox / 'Serie.cbz', 'w') as zf:
            zf.writestr('cap1/1.png', make_png())
        content = self.root / 'content'
        for answers in (('Mi Serie', 'S', 'Ana', '', ''), ()):
            work = Path(tempfile.mkdtemp(dir=self.work))
            comics, _ = ic.find_comics(inbox, work)
            scan = ic.scan_comic(comics[0], quiet_asker('n'), work)
            self.assertEqual(scan.origin, inbox / 'Serie.cbz')
            meta = ic.complete_metadata(scan, quiet_asker(*answers, interactive=bool(answers)), base_tags(), {})
            assert meta is not None
            self.assertEqual(meta.title, 'Mi Serie')  # la segunda vez sale de la ficha guardada junto al .cbz
            self.assertIsNotNone(ic.write_comic(scan, meta, content, quiet_asker(interactive=False)))
        self.assertTrue((inbox / f'Serie.{ic.SAVED_FICHA}').is_file())
        self.assertEqual(ic.find_comics(inbox, self.work)[1], [])  # la ficha guardada no molesta

    def test_entrada_vacia(self) -> None:
        inbox = self.root / 'inbox'
        inbox.mkdir()
        self.assertEqual(ic.find_comics(inbox, self.work), ([], []))


# ---------------------------------------------------------------------------
# Completar la ficha
# ---------------------------------------------------------------------------

def base_tags() -> dict[str, dict]:
    return {t['slug']: t for t in ic.BASE_TAGS}


class CompleteMetadataTest(TempCase):
    def make_scan(self, ficha: dict | None = None, name: str = 'mi_obra') -> ic.ComicScan:
        comic = self.root / name
        write(comic / 'cap1' / '1.png', make_png())
        write(comic / 'cap2 - La huida' / '1.png', make_png())
        if ficha is not None:
            write(comic / 'comic.json', json.dumps(ficha))
        return ic.scan_comic(comic, quiet_asker('n'), self.work)

    def test_pregunta_lo_que_falta(self) -> None:
        scan = self.make_scan()
        asker = quiet_asker('Mi Obra', 'Una sinopsis', 'Ana', '', 'fantasia, terror')
        meta = ic.complete_metadata(scan, asker, base_tags(), {})
        assert meta is not None
        self.assertEqual(meta.title, 'Mi Obra')
        self.assertEqual(meta.slug, 'mi-obra')
        self.assertEqual(meta.synopsis, 'Una sinopsis')
        self.assertEqual(meta.author_credit, 'Ana')
        self.assertEqual(meta.license, ic.DEFAULT_LICENSE)
        self.assertEqual(meta.tags, ['fantasia', 'horror'])  # «terror» es el nombre de horror
        self.assertEqual(meta.chapter_titles, {2: 'La huida'})

    def test_sin_interaccion_usa_defectos_y_no_se_para(self) -> None:
        scan = self.make_scan()
        meta = ic.complete_metadata(scan, quiet_asker(interactive=False), base_tags(), {'author': 'Mike'})
        assert meta is not None
        self.assertEqual(meta.title, 'mi obra')
        self.assertEqual(meta.author_credit, 'Mike')
        self.assertTrue(meta.synopsis)
        self.assertEqual(meta.tags, [])

    def test_el_autor_de_una_ficha_no_pasa_a_la_obra_siguiente(self) -> None:
        defaults = {'author': 'Mike'}
        with_ficha = self.make_scan({'title': 'T', 'authorCredit': 'Laura'}, name='a')
        without = self.make_scan(None, name='b')
        ic.complete_metadata(with_ficha, quiet_asker(interactive=False), base_tags(), defaults)
        meta = ic.complete_metadata(without, quiet_asker(interactive=False), base_tags(), defaults)
        assert meta is not None
        self.assertEqual(meta.author_credit, 'Mike')

    def test_el_autor_respondido_se_propone_en_la_siguiente(self) -> None:
        defaults: dict = {}
        ic.complete_metadata(self.make_scan(None, name='a'), quiet_asker('T', 'S', 'Ana', '', ''), base_tags(), defaults)
        meta = ic.complete_metadata(self.make_scan(None, name='b'), quiet_asker('T2', 'S2', '', '', ''), base_tags(), defaults)
        assert meta is not None
        self.assertEqual(meta.author_credit, 'Ana')

    def test_etiquetas_se_preguntan_aunque_sea_si(self) -> None:
        scan = self.make_scan({'title': 'T', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'L'})
        fake = scripted('drama, Terror')
        asker = ic.Asker(interactive=False, input_fn=fake, out=io.StringIO(), terminal=True)
        meta = ic.complete_metadata(scan, asker, base_tags(), {})
        assert meta is not None
        self.assertEqual(meta.tags, ['drama', 'horror'])
        self.assertEqual(len(fake.asked), 1)  # type: ignore[attr-defined]  # solo las etiquetas

    def test_con_ficha_completa_no_pregunta(self) -> None:
        scan = self.make_scan({'title': 'T', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'CC BY 4.0', 'tags': ['drama']})
        fake = scripted()
        asker = ic.Asker(interactive=True, input_fn=fake, out=io.StringIO())
        meta = ic.complete_metadata(scan, asker, base_tags(), {})
        assert meta is not None
        self.assertEqual(fake.asked, [])  # type: ignore[attr-defined]
        self.assertEqual(meta.tags, ['drama'])

    def test_para_adultos_no_se_rechaza_queda_marcada(self) -> None:
        scan = self.make_scan({'title': 'T', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'L', 'isAdult': True})
        meta = ic.complete_metadata(scan, quiet_asker(), base_tags(), {})
        assert meta is not None
        self.assertTrue(meta.is_adult)

    def test_sin_marca_no_es_para_adultos(self) -> None:
        meta = ic.complete_metadata(self.make_scan(), quiet_asker(interactive=False), base_tags(), {})
        assert meta is not None
        self.assertFalse(meta.is_adult)

    def test_etiqueta_nueva_se_crea_o_se_descarta(self) -> None:
        scan = self.make_scan({'title': 'T', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'L', 'tags': ['Steampunk', 'Rarísima']})
        meta = ic.complete_metadata(scan, quiet_asker('t', ''), base_tags(), {})
        assert meta is not None
        self.assertEqual(meta.tags, ['steampunk'])
        self.assertEqual(meta.new_tags, [{'slug': 'steampunk', 'name': 'Steampunk', 'type': 'theme'}])

    def test_url_de_licencia_no_http_se_descarta(self) -> None:
        scan = self.make_scan({'title': 'T', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'L', 'licenseUrl': 'javascript:alert(1)'})
        meta = ic.complete_metadata(scan, quiet_asker(), base_tags(), {})
        assert meta is not None
        self.assertIsNone(meta.license_url)

    def test_titulo_sin_letras_latinas_pide_slug(self) -> None:
        scan = self.make_scan({'title': '日本', 'synopsis': 'S', 'authorCredit': 'A', 'license': 'L'})
        meta = ic.complete_metadata(scan, quiet_asker('', 'Nihon!'), base_tags(), {})  # etiquetas, slug
        assert meta is not None
        self.assertEqual(meta.slug, 'nihon')
        meta = ic.complete_metadata(scan, quiet_asker(interactive=False), base_tags(), {})
        assert meta is not None
        self.assertRegex(meta.slug, r'^[a-z0-9]+(-[a-z0-9]+)*$')


# ---------------------------------------------------------------------------
# Escritura en content/
# ---------------------------------------------------------------------------

class WriteComicTest(TempCase):
    def prepare(self) -> tuple[ic.ComicScan, ic.Metadata]:
        comic = self.root / 'src' / 'Obra'
        write(comic / 'portada.webp', make_webp_vp8x())
        write(comic / 'cap1' / '001-002.png', make_png(1, 1))
        write(comic / 'cap1' / '3.jpg', make_png(2, 2))  # PNG con extensión .jpg
        write(comic / 'cap1' / '10.png', make_png(3, 3))
        write(comic / 'cap2' / 'a.png', make_png(4, 4))
        scan = ic.scan_comic(comic, quiet_asker(), self.work)
        meta = ic.complete_metadata(scan, quiet_asker('Obra Prueba', 'Sinopsis', 'Ana', '', ''), base_tags(), {})
        assert meta is not None
        return scan, meta

    def test_estructura_de_content(self) -> None:
        scan, meta = self.prepare()
        content = self.root / 'content'
        out = ic.write_comic(scan, meta, content, quiet_asker())
        self.assertEqual(out, content / 'obra-prueba')
        assert out is not None
        self.assertTrue((out / 'cover.webp').is_file())
        self.assertEqual(sorted(p.name for p in (out / '001').iterdir()), ['001.png', '002.png', '003.png'])
        self.assertEqual((out / '001' / '001.png').read_bytes(), make_png(1, 1))
        self.assertEqual((out / '001' / '002.png').read_bytes(), make_png(2, 2))
        self.assertEqual((out / '001' / '003.png').read_bytes(), make_png(3, 3))
        self.assertEqual(sorted(p.name for p in (out / '002').iterdir()), ['001.png'])
        data = json.loads((out / 'comic.json').read_text(encoding='utf-8'))
        self.assertEqual(set(data), {'title', 'synopsis', 'authorCredit', 'license', 'licenseUrl', 'isAdult',
                                     'contentWarning', 'tags', 'chapters'})
        self.assertIs(data['isAdult'], False)
        self.assertEqual(data['title'], 'Obra Prueba')
        # Solo los archivos que acepta import-content.ts (más el marcador oculto).
        for entry in out.iterdir():
            self.assertTrue(entry.name in ('comic.json', 'cover.webp', ic.MARKER) or entry.name.isdigit(), entry.name)

    def test_guarda_las_respuestas_en_la_carpeta_de_origen(self) -> None:
        scan, meta = self.prepare()
        ic.write_comic(scan, meta, self.root / 'content', quiet_asker())
        saved = json.loads((scan.source / ic.SAVED_FICHA).read_text(encoding='utf-8'))
        self.assertEqual(saved['title'], 'Obra Prueba')
        self.assertEqual(saved['slug'], 'obra-prueba')
        ficha, _ = ic.read_ficha(scan.source)
        self.assertEqual(ficha['authorCredit'], 'Ana')

    def test_carpeta_ajena_en_content_no_se_pisa_sin_permiso(self) -> None:
        scan, meta = self.prepare()
        content = self.root / 'content'
        write(content / 'obra-prueba' / 'comic.json', '{"a mano": true}')
        self.assertIsNone(ic.write_comic(scan, meta, content, quiet_asker(interactive=False)))
        self.assertEqual((content / 'obra-prueba' / 'comic.json').read_text(encoding='utf-8'), '{"a mano": true}')
        self.assertIsNotNone(ic.write_comic(scan, meta, content, quiet_asker('s')))

    def test_carpeta_propia_se_rehace(self) -> None:
        scan, meta = self.prepare()
        content = self.root / 'content'
        out = ic.write_comic(scan, meta, content, quiet_asker())
        assert out is not None
        write(out / '009' / '001.png', make_png())  # resto de una pasada anterior
        ic.write_comic(scan, meta, content, quiet_asker(interactive=False))
        self.assertFalse((out / '009').exists())

    def test_tags_json(self) -> None:
        content = self.root / 'content'
        tags = ic.load_tags(content)
        self.assertEqual([t['slug'] for t in tags], [t['slug'] for t in ic.BASE_TAGS])
        ic.save_tags(content, tags + [{'slug': 'steampunk', 'name': 'Steampunk', 'type': 'theme'}])
        self.assertIn('steampunk', [t['slug'] for t in ic.load_tags(content)])

    def test_tags_json_roto_es_un_error_claro(self) -> None:
        content = self.root / 'content'
        write(content / 'tags.json', '[{')
        with self.assertRaises(ic.FatalError):
            ic.load_tags(content)


# ---------------------------------------------------------------------------
# main(): de punta a punta sin el servidor
# ---------------------------------------------------------------------------

class MainTest(TempCase):
    def run_main(self, *args: str, answers: tuple[str, ...] = ()) -> tuple[int, str, list[list[str]]]:
        calls: list[list[str]] = []
        out = io.StringIO()

        def runner(extra: list[str], content_dir: Path) -> int:
            calls.append(extra)
            return 0

        code = ic.main(list(args), input_fn=scripted(*answers), out=out, run_import=runner, interactive=bool(answers))
        return code, out.getvalue(), calls

    def test_entrada_inexistente_se_crea(self) -> None:
        inbox = self.root / 'nueva'
        code, text, calls = self.run_main('--entrada', str(inbox), '--contenido', str(self.root / 'content'))
        self.assertEqual(code, 0)
        self.assertTrue(inbox.is_dir())
        self.assertEqual(calls, [])

    def test_de_punta_a_punta(self) -> None:
        inbox = self.root / 'inbox'
        content = self.root / 'content'
        write(inbox / 'La Torre' / 'ficha.txt', 'Título: La Torre\nAutor: Ana\nSinopsis: Crece.\nEtiquetas: misterio')
        write(inbox / 'La Torre' / 'portada.png', make_png())
        write(inbox / 'La Torre' / 'cap1' / '1.png', make_png())
        write(inbox / 'La Torre' / 'cap2' / '1.png', make_png())
        write(inbox / 'Rota' / 'cap1' / '1.gif', GIF)
        code, text, calls = self.run_main('--entrada', str(inbox), '--contenido', str(content), '--', '--replace', 'la-torre:1')
        self.assertEqual(code, 0)
        self.assertTrue((content / 'la-torre' / '002' / '001.png').is_file())
        self.assertTrue((content / 'tags.json').is_file())
        self.assertFalse((content / 'rota').exists())
        self.assertEqual(calls, [['--replace', 'la-torre:1']])
        self.assertIn('Rota', text)

    def test_si_pregunta_igualmente_las_etiquetas(self) -> None:
        inbox = self.root / 'inbox'
        content = self.root / 'content'
        write(inbox / 'Obra' / 'ficha.txt', 'Título: Obra\nAutor: A\nSinopsis: S\n')
        write(inbox / 'Obra' / 'cap1' / '1.png', make_png())
        self.run_main('--entrada', str(inbox), '--contenido', str(content), '--si', '--sin-importar', answers=('comedia',))
        data = json.loads((content / 'obra' / 'comic.json').read_text(encoding='utf-8'))
        self.assertEqual(data['tags'], ['comedia'])

    def test_simular_no_escribe_ni_importa(self) -> None:
        inbox = self.root / 'inbox'
        content = self.root / 'content'
        write(inbox / 'Obra' / 'cap1' / '1.png', make_png())
        code, text, calls = self.run_main('--entrada', str(inbox), '--contenido', str(content), '--simular')
        self.assertEqual(code, 0)
        self.assertFalse(content.exists())
        self.assertFalse((inbox / 'Obra' / ic.SAVED_FICHA).exists())
        self.assertEqual(calls, [])

    def test_sin_importar(self) -> None:
        inbox = self.root / 'inbox'
        content = self.root / 'content'
        write(inbox / 'Obra' / 'cap1' / '1.png', make_png())
        code, _, calls = self.run_main('--entrada', str(inbox), '--contenido', str(content), '--sin-importar')
        self.assertEqual(code, 0)
        self.assertTrue((content / 'obra' / '001' / '001.png').is_file())
        self.assertEqual(calls, [])

    def test_si_nada_se_puede_importar_no_llama_al_importador(self) -> None:
        inbox = self.root / 'inbox'
        write(inbox / 'Rota' / 'cap1' / '1.gif', GIF)
        code, _, calls = self.run_main('--entrada', str(inbox), '--contenido', str(self.root / 'content'))
        self.assertEqual(calls, [])
        self.assertNotEqual(code, 0)

    def test_dos_obras_con_el_mismo_slug(self) -> None:
        inbox = self.root / 'inbox'
        content = self.root / 'content'
        write(inbox / 'Obra' / 'cap1' / '1.png', make_png())
        write(inbox / 'obra!' / 'cap1' / '1.png', make_png())
        self.run_main('--entrada', str(inbox), '--contenido', str(content), '--sin-importar')
        self.assertTrue((content / 'obra').is_dir())
        self.assertTrue((content / 'obra-2').is_dir())


# ---------------------------------------------------------------------------
# Obras +18: se apartan en content-adultos/, nunca en content/ (RN-17; la sección +18 es de fase 3)
# ---------------------------------------------------------------------------

class AdultNameTest(unittest.TestCase):
    def test_nombres_que_marcan_18(self) -> None:
        for name in ('Obra +18', 'Obra (18+)', '[R18] Obra', 'R-18 obra', 'NSFW obra', 'Adultos', 'obra_adultos',
                     'Hentai x', '+18', '18+', 'Obra [+18]', 'XXX', 'Obra para adultos', 'adult comic'):
            with self.subTest(name=name):
                self.assertTrue(ic.is_adult_name(name))

    def test_nombres_normales(self) -> None:
        for name in ('Capitulo 18', 'La 18', 'Obra 2018', 'Adulterio', 'Mi obra', 'cap18', '118', 'Torre 18 B'):
            with self.subTest(name=name):
                self.assertFalse(ic.is_adult_name(name))


class AdultMainTest(TempCase):
    def run_main(self, *args: str, answers: tuple[str, ...] = ()) -> tuple[int, str, list[list[str]]]:
        calls: list[list[str]] = []
        out = io.StringIO()

        def runner(extra: list[str], content_dir: Path) -> int:
            calls.append(extra)
            return 0

        code = ic.main(['--entrada', str(self.inbox), '--contenido', str(self.content), *args],
                       input_fn=scripted(*answers), out=out, run_import=runner, interactive=bool(answers))
        return code, out.getvalue(), calls

    def setUp(self) -> None:
        super().setUp()
        self.inbox = self.root / 'inbox'
        self.content = self.root / 'content'
        self.adult = self.root / 'content-adultos'  # por defecto, junto a content/

    def comic(self, path: Path, ficha: str = 'Título: T\nAutor: A\nSinopsis: S\nEtiquetas:\n') -> None:
        write(path / 'ficha.txt', ficha)
        write(path / 'cap1' / '1.png', make_png())

    def adult_json(self, slug: str) -> dict:
        return json.loads((self.adult / slug / 'comic.json').read_text(encoding='utf-8'))

    def test_por_el_nombre_de_la_carpeta_se_aparta(self) -> None:
        self.comic(self.inbox / 'Noche +18', 'Título: Noche\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        self.comic(self.inbox / 'Normal', 'Título: Normal\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        code, text, calls = self.run_main()
        self.assertEqual(code, 0)
        self.assertTrue(self.adult_json('noche')['isAdult'])
        self.assertFalse((self.content / 'noche').exists())
        self.assertTrue((self.content / 'normal').is_dir())
        self.assertFalse((self.adult / 'normal').exists())
        self.assertTrue((self.adult / 'tags.json').is_file())  # lista para importar el día que exista la sección
        self.assertEqual(len(calls), 1)  # se importa solo content/
        self.assertIn('content-adultos', text)

    def test_carpeta_grupo_18_en_la_entrada(self) -> None:
        self.comic(self.inbox / '+18' / 'Obra Uno', 'Título: Uno\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        self.comic(self.inbox / '+18' / 'Obra Dos', 'Título: Dos\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        code, _, calls = self.run_main()
        self.assertEqual(code, 0)
        self.assertTrue(self.adult_json('uno')['isAdult'])
        self.assertTrue(self.adult_json('dos')['isAdult'])
        self.assertFalse(self.content.exists() and any(self.content.iterdir()))
        self.assertEqual(calls, [])  # nada que importar a la parte pública

    def test_por_la_ficha_se_aparta(self) -> None:
        self.comic(self.inbox / 'Obra', 'Título: Obra\nAutor: A\nSinopsis: S\nAdulto: sí\nEtiquetas:\n')
        self.run_main()
        self.assertTrue(self.adult_json('obra')['isAdult'])
        self.assertFalse((self.content / 'obra').exists())

    def test_confirmacion_en_caliente(self) -> None:
        self.comic(self.inbox / 'Obra NSFW', 'Título: Obra\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        _, text, _ = self.run_main(answers=('n', 'n'))  # no es +18; sin portada
        self.assertTrue((self.content / 'obra').is_dir())
        self.assertFalse((self.adult / 'obra').exists())
        saved = json.loads((self.inbox / 'Obra NSFW' / ic.SAVED_FICHA).read_text(encoding='utf-8'))
        self.assertIs(saved['isAdult'], False)  # no vuelve a preguntar
        self.assertIn('+18', text)

    def test_sin_terminal_lo_dudoso_se_aparta(self) -> None:
        self.comic(self.inbox / 'Obra NSFW', 'Título: Obra\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        self.run_main()
        self.assertTrue((self.adult / 'obra').is_dir())
        self.assertFalse((self.content / 'obra').exists())

    def test_flag_adultos_aparta_toda_la_pasada(self) -> None:
        self.comic(self.inbox / 'Una', 'Título: Una\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        self.comic(self.inbox / 'Otra', 'Título: Otra\nAutor: A\nSinopsis: S\nEtiquetas:\n')
        _, _, calls = self.run_main('--adultos')
        self.assertTrue(self.adult_json('una')['isAdult'])
        self.assertTrue(self.adult_json('otra')['isAdult'])
        self.assertEqual(calls, [])

    def test_simular_no_escribe_adultos(self) -> None:
        self.comic(self.inbox / 'Obra +18')
        _, text, _ = self.run_main('--simular')
        self.assertFalse(self.adult.exists())
        self.assertIn('content-adultos', text)

    def test_write_comic_nunca_deja_una_obra_18_en_content(self) -> None:
        self.comic(self.inbox / 'Obra')
        scan = ic.scan_comic(self.inbox / 'Obra', quiet_asker('n'), self.work)
        meta = ic.complete_metadata(scan, quiet_asker(interactive=False), base_tags(), {})
        assert meta is not None
        meta.is_adult = True
        with self.assertRaises(ValueError):
            ic.write_comic(scan, meta, self.content, quiet_asker(interactive=False))
        out = ic.write_comic(scan, meta, self.adult, quiet_asker(interactive=False), adult_dir=True)
        assert out is not None
        self.assertTrue(json.loads((out / 'comic.json').read_text(encoding='utf-8'))['isAdult'])


if __name__ == '__main__':
    unittest.main()
