import { getCategory, isSeedRecipe, hasOverride } from '../data.js';
import { addRecent, getChecked, setChecked, deleteUserRecipe, saveUserRecipe, saveOverride, deleteOverride } from '../storage.js';
import { escapeHtml, formatMinutes, formatNumber, plural, scaleAmount } from '../utils.js';
import { measureHint } from '../measures.js';
import { categoryIconHtml, favButtonHtml, imageSrc } from '../components.js';
import { wakeLockSupported, setWakeLock, isActive as wakeLockActive } from '../wakelock.js';
import { editFormHtml, editBarHtml, viewBarHtml, handleRowClick, readEditForm } from './recipe-edit.js';
import { prepareContribution, copyText } from '../contribute.js';

const MIN_SERVINGS = 1;
const MAX_SERVINGS = 20;
const DIFFICULTY_LABELS = { easy: 'Легка', medium: 'Середня', hard: 'Складна' };

const container = document.getElementById('view-recipe');
let current = null;
let servings = null;
let editing = false;
let callbacks = {};

function amountText(ingredient, factor) {
  if (ingredient.amount === null) return null;
  const min = scaleAmount(ingredient.amount, factor, ingredient.unit);
  const max = ingredient.amountMax !== null ? scaleAmount(ingredient.amountMax, factor, ingredient.unit) : null;
  const value = max !== null && max !== min ? `${formatNumber(min)}–${formatNumber(max)}` : formatNumber(min);
  return { text: `${value}${ingredient.unit ? ' ' + ingredient.unit : ''}`, hint: measureHint(ingredient.name, ingredient.unit, min, max) };
}

function ingredientsHtml() {
  const factor = current.servings && servings ? servings / current.servings : 1;
  const checked = new Set(getChecked(current.id));
  return current.ingredients.map((ing, i) => {
    const id = `ing-${i}`;
    const amount = amountText(ing, factor);
    return `<li class="ingredient">
      <input type="checkbox" id="${id}" data-ing="${i}" ${checked.has(i) ? 'checked' : ''}>
      <label for="${id}">
        <span class="ingredient__name">${escapeHtml(ing.name)}</span>
        ${amount ? `<span class="ingredient__amount">${escapeHtml(amount.text)}${amount.hint ? ` <span class="ingredient__hint">(${escapeHtml(amount.hint)})</span>` : ''}</span>` : ''}
        ${ing.note ? `<span class="ingredient__note">${escapeHtml(ing.note)}</span>` : ''}
      </label>
    </li>`;
  }).join('');
}

