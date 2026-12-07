"""Match local vocabulary against an offline ipa-dict en_US file."""

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS_PATH = ROOT / "words.json"
PRONUNCIATIONS_PATH = ROOT / "data" / "pronunciations.json"
IPA = re.compile(r"/[^/]+/(?:,\s*/[^/]+/)*")


def normalize(word):
    return word.casefold().replace("’", "'")


def read_dictionary(path):
    dictionary = {}
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        pieces = line.split("\t")
        if len(pieces) != 2 or not pieces[0] or not IPA.fullmatch(pieces[1]):
            raise ValueError(f"Invalid dictionary entry on line {line_number}")
        key = normalize(pieces[0])
        if key in dictionary:
            raise ValueError(f"Duplicate dictionary entry on line {line_number}: {pieces[0]}")
        dictionary[key] = pieces[1]
    return dictionary


def match_words(words, dictionary):
    matched = {}
    for word in words:
        ipa = dictionary.get(normalize(word["word"]))
        if ipa is not None:
            matched[word["id"]] = {"word": word["word"], "pronunciation": ipa}
    return matched


def apply_pronunciations(words, matched):
    for word in words:
        entry = matched.get(word["id"])
        if entry and entry["word"] != word["word"]:
            raise ValueError(f"Pronunciation word mismatch for {word['id']}")
        word["pronunciation"] = entry["pronunciation"] if entry else ""
        word["pronunciationSource"] = "CMUdict" if entry else None
    return words


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dictionary", type=Path, help="Local ipa-dict en_US.txt file")
    args = parser.parse_args()
    words = json.loads(WORDS_PATH.read_text(encoding="utf-8"))
    matched = match_words(words, read_dictionary(args.dictionary))
    apply_pronunciations(words, matched)
    PRONUNCIATIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
    PRONUNCIATIONS_PATH.write_text(json.dumps(matched, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    WORDS_PATH.write_text(json.dumps(words, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Matched {len(matched)} of {len(words)} entries; {len(words) - len(matched)} have no dictionary pronunciation.")


if __name__ == "__main__":
    main()
