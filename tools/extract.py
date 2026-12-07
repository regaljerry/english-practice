"""Extract numbered entries from the four vocabulary units of the local PDF."""

import json
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SOURCE = next((ROOT / "English").glob("1*.pdf"))
ENTRY = re.compile(r"^\s*(?:[A-Z]\s+(?=[?？]?\s*\d)|[A-Z](?=[?？]))?[?？]?\s*(\d{1,4})\.\s*[*★]*\s*(.+)")
HAN = r"\u3400-\u9fff"
POS_NAME = r"(?:adj|adv|prep|pron|conj|interj|int|art|num|abbr|aux|modal|det|v|n)"
POS = re.compile(rf"(?<![A-Za-z])(?:aux\.v\.|{POS_NAME}\.)\s*(?:[,&]\s*{POS_NAME}\.?\s*)*")
GRADES = {
    "六年级上": "6a", "六年级下": "6b",
    "七年级上": "7a", "七年级下": "7b",
    "八年级上": "8a", "八年级下": "8b",
}


def parse_entry(content, following, phrase=False):
    """Keep the text layer's phonetics as-is; it can contain OCR substitutions."""
    content = re.sub(r"^[①②③④\s]+", "", content.strip())
    combined = content
    used = 0
    # Some headwords have their part of speech and definition on the next line.
    if "/" in content and not POS.search(content):
        for line in following[:3]:
            if ENTRY.match(line):
                break
            line = line.strip()
            if re.fullmatch(r"G[678][上下]U\d+", line):
                used += 1
                continue
            if POS.match(line) or (not re.search(f"[{HAN}]", content) and POS.search(line)):
                combined += " " + line
                used += 1
                break
            break
    marker = POS.search(combined)
    if marker:
        before = combined[:marker.start()]
        meaning = combined[marker.end():].strip()
    else:
        chinese = re.search(f"[{HAN}]", combined)
        if not chinese:
            return None
        before = combined[:chinese.start()]
        meaning = combined[chinese.start():].strip()
        # A few entries have a pronunciation but no printed part of speech.
        ipa_without_pos = None if phrase else re.match(r"^([^()]*?)/([^/]+)/", combined)
        if ipa_without_pos:
            before = ipa_without_pos.group(1)
            remainder = combined[ipa_without_pos.end():]
            remainder = re.sub(r"^\(=[^)]*\)", "", remainder).strip()
            if re.search(f"[{HAN}]", remainder):
                meaning = remainder

    # In phrase entries, parentheses and slash-separated alternatives can be
    # part of the actual headword, rather than a pronunciation.
    if marker:
        word = re.split(r"[/（(①②③④\"]|\s+'", before, maxsplit=1)[0].strip()
    else:
        word = before.strip()
    word = re.sub(r"\s+", " ", word).strip()
    if not word or not re.search(f"[{HAN}]", meaning):
        return None
    pronunciation = ""
    if marker:
        ipa = re.search(r"/([^/]+)/", before)
        if ipa:
            pronunciation = "/" + ipa.group(1).strip() + "/"
        else:
            remainder = before[len(word):].strip()
            if remainder.startswith(("/", "'", '"')):
                pronunciation = remainder.split("(", 1)[0].strip()
    elif 'ipa_without_pos' in locals() and ipa_without_pos:
        pronunciation = "/" + ipa_without_pos.group(2).strip() + "/"
    parts = [marker.group().strip()] if marker else []
    meaning = re.sub(r"\s*\(U\d+.*$", "", meaning).strip(" :")

    for line in following[used:used + 5]:
        line = line.strip()
        if re.fullmatch(r"G[678][上下]U\d+", line):
            continue
        part = POS.match(line)
        if not part or not re.search(f"[{HAN}]", line[part.end():]):
            break
        parts.append(part.group().strip())
        meaning += "；" + re.sub(r"\s*\(U\d+.*$", "", line[part.end():]).strip()

    return {
        "word": word,
        "pronunciation": pronunciation,
        "partOfSpeech": " / ".join(parts),
        "meaning": meaning,
    }


def extract():
    doc = pymupdf.open(SOURCE)
    pronunciations = json.loads((ROOT / "data" / "pronunciations.json").read_text(encoding="utf-8"))
    words = []
    skipped = []
    unit = None
    section = None
    grade = None
    for page_index in range(7, 389):
        lines = doc[page_index].get_text().splitlines()
        for index, raw in enumerate(lines):
            line = raw.strip()
            if line == "第一单元":
                unit, section = "unit1", "words"
            elif line == "二、考纲词组的基本用法":
                section = "phrases"
            elif line == "第二单元":
                unit, section = "unit2", "words"
            elif line == "第三单元":
                unit, section = "unit3", "words"
            elif line == "第四单元":
                unit, section = "unit4", "textbook"
            elif unit == "unit4" and line in GRADES:
                grade = GRADES[line]
            match = ENTRY.match(raw)
            if not match:
                continue
            number = int(match.group(1))
            parsed = parse_entry(match.group(2), lines[index + 1:index + 7], section == "phrases")
            if not parsed:
                skipped.append({"unit": unit, "section": section, "grade": grade, "number": number, "page": page_index + 1, "line": raw})
                continue
            key = grade if unit == "unit4" else section
            entry_id = f"{unit}-{key}-{number}"
            pronunciation = pronunciations.get(entry_id)
            if pronunciation and pronunciation["word"] != parsed["word"]:
                raise ValueError(f"Pronunciation word mismatch for {entry_id}")
            parsed["pronunciation"] = pronunciation["pronunciation"] if pronunciation else ""
            words.append({
                "id": entry_id,
                "unit": unit,
                "section": section,
                "grade": grade if unit == "unit4" else None,
                "number": number,
                **parsed,
                "pronunciationSource": "CMUdict" if pronunciation else None,
                "source": f"手册第 {page_index + 1} 页",
            })
    ids = [item["id"] for item in words]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate numbered entries detected; word list was not written.")
    (ROOT / "words.json").write_text(json.dumps(words, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "extraction-skipped.json").write_text(json.dumps(skipped, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Extracted {len(words)} entries; {len(skipped)} need review.")
    for unit in ("unit1", "unit2", "unit3", "unit4"):
        print(unit, sum(item["unit"] == unit for item in words))


if __name__ == "__main__":
    extract()
