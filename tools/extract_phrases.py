"""Extract the numbered phrases from the local 中考考纲词组整理 PDF."""

import json
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "English" / "中考考纲词组整理.pdf"
OUTPUT = ROOT / "phrase.json"
ENTRY = re.compile(r"^(\d{1,3})[.,、]\s*(.+)$")
HAN = re.compile(r"[\u3400-\u9fff]")
CORRECTIONS = {
    7: {"word": "a piece of", "meaning": "一(块,张,片,件)"},
    53: {"word": "be late for", "meaning": "……迟到"},
    72: {"word": "break down"},
    217: {"word": "lose one's life"},
    238: {"word": "now and then/ again"},
    279: {"word": "search for"},
    317: {"word": "tell… from"},
}


def parse_entry(number, content, page):
    match = HAN.search(content)
    if not match:
        raise ValueError(f"第 {page} 页第 {number} 条缺少中文释义：{content}")
    split = match.start()
    if split and content[split - 1] in "(（":
        split -= 1
    word = content[:split].strip().rstrip(" ;；")
    meaning = content[split:].strip()
    if not word or not meaning:
        raise ValueError(f"第 {page} 页第 {number} 条无法分割词组和释义：{content}")
    entry = {
        "id": f"phrase-{number}",
        "kind": "phrase",
        "number": number,
        "word": word,
        "meaning": meaning,
        "source": f"词组整理第 {page} 页",
    }
    if number in CORRECTIONS:
        entry["originalText"] = content
        entry.update(CORRECTIONS[number])
    return entry


def extract_pages(pages):
    entries = []
    pending = None
    for page, text in enumerate(pages, 1):
        for raw in text.splitlines():
            line = raw.strip()
            if not line or line.isdigit() or line == "中考考纲词组整理":
                continue
            match = ENTRY.match(line)
            if match:
                if pending:
                    entries.append(parse_entry(*pending))
                pending = [int(match.group(1)), match.group(2).strip(), page]
            elif pending and not HAN.search(pending[1]) and HAN.search(line):
                pending[1] += " " + line
            else:
                raise ValueError(f"第 {page} 页有无法识别的内容：{line}")
    if pending:
        entries.append(parse_entry(*pending))
    expected = [number for number in range(1, 346) if number != 249]
    actual = [entry["number"] for entry in entries]
    if actual != expected:
        raise ValueError(f"词组编号与原文件不符：期望 {len(expected)} 条，实际 {len(actual)} 条")
    return entries


def main():
    with pymupdf.open(SOURCE) as document:
        entries = extract_pages(page.get_text(sort=True) for page in document)
    OUTPUT.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"提取 {len(entries)} 条；原文没有第 249 条。")


if __name__ == "__main__":
    main()
