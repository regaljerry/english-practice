(function () {
  "use strict";
  const app = document.getElementById("app");
  const shell = document.querySelector(".shell");
  const KEY = "english-practice-v1";
  const SESSION_VERSION = 2;
  const BATCH_SIZE = 50;
  let migratedSessions = false;
  let words = [];
  let verbs = [];
  let phrases = [];
  let verbLoadError = "";
  let phraseLoadError = "";
  let wordsById = new Map();
  let wordsByName = new Map();
  let state = { progress: {}, mistakes: {}, session: null, sequenceSessions: {}, cursors: {}, settings: { mode: "random", scope: "all", letter: "" } };
  let storageAvailable = true;
  const grades = { "6a": "六年级上", "6b": "六年级下", "7a": "七年级上", "7b": "七年级下", "8a": "八年级上", "8b": "八年级下" };
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function supportsLetters(scope) {
    return ["all", "unit1", "unit2", "unit3"].includes(scope);
  }
  function cursorKey(scope, letter) {
    return letter ? `${scope}:letter:${letter}` : scope;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }
  function rememberSession() {
    const session = state.session;
    if (!session || session.mode !== "sequence") return;
    const key = cursorKey(session.scope || "all", session.letter || "");
    if (session.index < session.questions.length) state.sequenceSessions[key] = session;
    else delete state.sequenceSessions[key];
  }
  function migrateSessions() {
    const sessions = { ...state.sequenceSessions };
    if (state.session?.mode === "sequence") sessions[cursorKey(state.session.scope || "all", state.session.letter || "")] = state.session;
    for (const [key, session] of Object.entries(sessions)) {
      if (session.version === SESSION_VERSION) continue;
      const question = session.questions[session.index];
      const answered = question && session.selected !== null
        && (question.kind !== "verb" || session.verbStage === "pastParticiple");
      if (session.scope === "mistakes" && session.mistakeOrder) {
        const position = session.sequenceStart + session.index + (answered ? 1 : 0);
        state.cursors.mistakes = session.mistakeOrder.slice(position).find(id => state.mistakes[id]) || null;
      } else if (Number.isInteger(session.sequenceStart) && Number.isInteger(session.poolSize)) {
        state.cursors[key] = Math.min(session.poolSize, session.sequenceStart + session.index + (answered ? 1 : 0));
      }
      delete state.sequenceSessions[key];
      migratedSessions = true;
    }
    if (state.session && state.session.version !== SESSION_VERSION) {
      state.session = null;
      migratedSessions = true;
    }
  }
  function save() {
    rememberSession();
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (error) {
      storageAvailable = false;
      document.getElementById("storage-warning")?.remove();
      app.insertAdjacentHTML("afterbegin", '<div id="storage-warning" class="notice error">无法保存进度：请检查浏览器存储空间或隐私设置。</div>');
      console.error("保存学习进度失败", error);
    }
  }
  function home() {
    shell.classList.remove("quiz-active");
    const mastered = Object.values(state.progress).filter(item => item.streak >= 3).length;
    const [unit, grade] = state.settings.scope.split(":");
    app.innerHTML = `
      <section class="hero">
        <div class="eyebrow"><span class="dot"></span> 每天练习 · 慢慢积累</div>
        <h1>把单词，<br><em>变成你的底气。</em></h1>
        <p>普通词库每组最多 50 题，不循环；错题集按实际数量出题。</p>
        <div class="settings">
          <label>练习方式<select id="mode"><option value="random">随机模式</option><option value="sequence">顺序模式</option></select></label>
          <label>选择词库<select id="scope"><option value="all">全部词库</option><option value="unit1">第一单元 · 统一考试词库</option><option value="unit2">第二单元 · 标准三级词汇</option><option value="unit3">第三单元 · 基本要求词库</option><option value="unit4">第四单元 · 教材词库</option><option value="verbs">不规则动词表</option><option value="phrases">词组</option><option value="mistakes">错题集（${Object.keys(state.mistakes).length}）</option></select></label>
          <label id="grade-label" ${unit === "unit4" ? "" : "hidden"}>教材分册<select id="grade"><option value="">全部学期</option>${Object.entries(grades).map(([key, name]) => `<option value="${key}">${name}</option>`).join("")}</select></label>
          <label id="letter-label" ${supportsLetters(unit) ? "" : "hidden"}>首字母筛选<select id="letter"><option value="">全部</option>${[...letters].map(letter => `<option value="${letter}">字母 ${letter} 开头</option>`).join("")}</select></label>
          <div class="settings-note" id="pool-count"></div>
        </div>
        ${state.session || Object.keys(state.sequenceSessions).length || Object.keys(state.cursors).length ? '<div class="settings-note" id="session-note"></div>' : ""}
        <button class="primary" id="start">${state.session ? "继续上次练习" : "开始练习"} <span>→</span></button>
        <button class="text-button" id="restart" hidden>重新开始练习</button>
      </section>
      <section class="stats">
        <div><strong>${words.length}</strong><span>当前词条</span></div>
        <div><strong id="session-size">50</strong><span>本组题数</span></div>
        <div><strong>${mastered}</strong><span>已连续答对 3 次</span></div>
      </section>
      <div class="notice">美式音标来自 CMU 发音词典；多读音需结合词义选择，未匹配的词条不显示音标。词条、词性和释义来自 PDF 自动识别，可能有误。扫描版新增词表及其他附录未纳入。</div>
      <section class="tips"><span>✦</span><div><b>适合每天的练习</b><p>答错自动加入错题集，可在错题练习中手动移出。顺序模式记住所选词库的位置，记录仅保存在当前设备。</p></div></section>`;
    const modeSelect = document.getElementById("mode");
    const scopeSelect = document.getElementById("scope");
    const gradeSelect = document.getElementById("grade");
    const letterSelect = document.getElementById("letter");
    const startButton = document.getElementById("start");
    const restart = document.getElementById("restart");
    const sessionNote = document.getElementById("session-note");
    modeSelect.value = state.settings.mode;
    scopeSelect.value = unit;
    gradeSelect.value = grade || "";
    letterSelect.value = supportsLetters(unit) ? (state.settings.letter || "") : "";
    function selectedSession() {
      return state.settings.mode === "sequence"
        ? state.sequenceSessions[cursorKey(state.settings.scope, state.settings.letter || "")] : null;
    }
    function hasSequencePosition() {
      return state.settings.mode === "sequence"
        && Object.prototype.hasOwnProperty.call(state.cursors, cursorKey(state.settings.scope, state.settings.letter || ""));
    }
    function updateSessionControls() {
      const resume = selectedSession();
      const pool = questionPool(state.settings.scope, state.settings.letter);
      const exhausted = state.settings.mode === "sequence" && !resume && pool.length
        && sequencePosition(state.settings.scope, state.settings.letter || "", pool) >= pool.length;
      startButton.disabled = Boolean(exhausted);
      startButton.innerHTML = `${exhausted ? "该组合已完成" : resume || hasSequencePosition() ? "继续上次练习" : state.session ? "开始新练习" : "开始练习"} <span>→</span>`;
      if (sessionNote) sessionNote.textContent = resume
        ? "继续练习会恢复该组合的题组；重新开始会从第一个词条出题。"
        : exhausted ? "该组合已全部练习完成，请点击“重新开始练习”从头练习。"
        : hasSequencePosition() ? "将从已保存的顺序位置开始新题组。"
        : state.session && state.session.mode !== "sequence"
          ? "开始新练习会放弃上一组随机题目；顺序题组和学习记录会保留。"
          : "其他组合的未完成顺序题组和学习记录会保留。";
      restart.hidden = state.settings.mode !== "sequence";
    }
    function updateSettings() {
      document.getElementById("grade-label").hidden = scopeSelect.value !== "unit4";
      document.getElementById("letter-label").hidden = !supportsLetters(scopeSelect.value);
      if (!supportsLetters(scopeSelect.value)) letterSelect.value = "";
      const selectedGrade = scopeSelect.value === "unit4" ? gradeSelect.value : "";
      state.settings = { mode: modeSelect.value, scope: scopeSelect.value + (selectedGrade ? ":" + selectedGrade : ""), letter: letterSelect.value };
      updatePoolCount();
      updateSessionControls();
      save();
    }
    function updatePoolCount() {
      const loadError = state.settings.scope === "verbs" ? verbLoadError : state.settings.scope === "phrases" ? phraseLoadError : "";
      if (loadError) {
        document.getElementById("pool-count").textContent = loadError;
        document.getElementById("session-size").textContent = selectedSession() ? selectedSession().questions.length : "—";
        return;
      }
      const pool = questionPool(state.settings.scope, state.settings.letter);
      const count = pool.length;
      const remaining = state.settings.mode === "sequence"
        ? count - sequencePosition(state.settings.scope, state.settings.letter || "", pool)
        : count;
      document.getElementById("session-size").textContent = selectedSession() ? selectedSession().questions.length
        : state.settings.scope === "mistakes" ? remaining : Math.min(BATCH_SIZE, remaining);
      document.getElementById("pool-count").textContent = count === 0
        ? (state.settings.scope === "mistakes" ? "错题集为空，答错后会自动加入。" : "所选条件没有词条，请选择其他首字母或词库。")
        : `所选${state.settings.scope === "mistakes" ? "错题集" : "词库"} ${count} 条${state.settings.mode === "sequence" ? `，剩余 ${remaining} 条` : ""}，不循环出题。`;
    }
    modeSelect.onchange = updateSettings;
    scopeSelect.onchange = updateSettings;
    gradeSelect.onchange = updateSettings;
    letterSelect.onchange = updateSettings;
    updatePoolCount();
    updateSessionControls();
    if (verbLoadError) app.insertAdjacentHTML("afterbegin", `<div class="notice error">${escapeHtml(verbLoadError)}</div>`);
    if (phraseLoadError) app.insertAdjacentHTML("afterbegin", `<div class="notice error">${escapeHtml(phraseLoadError)}</div>`);
    if (migratedSessions) app.insertAdjacentHTML("afterbegin", '<div class="notice">旧题组已结束，已答位置、熟悉度和错题已保留；新题组采用 50 题且不循环的规则（错题集按实际数量）。</div>');
    if (!storageAvailable) app.insertAdjacentHTML("afterbegin", '<div id="storage-warning" class="notice error">无法保存进度：请检查浏览器存储空间或隐私设置。</div>');
    startButton.onclick = () => {
      const resume = selectedSession();
      if (state.session && state.session.mode !== "sequence"
        && !confirm("开始练习会放弃当前随机题组，已保存的顺序题组和学习记录会保留。继续吗？")) return;
      if (resume) {
        state.session = resume;
        save();
        renderQuestion();
      } else start();
    };
    restart.onclick = () => {
      const random = state.session && state.session.mode !== "sequence" ? "当前随机题组也会放弃。" : "";
      if (confirm(`重新开始会将当前词库和筛选组合的位置重置到开头，并放弃该组合未完成的题组。${random}其他组合的进度、熟悉度和错题不受影响。继续吗？`)) start(true);
    };
  }
  function questionPool(scope, letter) {
    if (scope === "verbs") return verbs;
    if (scope === "phrases") return phrases;
    return Quiz.filter(scope === "mistakes" ? [...words, ...verbs, ...phrases] : words, scope, state.mistakes, letter);
  }
  function sequencePosition(scope, letter, pool) {
    const key = cursorKey(scope, letter);
    if (scope !== "mistakes") return Math.min(pool.length, state.cursors[key] || 0);
    if (!Object.prototype.hasOwnProperty.call(state.cursors, key)) return 0;
    if (state.cursors[key] === null) return pool.length;
    const position = pool.findIndex(item => item.id === state.cursors[key]);
    if (position < 0) throw new Error("错题顺序位置无效，请重新开始错题练习。");
    return position;
  }
  function updateCursor(session, question) {
    if (session.mode !== "sequence") return;
    if (session.scope === "mistakes") {
      state.cursors.mistakes = Quiz.nextMistakeId(session.mistakeOrder, question.id, state.mistakes);
    } else {
      state.cursors[cursorKey(session.scope, session.letter || "")] = Math.min(session.poolSize, session.sequenceStart + session.index + 1);
    }
  }
  function removeFromMistakes(session, question) {
    const order = session.mode !== "sequence" && state.cursors.mistakes === question.id
      ? questionPool("mistakes", "").map(item => item.id) : null;
    delete state.mistakes[question.id];
    if (order) state.cursors.mistakes = Quiz.nextMistakeId(order, question.id, state.mistakes);
    updateCursor(session, question);
    save();
    renderQuestion();
  }
  function start(reset = false) {
    try {
      const { mode, scope } = state.settings;
      const letter = supportsLetters(scope) ? (state.settings.letter || "") : "";
      if (verbLoadError && (scope === "verbs" || (scope === "mistakes" && Object.values(state.mistakes).some(item => item.question.kind === "verb")))) {
        throw new Error(verbLoadError);
      }
      if (phraseLoadError && (scope === "phrases" || (scope === "mistakes" && Object.values(state.mistakes).some(item => item.question.kind === "phrase")))) {
        throw new Error(phraseLoadError);
      }
      const pool = questionPool(scope, letter);
      if (!pool.length) throw new Error(scope === "mistakes" ? "错题集为空，请先练习其他词库。" : "所选词库没有词条。");
      const cursor = reset || mode !== "sequence" ? 0 : sequencePosition(scope, letter, pool);
      if (cursor >= pool.length) throw new Error("该组合已全部练习完成，请点击“重新开始练习”从头练习。");
      const count = scope === "mistakes" ? pool.length : BATCH_SIZE;
      const selected = mode === "sequence" ? Quiz.sequence(pool, cursor, count) : Quiz.select(pool, state.progress, count);
      state.session = {
        version: SESSION_VERSION,
        mode, scope, letter, sequenceStart: cursor, poolSize: pool.length,
        mistakeOrder: mode === "sequence" && scope === "mistakes" ? pool.map(item => item.id) : null,
        questions: selected.map(item => item.kind === "verb"
          ? { ...item, pastOptions: Quiz.verbOptions(item, verbs, "past"), participleOptions: Quiz.verbOptions(item, verbs, "pastParticiple") }
          : { ...item, options: Quiz.options(item, item.kind === "phrase" ? phrases : words) }),
        index: 0, correct: 0, score: 0, selected: null, wrong: []
      };
      if (reset) state.cursors[cursorKey(scope, letter)] = scope === "mistakes" ? pool[0].id : 0;
      save();
      renderQuestion();
    } catch (error) {
      app.insertAdjacentHTML("afterbegin", `<div class="notice error">${escapeHtml(error.message)}</div>`);
    }
  }
  function mistakeQuestion(question) {
    if (question.id) return question;
    const candidates = words.filter(word => word.word === question.word && word.meaning === question.meaning);
    const sourceMatches = candidates.filter(word => word.source === question.source);
    const matching = sourceMatches.length === 1 ? sourceMatches[0] : candidates.length === 1 ? candidates[0] : null;
    return matching ? { ...question, id: matching.id } : question;
  }
  function mistakeButton(session, question) {
    if (session.scope === "mistakes") return `<button class="remove-mistake" id="remove-mistake" ${state.mistakes[question.id] ? "" : "disabled"}>${state.mistakes[question.id] ? "移出错题集" : "已移出"}</button>`;
    const added = Boolean(state.mistakes[Quiz.mistakeId(mistakeQuestion(question))]);
    return `<button class="remove-mistake" id="add-mistake" ${added ? "disabled" : ""}>${added ? "已加入错题集" : "加入错题集"}</button>`;
  }
  function bindMistakeButton(session, question) {
    if (session.scope === "mistakes") document.getElementById("remove-mistake").onclick = () => removeFromMistakes(session, question);
    else document.getElementById("add-mistake").onclick = () => {
    Quiz.recordMistake(state.mistakes, mistakeQuestion(question));
    save();
    renderQuestion();
    };
  }
  function renderQuestion() {
    const session = state.session;
    if (session.index >= session.questions.length) return result();
    shell.classList.add("quiz-active");
    const question = session.questions[session.index];
    if (question.kind === "verb") return renderVerbQuestion(session, question);
    const updated = question.kind === "phrase" ? null : wordsById.get(question.id) || wordsByName.get(question.word.toLowerCase());
    const pronunciation = updated ? updated.pronunciation : "";
    const answered = session.selected !== null;
    const correct = session.selected === question.meaning;
    app.innerHTML = `
      <div class="quiz-head"><button class="back" id="home">← 返回</button><span>${session.mode === "sequence" ? "顺序练习" : "随机练习"}</span>${mistakeButton(session, question)}<b>${session.index + 1} <small>/ ${session.questions.length}</small></b></div>
      <div class="progress"><div style="width:${(session.index + (answered ? 1 : 0)) * 100 / session.questions.length}%"></div></div>
      <section class="question">
        <div class="eyebrow">CHOOSE THE MEANING</div>
        <h1>${escapeHtml(question.word)}</h1>
        <div class="word-info">${pronunciation ? `美式音标：${escapeHtml(pronunciation)}${pronunciation.includes(",") ? "（多读音，按词义选择）" : ""}` : "美式音标：暂无"}${question.partOfSpeech ? " · " + escapeHtml(question.partOfSpeech) : ""}</div>
        ${question.source ? `<div class="word-source">${escapeHtml(question.source)}</div>` : ""}
        <p>请选择这个${question.kind === "phrase" ? "词组" : "词"}对应的中文意思</p>
        <div class="choices">${question.options.map((option, i) => {
          let cls = "";
          if (answered && option === question.meaning) cls = "correct";
          else if (answered && option === session.selected) cls = "incorrect";
          return `<button class="choice ${cls}" data-index="${i}" ${answered ? "disabled" : ""}><span class="letter">${"ABCD"[i]}</span><span>${escapeHtml(option)}</span><span class="choice-mark">${cls === "correct" ? "✓" : cls === "incorrect" ? "×" : ""}</span></button>`;
        }).join("")}</div>
        ${answered ? `<div class="feedback ${correct ? "good" : "bad"}"><b>${correct ? "回答正确！" : "再记一次"}</b><span>${correct ? "做得好，继续保持。" : "正确答案：" + escapeHtml(question.meaning)}</span></div><button class="primary next" id="next">${session.index === session.questions.length - 1 ? "查看成绩" : "下一题"} <span>→</span></button>` : ""}
      </section>`;
    document.getElementById("home").onclick = home;
    bindMistakeButton(session, question);
    app.querySelectorAll(".choice:not(:disabled)").forEach(button => button.onclick = () => {
      if (session.selected !== null) return;
      session.selected = question.options[Number(button.dataset.index)];
      const isCorrect = session.selected === question.meaning;
      if (typeof session.score !== "number") session.score = session.correct;
      if (isCorrect) { session.correct++; session.score++; }
      else session.wrong.push({ word: question.word, meaning: question.meaning });
      Quiz.record(state.progress, Quiz.progressKey(question), isCorrect);
      if (!isCorrect) {
        Quiz.recordMistake(state.mistakes, mistakeQuestion(question));
      }
      updateCursor(session, question);
      save();
      renderQuestion();
    });
    const next = document.getElementById("next");
    if (next) next.onclick = () => { session.index++; session.selected = null; save(); renderQuestion(); };
    if (!storageAvailable) app.insertAdjacentHTML("afterbegin", '<div id="storage-warning" class="notice error">无法保存进度：请检查浏览器存储空间或隐私设置。</div>');
  }
  function renderVerbQuestion(session, question) {
    const stage = session.verbStage || "past";
    const isPast = stage === "past";
    const forms = isPast ? question.past : question.pastParticiple;
    const options = isPast ? question.pastOptions : question.participleOptions;
    const answer = Quiz.verbForm(forms);
    const answered = session.selected !== null;
    const correct = session.selected === answer;
    const pronunciation = question.pronunciations?.[question.word] || "";
    const progress = (session.index + (isPast ? 0 : 0.5) + (answered ? 0.5 : 0)) * 100 / session.questions.length;
    app.innerHTML = `
      <div class="quiz-head"><button class="back" id="home">← 返回</button><span>${session.mode === "sequence" ? "顺序练习" : "随机练习"}</span>${mistakeButton(session, question)}<b>${session.index + 1} <small>/ ${session.questions.length}</small></b></div>
      <div class="progress"><div style="width:${progress}%"></div></div>
      <section class="question">
        <div class="eyebrow">IRREGULAR VERBS · ${isPast ? "1 / 2" : "2 / 2"}</div>
        <h1>${escapeHtml(question.word)}</h1>
        <div class="word-info">${pronunciation ? `美式音标：${escapeHtml(pronunciation)}${pronunciation.includes(",") ? "（多读音，按词义选择）" : ""}` : "美式音标：暂无"}${question.meaning ? " · " + escapeHtml(question.meaning) : ""}</div>
        ${question.page ? `<div class="word-source">手册第 ${escapeHtml(question.page)} 页</div>` : ""}
        <p>请选择${isPast ? "过去式" : "过去分词"}（0.5 分）</p>
        <div class="choices">${options.map((option, i) => {
          let cls = "";
          if (answered && option === answer) cls = "correct";
          else if (answered && option === session.selected) cls = "incorrect";
          return `<button class="choice ${cls}" data-index="${i}" ${answered ? "disabled" : ""}><span class="letter">${"ABCD"[i]}</span><span>${escapeHtml(option)}</span><span class="choice-mark">${cls === "correct" ? "✓" : cls === "incorrect" ? "×" : ""}</span></button>`;
        }).join("")}</div>
        ${answered ? `<div class="feedback ${correct ? "good" : "bad"}"><b>${correct ? "回答正确！" : "再记一次"}</b><span>${correct ? "得 0.5 分。" : "正确答案：" + escapeHtml(answer)}</span></div><button class="primary next" id="next">${isPast ? "选择过去分词" : session.index === session.questions.length - 1 ? "查看成绩" : "下一题"} <span>→</span></button>` : ""}
      </section>`;
    document.getElementById("home").onclick = home;
    bindMistakeButton(session, question);
    app.querySelectorAll(".choice:not(:disabled)").forEach(button => button.onclick = () => {
      if (session.selected !== null) return;
      session.selected = options[Number(button.dataset.index)];
      const isCorrect = session.selected === answer;
      if (typeof session.score !== "number") session.score = session.correct;
      if (isCorrect) session.score += 0.5;
      else {
        Quiz.recordMistake(state.mistakes, question);
        Quiz.record(state.progress, Quiz.progressKey(question), false);
      }
      if (isPast) {
        session.verbPastCorrect = isCorrect;
      } else {
        const fullyCorrect = session.verbPastCorrect && isCorrect;
        if (fullyCorrect) session.correct++;
        else session.wrong.push({
          word: question.word,
          meaning: `过去式：${Quiz.verbForm(question.past)}；过去分词：${Quiz.verbForm(question.pastParticiple)}`
        });
        Quiz.record(state.progress, Quiz.progressKey(question), fullyCorrect);
        updateCursor(session, question);
      }
      save();
      renderQuestion();
    });
    const next = document.getElementById("next");
    if (next) next.onclick = () => {
      if (isPast) session.verbStage = "pastParticiple";
      else { session.index++; session.verbStage = "past"; session.verbPastCorrect = null; }
      session.selected = null;
      save();
      renderQuestion();
    };
    if (!storageAvailable) app.insertAdjacentHTML("afterbegin", '<div id="storage-warning" class="notice error">无法保存进度：请检查浏览器存储空间或隐私设置。</div>');
  }
  function result() {
    shell.classList.remove("quiz-active");
    const session = state.session;
    const hasVerbs = session.questions.some(question => question.kind === "verb");
    const summary = hasVerbs ? `完全答对 ${session.correct} 题 · 有错误 ${session.wrong.length} 题` : `答对 ${session.correct} 题 · 答错 ${session.wrong.length} 题`;
    const earned = session.score ?? session.correct;
    const total = session.questions.length;
    const percentage = Math.round(earned * 1000 / total) / 10;
    const rawScore = total === 100 ? "" : `<p>得 ${earned} / ${total} 题目分</p>`;
    const pool = questionPool(session.scope, session.letter || "");
    const exhausted = session.mode === "sequence" && sequencePosition(session.scope, session.letter || "", pool) >= pool.length;
    app.innerHTML = `<section class="result"><div class="eyebrow">PRACTICE COMPLETE</div><h1>这一组，完成了！</h1><p>${exhausted ? "该组合已全部练习完成，返回首页可重新开始。" : "每一次练习，都算数。"}</p><div class="score">${percentage}<span> / 100 分</span></div>${rawScore}<p>${summary}</p><button class="primary" id="again" ${exhausted ? "disabled" : ""}>${exhausted ? "该组合已完成" : "再练一组"} <span>→</span></button><button class="text-button" id="done">返回首页</button></section>
      ${session.wrong.length ? `<section class="review"><h2>再看看这些词 <small>${session.wrong.length}</small></h2>${session.wrong.map(item => `<div><b>${escapeHtml(item.word)}</b><span>${escapeHtml(item.meaning)}</span></div>`).join("")}</section>` : ""}`;
    document.getElementById("again").onclick = () => start();
    document.getElementById("done").onclick = () => { state.session = null; save(); home(); };
    if (!storageAvailable) app.insertAdjacentHTML("afterbegin", '<div id="storage-warning" class="notice error">无法保存进度：请检查浏览器存储空间或隐私设置。</div>');
  }
  async function init() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed || typeof parsed.progress !== "object" || !("session" in parsed)) throw new Error("保存的数据格式不正确");
        if ("mistakes" in parsed && (!parsed.mistakes || typeof parsed.mistakes !== "object" || Array.isArray(parsed.mistakes))) throw new Error("错题集格式不正确");
        if ("sequenceSessions" in parsed && (!parsed.sequenceSessions || typeof parsed.sequenceSessions !== "object" || Array.isArray(parsed.sequenceSessions))) throw new Error("顺序题组格式不正确");
        state = {
          ...parsed,
          mistakes: parsed.mistakes || {},
          sequenceSessions: parsed.sequenceSessions || {},
          cursors: parsed.cursors || {},
          settings: parsed.settings || { mode: "random", scope: "all" }
        };
        migrateSessions();
        rememberSession();
        if (migratedSessions) save();
      }
    } catch (error) {
      storageAvailable = false;
      console.error("读取学习进度失败", error);
      app.innerHTML = '<div class="notice error">无法读取学习记录。为避免覆盖原有数据，请检查浏览器存储后重试。</div>';
      return;
    }
    try {
      const response = await fetch("./words.json");
      if (!response.ok) throw new Error(`词库加载失败（${response.status}）`);
      words = await response.json();
      if (!Array.isArray(words) || words.length < 100) throw new Error("词库格式错误或词条不足。");
      try {
        const verbResponse = await fetch("./verb.json");
        if (!verbResponse.ok) throw new Error(`HTTP ${verbResponse.status}`);
        const verbData = await verbResponse.json();
        if (!verbData || !Array.isArray(verbData.verbs) || !verbData.verbs.length || verbData.verbs.some(verb =>
          !verb || typeof verb.base !== "string" || !verb.base.trim()
          || !Array.isArray(verb.past) || !verb.past.length || !verb.past.every(form => typeof form === "string" && form)
          || !Array.isArray(verb.pastParticiple) || !verb.pastParticiple.every(form => typeof form === "string" && form))) {
          throw new Error("数据格式错误");
        }
        const loadedVerbs = verbData.verbs.map(verb => ({ ...verb, kind: "verb", id: `verb:${verb.base}`, word: verb.base }));
        if (new Set(loadedVerbs.map(verb => verb.id)).size !== loadedVerbs.length) throw new Error("存在重复词条");
        verbs = loadedVerbs;
      } catch (error) {
        verbLoadError = `不规则动词表加载失败：${error.message}。请检查网络并重新打开页面。`;
        console.error("不规则动词表加载失败", error);
      }
      try {
        const phraseResponse = await fetch("./phrase.json");
        if (!phraseResponse.ok) throw new Error(`HTTP ${phraseResponse.status}`);
        const phraseData = await phraseResponse.json();
        if (!Array.isArray(phraseData) || !phraseData.length || phraseData.some(phrase =>
          !phrase || phrase.kind !== "phrase" || typeof phrase.id !== "string" || !phrase.id.startsWith("phrase-")
          || typeof phrase.word !== "string" || !phrase.word.trim()
          || typeof phrase.meaning !== "string" || !phrase.meaning.trim())) {
          throw new Error("数据格式错误");
        }
        if (new Set(phraseData.map(phrase => phrase.id)).size !== phraseData.length) throw new Error("存在重复词条");
        phrases = phraseData;
      } catch (error) {
        phraseLoadError = `词组库加载失败：${error.message}。请检查网络并重新打开页面。`;
        console.error("词组库加载失败", error);
      }
      wordsById = new Map(words.map(word => [word.id, word]));
      wordsByName = new Map(words.map(word => [word.word.toLowerCase(), word]));
      if (state.session && state.session.index >= state.session.questions.length) result(); else home();
    } catch (error) {
      app.innerHTML = `<div class="notice error">${escapeHtml(error.message)} 请检查网络并重新打开页面。</div>`;
    }
  }
  if ("serviceWorker" in navigator) {
    let hasController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hasController) document.getElementById("update-notice").hidden = false;
      hasController = true;
    });
    document.getElementById("reload-app").onclick = () => location.reload();
    navigator.serviceWorker.register("./sw.js").catch(error => console.error("离线缓存注册失败", error));
  }
  init();
})();
