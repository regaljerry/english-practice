const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Quiz = require("../quiz.js");

async function openHome({ emptyMistakes = false, mistakeCount = null, initialSaved = null, verbCursor = 0, verbUnavailable = false, phraseUnavailable = false, extraWords = [] } = {}) {
  const words = Array.from({ length: 101 }, (_, i) => ({
    id: `id${i}`, word: `${i % 2 ? "Apple" : "banana"}${i}`, meaning: `意思${i}`, unit: "unit1"
  })).concat(extraWords);
  const session = {
    version: 2,
    mode: "random", scope: "all", questions: [{ ...words[0], options: ["意思0", "意思1"] }],
    index: 0, correct: 0, selected: null, wrong: []
  };
  const mistakes = emptyMistakes ? {} : mistakeCount === null ? { id8: { question: words[8] } }
    : Object.fromEntries(words.slice(0, mistakeCount).map(word => [word.id, { question: word }]));
  let saved = JSON.stringify(initialSaved || {
    progress: { previous: { streak: 2 } }, mistakes,
    session, cursors: { all: 17, verbs: verbCursor }, settings: { mode: "random", scope: "all" }
  });
  let confirmResult = false;
  let confirmations = 0;
  const errors = [];
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", hidden: false,
      classList: { add() {}, remove() {} },
      insertAdjacentHTML(position, html) { this.innerHTML += html; },
      querySelectorAll() {
        if (!this.choices) this.choices = Array.from({ length: 4 }, (_, i) => ({ dataset: { index: String(i) } }));
        return this.choices;
      }
    });
    return elements.get(id);
  }
  const document = { getElementById: element, querySelector: element };
  const localStorage = { getItem() { return saved; }, setItem(key, value) { saved = value; } };
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  vm.runInNewContext(app, {
    document, localStorage, navigator: {}, Quiz, console: { error: (...args) => errors.push(args) },
    fetch: async url => (url === "./verb.json" && verbUnavailable) || (url === "./phrase.json" && phraseUnavailable)
      ? { ok: false, status: 404 }
      : { ok: true, json: async () => url === "./verb.json" ? require("../verb.json") : url === "./phrase.json" ? require("../phrase.json") : words },
    confirm() { confirmations++; return confirmResult; }
  });
  await new Promise(resolve => setImmediate(resolve));
  return {
    element,
    saved: () => JSON.parse(saved),
    confirm: value => { confirmResult = value; },
    confirmations: () => confirmations,
    errors
  };
}

for (const mode of ["random", "sequence"]) {
  test(`switching to ${mode} mistakes starts that pool only after confirmation`, async () => {
    const app = await openHome();
    app.element("mode").value = mode;
    app.element("scope").value = "mistakes";
    app.element("scope").onchange();
    assert.match(app.element("start").innerHTML, /开始新练习/);
    assert.equal(app.element("restart").hidden, mode === "random");

    app.element("start").onclick();
    assert.equal(app.confirmations(), 1);
    assert.equal(app.saved().session.scope, "all");

    app.confirm(true);
    app.element("start").onclick();
    const saved = app.saved();
    assert.equal(saved.session.mode, mode);
    assert.equal(saved.session.scope, "mistakes");
    assert.equal(saved.session.questions.length, 1);
    assert.ok(saved.session.questions.every(question => question.id === "id8"));
    assert.equal(saved.progress.previous.streak, 2);
  });
}

for (const mode of ["random", "sequence"]) {
  for (const mistakeCount of [1, 3, 101]) {
    test(`${mode} mistake practice contains exactly ${mistakeCount} unique questions`, async () => {
      const app = await openHome({ mistakeCount });
      app.element("mode").value = mode;
      app.element("scope").value = "mistakes";
      app.element("scope").onchange();
      assert.match(app.element("pool-count").textContent, new RegExp(`${mistakeCount} 条`));
      assert.equal(Number(app.element("session-size").textContent), mistakeCount);
      app.confirm(true);
      app.element("start").onclick();
      const session = app.saved().session;
      assert.equal(session.questions.length, mistakeCount);
      assert.equal(new Set(session.questions.map(question => question.id)).size, mistakeCount);
      assert.ok(session.questions.every(question => app.saved().mistakes[question.id]));
      assert.match(app.element("app").innerHTML, new RegExp(`<small>/ ${mistakeCount}</small>`));
    });
  }
}

