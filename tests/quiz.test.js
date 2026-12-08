const test = require("node:test");
const assert = require("node:assert/strict");
const quiz = require("../quiz.js");

test("random questions are unique and stop when the pool is exhausted", () => {
  const words = Array.from({ length: 150 }, (_, i) => ({ word: `word${i}`, meaning: `意思${i}` }));
  let seed = 12;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const selected = quiz.select(words, {}, 100, random);
  assert.equal(selected.length, 100);
  assert.equal(new Set(selected.map(item => item.word)).size, 100);
  const repeated = quiz.select(words.slice(0, 3), {}, 7, random);
  assert.equal(repeated.length, 3);
  assert.equal(new Set(repeated.slice(0, 3).map(item => item.word)).size, 3);
  assert.throws(() => quiz.select([], {}, 100), /没有词条/);
});

test("scope filtering and sequential practice stop at the end in source order", () => {
  const words = [
    { word: "one", unit: "unit1", grade: null },
    { word: "two", unit: "unit4", grade: "6a" },
    { word: "three", unit: "unit4", grade: "6b" },
    { word: "four", unit: "unit4", grade: "6a" }
  ];
  assert.equal(quiz.filter(words, "all").length, 4);
  assert.equal(quiz.filter(words, "unit4").length, 3);
  const pool = quiz.filter(words, "unit4:6a");
  assert.deepEqual(quiz.sequence(pool, 1, 5).map(x => x.word), ["four"]);
  assert.deepEqual(quiz.sequence(pool, 2, 5), []);
  assert.throws(() => quiz.sequence([], 0, 100), /没有词条/);
});

test("letter filtering respects the selected scope and ignores case", () => {
  const words = [
    { word: "apple", unit: "unit1" },
    { word: "  Apple pie", unit: "unit2" },
    { word: "ant", unit: "unit3" },
    { word: "away", unit: "unit4", grade: "6a" },
    { word: "boy", unit: "unit1" }
  ];
  assert.deepEqual(quiz.filter(words, "all", {}, "A").map(w => w.word), ["apple", "  Apple pie", "ant", "away"]);
  assert.deepEqual(quiz.filter(words, "unit1", {}, "A").map(w => w.word), ["apple"]);
  assert.deepEqual(quiz.filter(words, "unit2", {}, "A").map(w => w.word), ["  Apple pie"]);
  assert.deepEqual(quiz.filter(words, "unit3", {}, "A").map(w => w.word), ["ant"]);
  assert.equal(quiz.filter(words, "unit1", {}, "Z").length, 0);
  assert.deepEqual(quiz.filter(words, "unit4:6a", {}, "B").map(w => w.word), ["away"]);
  assert.deepEqual(quiz.filter(words, "unit1", {}).map(w => w.word), ["apple", "boy"]);
});

test("unfamiliar words are favored and mastered words are downweighted", () => {
  assert.equal(quiz.weight(0), 3);
  assert.equal(quiz.weight(3), 0.1);
  const words = [{ word: "new" }, { word: "known" }];
  const random = () => 0.5;
  assert.equal(quiz.select(words, { known: { streak: 3 } }, 1, random)[0].word, "new");
});

test("record resets streak on mistakes and tracks consecutive correct answers", () => {
  const progress = {};
  quiz.record(progress, "Test", true);
  quiz.record(progress, "test", true);
  quiz.record(progress, "TEST", true);
  assert.equal(progress.test.streak, 3);
  quiz.record(progress, "test", false);
  assert.equal(progress.test.streak, 0);
});

test("wrong answers are recorded by question ID and can be re-added", () => {
  const mistakes = {};
  const first = { id: "unit1-1", word: "read", meaning: "读", options: ["a", "b"] };
  const other = { id: "unit2-1", word: "read", meaning: "阅读" };
  quiz.recordMistake(mistakes, first);
  quiz.recordMistake(mistakes, other);
  assert.equal(mistakes[first.id].question.options, undefined);
  delete mistakes[first.id];
  assert.ok(mistakes[other.id]);
  quiz.recordMistake(mistakes, first);
  assert.ok(mistakes[first.id]);
});

