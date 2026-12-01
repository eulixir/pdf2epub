import unittest

from app.domain.services.chapter_processor import split_into_chapters
from app.domain.services.extract_pdf import PdfImage, PdfPage
from app.domain.services.text_processor import clean_text


class ChapterTests(unittest.TestCase):
    def test_preserves_paragraphs_and_original_punctuation(self):
        self.assertEqual(
            clean_text("Primeiro parágrafo\ncontinua aqui\x01\n\nsegundo parágrafo"),
            "Primeiro parágrafo continua aqui\n\nsegundo parágrafo",
        )

    def test_joins_hard_and_soft_hyphens_at_line_wraps(self):
        self.assertEqual(
            clean_text("terça-\nfeira e infor\u00ad\nmação."),
            "terça-feira e informação.",
        )

    def test_preserves_dialogue_breaks_and_spaces_around_a_dash(self):
        self.assertEqual(
            clean_text("— Sim, claro\n— Eu estava lá -\nlembro bem"),
            "— Sim, claro\n\n— Eu estava lá - lembro bem",
        )

    def test_keeps_adjacent_and_trailing_chapter_titles(self):
        chapters = split_into_chapters(
            [PdfPage(["Capítulo I\nChapter 2 - The Road\nProsa\nParte 3: Fim"])],
            "Livro",
        )
        self.assertEqual(
            [chapter.title for chapter in chapters],
            ["Capítulo I", "Chapter 2 - The Road", "Parte 3: Fim"],
        )
        self.assertEqual(chapters[1].blocks, ["Prosa"])

    def test_leaves_decimals_and_numbered_lists_in_the_body(self):
        chapters = split_into_chapters(
            [PdfPage(["3.14 é um número.\n\n1. Primeiro\n2. Segundo"])], "Livro"
        )
        self.assertEqual([chapter.title for chapter in chapters], ["Livro"])
        self.assertEqual(
            chapters[0].blocks,
            ["3.14 é um número.", "1. Primeiro", "2. Segundo"],
        )

    def test_bookmarks_define_chapters_and_deduplicate_first_heading(self):
        figure = PdfImage(b"image bytes", "image/png")
        chapters = split_into_chapters(
            [
                PdfPage(["Nota inicial"]),
                PdfPage(["A chuva\nA primeira linha", figure], [(0, "A chuva")]),
                PdfPage(["Capítulo 2\nMantém o título impresso"]),
                PdfPage(["Fim"], [(0, "Arco-íris")]),
            ],
            "Livro",
        )
        self.assertEqual(
            [chapter.title for chapter in chapters], ["Livro", "A chuva", "Arco-íris"]
        )
        self.assertEqual(
            chapters[1].blocks,
            ["A primeira linha", figure, "Capítulo 2 Mantém o título impresso"],
        )

    def test_honors_multiple_bookmarks_in_the_middle_of_a_page(self):
        chapters = split_into_chapters(
            [
                PdfPage(
                    ["Texto anterior", "A chuva\nA primeira linha", "Parte final"],
                    [(1, "A chuva"), (2, "Fim")],
                )
            ],
            "Livro",
        )
        self.assertEqual(
            [(chapter.title, chapter.blocks) for chapter in chapters],
            [
                ("Livro", ["Texto anterior"]),
                ("A chuva", ["A primeira linha"]),
                ("Fim", ["Parte final"]),
            ],
        )