test("unchanged sequence selection resumes the saved session", async () => {
  const saved = (await openHome()).saved();
  saved.settings.mode = "sequence";
  saved.session.mode = "sequence";
  const app = await openHome({ initialSaved: saved });
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.element("scope").value = "all";
  app.element("scope").onchange();
  assert.match(app.element("start").innerHTML, /继续上次练习/);
  assert.equal(app.element("restart").hidden, false);
  app.element("start").onclick();
  assert.equal(app.confirmations(), 0);
  assert.equal(app.saved().session.questions[0].id, "id0");
});

test("switching sequence filters and reloading preserves each unfinished group", async () => {
  const app = await openHome();
  app.confirm(true);
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("start").onclick();
  const first = app.saved().session.questions[0];
  app.element("app").choices[first.options.indexOf(first.meaning)].onclick();
  app.element("next").onclick();
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  app.element("start").onclick();
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  const reopened = await openHome({ initialSaved: app.saved() });
  reopened.element("letter").value = "A";
  reopened.element("letter").onchange();
  assert.match(reopened.element("start").innerHTML, /继续上次练习/);
  reopened.element("start").onclick();
  const resumed = reopened.saved().session;
  assert.equal(resumed.index, 1);
  assert.equal(resumed.correct, 1);
  assert.equal(resumed.questions[0].id, first.id);
  assert.equal(resumed.questions[1].id, "id3");
  reopened.element("home").onclick();
  reopened.element("letter").value = "B";
  reopened.element("letter").onchange();
  assert.match(reopened.element("start").innerHTML, /继续上次练习/);
  reopened.element("start").onclick();
  assert.equal(reopened.saved().session.letter, "B");
  assert.notEqual(reopened.saved().session.selected, null);
});

test("legacy cursor without a saved group continues from its recorded position", async () => {
  const saved = (await openHome()).saved();
  saved.cursors["unit1:letter:A"] = 4;
  saved.settings = { mode: "sequence", scope: "unit1", letter: "A" };
  const app = await openHome({ initialSaved: saved });
  assert.match(app.element("start").innerHTML, /继续上次练习/);
  assert.match(app.element("session-note").textContent, /已保存的顺序位置开始新题组/);
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id9");
});

test("restarting one sequence group preserves other unfinished groups", async () => {
  const app = await openHome();
  app.confirm(true);
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("start").onclick();
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  app.element("start").onclick();
  const questionB = app.saved().session.questions[0];
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("restart").onclick();
  assert.equal(app.saved().session.questions[0].id, "id1");
  assert.equal(app.saved().cursors["unit1:letter:A"], 0);
  assert.equal(app.saved().cursors["unit1:letter:B"], 1);
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  assert.match(app.element("start").innerHTML, /继续上次练习/);
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, questionB.id);
  assert.notEqual(app.saved().session.selected, null);
});

test("a partially answered sequence verb resumes after another mode and reload", async () => {
  const app = await openHome();
  app.confirm(true);
  app.element("mode").value = "sequence";
  app.element("scope").value = "verbs";
  app.element("scope").onchange();
  app.element("start").onclick();
  const verb = app.saved().session.questions[0];
  app.element("app").choices[verb.pastOptions.indexOf(Quiz.verbForm(verb.past))].onclick();
  app.element("next").onclick();
  app.element("home").onclick();
  app.element("mode").value = "random";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("start").onclick();
  const reopened = await openHome({ initialSaved: app.saved() });
  reopened.confirm(true);
  reopened.element("mode").value = "sequence";
  reopened.element("scope").value = "verbs";
  reopened.element("scope").onchange();
  assert.match(reopened.element("start").innerHTML, /继续上次练习/);
  reopened.element("start").onclick();
  const resumed = reopened.saved().session;
  assert.equal(resumed.verbStage, "pastParticiple");
  assert.equal(resumed.verbPastCorrect, true);
  assert.equal(resumed.score, 0.5);
  assert.equal(resumed.questions[0].id, verb.id);
});

test("an older unfinished mistake session is ended without losing mistakes", async () => {
  const original = await openHome();
  const saved = original.saved();
  saved.settings.mode = "sequence";
  saved.session.mode = "sequence";
  saved.settings.scope = "mistakes";
  saved.session.scope = "mistakes";
  saved.session.questions = Array.from({ length: 100 }, () => saved.session.questions[0]);
  delete saved.session.version;
  const app = await openHome({ initialSaved: saved });
  assert.equal(app.saved().session, null);
  assert.equal(Number(app.element("session-size").textContent), 1);
  assert.match(app.element("app").innerHTML, /旧题组已结束/);
  app.confirm(true);
  app.element("restart").onclick();
  assert.equal(app.saved().session.questions.length, 1);
});

