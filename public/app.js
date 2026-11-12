(() => {
'use strict';

const papers = window.GATE_PAPERS;
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const live = document.querySelector('#live');
const storageKey = 'gate-mock-lab-attempts-v1';
const duration = 3 * 60 * 60 * 1000;
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const statusLabels = {
  unseen: 'Not visited', unanswered: 'Unanswered', answered: 'Answered',
  flagged: 'Marked for review', answeredFlagged: 'Answered and marked'
};
const typeLabels = {mcq: 'Single choice', msq: 'Multiple select', nat: 'Numerical answer'};
const sections = ['Computer Science', 'General Aptitude'];
const icons = window.GATE_ICONS;
let selected = null;
let view = 'library';
let memory = {};
let storageError = false;
let reviewIndex = null;
const scoreRequests = new Set();
const scoreFailures = new Set();
const scoreVersion = 1;
const marksFormat = new Intl.NumberFormat(undefined, {maximumFractionDigits: 2});

const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${icons[name] || ''}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const paperName = p => `Mock Test ${String(p.id).padStart(2, '0')}`;
const button = (action, text, style = 'outline', symbol = '', attrs = '') =>
  `<button type="button" class="btn ${style}" data-action="${action}" ${attrs}>${symbol ? icon(symbol) : ''}${text}</button>`;
const answers = attempt => Object.values(attempt.answers).filter(value => Array.isArray(value) ? value.length : numeric(value)).length;
const numeric = value => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value ?? '').trim()) && Number.isFinite(Number(value));

function readAttempts() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
  } catch {
    storageError = true;
    return {};
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(memory));
  } catch {
    storageError = true;
    live.textContent = 'Browser storage is unavailable. Keep this tab open to preserve your attempt.';
  }
}

function expire() {
  let changed = false;
  for (const attempt of Object.values(memory)) {
    if (attempt.submittedAt || Date.now() < attempt.deadline) continue;
    attempt.submittedAt = attempt.deadline;
    attempt.reason = 'time';
    changed = true;
  }
  if (changed) save();
  return changed;
}

function attemptFor(p = selected) {
  return p && memory[p.id];
}

function completedAttempts(p = selected) {
  const a = attemptFor(p);
  if (!a) return [];
  return a.submittedAt ? [...(a.history || []), a] : (a.history || []);
}

function viewedAttempt() {
  const attempts = completedAttempts();
  return attempts[reviewIndex ?? attempts.length - 1];
}

function timeText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

function top(mode) {
  return `<header class="topbar ${mode === 'exam' ? 'exam-bar' : ''}"><div class="top-inner">
    <div class="brand"><img src="assets/icon.svg" width="30" height="30" alt=""><span>GATE Mock Lab</span></div>
    ${mode === 'exam' ? `<span class="top-title">${paperName(selected)}</span><div class="top-actions">
      ${button('calculator', '<span class="calc-label">Calculator</span>', 'outline calc-button', 'calculator', 'aria-label="Calculator"')}
      <div class="timer" role="timer" aria-label="Time remaining">${icon('timer')}<span id="clock"></span></div>
      ${button('submit', 'Submit', 'primary')}
    </div>` : `<div class="top-meta">${icon('book-open')} <span>Practice workspace</span></div>`}
  </div></header>`;
}

