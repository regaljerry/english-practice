(function (root) {
  "use strict";
  function shuffle(items, random = Math.random) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function weight(streak) {
    if (streak >= 3) return 0.1;
    if (streak === 2) return 0.6;
    if (streak === 1) return 1;
    return 3;
  }
  function select(words, progress, count, random = Math.random) {
    if (!words.length) throw new Error("所选词库没有词条。");
    const selected = [];
    while (selected.length < count) {
      const batch = words.map(word => ({
        word,
        rank: -Math.log(Math.max(Number.MIN_VALUE, random())) / weight(progress[word.word.toLowerCase()]?.streak || 0)
      })).sort((a, b) => a.rank - b.rank).map(item => item.word);
      selected.push(...batch.slice(0, count - selected.length));
    }
    return selected;
  }
  function sequence(words, start, count) {
    if (!words.length) throw new Error("所选词库没有词条。");
    return Array.from({ length: count }, (_, index) => words[(start + index) % words.length]);
  }
  function filter(words, scope) {
    if (scope === "all") return words;
    const [unit, grade] = scope.split(":");
    return words.filter(word => word.unit === unit && (!grade || word.grade === grade));
  }
  function options(answer, words, random = Math.random) {
    const usable = shuffle(words.filter(item => item.word.toLowerCase() !== answer.word.toLowerCase() && item.meaning !== answer.meaning), random);
    const meanings = new Set([answer.meaning]);
    const choices = [answer.meaning];
    for (const item of usable) {
      if (!meanings.has(item.meaning)) {
        meanings.add(item.meaning);
        choices.push(item.meaning);
        if (choices.length === 4) break;
      }
    }
    if (choices.length !== 4) throw new Error("不同释义不足，无法生成选项。");
    return shuffle(choices, random);
  }
  function record(progress, word, correct) {
    const key = word.toLowerCase();
    const previous = progress[key] || { streak: 0 };
    progress[key] = { streak: correct ? previous.streak + 1 : 0 };
  }
  const api = { shuffle, weight, select, sequence, filter, options, record };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Quiz = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