test("current vocabulary sessions preserve their score when resumed", async () => {
  const original = await openHome();
  const legacy = original.saved();
  legacy.session.correct = 7;
  legacy.session.mode = "sequence";
  legacy.session.sequenceStart = 0;
  legacy.session.poolSize = 101;
  legacy.settings.mode = "sequence";
  const app = await openHome({ initialSaved: legacy });
  app.element("start").onclick();
  app.element("app").choices[0].onclick();
  assert.equal(app.saved().session.correct, 8);
  assert.equal(app.saved().session.score, 8);
});

for (const scope of ["unit1", "phrases", "verbs"]) {
  test(`manual additions in ${scope} persist without changing answers, progress or score`, async () => {
    const app = await openHome({ emptyMistakes: true });
    app.confirm(true);
    app.element("mode").value = "sequence";
    app.element("scope").value = scope;
    app.element("scope").onchange();
    app.element("start").onclick();
    const before = app.saved();
    const question = before.session.questions[0];
    app.element("add-mistake").onclick();
    let saved = app.saved();
    assert.deepEqual(saved.progress, before.progress);
    assert.deepEqual(saved.cursors, before.cursors);
    assert.deepEqual(saved.session, before.session);
    assert.ok(saved.mistakes[question.id]);
    assert.equal(saved.mistakes[question.id].question.options, undefined);
    assert.equal(saved.mistakes[question.id].question.pastOptions, undefined);
    assert.match(app.element("app").innerHTML, /id="add-mistake" disabled>已加入错题集/);
    const correct = scope === "verbs" ? question.pastOptions.indexOf(Quiz.verbForm(question.past)) : question.options.indexOf(question.meaning);
    app.element("app").choices[correct].onclick();
    saved = app.saved();
    assert.equal(saved.session.score, scope === "verbs" ? 0.5 : 1);
    const reopened = await openHome({ initialSaved: saved });
    reopened.element("start").onclick();
    assert.ok(reopened.saved().mistakes[question.id]);
    assert.match(reopened.element("app").innerHTML, /id="add-mistake" disabled/);
    if (scope === "verbs") {
      reopened.element("next").onclick();
      assert.match(reopened.element("app").innerHTML, /id="add-mistake" disabled/);
    }
  });
}

for (const mode of ["random", "sequence"]) {
  test(`${mode} small pools end at actual length without repeating`, async () => {
    const extraWords = Array.from({ length: 3 }, (_, i) => ({
      id: `small-${i}`, word: `tiny${i}`, meaning: `小词${i}`, unit: "unit4", grade: "6a"
    }));
    const app = await openHome({ extraWords });
    app.confirm(true);
    app.element("mode").value = mode;
    app.element("scope").value = "unit4";
    app.element("scope").onchange();
    app.element("grade").value = "6a";
    app.element("grade").onchange();
    assert.equal(Number(app.element("session-size").textContent), 3);
    app.element("start").onclick();
    assert.equal(app.saved().session.questions.length, 3);
    assert.equal(new Set(app.saved().session.questions.map(q => q.id)).size, 3);
    for (let i = 0; i < 3; i++) {
      const question = app.saved().session.questions[i];
      app.element("app").choices[question.options.indexOf(question.meaning)].onclick();
      app.element("next").onclick();
    }
    assert.match(app.element("app").innerHTML, /得 3 \/ 3 题目分/);
    if (mode === "sequence") {
      assert.equal(app.saved().cursors["unit4:6a"], 3);
      assert.match(app.element("app").innerHTML, /该组合已全部练习完成/);
      app.element("done").onclick();
      const reopened = await openHome({ initialSaved: app.saved(), extraWords });
      assert.equal(reopened.element("start").disabled, true);
      assert.equal(Number(reopened.element("session-size").textContent), 0);
      reopened.confirm(true);
      reopened.element("restart").onclick();
      assert.equal(reopened.saved().session.questions[0].id, "small-0");
      assert.equal(reopened.saved().cursors["unit4:6a"], 0);
    }
  });
}

test("manual addition after a correct random answer preserves feedback and score", async () => {
  const app = await openHome({ emptyMistakes: true });
  app.confirm(true);
  app.element("start").onclick();
  const question = app.saved().session.questions[0];
  app.element("app").choices[question.options.indexOf(question.meaning)].onclick();
  const before = app.saved();
  app.element("add-mistake").onclick();
  assert.deepEqual(app.saved().session, before.session);
  assert.deepEqual(app.saved().progress, before.progress);
  assert.ok(app.saved().mistakes[question.id]);
  assert.match(app.element("app").innerHTML, /回答正确/);
});