function library() {
  const submitted = papers.filter(p => completedAttempts(p).length).length;
  const active = papers.filter(p => attemptFor(p) && !attemptFor(p).submittedAt);
  const next = active[0] || papers.find(p => !attemptFor(p));
  const completed = submitted === papers.length;
  const featured = next || papers[0];
  const featuredAttempt = attemptFor(featured);
  const inProgress = featuredAttempt && !featuredAttempt.submittedAt;
  const action = inProgress ? 'Resume test' : completed ? 'Review submission' : 'Start mock test';
  app.innerHTML = top('library') + `<main class="wrap">
    <section class="library-intro" aria-labelledby="library-title">
      <div class="library-heading">
        <h1 id="library-title">Mock test library</h1>
        <p>Full-length GATE papers for Computer Science and Engineering.</p>
        <div class="library-progress">
          <div class="progress-copy"><strong>${submitted} of ${papers.length} papers submitted</strong>${active.length ? `<span>${active.length} in progress</span>` : ''}</div>
          <div class="paper-track" role="img" aria-label="${submitted} papers with submissions, ${active.length} in progress, ${papers.filter(p => !attemptFor(p)).length} ready">
            ${papers.map(p => `<span class="${attemptFor(p)?.submittedAt ? 'done' : attemptFor(p) ? 'active' : ''}"></span>`).join('')}
          </div>
        </div>
      </div>
      <div class="featured-paper">
        <div class="paper-state"><span>${inProgress ? 'In progress' : completed ? 'Submitted' : 'Next paper'}</span>
          ${inProgress ? `<span class="resume-time">${icon('timer')} <span id="resume-clock">${timeText(featuredAttempt.deadline - Date.now())}</span></span>` : ''}</div>
        <h2>${paperName(featured)}</h2>
        <ul class="paper-specs" aria-label="Paper details"><li>${featured.questions.length} questions</li><li>3 hours</li><li>${featured.marks} marks</li></ul>
        <div class="featured-actions">
          ${button('open', action, 'on-blue', '', `data-id="${featured.id}"`)}
          ${inProgress ? `<span>${answers(featuredAttempt)} answered</span>` : ''}
        </div>
      </div>
    </section>
    <section class="paper-index" aria-labelledby="papers-heading">
      <div class="section-heading"><h2 id="papers-heading">All practice papers</h2><p>${papers.length} papers</p></div>
      <ul class="paper-list">${papers.map(p => {
        const a = attemptFor(p);
        const results = completedAttempts(p);
        const lastScore = results.at(-1)?.score;
        const action = a?.submittedAt ? 'Review' : a ? 'Resume' : 'Start';
        return `<li class="paper-row ${a && !a.submittedAt ? 'paper-active' : ''}">
          <div class="paper-info"><h3>${paperName(p)}</h3><p><span>${p.questions.length} questions</span><span>${p.marks} marks</span>${a ? `<span class="row-state ${a.submittedAt ? 'done' : 'active'}">${a.submittedAt ? 'Submitted' : 'In progress'}</span>` : ''}${lastScore?.version === scoreVersion ? `<span>Last score ${marksFormat.format((lastScore.earnedThirds - lastScore.deductedThirds) / 3)}/${p.marks}</span>` : ''}</p></div>
          <div class="paper-row-actions">
            ${a?.submittedAt ? button('retake', 'Retake', 'outline', '', `data-id="${p.id}" aria-label="Retake ${paperName(p)}"`) : ''}
            ${a && !a.submittedAt && results.length ? button('history', 'Results', 'paper-action', '', `data-id="${p.id}" aria-label="Results for ${paperName(p)}"`) : ''}
            ${button('open', action, 'paper-action', '', `data-id="${p.id}" aria-label="${action} ${paperName(p)}"`)}
          </div>
        </li>`;
      }).join('')}</ul>
    </section>
    <p class="footer-note">${icon('hard-drive')} ${storageError ? 'Browser storage is unavailable. Keep this tab open.' : 'Attempts are saved in this browser.'}</p>
  </main>`;
}

