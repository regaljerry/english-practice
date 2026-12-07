const test = require("node:test");
const assert = require("node:assert/strict");
const quiz = require("../quiz.js");

test("100 questions are unique and reproducible", () => {
  const words = Array.from({ length: 150 }, (_, i) => ({ word: `word${i}`, meaning: `意思${i}` }));
  let seed = 12;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const selected = quiz.select(words, {}, 100, random);
  assert.equal(selected.length, 100);
  assert.equal(new Set(selected.map(item => item.word)).size, 100);
  const repeated = quiz.select(words.slice(0, 3), {}, 7, random);
  assert.equal(repeated.length, 7);
  assert.equal(new Set(repeated.slice(0, 3).map(item => item.word)).size, 3);
  assert.throws(() => quiz.select([], {}, 100), /没有词条/);
});

test("scope filtering and sequential practice wrap around in source order", () => {
  const words = [
    { word: "one", unit: "unit1", grade: null },
    { word: "two", unit: "unit4", grade: "6a" },
    { word: "three", unit: "unit4", grade: "6b" },
    { word: "four", unit: "unit4", grade: "6a" }
  ];
  assert.equal(quiz.filter(words, "all").length, 4);
  assert.equal(quiz.filter(words, "unit4").length, 3);
  const pool = quiz.filter(words, "unit4:6a");
  assert.deepEqual(quiz.sequence(pool, 1, 5).map(x => x.word), ["four", "two", "four", "two", "four"]);
  assert.throws(() => quiz.sequence([], 0, 100), /没有词条/);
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

test("options contain four distinct meanings including the answer", () => {
  const words = ["一", "二", "三", "四", "四", "五"].map((meaning, i) => ({ word: `w${i}`, meaning }));
  const options = quiz.options(words[0], words, () => 0.5);
  assert.equal(options.length, 4);
  assert.equal(new Set(options).size, 4);
  assert.ok(options.includes("一"));
  assert.throws(() => quiz.options(words[0], words.slice(0, 3)), /释义不足/);
});