test("sequential 50-question groups finish with only the remaining tail", async () => {
  const initial = (await openHome()).saved();
  initial.session = null;
  initial.settings = { mode: "sequence", scope: "unit1", letter: "" };
  const app = await openHome({ initialSaved: initial });
  app.element("start").onclick();
  const ids = [];
  for (const size of [50, 50, 1]) {
    assert.equal(app.saved().session.questions.length, size);
    for (let i = 0; i < size; i++) {
      const question = app.saved().session.questions[i];
      ids.push(question.id);
      app.element("app").choices[question.options.indexOf(question.meaning)].onclick();
      app.element("next").onclick();
    }
    if (size === 50) app.element("again").onclick();
  }
  assert.equal(new Set(ids).size, 101);
  assert.equal(ids[100], "id100");
  assert.equal(app.saved().cursors.unit1, 101);
  assert.match(app.element("app").innerHTML, /id="again" disabled/);
  app.element("done").onclick();
  assert.equal(app.element("start").disabled, true);
});

test("upgrade ends old groups and preserves answered positions across combinations", async () => {
  const initial = (await openHome()).saved();
  const old = { ...initial.session, mode: "sequence", scope: "unit1", letter: "A", sequenceStart: 3, poolSize: 50, index: 1, selected: "意思0" };
  delete old.version;
  old.questions = Array.from({ length: 100 }, () => initial.session.questions[0]);
  const other = { ...old, letter: "B", sequenceStart: 50, poolSize: 51, index: 1, selected: null };
  initial.session = old;
  initial.sequenceSessions = { "unit1:letter:A": old, "unit1:letter:B": other };
  initial.settings = { mode: "sequence", scope: "unit1", letter: "A" };
  const app = await openHome({ initialSaved: initial });
  const saved = app.saved();
  assert.equal(saved.session, null);
  assert.deepEqual(saved.sequenceSessions, {});
  assert.equal(saved.cursors["unit1:letter:A"], 5);
  assert.equal(saved.cursors["unit1:letter:B"], 51);
  assert.deepEqual(saved.progress, initial.progress);
  assert.deepEqual(saved.mistakes, initial.mistakes);
  assert.match(app.element("app").innerHTML, /旧题组已结束/);
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id11");
  assert.equal(app.saved().session.questions.length, 45);
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  assert.equal(app.element("start").disabled, true);
});

test("upgrade does not skip a verb with only its past tense answered", async () => {
  const initial = (await openHome()).saved();
  const verb = require("../verb.json").verbs[0];
  initial.session = {
    mode: "sequence", scope: "verbs", sequenceStart: 0, poolSize: 114,
    questions: [{ ...verb, kind: "verb", word: verb.base }], index: 0,
    selected: Quiz.verbForm(verb.past), verbStage: "past", correct: 0, score: 0.5, wrong: []
  };
  initial.settings = { mode: "sequence", scope: "verbs", letter: "" };
  const app = await openHome({ initialSaved: initial });
  assert.equal(app.saved().session, null);
  assert.equal(app.saved().cursors.verbs, 0);
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].word, "awake");
});

test("random practice always starts a new group after confirmation", async () => {
  const app = await openHome();
  assert.match(app.element("start").innerHTML, /开始新练习/);
  assert.equal(app.element("restart").hidden, true);
  app.element("start").onclick();
  assert.equal(app.confirmations(), 1);
  assert.equal(app.saved().session.questions.length, 1);
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.questions.length, 50);
  const first = app.saved().session.questions[0];
  app.element("app").choices[first.options.indexOf(first.meaning)].onclick();
  app.element("home").onclick();
  assert.match(app.element("start").innerHTML, /开始新练习/);
  app.element("start").onclick();
  assert.equal(app.saved().session.index, 0);
  assert.equal(app.saved().session.correct, 0);
  assert.equal(app.saved().session.selected, null);
});