test("mistake selection follows source order and skips removed entries", () => {
  const words = [{ id: "a", word: "a" }, { id: "b", word: "b" }, { id: "c", word: "c" }];
  const mistakes = {};
  quiz.recordMistake(mistakes, { ...words[2], meaning: "三" });
  quiz.recordMistake(mistakes, { ...words[0], meaning: "一" });
  assert.deepEqual(quiz.filter(words, "mistakes", mistakes).map(item => item.id), ["a", "c"]);
  delete mistakes.a;
  assert.equal(quiz.nextMistakeId(["a", "b", "c"], "a", mistakes), "c");
  assert.equal(quiz.nextMistakeId(["a", "b", "c"], "c", mistakes), null);
  delete mistakes.c;
  assert.equal(quiz.nextMistakeId(["a", "b", "c"], "c", mistakes), null);
});

test("questions saved by older versions can be added and removed", () => {
  const mistakes = {};
  const question = { word: "test", meaning: "测试", source: "手册第 1 页" };
  quiz.recordMistake(mistakes, question);
  const [id] = Object.keys(mistakes);
  assert.ok(id.startsWith("legacy:"));
  delete mistakes[id];
  assert.equal(Object.keys(mistakes).length, 0);
});

test("options contain four distinct meanings including the answer", () => {
  const words = ["一", "二", "三", "四", "四", "五"].map((meaning, i) => ({ word: `w${i}`, meaning }));
  const options = quiz.options(words[0], words, () => 0.5);
  assert.equal(options.length, 4);
  assert.equal(new Set(options).size, 4);
  assert.ok(options.includes("一"));
  assert.throws(() => quiz.options(words[0], words.slice(0, 3)), /释义不足/);
});

test("verb choices include all listed alternatives without overlapping distractors", () => {
  const verbs = require("../verb.json").verbs.map(verb => ({ ...verb, id: `verb:${verb.base}`, word: verb.base, kind: "verb" }));
  for (const verb of verbs) {
    for (const field of ["past", "pastParticiple"]) {
      const options = quiz.verbOptions(verb, verbs, field);
      const correct = quiz.verbForm(verb[field]);
      assert.equal(options.length, 4, `${verb.base} ${field}`);
      assert.equal(new Set(options).size, 4);
      assert.equal(options.filter(option => option === correct).length, 1);
      for (const option of options.filter(item => item !== correct)) {
        assert.ok(!option.split(" / ").some(form => verb[field].includes(form)), `${verb.base} ${field}: ${option}`);
      }
    }
  }
  const be = verbs.find(verb => verb.base === "be");
  assert.ok(quiz.verbOptions(be, verbs, "past").includes("was / were"));
  const can = verbs.find(verb => verb.base === "can");
  assert.ok(quiz.verbOptions(can, verbs, "pastParticiple").includes("原表未列出"));
});

test("verb progress and mistakes are distinct from vocabulary questions", () => {
  const verb = { id: "verb:read", kind: "verb", word: "read", pastOptions: ["read"], participleOptions: ["read"] };
  const progress = { read: { streak: 3 } };
  quiz.record(progress, quiz.progressKey(verb), false);
  assert.equal(progress.read.streak, 3);
  assert.equal(progress["verb:read"].streak, 0);
  const mistakes = {};
  quiz.recordMistake(mistakes, verb);
  assert.equal(mistakes[verb.id].question.pastOptions, undefined);
  assert.equal(mistakes[verb.id].question.participleOptions, undefined);
});

test("phrase weighting uses its own recorded progress", () => {
  const phrase = { kind: "phrase", word: "look up" };
  const other = { kind: "phrase", word: "look out" };
  const progress = { "look up": { streak: 3 } };
  quiz.record(progress, quiz.progressKey(phrase), true);
  assert.equal(progress["phrase:look up"].streak, 1);
  assert.equal(quiz.select([phrase, other], progress, 1, () => 0.5)[0], other);
  assert.equal(progress["look up"].streak, 3);
});