function paramsHtml(step) {
  const rows = [];
  if (step.mode) rows.push(['Режим', step.mode]);
  if (step.pressure) rows.push(['Тиск', step.pressure]);
  if (step.temperature) rows.push([step.mode === 'Sear/Sauté' ? 'Рівень' : 'Температура', step.temperature]);
  if (step.minutes !== null && step.mode) rows.push(['Час', formatMinutes(step.minutes, step.minutesMax)]);
  if (step.valve) rows.push(['Клапан', step.valve]);
  if (!rows.length) return '';
  return `<dl class="params" aria-label="Параметри мультиварки">${rows
    .map(([k, v]) => `<div class="params__item"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('')}</dl>`;
}

function stepsHtml() {
  let lastStage = null;
  let html = '';
  let open = false;
  current.steps.forEach((step, i) => {
    if (step.stage !== lastStage) {
      if (open) html += '</ol>';
      if (step.stage) html += `<h3 class="stage-title">${escapeHtml(step.stage)}</h3>`;
      html += `<ol class="steps" role="list" start="${i + 1}">`;
      open = true;
      lastStage = step.stage;
    }
    html += `<li class="step" data-n="${i + 1}">
      <div class="step__body">
        <p class="step__text">${escapeHtml(step.text)}</p>
        ${paramsHtml(step)}
        ${step.note ? `<p class="step__note">${escapeHtml(step.note)}</p>` : ''}
      </div>
    </li>`;
  });
  if (open) html += '</ol>';
  return html;
}

function render() {
  const r = current;
  const category = getCategory(r.category);
  const facts = [];
  if (r.prepMinutes) facts.push(['Підготовка', formatMinutes(r.prepMinutes)]);
  if (r.cookMinutes) facts.push(['Готування', `≈ ${formatMinutes(r.cookMinutes)}`]);
  if (r.servings) facts.push(['Порцій', String(r.servings)]);
  if (DIFFICULTY_LABELS[r.difficulty]) facts.push(['Складність', DIFFICULTY_LABELS[r.difficulty]]);

  container.innerHTML = `
    <a class="btn btn--ghost back-link" href="#/"><span aria-hidden="true">←</span> До рецептів</a>
    <header class="recipe__header">
      <div class="recipe__media"><img src="${escapeHtml(imageSrc(r))}" alt="" width="800" height="500"></div>
      <div class="recipe__intro">
        ${category ? `<p class="card__category">${categoryIconHtml(category)} ${escapeHtml(category.name)}</p>` : ''}
        <h1 id="recipe-title" class="page-title" tabindex="-1">${escapeHtml(r.title)}</h1>
        ${r.description ? `<p class="recipe__desc">${escapeHtml(r.description)}</p>` : ''}
        ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>` : ''}
        <div class="recipe__actions">
          <span data-fav-slot>${favButtonHtml(r, { labelled: true })}</span>
          ${wakeLockSupported ? `<button id="btn-wakelock" class="btn btn--ghost" type="button" aria-pressed="${wakeLockActive()}">
            <span aria-hidden="true">💡</span> Не вимикати екран</button>` : ''}
          ${r.userAdded || hasOverride(r.id) ? `<button id="btn-contribute" class="btn btn--ghost" type="button" aria-controls="contribute-panel">
            <span aria-hidden="true">📤</span> Скопіювати до книги</button>` : ''}
          ${r.userAdded ? '<button id="btn-delete" class="btn btn--danger" type="button">Видалити рецепт</button>' : ''}
        </div>
      </div>
    </header>
    ${r.userAdded || hasOverride(r.id) ? '<section id="contribute-panel" class="panel contribute hidden" aria-labelledby="contribute-title" aria-live="polite"></section>' : ''}

    <div class="recipe__columns">
      <section class="panel" aria-labelledby="ingredients-title">
        <div class="panel__head">
          <h2 id="ingredients-title" class="section__title">Інгредієнти</h2>
          ${r.servings ? `<div class="servings" role="group" aria-label="Кількість порцій">
            <button class="btn btn--icon" type="button" data-servings="-1" aria-label="Менше порцій" ${servings <= MIN_SERVINGS ? 'disabled' : ''}>−</button>
            <output id="servings-value" class="servings__value" aria-live="polite">${servings} ${plural(servings, ['порція', 'порції', 'порцій'])}</output>
            <button class="btn btn--icon" type="button" data-servings="1" aria-label="Більше порцій" ${servings >= MAX_SERVINGS ? 'disabled' : ''}>+</button>
          </div>` : ''}
        </div>
        <ul id="ingredient-list" class="ingredients" role="list">${ingredientsHtml()}</ul>
        <button id="btn-reset-checks" class="btn btn--ghost btn--small" type="button">Зняти всі позначки</button>
      </section>

      <section class="panel" aria-labelledby="steps-title">
        <h2 id="steps-title" class="section__title">Приготування</h2>
        ${stepsHtml()}
      </section>
    </div>

    ${r.tips.length ? `<section class="panel tips" aria-labelledby="tips-title">
      <h2 id="tips-title" class="section__title"><span aria-hidden="true">💡</span> Поради</h2>
      <ul>${r.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
    </section>` : ''}
    ${viewBarHtml()}`;
}

function renderEdit() {
  container.innerHTML = `
    <a class="btn btn--ghost back-link" href="#/recipe/${encodeURIComponent(current.id)}" data-edit-cancel><span aria-hidden="true">←</span> До рецепта</a>
    ${editFormHtml(current)}
    ${editBarHtml({ canReset: hasOverride(current.id) })}`;
  container.querySelector('#recipe-title').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function startEdit() {
  editing = true;
  if (wakeLockActive()) setWakeLock(false);
  renderEdit();
}

function exitEdit(focusSelector) {
  editing = false;
  render();
  container.querySelector(focusSelector || '#recipe-title')?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function submitEdit() {
  const form = container.querySelector('#edit-form');
  const errorBox = container.querySelector('#edit-error');
  const result = readEditForm(form, current);
  if (result.error) {
    errorBox.textContent = result.error;
    errorBox.classList.remove('hidden');
    result.field?.focus();
    return;
  }
  const saved = isSeedRecipe(current.id) ? saveOverride(result.recipe) : saveUserRecipe({ ...result.recipe, userAdded: true });
  if (!saved) {
    errorBox.textContent = 'Не вдалося зберегти: сховище браузера переповнене або недоступне.';
    errorBox.classList.remove('hidden');
    return;
  }
  current = result.recipe;
  servings = current.servings;
  setChecked(current.id, []);
  exitEdit();
  callbacks.onSaved?.(current);
}

function cancelEdit() {
  if (!confirmLeaveEdit()) return;
  exitEdit('[data-edit-start]');
}

function resetToOriginal() {
  if (!window.confirm(`Повернути початкову версію рецепта «${current.title}»? Усі ваші правки буде втрачено.`)) return;
  deleteOverride(current.id);
  editing = false;
  callbacks.onReset?.(current.id);
}

function updateServings(delta, pressed) {
  servings = Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, servings + delta));
  container.querySelector('#ingredient-list').innerHTML = ingredientsHtml();
  container.querySelector('#servings-value').textContent = `${servings} ${plural(servings, ['порція', 'порції', 'порцій'])}`;
  const [minus, plus] = container.querySelectorAll('[data-servings]');
  minus.disabled = servings <= MIN_SERVINGS;
  plus.disabled = servings >= MAX_SERVINGS;
  // A disabled button drops focus to <body>; move it to the opposite button instead.
  if (pressed?.disabled) (pressed === minus ? plus : minus).focus();
}