test("restarting resets only the selected sequence combination and persists the new position", async () => {
  const initial = (await openHome()).saved();
  initial.cursors["unit1:letter:A"] = 4;
  initial.cursors["unit1:letter:B"] = 7;
  const app = await openHome({ initialSaved: initial });
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  assert.equal(app.element("restart").hidden, false);
  app.element("restart").onclick();
  assert.equal(app.saved().cursors["unit1:letter:A"], 4);
  assert.equal(app.saved().session.scope, "all");
  app.confirm(true);
  app.element("restart").onclick();
  let saved = app.saved();
  assert.equal(saved.session.questions[0].id, "id1");
  assert.equal(saved.cursors["unit1:letter:A"], 0);
  assert.equal(saved.cursors["unit1:letter:B"], 7);
  assert.equal(saved.cursors.all, 17);
  assert.equal(saved.progress.previous.streak, 2);
  app.element("app").choices[0].onclick();
  saved = app.saved();
  assert.equal(saved.cursors["unit1:letter:A"], 1);
  const reopened = await openHome({ initialSaved: saved });
  reopened.confirm(true);
  reopened.element("scope").value = "unit1";
  reopened.element("letter").value = "B";
  reopened.element("letter").onchange();
  reopened.element("start").onclick();
  assert.equal(reopened.saved().session.questions[0].id, "id14");
  reopened.element("home").onclick();
  reopened.element("letter").value = "A";
  reopened.element("letter").onchange();
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[reopened.saved().session.index].id, "id3");
});

test("restarting sequence mistakes with no current session resets to the first saved mistake", async () => {
  const initial = (await openHome({ mistakeCount: 3 })).saved();
  initial.session = null;
  initial.settings = { mode: "sequence", scope: "mistakes", letter: "" };
  initial.cursors.mistakes = "id2";
  const app = await openHome({ initialSaved: initial });
  assert.equal(app.element("restart").hidden, false);
  app.confirm(true);
  app.element("restart").onclick();
  assert.equal(app.saved().session.questions[0].id, "id0");
  assert.equal(app.saved().cursors.mistakes, "id0");
  assert.equal(app.saved().cursors.all, 17);
});

test("an empty selection cannot reset a saved cursor or discard the current session", async () => {
  const initial = (await openHome()).saved();
  initial.cursors["unit1:letter:Z"] = 4;
  const app = await openHome({ initialSaved: initial });
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "Z";
  app.element("letter").onchange();
  app.confirm(true);
  app.element("restart").onclick();
  assert.equal(app.saved().cursors["unit1:letter:Z"], 4);
  assert.equal(app.saved().session.scope, "all");
  assert.match(app.element("app").innerHTML, /没有词条/);
});

test("starting the next group after completion does not reset sequence progress", async () => {
  const initial = (await openHome()).saved();
  initial.session.mode = "sequence";
  initial.session.scope = "unit1";
  initial.session.index = 1;
  initial.session.correct = 1;
  initial.cursors.unit1 = 5;
  initial.settings = { mode: "sequence", scope: "unit1", letter: "" };
  const app = await openHome({ initialSaved: initial });
  app.element("again").onclick({ type: "click" });
  assert.equal(app.saved().session.questions[0].id, "id5");
  assert.equal(app.saved().cursors.unit1, 5);
});

test("sequence positions survive other filters, grades, random groups, and reload", async () => {
  const extraWords = ["6a", "6b"].flatMap(grade =>
    Array.from({ length: 2 }, (_, index) => ({ id: `${grade}-${index}`, word: `${grade}word${index}`, meaning: `${grade}意思${index}`, unit: "unit4", grade })));
  const app = await openHome({ extraWords });
  app.confirm(true);
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id1");
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id0");
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("scope").value = "unit4";
  app.element("scope").onchange();
  app.element("grade").value = "6a";
  app.element("grade").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "6a-0");
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("grade").value = "6b";
  app.element("grade").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "6b-0");
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("mode").value = "random";
  app.element("scope").value = "all";
  app.element("scope").onchange();
  app.element("start").onclick();
  app.element("app").choices[0].onclick();
  app.element("home").onclick();
  app.element("start").onclick();
  app.element("app").choices[0].onclick();
  const reopened = await openHome({ initialSaved: app.saved(), extraWords });
  reopened.confirm(true);
  reopened.element("mode").value = "sequence";
  reopened.element("scope").value = "unit1";
  reopened.element("scope").onchange();
  reopened.element("letter").value = "A";
  reopened.element("letter").onchange();
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[reopened.saved().session.index].id, "id3");
  reopened.element("home").onclick();
  reopened.element("letter").value = "B";
  reopened.element("letter").onchange();
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[reopened.saved().session.index].id, "id2");
  reopened.element("home").onclick();
  reopened.element("scope").value = "unit4";
  reopened.element("scope").onchange();
  reopened.element("grade").value = "6a";
  reopened.element("grade").onchange();
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[reopened.saved().session.index].id, "6a-1");
  reopened.element("home").onclick();
  reopened.element("grade").value = "6b";
  reopened.element("grade").onchange();
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[reopened.saved().session.index].id, "6b-1");
});

