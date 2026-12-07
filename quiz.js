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
  function progressKey(question) {
    return (question.kind === "verb" ? "verb:" : question.kind === "phrase" ? "phrase:" : "") + question.word.toLowerCase();
  }
  function select(words, progress, count, random = Math.random) {
    if (!words.length) throw new Error("所选词库没有词条。");
    const selected = [];
    while (selected.length < count) {
      const batch = words.map(word => ({
        word,
        rank: -Math.log(Math.max(Number.MIN_VALUE, random())) / weight(progress[progressKey(word)]?.streak || 0)
      })).sort((a, b) => a.rank - b.rank).map(item => item.word);
      selected.push(...batch.slice(0, count - selected.length));
    }
    return selected;
  }
  function sequence(words, start, count) {
    if (!words.length) throw new Error("所选词库没有词条。");
    return Array.from({ length: count }, (_, index) => words[(start + index) % words.length]);
  }
  function filter(words, scope, mistakes = {}, letter = "") {
    if (scope === "mistakes") {
      const order = new Map(words.map((word, index) => [word.id, index]));
      return Object.values(mistakes).map(item => item.question).sort((a, b) =>
        (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    }
    const [unit, grade] = scope.split(":");
    const pool = scope === "all" ? words : words.filter(word => word.unit === unit && (!grade || word.grade === grade));
    return letter && ["all", "unit1", "unit2", "unit3"].includes(scope)
      ? pool.filter(word => word.word.trim().charAt(0).toUpperCase() === letter)
      : pool;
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
  function verbForm(forms) {
    return forms.length ? forms.join(" / ") : "原表未列出";
  }
  function verbOptions(answer, verbs, field, random = Math.random) {
    const correctForms = new Set(answer[field]);
    const correct = verbForm(answer[field]);
    const candidates = shuffle(verbs.filter(verb =>
      verb.id !== answer.id && !verb[field].some(form => correctForms.has(form))), random);
    const choices = [correct];
    for (const verb of candidates) {
      const option = verbForm(verb[field]);
      if (!choices.includes(option)) choices.push(option);
      if (choices.length === 4) break;
    }
    if (choices.length !== 4) throw new Error("动词变形选项不足，无法生成题目。");
    return shuffle(choices, random);
  }
  function record(progress, word, correct) {
    const key = word.toLowerCase();
    const previous = progress[key] || { streak: 0 };
    progress[key] = { streak: correct ? previous.streak + 1 : 0 };
  }
  function recordMistake(mistakes, question) {
    const id = question.id || `legacy:${JSON.stringify([question.word, question.meaning, question.source || ""])}`;
    const saved = { ...question, id };
    delete saved.options;
    delete saved.pastOptions;
    delete saved.participleOptions;
    mistakes[id] = { question: saved };
  }
  function nextMistakeId(order, currentId, mistakes) {
    const current = order.indexOf(currentId);
    if (current < 0) throw new Error("错题顺序记录无效。");
    for (let step = 1; step <= order.length; step++) {
      const id = order[(current + step) % order.length];
      if (mistakes[id]) return id;
    }
    return null;
  }
  const api = { shuffle, weight, progressKey, select, sequence, filter, options, verbForm, verbOptions, record, recordMistake, nextMistakeId };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Quiz = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
