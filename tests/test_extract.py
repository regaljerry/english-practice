import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("extract", ROOT / "tools" / "extract.py")
extract = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(extract)


class ExtractionTests(unittest.TestCase):
    def test_all_numbered_entries_are_present_in_order(self):
        words = json.loads((ROOT / "words.json").read_text(encoding="utf-8"))
        groups = {
            ("unit1", "words"): 1785, ("unit1", "phrases"): 347,
            ("unit2", "words"): 272, ("unit3", "words"): 128,
            ("unit4", "6a"): 39, ("unit4", "6b"): 60,
            ("unit4", "7a"): 66, ("unit4", "7b"): 81,
            ("unit4", "8a"): 85, ("unit4", "8b"): 77,
        }
        self.assertEqual(len(words), sum(groups.values()))
        self.assertEqual(len({word["id"] for word in words}), len(words))
        for (unit, group), count in groups.items():
            selected = [w for w in words if w["unit"] == unit and (w["grade"] or w["section"]) == group]
            self.assertEqual([w["number"] for w in selected], list(range(1, count + 1)))
            self.assertTrue(all(w["word"] and w["meaning"] for w in selected))

    def test_entry_headers_and_multiline_pos(self):
        self.assertEqual(extract.ENTRY.match("W?1761.*woman/x/ n.女人").group(1), "1761")
        self.assertIsNone(extract.ENTRY.match("G7.上U6"))
        entry = extract.parse_entry("more/m?:(r)/(much的比较级)", ["G6上U1", "adj.,det.& pron.较多的", "adv.再；更"])
        self.assertEqual(entry["word"], "more")
        self.assertEqual(entry["pronunciation"], "/m?:(r)/")
        self.assertIn("pron.", entry["partOfSpeech"])
        self.assertEqual(entry["meaning"], "较多的；再；更")
        phrase = extract.parse_entry("be located (in/on/at)位于", ["Where will it be located?"], phrase=True)
        self.assertEqual(phrase["word"], "be located (in/on/at)")
        self.assertEqual(phrase["meaning"], "位于")

    def test_reextraction_keeps_dictionary_pronunciations(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            (target / "data").mkdir()
            shutil.copyfile(ROOT / "data" / "pronunciations.json", target / "data" / "pronunciations.json")
            with mock.patch.object(extract, "ROOT", target):
                extract.extract()
            regenerated = json.loads((target / "words.json").read_text(encoding="utf-8"))
            current = json.loads((ROOT / "words.json").read_text(encoding="utf-8"))
            self.assertEqual(
                {w["id"]: w["pronunciation"] for w in regenerated},
                {w["id"]: w["pronunciation"] for w in current},
            )


if __name__ == "__main__":
    unittest.main()