test("removing the next sequential mistake in random mode preserves the successor", async () => {
  const initial = (await openHome({ mistakeCount: 3 })).saved();
  initial.cursors.mistakes = "id1";
  const app = await openHome({ initialSaved: initial });
  app.confirm(true);
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.element("start").onclick();
  while (app.saved().session.questions[app.saved().session.index].id !== "id1") {
    const question = app.saved().session.questions[app.saved().session.index];
    app.element("app").choices[question.options.indexOf(question.meaning)].onclick();
    app.element("next").onclick();
  }
  app.element("remove-mistake").onclick();
  assert.equal(app.saved().cursors.mistakes, "id2");
  app.element("home").onclick();
  app.element("mode").value = "sequence";
  app.element("mode").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id2");
});

test("an empty mistake pool does not discard an unfinished session", async () => {
  const app = await openHome({ emptyMistakes: true });
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  assert.match(app.element("app").innerHTML, /错题集为空/);
});

for (const mode of ["random", "sequence"]) {
  test(`${mode} practice selects only the chosen initial`, async () => {
    const app = await openHome();
    app.element("mode").value = mode;
    app.element("scope").value = "unit1";
    app.element("scope").onchange();
    app.element("letter").value = "A";
    app.element("letter").onchange();
    assert.match(app.element("pool-count").textContent, /50 条/);
    assert.match(app.element("start").innerHTML, /开始新练习/);
    app.confirm(true);
    app.element("start").onclick();
    const saved = app.saved();
    assert.equal(saved.session.letter, "A");
    assert.equal(saved.session.questions.length, 50);
    assert.ok(saved.session.questions.every(question => question.word.toUpperCase().startsWith("A")));
    assert.equal(saved.cursors.all, 17);
  });
}

test("sequence cursors are independent per initial and old all-word cursor is preserved", async () => {
  const app = await openHome();
  app.confirm(true);
  app.element("mode").value = "sequence";
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id1");
  app.element("app").choices[0].onclick();
  assert.equal(app.saved().cursors["unit1:letter:A"], 1);
  app.element("home").onclick();
  app.element("letter").value = "B";
  app.element("letter").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.questions[0].id, "id0");
  app.element("app").choices[0].onclick();
  assert.equal(app.saved().cursors["unit1:letter:B"], 1);
  app.element("home").onclick();
  app.element("letter").value = "A";
  app.element("letter").onchange();
  app.element("start").onclick();
  app.element("next").onclick();
  assert.equal(app.saved().session.questions[app.saved().session.index].id, "id3");
  assert.equal(app.saved().cursors.all, 17);
});

test("empty initials are reported and the filter is cleared for other scopes", async () => {
  const app = await openHome();
  app.element("letter").value = "Z";
  app.element("letter").onchange();
  assert.match(app.element("pool-count").textContent, /没有词条/);
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  assert.match(app.element("app").innerHTML, /没有词条/);
  app.element("scope").value = "unit4";
  app.element("scope").onchange();
  assert.equal(app.element("letter-label").hidden, true);
  assert.equal(app.saved().settings.letter, "");
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  assert.equal(app.element("letter-label").hidden, true);
  assert.match(app.element("pool-count").textContent, /1 条/);
});

test("verb practice preserves a partial answer, scores each part and records mistakes", async () => {
  const app = await openHome();
  app.element("mode").value = "sequence";
  app.element("scope").value = "verbs";
  app.element("scope").onchange();
  assert.match(app.element("pool-count").textContent, /114 条/);
  assert.equal(app.element("letter-label").hidden, true);
  app.confirm(true);
  app.element("start").onclick();
  let saved = app.saved();
  let question = saved.session.questions[0];
  assert.equal(question.word, "awake");
  assert.equal(saved.session.questions.length, 50);
  app.element("app").choices[question.pastOptions.indexOf(Quiz.verbForm(question.past))].onclick();
  saved = app.saved();
  assert.equal(saved.session.score, 0.5);
  assert.equal(saved.session.verbPastCorrect, true);
  assert.equal(saved.session.index, 0);

  const reopened = await openHome({ initialSaved: saved });
  reopened.element("start").onclick();
  reopened.element("next").onclick();
  saved = reopened.saved();
  question = saved.session.questions[0];
  assert.equal(saved.session.verbStage, "pastParticiple");
  const wrong = question.participleOptions.findIndex(option => option !== Quiz.verbForm(question.pastParticiple));
  reopened.element("app").choices[wrong].onclick();
  saved = reopened.saved();
  assert.equal(saved.session.score, 0.5);
  assert.equal(saved.session.correct, 0);
  assert.equal(saved.session.wrong.length, 1);
  assert.equal(saved.cursors.verbs, 1);
  assert.equal(saved.progress["verb:awake"].streak, 0);
  assert.ok(saved.mistakes["verb:awake"]);
  assert.ok(saved.mistakes.id8);

  reopened.element("home").onclick();
  reopened.element("scope").value = "mistakes";
  reopened.element("scope").onchange();
  reopened.confirm(true);
  reopened.element("start").onclick();
  saved = reopened.saved();
  assert.ok(saved.session.questions.some(item => item.id === "verb:awake" && item.pastOptions.length === 4));
  assert.ok(saved.session.questions.some(item => item.id === "id8" && item.options.length === 4));
  const first = saved.session.questions[0];
  assert.equal(first.id, "id8");
  reopened.element("app").choices[first.options.indexOf(first.meaning)].onclick();
  reopened.element("next").onclick();
  assert.equal(reopened.saved().session.questions[1].id, "verb:awake");
  reopened.element("remove-mistake").onclick();
  assert.equal(reopened.saved().mistakes["verb:awake"], undefined);
  assert.ok(reopened.saved().mistakes.id8);
});

