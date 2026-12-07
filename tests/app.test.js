const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Quiz = require("../quiz.js");

async function openHome({ emptyMistakes = false } = {}) {
  const words = Array.from({ length: 101 }, (_, i) => ({
    id: `id${i}`, word: `word${i}`, meaning: `意思${i}`, unit: "unit1"
  }));
  const session = {
    mode: "random", scope: "all", questions: [{ ...words[0], options: ["意思0", "意思1"] }],
    index: 0, correct: 0, selected: null, wrong: []
  };
  let saved = JSON.stringify({
    progress: { previous: { streak: 2 } }, mistakes: emptyMistakes ? {} : { id8: { question: words[8] } },
    session, cursors: {}, settings: { mode: "random", scope: "all" }
  });
  let confirmResult = false;
  let confirmations = 0;
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", hidden: false,
      classList: { add() {}, remove() {} },
      insertAdjacentHTML(position, html) { this.innerHTML += html; }, querySelectorAll() { return []; }
    });
    return elements.get(id);
  }
  const document = { getElementById: element, querySelector: element };
  const localStorage = { getItem() { return saved; }, setItem(key, value) { saved = value; } };
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  vm.runInNewContext(app, {
    document, localStorage, navigator: {}, Quiz, console,
    fetch: async () => ({ ok: true, json: async () => words }),
    confirm() { confirmations++; return confirmResult; }
  });
  await new Promise(resolve => setImmediate(resolve));
  return {
    element,
    saved: () => JSON.parse(saved),
    confirm: value => { confirmResult = value; },
    confirmations: () => confirmations
  };
}

for (const mode of ["random", "sequence"]) {
  test(`switching to ${mode} mistakes starts that pool only after confirmation`, async () => {
    const app = await openHome();
    app.element("mode").value = mode;
    app.element("scope").value = "mistakes";
    app.element("scope").onchange();
    assert.match(app.element("start").innerHTML, /开始新练习/);
    assert.equal(app.element("restart").hidden, true);

    app.element("start").onclick();
    assert.equal(app.confirmations(), 1);
    assert.equal(app.saved().session.scope, "all");

    app.confirm(true);
    app.element("start").onclick();
    const saved = app.saved();
    assert.equal(saved.session.mode, mode);
    assert.equal(saved.session.scope, "mistakes");
    assert.equal(saved.session.questions.length, 100);
    assert.ok(saved.session.questions.every(question => question.id === "id8"));
    assert.equal(saved.progress.previous.streak, 2);
  });
}

test("unchanged selection resumes the saved session", async () => {
  const app = await openHome();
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

test("an empty mistake pool does not discard an unfinished session", async () => {
  const app = await openHome({ emptyMistakes: true });
  app.element("scope").value = "mistakes";
  app.element("scope").onchange();
  app.confirm(true);
  app.element("start").onclick();
  assert.equal(app.saved().session.scope, "all");
  assert.match(app.element("app").innerHTML, /错题集为空/);
});
