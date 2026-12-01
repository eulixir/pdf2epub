import asyncio
import os
import shutil
import subprocess
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, skipUnless
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from httpx import ASGITransport, AsyncClient
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.infra.controllers.convert import MAX_PDF_SIZE
from app.main import app

NS = {
    "x": "http://www.w3.org/1999/xhtml",
    "opf": "http://www.idpf.org/2007/opf",
    "dc": "http://purl.org/dc/elements/1.1/",
}


def pdf_with_lines(*pages):
    result = BytesIO()
    canvas = Canvas(result, pagesize=(612, 792))
    for lines in pages:
        for x, y, text in lines:
            canvas.drawString(x, y, text)
        canvas.showPage()
    canvas.save()
    return result.getvalue()


def pdf_with_image(*, caption=False, native_page=False, page_number=False):
    result = BytesIO()
    canvas = Canvas(result, pagesize=(612, 792))
    if native_page:
        canvas.drawString(50, 680, "Texto nativo.")
        canvas.showPage()
    with Image.new("RGB", (900, 200), "white") as image:
        ImageDraw.Draw(image).text(
            (25, 40),
            "Receita simples",
            font=ImageFont.load_default(size=70),
            fill="black",
        )
        canvas.drawImage(ImageReader(image), 55, 530, 500, 110)
    if caption:
        canvas.drawString(56, 510, "Figura 1. A legenda.")
    if page_number:
        canvas.drawString(55, 35, "1")
    canvas.showPage()
    canvas.save()
    return result.getvalue()


def xml(book, path):
    return ET.fromstring(book.read(f"EPUB/{path}"))


class ConversionTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def upload(self, pdf, **fields):
        return await self.client.post(
            "/convert/",
            files={"file": ("book.pdf", pdf, "application/pdf")},
            data={"title": "Conversão", "author": "Autoria", **fields},
        )

    async def test_reflowable_text_and_metadata(self):
        pdf = pdf_with_lines(
            [
                (50, 730, "Capítulo 1: A&B <texto>"),
                (50, 690, "Primeiro parágrafo."),
                (50, 645, "a seguir, 2 < 3."),
                (50, 605, "Uma terça-"),
                (50, 591, "feira"),
                (50, 545, "1. Item numerado"),
                (50, 531, "2. item seguinte"),
            ]
        )
        response = await self.upload(pdf, language="pt-BR")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/epub+zip")
        self.assertIn("Convers%C3%A3o.epub", response.headers["content-disposition"])
        self.assertIn(
            'filename="Conversao.epub"', response.headers["content-disposition"]
        )
        with ZipFile(BytesIO(response.content)) as book:
            self.assertEqual(book.read("mimetype"), b"application/epub+zip")
            package = xml(book, "content.opf")
            self.assertEqual(package.findtext(".//dc:language", namespaces=NS), "pt-BR")
            chapter = xml(book, "chap_1.xhtml")
            heading = "Capítulo 1: A&B <texto>"
            self.assertEqual(chapter.get("lang"), "pt-BR")
            self.assertEqual(chapter.findtext(".//x:h1", namespaces=NS), heading)
            self.assertEqual(
                [p.text for p in chapter.findall(".//x:p", NS)],
                ["Primeiro parágrafo.", "a seguir, 2 < 3.", "Uma terça-feira"],
            )
            self.assertEqual(
                [li.text for li in chapter.findall(".//x:ol/x:li", NS)],
                ["Item numerado", "item seguinte"],
            )
            links = xml(book, "nav.xhtml").findall(".//x:a", NS)
            self.assertEqual(
                [(a.text, a.get("href")) for a in links], [(heading, "chap_1.xhtml")]
            )
            self.assertEqual(len(package.findall(".//opf:spine/opf:itemref", NS)), 1)
        await self.check_epub(response.content)

    async def test_two_columns_and_repeated_page_margins(self):
        pdf = pdf_with_lines(
            [
                (50, 760, "Cabeçalho do livro"),
                (50, 700, "L1 O primeiro parágrafo da coluna esquerda"),
                (50, 686, "continua nesta linha."),
                (50, 625, "L2 O segundo parágrafo da coluna esquerda"),
                (50, 611, "fecha a primeira coluna."),
                (305, 700, "R1 O primeiro parágrafo da coluna direita"),
                (305, 686, "continua nesta linha."),
                (305, 625, "R2 O segundo parágrafo da coluna direita"),
                (305, 611, "fecha a segunda coluna."),
                (50, 36, "1"),
            ],
            [(50, 760, "Cabeçalho do livro"), (50, 700, "Fim."), (50, 36, "2")],
        )
        response = await self.upload(pdf)
        self.assertEqual(response.status_code, 200)
        with ZipFile(BytesIO(response.content)) as book:
            chapter = xml(book, "chap_1.xhtml")
            paragraphs = [p.text for p in chapter.findall(".//x:p", NS)]
            self.assertEqual(
                [text.split()[0] for text in paragraphs],
                ["L1", "L2", "R1", "R2", "Fim."],
            )
            self.assertEqual(
                xml(book, "content.opf").findtext(".//dc:language", namespaces=NS),
                "und",
            )

    async def test_pdf_bookmarks_define_the_table_of_contents(self):
        source = BytesIO()
        canvas = Canvas(source)
        canvas.bookmarkPage("first")
        canvas.addOutlineEntry("Começo & contexto", "first")
        canvas.drawString(50, 730, "Começo & contexto")
        canvas.drawString(50, 680, "Texto da página 1.")
        canvas.showPage()
        canvas.drawString(50, 730, "Continuação do começo.")
        canvas.bookmarkHorizontalAbsolute("second", 630)
        canvas.addOutlineEntry("Desfecho", "second")
        canvas.drawString(50, 610, "Desfecho")
        canvas.drawString(50, 555, "Texto do desfecho.")
        canvas.bookmarkHorizontalAbsolute("third", 480)
        canvas.addOutlineEntry("Apêndice", "third")
        canvas.drawString(50, 450, "Material adicional.")
        canvas.showPage()
        canvas.save()

        response = await self.upload(source.getvalue())
        self.assertEqual(response.status_code, 200)
        with ZipFile(BytesIO(response.content)) as book:
            links = xml(book, "nav.xhtml").findall(".//x:a", NS)
            self.assertEqual(
                [a.text for a in links], ["Começo & contexto", "Desfecho", "Apêndice"]
            )
            paragraphs = [
                [p.text for p in xml(book, link.get("href")).findall(".//x:p", NS)]
                for link in links
            ]
            self.assertEqual(
                paragraphs,
                [
                    ["Texto da página 1.", "Continuação do começo."],
                    ["Texto do desfecho."],
                    ["Material adicional."],
                ],
            )

    async def test_embedded_figure_survives(self):
        response = await self.upload(pdf_with_image(caption=True))
        self.assertEqual(response.status_code, 200)
        with ZipFile(BytesIO(response.content)) as book:
            chapter = xml(book, "chap_1.xhtml")
            image = chapter.find(".//x:img", NS)
            self.assertTrue(
                book.read(f"EPUB/{image.get('src')}").startswith(b"\x89PNG")
            )
            self.assertEqual(
                chapter.findtext(".//x:p", namespaces=NS), "Figura 1. A legenda."
            )
        await self.check_epub(response.content)

    async def test_scan_without_ocr_returns_an_explanation(self):
        response = await self.upload(pdf_with_image(page_number=True))
        self.assertEqual(response.status_code, 422)
        self.assertIn("Enable OCR", response.json()["detail"])

    async def test_missing_ocr_tool_returns_503(self):
        with patch(
            "app.domain.services.extract_pdf.subprocess.run",
            side_effect=FileNotFoundError,
        ):
            response = await self.upload(pdf_with_image(), ocr="true")
        self.assertEqual(response.status_code, 503)

    @skipUnless(
        shutil.which("pdftoppm") and shutil.which("tesseract"), "OCR tools unavailable"
    )
    async def test_ocr_on_scanned_page_keeps_native_text(self):
        response = await self.upload(
            pdf_with_image(native_page=True, page_number=True),
            language="pt-BR",
            ocr="true",
        )
        self.assertEqual(
            response.status_code, 200, response.text[:500] if response.is_error else ""
        )
        with ZipFile(BytesIO(response.content)) as book:
            chapter = xml(book, "chap_1.xhtml")
            text = " ".join(chapter.itertext())
            self.assertEqual(text.count("Texto nativo."), 1)
            self.assertIn("Receita simples", text)
        await self.check_epub(response.content)

    @skipUnless(shutil.which("pdftoppm"), "Poppler unavailable")
    async def test_fixed_layout_converts_an_image_only_pdf(self):
        response = await self.upload(pdf_with_image(), language="pt-BR", layout="fixed")
        self.assertEqual(response.status_code, 200)
        with ZipFile(BytesIO(response.content)) as book:
            package = xml(book, "content.opf")
            rendition = package.find(".//opf:meta[@property='rendition:layout']", NS)
            self.assertEqual(rendition.text, "pre-paginated")
            chapter = xml(book, "chap_1.xhtml")
            viewport = chapter.find(".//x:meta[@name='viewport']", NS)
            image = chapter.find(".//x:img", NS)
            with Image.open(BytesIO(book.read(f"EPUB/{image.get('src')}"))) as raster:
                self.assertEqual(
                    viewport.get("content"),
                    f"width={raster.width}, height={raster.height}",
                )
            self.assertEqual(image.get("alt"), "Página 1")
        await self.check_epub(response.content)

    async def test_invalid_inputs(self):
        valid_pdf = pdf_with_lines([(50, 650, "Texto.")])
        cases = [
            (valid_pdf, {"output_format": "mobi"}),
            (b"Not a PDF", {}),
            (b"%PDF-1.7\nInvalid document", {}),
            (valid_pdf, {"title": " "}),
            (valid_pdf, {"language": "pt_br"}),
            (valid_pdf, {"ocr": "true", "layout": "fixed"}),
        ]
        for pdf, fields in cases:
            with self.subTest(fields=fields, pdf_header=pdf[:10]):
                response = await self.upload(pdf, **fields)
                self.assertEqual(response.status_code, 422)

    async def test_file_limit(self):
        response = await self.upload(b"x" * (MAX_PDF_SIZE + 1))
        self.assertEqual(response.status_code, 413)
        self.assertIn("25 MiB", response.json()["detail"])

    async def test_request_limit_also_counts_chunked_uploads(self):
        async def chunks():
            yield b'--boundary\r\nContent-Disposition: form-data; name="file"; filename="book.pdf"\r\n\r\n'
            chunk = b"x" * (1024**2)
            for _ in range(27):
                yield chunk

        response = await self.client.post(
            "/convert/",
            headers={"Content-Type": "multipart/form-data; boundary=boundary"},
            content=chunks(),
        )
        self.assertNotIn("content-length", response.request.headers)
        self.assertEqual(response.status_code, 413)

    async def check_epub(self, result):
        checker = os.environ.get("EPUBCHECK_JAR")
        if checker:
            with TemporaryDirectory() as folder:
                path = Path(folder, "test.epub")
                path.write_bytes(result)
                report = await asyncio.to_thread(
                    subprocess.run,
                    ["java", "-jar", checker, "--failonwarnings", str(path)],
                    check=False,
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                self.assertEqual(report.returncode, 0, report.stdout + report.stderr)
