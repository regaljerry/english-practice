import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("import_pronunciations", ROOT / "tools" / "import_pronunciations.py")
importer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(importer)


class PronunciationTests(unittest.TestCase):
    def test_exact_matching_preserves_variants_and_clears_unmatched(self):
        words = [
            {"id": "1", "word": "Read", "pronunciation": "/bad?/", "meaning": "读"},
            {"id": "2", "word": "read a book", "pronunciation": "/bad?/", "meaning": "读书"},
        ]
        matched = importer.match_words(words, {"read": "/ˈɹɛd/, /ˈɹid/"})
        importer.apply_pronunciations(words, matched)
        self.assertEqual(words[0]["pronunciation"], "/ˈɹɛd/, /ˈɹid/")
        self.assertEqual(words[0]["pronunciationSource"], "CMUdict")
        self.assertEqual(words[1]["pronunciation"], "")
        self.assertIsNone(words[1]["pronunciationSource"])
        self.assertEqual(words[1]["meaning"], "读书")
        with self.assertRaises(ValueError):
            importer.apply_pronunciations(words, {"1": {"word": "other", "pronunciation": "/x/"}})

    def test_dictionary_errors_are_explicit(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dictionary.txt"
            path.write_text("read\t/ˈɹɛd/, /ˈɹid/\n", encoding="utf-8")
            self.assertEqual(importer.read_dictionary(path)["read"], "/ˈɹɛd/, /ˈɹid/")
            path.write_text("broken\tbad\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                importer.read_dictionary(path)

    def test_generated_words_use_dictionary_only(self):
        words = json.loads((ROOT / "words.json").read_text(encoding="utf-8"))
        matched = json.loads((ROOT / "data" / "pronunciations.json").read_text(encoding="utf-8"))
        for word in words:
            entry = matched.get(word["id"])
            self.assertEqual(word["pronunciation"], entry["pronunciation"] if entry else "")
            self.assertNotIn("?", word["pronunciation"])
        read = next(w for w in words if w["word"] == "read")
        self.assertIn("/ˈɹɛd/", read["pronunciation"])
        self.assertIn("/ˈɹid/", read["pronunciation"])


if __name__ == "__main__":
    unittest.main()