function saveChecks() {
  const indexes = [...container.querySelectorAll('[data-ing]:checked')].map((c) => Number(c.dataset.ing));
  setChecked(current.id, indexes);
}

async function showContribution() {
  const panel = container.querySelector('#contribute-panel');
  const { json, filename, url, prefilled, isEdit } = prepareContribution(current);
  const copied = await copyText(json);
  const file = `<code>data/recipes/${escapeHtml(filename)}</code>`;
  panel.innerHTML = `
    <h2 id="contribute-title" class="section__title">Скопіювати до книги</h2>
    <p class="contribute__status">${copied
      ? 'Текст рецепта (JSON) скопійовано в буфер обміну.'
      : 'Не вдалося скопіювати автоматично. Скопіюйте текст рецепта з поля «Показати JSON» нижче.'}</p>
    <ol class="contribute__steps">
      <li>Відкрийте GitHub (потрібен акаунт):
        <a class="btn btn--primary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
          Відкрити GitHub <span aria-hidden="true">↗</span><span class="visually-hidden"> (у новій вкладці)</span></a></li>
        <li>${isEdit
        ? `Відкриється наявний файл ${file}. Виділіть увесь текст (Ctrl+A) і вставте скопійований JSON.`
        : prefilled
          ? `Файл ${file} уже заповнено. Перевірте вміст.`
          : `Вставте скопійований текст у поле файлу ${file}.`}</li>
      <li>Натисніть «Commit changes…», виберіть створення нової гілки та pull request («Propose changes»). Якщо ви не власник репозиторію, GitHub сам створить вашу копію (fork).</li>
      <li>Рецепт з'явиться в книзі після перевірки власником. Параметри мультиварки в ньому позначаються як неперевірені, доки їх не звірять з інструкцією.</li>
    </ol>
    <details class="contribute__details">
      <summary>Показати JSON</summary>
      <textarea class="contribute__json" rows="12" readonly aria-label="JSON рецепта">${escapeHtml(json)}</textarea>
    </details>`;
  panel.classList.remove('hidden');
  panel.querySelector('a').focus();
}

function updateWakeButton(active) {
  const btn = container.querySelector('#btn-wakelock');
  if (btn) btn.setAttribute('aria-pressed', String(active));
}

export function renderRecipe(recipe, { onDeleted, onSaved, onReset } = {}) {
  current = recipe;
  servings = recipe.servings;
  editing = false;
  callbacks = { onDeleted, onSaved, onReset };
  addRecent(recipe.id);
  render();
  container.onclick = (e) => {
    if (editing) {
      if (handleRowClick(e, container)) return;
      if (e.target.closest('[data-edit-cancel]')) {
        e.preventDefault();
        return cancelEdit();
      }
      if (e.target.closest('[data-edit-reset]')) return resetToOriginal();
      return;
    }
    if (e.target.closest('[data-edit-start]')) return startEdit();
    const sBtn = e.target.closest('[data-servings]');
    if (sBtn) return updateServings(Number(sBtn.dataset.servings), sBtn);
    if (e.target.closest('#btn-reset-checks')) {
      container.querySelectorAll('[data-ing]').forEach((c) => { c.checked = false; });
      return saveChecks();
    }
    if (e.target.closest('#btn-wakelock')) return setWakeLock(!wakeLockActive(), updateWakeButton);
    if (e.target.closest('#btn-contribute')) return showContribution();
    if (e.target.closest('#btn-delete')) {
      if (window.confirm(`Видалити рецепт «${current.title}»? Цю дію не можна скасувати.`)) {
        deleteUserRecipe(current.id);
        onDeleted?.();
      }
    }
  };
  container.onchange = (e) => {
    if (e.target.matches('[data-ing]')) saveChecks();
  };
  container.onsubmit = (e) => {
    if (!editing) return;
    e.preventDefault();
    submitEdit();
  };
  container.oninput = () => {
    const form = container.querySelector('#edit-form');
    if (form) form.dataset.dirty = 'true';
  };
}

export function isEditing() {
  return editing;
}

export function confirmLeaveEdit() {
  const dirty = container.querySelector('#edit-form')?.dataset.dirty === 'true';
  return !editing || !dirty || window.confirm('Скасувати зміни? Внесені правки буде втрачено.');
}

export function refreshFavoriteButton() {
  if (!current) return;
  const slot = container.querySelector('[data-fav-slot]');
  if (slot) {
    slot.innerHTML = favButtonHtml(current, { labelled: true });
    slot.querySelector('button').focus();
  }
}