test("mixed mistake results use actual count and preserve half-point scoring", async () => {
  const original = await openHome();
  const initial = original.saved();
  const first = { ...initial.session.questions[0] };
  const second = { ...first, id: "id1", word: "Apple1", meaning: "意思1" };
  const can = require("../verb.json").verbs.find(verb => verb.base === "can");
  const verb = { ...can, id: "verb:can", word: "can", kind: "verb" };
  initial.mistakes = { id0: { question: first }, id1: { question: second }, "verb:can": { question: verb } };
  const app = await openHome({ initialSaved: initial });
  app.element("mode").value = "sequence";
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  let question = app.saved().session.questions[0];
  app.element("app").choices[question.options.indexOf(question.meaning)].onclick();
  assert.match(app.element("app").innerHTML, /width:33\.333/);
  app.element("next").onclick();
  question = app.saved().session.questions[1];
  app.element("app").choices[question.options.findIndex(option => option !== question.meaning)].onclick();
  app.element("next").onclick();
  question = app.saved().session.questions[2];
  assert.equal(question.id, "verb:can");
  app.element("app").choices[question.pastOptions.indexOf("could")].onclick();
  assert.match(app.element("app").innerHTML, /选择过去分词/);
  app.element("next").onclick();
  app.element("app").choices[question.participleOptions.findIndex(option => option !== "原表未列出")].onclick();
  assert.match(app.element("app").innerHTML, /查看成绩/);
  app.element("next").onclick();
  const saved = app.saved();
  assert.equal(saved.session.index, 3);
  assert.equal(saved.session.score, 1.5);
  assert.match(app.element("app").innerHTML, /50<span> \/ 100 分/);
  assert.match(app.element("app").innerHTML, /得 1\.5 \/ 3 题目分/);
  const reopened = await openHome({ initialSaved: saved });
  assert.match(reopened.element("app").innerHTML, /得 1\.5 \/ 3 题目分/);
});

test("unlisted participles are answerable and a fully correct verb earns one point", async () => {
  const verbCursor = require("../verb.json").verbs.findIndex(verb => verb.base === "can");
  const app = await openHome({ verbCursor });
  app.element("mode").value = "sequence";
  app.element("scope").value = "verbs";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  let saved = app.saved();
  const question = saved.session.questions[0];
  assert.equal(question.word, "can");
  app.element("app").choices[question.pastOptions.indexOf("could")].onclick();
  app.element("next").onclick();
  app.element("app").choices[question.participleOptions.indexOf("原表未列出")].onclick();
  saved = app.saved();
  assert.equal(saved.session.score, 1);
  assert.equal(saved.session.correct, 1);
  assert.equal(saved.session.wrong.length, 0);
  assert.equal(saved.progress["verb:can"].streak, 1);
});

test("a complete 50-verb practice reports a percentage and half-point total", async () => {
  const app = await openHome();
  app.element("mode").value = "sequence";
  app.element("scope").value = "verbs";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  for (let i = 0; i < 50; i++) {
    const question = app.saved().session.questions[i];
    const past = Quiz.verbForm(question.past);
    const pastIndex = i === 0 ? question.pastOptions.findIndex(option => option !== past) : question.pastOptions.indexOf(past);
    app.element("app").choices[pastIndex].onclick();
    if (i === 0) assert.ok(app.saved().mistakes[question.id]);
    app.element("next").onclick();
    app.element("app").choices[question.participleOptions.indexOf(Quiz.verbForm(question.pastParticiple))].onclick();
    app.element("next").onclick();
  }
  const saved = app.saved();
  assert.equal(saved.session.score, 49.5);
  assert.equal(saved.session.correct, 49);
  assert.equal(saved.session.wrong.length, 1);
  assert.match(app.element("app").innerHTML, /99<span> \/ 100 分/);
  assert.match(app.element("app").innerHTML, /得 49\.5 \/ 50 题目分/);
});

