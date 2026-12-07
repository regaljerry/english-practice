import importlib.util
import json
import unittest
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("extract_phrases", ROOT / "tools" / "extract_phrases.py")
extract = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(extract)


class PhraseExtractionTests(unittest.TestCase):
    def test_phrase_data_has_source_numbers_and_correct_boundaries(self):
        phrases = json.loads((ROOT / "phrase.json").read_text(encoding="utf-8"))
        self.assertEqual([item["number"] for item in phrases], [n for n in range(1, 346) if n != 249])
        self.assertEqual(len({item["id"] for item in phrases}), 344)
        self.assertTrue(all(item["kind"] == "phrase" and item["word"] and item["meaning"] and item["source"] for item in phrases))
        by_number = {item["number"]: item for item in phrases}
        self.assertEqual(by_number[24]["word"], "at breakfast/ lunch/ supper")
        self.assertEqual(by_number[24]["meaning"], "早/午/晚餐时")
        self.assertEqual(by_number[300]["meaning"], "给某人捎个口信")
        self.assertEqual(by_number[265]["word"], "prefer… to")
        self.assertTrue(by_number[265]["meaning"].startswith("(比起"))
        self.assertEqual(by_number[271]["word"], "put on")
        self.assertEqual(by_number[238]["word"], "now and then/ again")
        self.assertIn("originalText", by_number[238])

    @unittest.skipUnless(extract.SOURCE.exists(), "原始 PDF 未提供")
    def test_checked_in_data_matches_local_pdf(self):
        with pymupdf.open(extract.SOURCE) as document:
            extracted = extract.extract_pages(page.get_text(sort=True) for page in document)
        current = json.loads((ROOT / "phrase.json").read_text(encoding="utf-8"))
        self.assertEqual(extracted, current)


if __name__ == "__main__":
    unittest.main()