function htmlFor(blocks) {
  return blocks.map(block => {
    if (block.svg) return `<figure>${block.svg}</figure>`;
    if (block.table) return `<div class="table-scroll"><table class="data-table"><thead><tr>${block.table[0].map(cell => `<th scope="col">${escape(cell)}</th>`).join('')}</tr></thead><tbody>${block.table.slice(1).map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    if (block.code) return `<pre><code>${escape(block.code)}</code></pre>`;
    if (block.math) return `<div class="math" data-display="1" data-tex="${escape(block.math)}">${escape(block.math)}</div>`;
    return `<p>${String(block.text).split(/(\\\([\s\S]*?\\\))/g).map(part => part.startsWith('\\(') ?
      `<span class="math" data-tex="${escape(part.slice(2,-2))}">${escape(part.slice(2,-2))}</span>` : escape(part)).join('')}</p>`;
  }).join('');
}

function renderMath(root = app) {
  for (const element of root.querySelectorAll('[data-tex]')) {
    if (window.katex) katex.render(element.dataset.tex, element, {displayMode: !!element.dataset.display, throwOnError: false, trust: false});
    element.removeAttribute('data-tex');
  }
}

function tileStatus(a, index) {
  const value = a.answers[index];
  const answered = Array.isArray(value) ? value.length > 0 : numeric(value);
  if (a.flags[index]) return answered ? 'answeredFlagged' : 'flagged';
  return answered ? 'answered' : a.visited[index] ? 'unanswered' : 'unseen';
}

function paletteGrid(a, section, statuses) {
  return `<div class="palette">${selected.questions.map((q, index) => q.section !== section ? '' :
    `<button type="button" class="tile ${statuses[index]} ${a.index === index ? 'current' : ''}" data-action="jump" data-id="${index}" aria-label="Question ${index + 1}, ${statusLabels[statuses[index]]}" ${a.index === index ? 'aria-current="true"' : ''}>${index + 1}</button>`).join('')}</div>`;
}

function palette(section = selected.questions[attemptFor().index].section, mobile = false) {
  const a = attemptFor();
  const statuses = selected.questions.map((_, index) => tileStatus(a, index));
  return `${mobile ? '' : '<h2>Question palette</h2>'}
    <p class="panel-progress"><strong>${answers(a)}</strong> of ${selected.questions.length} answered</p>
    <div class="palette-section">${mobile ? '' : `<h3>${sections[section]}</h3>`}${paletteGrid(a, section, statuses)}</div>
    <ul class="legend" aria-label="Whole paper status">${Object.entries(statusLabels).map(([key, label]) => `<li><span class="dot ${key}"></span>${label}<span class="legend-num">${statuses.filter(s => s === key).length}</span></li>`).join('')}</ul>
    ${mobile ? '' : `<div class="panel-bottom">${button('home', 'Return to library', 'subtle', 'arrow-left')}</div>`}`;
}

function exam() {
  const a = attemptFor();
  const q = selected.questions[a.index];
  const current = a.answers[a.index];
  const marked = Boolean(a.flags[a.index]);
  const isLast = a.index === selected.questions.length - 1;
  const natInput = q.kind === 'nat' ? `<div class="nat"><label for="nat">Your numerical answer</label>
    <input id="nat" type="text" inputmode="decimal" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Enter a number" value="${escape(current ?? '')}" aria-describedby="number-note">
    <span id="number-note">${current && !numeric(current) ? 'Enter a valid number to count this response.' : 'Use a decimal point for fractions.'}</span></div>` : '';
  app.innerHTML = top('exam') + `<main class="exam-shell">
    <section class="question-card" aria-labelledby="q-heading">
      <nav class="section-tabs" aria-label="Paper sections">${sections.map((name, section) =>
        `<button class="tab" type="button" aria-pressed="${q.section === section}" data-action="section" data-id="${section}">${name}</button>`).join('')}</nav>
      <div class="question-content">
        <div class="q-meta"><h1 id="q-heading" tabindex="-1">Question ${a.index + 1}</h1><span class="q-type">${typeLabels[q.kind]}</span><span class="q-marks">${q.marks} ${q.marks === 1 ? 'mark' : 'marks'}</span>
          ${marked ? '<span class="q-flag">Marked for review</span>' : ''}
        </div>
        <div class="question-body">${htmlFor(q.prompt)}</div>
        ${q.options.length ? `<div class="options" role="group" aria-label="Answer options">${q.options.map((option, index) => `<label class="option">
          <input type="${q.kind === 'msq' ? 'checkbox' : 'radio'}" name="choice" value="${index}" ${current?.includes(index) ? 'checked' : ''}>
          <span class="letter" aria-hidden="true">${letters[index]}</span><div class="option-body">${htmlFor(option)}</div></label>`).join('')}</div>` : natInput}
        <div class="response-actions">
          ${button('flag',marked ? 'Unmark review' : 'Mark for review','subtle review-toggle','flag',`aria-pressed="${marked}"`)}
          ${button('clear','Clear response','subtle')}
        </div>
      </div>
      <div class="toolbar" aria-label="Question navigation">
        ${button('previous','<span>Previous</span>','outline previous','chevron-left',`aria-label="Previous question" ${a.index === 0 ? 'disabled' : ''}`)}
        ${button('palette','Questions','outline mobile-palette','clipboard-list','aria-haspopup="dialog" aria-controls="modal"')}
        <span class="question-position">${a.index + 1} of ${selected.questions.length}</span>
        ${button(isLast ? 'submit' : 'next',isLast ? 'Review & submit' : 'Save & next','primary next-button','arrow-right')}
      </div>
    </section>
    <aside class="panel" id="palette">${palette()}</aside>
  </main>`;
  renderMath();
  updateClock();
}

function scoreKey(p, a) {
  return `${p.id}:${a.startedAt}`;
}

function scoreContent(a) {
  const score = a.score;
  if (score?.version === scoreVersion) {
    const total = marksFormat.format((score.earnedThirds - score.deductedThirds) / 3);
    const earned = marksFormat.format(score.earnedThirds / 3);
    const deductions = marksFormat.format(score.deductedThirds / 3);
    return `<div class="score-value"><strong>${total}</strong><span>/ ${score.maxMarks} marks</span></div>
      <p class="score-breakdown">${earned} earned · ${deductions} deducted${score.creditedMarks ? ` · includes ${score.creditedMarks} awarded by the report` : ''}</p>
      <p class="score-breakdown">${score.correct} correct · ${score.incorrect} incorrect</p>
      ${score.ungradedMarks ? `<p class="score-breakdown">${score.ungradedMarks} ${score.ungradedMarks === 1 ? 'mark' : 'marks'} excluded because the report’s key is inconsistent.</p>` : ''}`;
  }
  if (location.protocol === 'file:') return '<p>Open the hosted app to estimate a score.</p>';
  if (scoreFailures.has(scoreKey(selected,a))) {
    return `<p>The score could not be calculated right now. Your submission is saved.</p>${button('retry-score','Retry score','outline')}`;
  }
  return '<p>Calculating your marks…</p>';
}

async function requestScore(p, a) {
  const key = scoreKey(p,a);
  if (location.protocol === 'file:' || a.score?.version === scoreVersion ||
      scoreRequests.has(key) || scoreFailures.has(key)) return;
  scoreRequests.add(key);
  try {
    const responses = p.questions.map((q, index) => {
      const value = a.answers[index];
      if (q.kind === 'nat') return numeric(value) ? Number(value) : null;
      return Array.isArray(value) && value.length ? value : null;
    });
    const response = await fetch('/api/score', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({paper:p.id, responses}),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error('Score request failed');
    const score = await response.json();
    const fields = ['earnedThirds','deductedThirds','maxMarks','correct','incorrect','creditedMarks','ungradedMarks'];
    if (score?.version !== scoreVersion || score.maxMarks !== p.marks ||
        fields.some(field => !Number.isSafeInteger(score[field]) || score[field] < 0)) {
      throw new Error('Invalid score result');
    }
    const stored = completedAttempts(p).find(attempt => attempt.startedAt === a.startedAt);
    if (stored) {
      stored.score = score;
      save();
    }
  } catch {
    scoreFailures.add(key);
  } finally {
    scoreRequests.delete(key);
    if (view === 'review' && selected?.id === p.id && viewedAttempt()?.startedAt === a.startedAt) {
      document.querySelector('#score-result').innerHTML = scoreContent(viewedAttempt());
    } else if (view === 'library' && !modal.open) {
      library();
    }
  }
}

function review() {
  const attempts = completedAttempts();
  const a = viewedAttempt();
  if (!a) {
    openPaper(selected.id);
    return;
  }
  const total = selected.questions.length;
  const active = !attemptFor().submittedAt;
  const currentIndex = reviewIndex ?? attempts.length - 1;
  const dateFormat = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
  app.innerHTML = top('review') + `<main class="wrap review-shell">
    <div class="heading"><h1>${paperName(selected)}</h1>
    <p>${a.reason === 'time' ? 'The time limit expired and your attempt was submitted.' : 'Your attempt was submitted.'}</p></div>
    ${attempts.length > 1 ? `<div class="attempt-select"><label for="attempt-history">Attempt</label>
      <select id="attempt-history">${attempts.map((attempt,index) => `<option value="${index}" ${currentIndex === index ? 'selected' : ''}>Attempt ${index+1} · ${escape(dateFormat.format(attempt.submittedAt))}</option>`).reverse().join('')}</select></div>` : ''}
    <section class="score-panel" aria-labelledby="score-heading"><h2 id="score-heading">Estimated score</h2>
      <div id="score-result" aria-live="polite">${scoreContent(a)}</div></section>
    <section class="review-card"><h2>Attempt summary</h2><div class="metrics">
      <div><strong>${answers(a)} / ${total}</strong><span>Answered</span></div>
      <div><strong>${total - answers(a)}</strong><span>Unanswered</span></div>
      <div><strong>${timeText(a.submittedAt - a.startedAt)}</strong><span>Time used</span></div>
    </div></section>
    <div class="review-actions">${button('home','Back to library','outline','arrow-left')}
      ${active ? button('open','Resume test','primary','',`data-id="${selected.id}"`) : button('retake','Retake test','primary','rotate-ccw',`data-id="${selected.id}"`)}</div>
    <section class="review-card"><h2>Your responses</h2><div class="review-list">${selected.questions.map((q,index) => {
      const v = a.answers[index];
      const response = Array.isArray(v) && v.length ? v.map(i => letters[i]).join(', ') : numeric(v) ? escape(v) : 'Unanswered';
      return `<details class="review-row"><summary>Question ${index + 1} <span>${response}</span></summary>
        <div class="question-body">${htmlFor(q.prompt)}</div>
        ${q.options.length ? `<ol type="A">${q.options.map((option, i) => `<li class="${v?.includes(i) ? 'selected' : ''}">${htmlFor(option)}</li>`).join('')}</ol>` : ''}</details>`;
    }).join('')}</div></section>
  </main>`;
  for (const row of app.querySelectorAll('details')) row.addEventListener('toggle', () => {
    if (row.open) renderMath(row);
  });
  requestScore(selected,a);
}

function updateClock() {
  const resumeClock = document.querySelector('#resume-clock');
  if (resumeClock && view === 'library') {
    const active = papers.find(p => attemptFor(p) && !attemptFor(p).submittedAt);
    if (active) resumeClock.textContent = timeText(attemptFor(active).deadline - Date.now());
  }
  const clock = document.querySelector('#clock');
  if (!clock || view !== 'exam') return;
  const ms = attemptFor().deadline - Date.now();
  clock.textContent = timeText(ms);
  clock.parentElement.classList.toggle('warn', ms <= 15 * 60000);
  clock.parentElement.classList.toggle('urgent', ms <= 5 * 60000);
}

function syncTime() {
  const changed = expire();
  if (view === 'exam' && attemptFor()?.submittedAt) {
    if (modal.open) modal.close();
    view = 'review';
    reviewIndex = null;
    live.textContent = 'Time expired. Your exam was submitted.';
    review();
    return false;
  }
  if (view === 'library' && changed) library();
  updateClock();
  return true;
}

function dialog(title, body, footer, variant = '') {
  if (modal.open) modal.close();
  modal.className = variant;
  modal.innerHTML = `<h2 id="dialog-title">${title}</h2>${body}<div class="dialog-actions">${footer}</div>`;
  modal.showModal();
}

function openPalette() {
  const section = selected.questions[attemptFor().index].section;
  const tabs = `<nav class="section-tabs" aria-label="Question palette sections">${sections.map((name, index) =>
    `<button type="button" class="tab" data-action="palette-section" data-id="${index}" aria-pressed="${index === section}" ${index === section ? 'autofocus' : ''}>${name}</button>`).join('')}</nav>`;
  dialog('Question palette', tabs + `<div class="palette-scroll">${palette(section,true)}</div>`,
    button('home', 'Return to library', 'subtle', 'arrow-left') + button('close', 'Close', 'primary'), 'palette-dialog');
}

function switchPaletteSection(section) {
  for (const tab of modal.querySelectorAll('[data-action="palette-section"]')) {
    tab.setAttribute('aria-pressed', Number(tab.dataset.id) === section);
  }
  const scroll = modal.querySelector('.palette-scroll');
  scroll.innerHTML = palette(section,true);
  scroll.scrollTop = 0;
}

function openPaper(id) {
  selected = papers.find(p => p.id === id);
  reviewIndex = null;
  const a = attemptFor();
  if (!a) {
    instructions(false);
    return;
  }
  view = a.submittedAt ? 'review' : 'exam';
  view === 'review' ? review() : exam();
  window.scrollTo(0,0);
}

function instructions(retake) {
  dialog(paperName(selected), `<p>${selected.questions.length} questions · ${selected.marks} marks · 3 hours</p>
    <ul><li>The timer starts when you begin and keeps running if you leave or refresh.</li>
    <li>You can submit early. At zero, your saved responses are submitted automatically.</li>
    <li>Select an option or enter a number to save your response.</li></ul>
    ${retake ? '<p>This starts a fresh three-hour attempt. Your earlier submissions stay in your results.</p>' : ''}`,
    button('close','Cancel') + button('begin',retake ? 'Begin retake' : 'Begin test','primary','play'));
}

function begin() {
  modal.close();
  const previous = attemptFor();
  if (previous && !previous.submittedAt) {
    openPaper(selected.id);
    return;
  }
  const now = previous ? Math.max(Date.now(), previous.startedAt + 1) : Date.now();
  const {history = [], ...submitted} = previous || {};
  memory[selected.id] = {
    startedAt: now,
    deadline: now + duration, index: 0, answers: {}, visited: {0: true}, flags: {},
    history: previous ? [...history, submitted] : history
  };
  save();
  view = 'exam';
  exam();
  window.scrollTo(0,0);
}

function go(index) {
  if (index < 0 || index >= selected.questions.length) return;
  const a = attemptFor();
  a.index = index;
  a.visited[index] = true;
  save();
  exam();
  document.querySelector('#q-heading').focus({preventScroll:true});
  window.scrollTo(0,0);
}

function submitDialog() {
  const a = attemptFor();
  const answered = answers(a);
  dialog('Submit this test?', `<p>You answered <strong>${answered} of ${selected.questions.length}</strong> questions. Your responses will be locked after submission.</p>`,
    button('close','Keep working') + button('confirm-submit','Submit test','primary','send'));
}

function finish() {
  if (!syncTime()) return;
  const a = attemptFor();
  a.submittedAt = Date.now();
  a.reason = 'manual';
  save();
  modal.close();
  view = 'review';
  reviewIndex = null;
  review();
  window.scrollTo(0,0);
}

function calculate(source) {
  const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z]+|[+*/^()%-]/gi) || [];
  if (tokens.join('') !== source.replace(/\s+/g, '') || tokens.length > 100) throw Error();
  let i = 0;
  const functions = {sqrt:Math.sqrt, ln:Math.log, log:Math.log10, sin:Math.sin, cos:Math.cos, tan:Math.tan, abs:Math.abs};
  function atom() {
    const token = tokens[i++];
    if (token === '+') return unary();
    if (token === '-') return -unary();
    if (token === '(') {
      const value = sum();
      if (tokens[i++] !== ')') throw Error();
      return value;
    }
    if (token === 'pi') return Math.PI;
    if (token === 'e') return Math.E;
    if (Object.hasOwn(functions, token) && tokens[i] === '(') return functions[token](atom());
    if (numeric(token)) return Number(token);
    throw Error();
  }
  function unary() {
    const value = atom();
    if (tokens[i] === '^') {
      i++;
      return value ** unary();
    }
    return value;
  }
  function product() {
    let value = unary();
    while (['*','/','%'].includes(tokens[i])) {
      const operator = tokens[i++];
      const right = unary();
      value = operator === '*' ? value * right : operator === '/' ? value / right : value % right;
    }
    return value;
  }
  function sum() {
    let value = product();
    while (['+','-'].includes(tokens[i])) value += (tokens[i++] === '+' ? 1 : -1) * product();
    return value;
  }
  const value = sum();
  if (i !== tokens.length || !Number.isFinite(value)) throw Error();
  return Number(value.toPrecision(13));
}

function calculator() {
  const keys = ['sin(', 'cos(', 'tan(', 'sqrt(', '^', 'log(', 'ln(', '(', ')', 'pi',
    '7','8','9','/','AC','4','5','6','*','⌫','1','2','3','-','e','0','.','%','+','='];
  dialog('Scientific calculator', `<p>Trigonometric functions use radians. % gives the remainder.</p>
    <label for="expression" class="sr-only">Expression</label>
    <input class="calc-display" id="expression" maxlength="180" type="text" autocomplete="off" placeholder="Enter an expression">
    <div class="calc-grid">${keys.map(key => button('calc-key',key,key === '=' ? 'primary' : 'outline','',`data-key="${key}"`)).join('')}</div>
    <p class="calc-output" id="calc-result" aria-live="polite"></p>`, button('close','Close'));
  const input = modal.querySelector('#expression');
  input.focus();
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      calcKey('=');
    }
  });
}

function calcKey(key) {
  const input = modal.querySelector('#expression');
  const result = modal.querySelector('#calc-result');
  if (key === '=') {
    try { result.textContent = String(calculate(input.value.toLowerCase())); }
    catch { result.textContent = 'Check the expression.'; }
  } else if (key === 'AC') {
    input.value = '';
    result.textContent = '';
  } else {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (key === '⌫') input.setRangeText('', start === end ? Math.max(0,start-1) : start, end, 'end');
    else input.setRangeText(key, start, end, 'end');
  }
  input.focus();
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled || !syncTime()) return;
  const a = attemptFor();
  const id = Number(control.dataset.id);
  switch (control.dataset.action) {
    case 'open': openPaper(id); break;
    case 'close': modal.close(); break;
    case 'begin': begin(); break;
    case 'retake': {
      const paper = papers.find(p => p.id === id);
      if (!paper || !attemptFor(paper)?.submittedAt) break;
      selected = paper;
      instructions(true);
      break;
    }
    case 'history':
      selected = papers.find(p => p.id === id);
      reviewIndex = null;
      view = 'review';
      review();
      window.scrollTo(0,0);
      break;
    case 'retry-score': {
      const attempt = viewedAttempt();
      scoreFailures.delete(scoreKey(selected,attempt));
      document.querySelector('#score-result').innerHTML = scoreContent(attempt);
      requestScore(selected,attempt);
      break;
    }
    case 'submit': submitDialog(); break;
    case 'confirm-submit': finish(); break;
    case 'calculator': calculator(); break;
    case 'calc-key': calcKey(control.dataset.key); break;
    case 'home':
      if (modal.open) modal.close();
      view = 'library';
      selected = null;
      library();
      window.scrollTo(0,0);
      break;
    case 'palette': openPalette(); break;
    case 'palette-section': switchPaletteSection(id); break;
    case 'jump':
      if (modal.open) modal.close();
      go(id);
      break;
    case 'previous': go(a.index - 1); break;
    case 'next': go(a.index + 1); break;
    case 'section': {
      if (selected.questions[a.index].section === id) break;
      const last = selected.questions.findLastIndex((q, i) => q.section === id && a.visited[i]);
      go(last < 0 ? selected.questions.findIndex(q => q.section === id) : last);
      break;
    }
    case 'flag':
      a.flags[a.index] = !a.flags[a.index];
      save();
      exam();
      document.querySelector('[data-action="flag"]').focus({preventScroll:true});
      break;
    case 'clear':
      delete a.answers[a.index];
      save();
      exam();
      document.querySelector('[data-action="clear"]').focus({preventScroll:true});
      break;
  }
});

app.addEventListener('change', event => {
  if (view !== 'review' || event.target.id !== 'attempt-history') return;
  reviewIndex = Number(event.target.value);
  review();
  document.querySelector('#attempt-history').focus({preventScroll:true});
});

app.addEventListener('input', event => {
  if (view !== 'exam' || !syncTime()) return;
  const a = attemptFor();
  if (event.target.id === 'nat') {
    a.answers[a.index] = event.target.value;
    document.querySelector('#number-note').textContent = event.target.value && !numeric(event.target.value)
      ? 'Enter a valid number to count this response.' : 'Use a decimal point for fractions.';
  } else if (event.target.name === 'choice') {
    a.answers[a.index] = [...app.querySelectorAll('[name="choice"]:checked')].map(input => Number(input.value));
  } else return;
  save();
  document.querySelector('#palette').innerHTML = palette();
});

memory = readAttempts();
expire();
library();
window.setInterval(syncTime, 250);
document.addEventListener('visibilitychange', syncTime);
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  memory = readAttempts();
  if (view === 'exam' && !attemptFor()) {
    if (modal.open) modal.close();
    view = 'library';
    selected = null;
    library();
  } else if (syncTime()) {
    if (view === 'exam') exam();
    if (view === 'library') library();
    if (view === 'review') {
      if (!viewedAttempt()) reviewIndex = null;
      review();
    }
  }
});
})();