test("unavailable verb data is reported without disabling vocabulary practice", async () => {
  const app = await openHome({ verbUnavailable: true });
  assert.match(app.element("app").innerHTML, /不规则动词表加载失败/);
  assert.equal(app.errors.length, 1);
  app.element("scope").value = "verbs";
  app.element("scope").onchange();
  assert.match(app.element("pool-count").textContent, /不规则动词表加载失败/);
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "unit1");
});

for (const mode of ["random", "sequence"]) {
  test(`${mode} phrase practice uses the independent phrase pool`, async () => {
    const app = await openHome();
    app.element("mode").value = mode;
    app.element("scope").value = "phrases";
    app.element("scope").onchange();
    assert.match(app.element("pool-count").textContent, /344 条/);
    assert.equal(app.element("letter-label").hidden, true);
    app.confirm(true);
    app.element("start").onclick();
    const questions = app.saved().session.questions;
    assert.equal(questions.length, 50);
    assert.equal(new Set(questions.map(question => question.id)).size, 50);
    assert.ok(questions.every(question => question.kind === "phrase" && question.options.length === 4 && question.options.includes(question.meaning)));
    if (mode === "sequence") assert.equal(questions[0].id, "phrase-1");
    const first = questions[0];
    app.element("app").choices[first.options.indexOf(first.meaning)].onclick();
    assert.equal(app.saved().progress[`phrase:${first.word.toLowerCase()}`].streak, 1);
    assert.equal(app.saved().progress[first.word.toLowerCase()], undefined);
  });
}

test("phrase mistakes can be practiced together with words and verbs and removed", async () => {
  const app = await openHome();
  app.element("mode").value = "sequence";
  app.element("scope").value = "phrases";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  const phrase = app.saved().session.questions[0];
  app.element("app").choices[phrase.options.findIndex(option => option !== phrase.meaning)].onclick();
  assert.ok(app.saved().mistakes[phrase.id]);
  const saved = app.saved();
  const verb = require("../verb.json").verbs[0];
  saved.mistakes[`verb:${verb.base}`] = { question: { ...verb, kind: "verb", id: `verb:${verb.base}`, word: verb.base } };
  const reopened = await openHome({ initialSaved: saved });
  reopened.element("scope").value = "mistakes";
  reopened.element("scope").onchange();
  reopened.confirm(true);
  reopened.element("start").onclick();
  const mixed = reopened.saved().session.questions;
  assert.deepEqual(Array.from(mixed, item => item.kind || "word"), ["word", "verb", "phrase"]);
  assert.equal(mixed[2].id, phrase.id);
  assert.equal(mixed[2].options.length, 4);
  reopened.element("app").choices[mixed[0].options.indexOf(mixed[0].meaning)].onclick();
  reopened.element("next").onclick();
  reopened.element("app").choices[mixed[1].pastOptions.indexOf(Quiz.verbForm(mixed[1].past))].onclick();
  reopened.element("next").onclick();
  reopened.element("app").choices[mixed[1].participleOptions.indexOf(Quiz.verbForm(mixed[1].pastParticiple))].onclick();
  reopened.element("next").onclick();
  assert.match(reopened.element("app").innerHTML, /请选择这个词组对应的中文意思/);
  reopened.element("remove-mistake").onclick();
  assert.equal(reopened.saved().mistakes[phrase.id], undefined);
  assert.ok(reopened.saved().mistakes.id8);
});

test("unavailable phrase data blocks phrase and mixed-mistake starts without disabling words", async () => {
  const initial = (await openHome()).saved();
  const phrase = require("../phrase.json")[0];
  initial.mistakes[phrase.id] = { question: phrase };
  const app = await openHome({ initialSaved: initial, phraseUnavailable: true });
  assert.match(app.element("app").innerHTML, /词组库加载失败/);
  app.element("scope").value = "phrases";
  app.element("scope").onchange();
  assert.match(app.element("pool-count").textContent, /词组库加载失败/);
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  assert.ok(app.saved().mistakes[phrase.id]);
  app.element("scope").value = "unit1";
  app.element("scope").onchange();
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "unit1");
});
