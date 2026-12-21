(function () {
  'use strict';
  const { METRICS, KEYS } = Core;
  const STORE = 'habit-log.v1';
  const $ = (id) => document.getElementById(id);
  const today = () => Core.dateKey(new Date());

  function el(tag, attrs, ...kids) {
    const svg = ['svg', 'line', 'path', 'circle', 'text'].includes(tag);
    const n = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    for (const k of Object.keys(attrs || {})) n.setAttribute(k, attrs[k]);
    n.append(...kids);
    return n;
  }

  const ORIGINAL = 'habit-log.v1-original'; // 升級前的第 1 版原始內容
  const MEALS_ON = 'habit-log.meals-on';
  const GATE = '還沒儲存，請先選擇要不要備份。';

  let days = {};
  let food = Core.emptyFood();
  let version = 1;
  let upgradeOk = false; // 使用者已確認備份，或選擇不備份
  let blocked = false; // 讀不懂既有資料時禁止寫入，避免蓋掉
  let metric = 'weight';
  let range = 30;
  let shown = 7;
  const touched = new Set(); // 使用者動過、還沒儲存的欄位
  let lastToday = today();
  // iPad 的 Safari 預設自稱 Mac，要靠觸控點數分辨。
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // ---------- 儲存 ----------
  function load() {
    let raw;
    try { raw = localStorage.getItem(STORE); }
    catch { return block('這個瀏覽器不允許儲存資料，無法記錄。請檢查瀏覽器設定。'); }
    // 這裡不檢查未來日期：換時區或調整時鐘不該讓既有資料打不開。
    try { ({ version, days, food } = raw === null ? { version: 1, days: {}, food: Core.emptyFood() } : Core.parseStore(raw)); }
    catch { return block('這台裝置上的紀錄讀取失敗。為了不蓋掉原資料，已停止儲存。'); }
    blocked = false;
    $('fatal').hidden = true;
  }
  function block(text) {
    blocked = true;
    $('fatal').textContent = text;
    $('fatal').hidden = false;
  }
  // 每次寫入前重讀，避免兩個分頁互相蓋掉。
  // 沒用到餐點就一直維持第 1 版；第一次要存餐點資料時才升級。
  function commit(change, changeFood) {
    load();
    if (blocked) return '目前無法儲存，請看頁面上方的說明。';
    const next = change ? change(days) : days;
    const nextFood = changeFood ? changeFood(food) : food;
    const upgrade = version === 1 && !Core.isFoodEmpty(nextFood);
    if (upgrade && Object.keys(days).length) {
      if (!upgradeOk) { openUpgrade(); return GATE; }
      try { localStorage.setItem(ORIGINAL, localStorage.getItem(STORE)); }
      catch { return '空間不足，無法先保留升級前的紀錄，所以沒有儲存。原有紀錄沒有變動。'; }
    }
    const nextVersion = upgrade ? 2 : version;
    try { localStorage.setItem(STORE, Core.serialize(next, undefined, nextVersion === 2 ? nextFood : undefined)); }
    catch { return '儲存失敗，可能是空間不足。原有紀錄沒有變動。'; }
    days = next;
    food = nextFood;
    version = nextVersion;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return null;
  }
  function say(id, text, bad) {
    $(id).textContent = text;
    $(id).classList.toggle('bad', !!bad);
  }

  // ---------- 表單 ----------
  const ICONS = {
    weight: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 11a4.5 4.5 0 0 1 8 0zM12 11l1-2',
    sleep: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
    exercise: 'M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11',
    water: 'M12 3.5s6 6.4 6 10.7a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5z',
  };
  for (const k of KEYS) {
    const m = METRICS[k];
    const input = el('input', { id: k, type: 'text', inputmode: m.decimals ? 'decimal' : 'numeric', maxlength: '8', placeholder: '–', 'aria-describedby': `${k}-unit ${k}-err` });
    const icon = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, el('path', { d: ICONS[k] }));
    const tile = el('div', { class: 'tile', 'data-metric': k }, el('label', { for: k }, icon, m.label), input, el('span', { class: 'unit', id: `${k}-unit` }, m.unit));
    if (k === 'water') {
      const add = el('button', { type: 'button', id: 'add-water', 'aria-label': '加 250 毫升並儲存' }, '＋250');
      add.addEventListener('click', addWater);
      tile.append(add);
    }
    input.addEventListener('input', () => { touched.add(k); showError(k, ''); say('form-msg', ''); });
    $('fields').append(tile);
    $('errors').append(el('span', { class: 'err', id: `${k}-err` }));
  }
  function showError(k, text) {
    $(`${k}-err`).textContent = text;
    $(k).setAttribute('aria-invalid', String(!!text));
  }
  let labelDay = ''; // 標題和箭頭是以哪一天當「今天」算的
  function updateDayLabel() {
    const t = today();
    labelDay = t;
    $('date').max = t;
    const [y, m, d] = formDate.split('-').map(Number);
    $('day-name').textContent = formDate === t ? '今天' : formDate === Core.addDays(t, -1) ? '昨天'
      : `週${'日一二三四五六'[new Date(y, m - 1, d, 12).getDay()]}`;
    $('next-day').disabled = formDate >= t;
  }
  // 畫面一直開著過午夜時只更新標示，不換日期也不動 lastToday，儲存前的換日詢問才會照常出現。
  setInterval(() => { if (today() !== labelDay) { updateDayLabel(); renderMeals(); } }, 60000);

  // 更新沒動過的欄位；使用者正在輸入的內容不動。
  function fill() {
    updateDayLabel();
    const entry = days[formDate] || {};
    for (const k of KEYS) {
      if (touched.has(k)) continue;
      $(k).value = k in entry ? entry[k] : '';
      showError(k, '');
    }
    renderMeals();
  }
  function validDate() {
    const d = $('date').value;
    if (Core.isDateKey(d) && d <= today()) return d;
    say('form-msg', '請選擇今天或更早的日期。', true);
    return null;
  }
  let formDate = today();
  function openDate(d) {
    if (d !== formDate) {
      if (touched.size && !confirm('這一天有還沒儲存的內容，要放棄嗎？')) {
        $('date').value = formDate;
        return false;
      }
      touched.clear();
    }
    formDate = d;
    $('date').value = d;
    say('form-msg', '');
    sayMeal('');
    fill();
    return true;
  }
  $('date').addEventListener('change', () => {
    if ($('date').value) openDate($('date').value);
    validDate();
  });

  $('prev-day').addEventListener('click', () => openDate(Core.addDays(formDate, -1)));
  $('next-day').addEventListener('click', () => { if (formDate < today()) openDate(Core.addDays(formDate, 1)); });

  // 畫面開著過了午夜：先問要記到哪一天，這次不儲存，請使用者再按一次。
  function dayChanged() {
    const t = today();
    if (t === lastToday) return false;
    const wasToday = formDate === lastToday;
    lastToday = t;
    $('date').max = t;
    if (!wasToday) return false;
    if (confirm(`日期已經變成 ${t}。要改記到 ${t} 嗎？按「取消」會維持 ${formDate}。`)) {
      formDate = t;
      $('date').value = t;
    }
    load();
    fill();
    render();
    say('form-msg', `目前日期是 ${formDate}，還沒儲存，請再按一次。`, true);
    return true;
  }

  function addWater() {
    if (dayChanged()) return;
    const d = validDate();
    if (!d) return;
    load();
    fill(); // 沒動過喝水欄位時，從最新的紀錄往上加
    const now = Core.parseInput('water', $('water').value);
    const next = now.error ? now : Core.parseInput('water', (now.value || 0) + 250);
    if (next.error) return showError('water', next.error);
    const err = commit((x) => Core.setEntry(x, d, { water: next.value }));
    if (err) return say('form-msg', err, true);
    touched.delete('water');
    fill();
    say('form-msg', `已儲存，喝水 ${next.value} 毫升。` + (touched.size ? '其他項目還沒儲存。' : ''));
    render();
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (dayChanged()) return;
    const d = validDate();
    if (!d) return;
    const { patch, errors } = Core.buildPatch(Object.fromEntries(KEYS.map((k) => [k, $(k).value])), touched);
    for (const k of KEYS) showError(k, errors[k] || '');
    const firstBad = KEYS.find((k) => errors[k]);
    if (firstBad) {
      say('form-msg', '還沒儲存，請先修正標示的項目。', true);
      return $(firstBad).focus();
    }
    if (!touched.size) return say('form-msg', days[d] ? '內容沒有變更。' : '請至少填一項。', !days[d]);
    if (!days[d] && Object.values(patch).every((v) => v === null)) return say('form-msg', '請至少填一項。', true);
    const err = commit((x) => Core.setEntry(x, d, patch));
    if (err) return say('form-msg', err, true);
    touched.clear();
    fill();
    say('form-msg', `已儲存 ${d} 的紀錄。`);
    render();
  });

  // ---------- 餐點 ----------
  const STATUS = { unverified: '未查證', conflict: '數字存疑' };
  const SLOT_NAMES = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '點心' };
  const PORTIONS = [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2']];
  const RECENT = 'recent'; // 選餐視窗的「最近吃過」
  const OWN = 'own'; // 選餐視窗的「自己新增的」
  let mealsOn = false;
  try { mealsOn = localStorage.getItem(MEALS_ON) === '1'; } catch { /* 無法讀取時維持關閉 */ }
  let undoId = null; // 剛加入的那一筆
  let editing = null; // 編輯視窗目前在改什麼
  let picking = null; // 選餐視窗：記到哪一餐、選了哪一款
  const portionText = (p) => (PORTIONS.find(([v]) => v === p) || [p, String(p)])[1];

  function sayMeal(text, undo) {
    undoId = undo || null;
    $('meal-msg').textContent = text;
    $('meal-undo').hidden = !undoId;
    $('meal-bar').hidden = !text; // 不用 CSS 的 :has(:empty)，WebKit 有時不會重新計算
  }
  // 使用者改過的數字優先於內建的。
  const withOwn = (it) => (food.overrides[it.id] ? { ...it, ...food.overrides[it.id], status: 'own' } : it);
  function findItem(id) {
    const it = Meals.items.find((x) => x.id === id);
    return it ? withOwn(it) : food.custom.find((x) => x.id === id);
  }
  function describe(it) {
    const parts = [it.kcal === null ? '未標示熱量' : `${it.kcal} 大卡`];
    if (it.protein !== null) parts.push(`蛋白質 ${it.protein} 公克`);
    if (it.status === 'own') parts.push('自己填的數字');
    else if (STATUS[it.status]) parts.push(STATUS[it.status]);
    return parts.join('・');
  }
  // 日期規則和上面的表單一樣；訊息也要顯示在餐點區，不然看不到。
  function mealDay() {
    if (dayChanged()) { sayMeal($('form-msg').textContent); return null; }
    const d = validDate();
    if (!d) sayMeal($('form-msg').textContent);
    return d;
  }
  function saveFood(change) {
    const err = commit(null, change);
    if (err) sayMeal(err);
    else fill();
    return !err;
  }

  $('meal-undo').addEventListener('click', () => {
    const id = undoId;
    if (id && saveFood((f) => Core.changeMeal(f, id, () => null))) sayMeal('已復原。');
  });

  function button(id, cls, text, label, click) {
    const b = el('button', { type: 'button', id, class: cls, 'aria-label': label }, text);
    b.addEventListener('click', click);
    return b;
  }
  // 點一下打開視窗，改份量、改數字或刪除都在裡面。
  function eatenRow(m) {
    const protein = Core.eatenProtein(m);
    const b = el('button', { type: 'button', id: `meal-${m.id}`, class: 'meal-main' },
      `${m.name} × ${portionText(m.portion)} 份`, el('small', {}, `${Core.eatenKcal(m)} 大卡` + (protein === null ? '' : `・蛋白質 ${protein} 公克`)));
    b.addEventListener('click', () => openItem({ kind: 'meal', id: m.id }));
    return el('li', {}, b);
  }
  function renderMeals() {
    $('meals').hidden = !mealsOn;
    $('meals-on').checked = mealsOn;
    if (!mealsOn) return;
    const focused = document.activeElement && document.activeElement.id;
    const list = food.meals[formDate] || [];
    const day = formDate === today() ? '今天' : `${+formDate.slice(5, 7)}/${+formDate.slice(8)} `;
    $('meal-total').textContent = list.length ? `${day}已記 ${Core.totalKcal(list).toLocaleString('en-US')} 大卡` : `${day}還沒記餐點`;
    $('slots').replaceChildren(...Core.SLOTS.map((slot) => {
      const mine = list.filter((m) => m.slot === slot);
      return el('div', { class: 'slot', id: `slot-${slot}` },
        el('div', { class: 'slot-head' },
          el('h3', {}, SLOT_NAMES[slot]),
          el('span', { class: 'slot-sum' }, mine.length ? `${Core.totalKcal(mine).toLocaleString('en-US')} 大卡` : ''),
          button(`add-${slot}`, 'add', '＋', `記${SLOT_NAMES[slot]}`, () => openPicker(slot))),
        el('ul', { class: 'meal-list' }, ...mine.map(eatenRow)));
    }));
    // 重畫會換掉按鈕，把鍵盤焦點放回同一個按鈕。
    if (focused && document.activeElement === document.body && $(focused)) $(focused).focus({ preventScroll: true });
  }

  // ---------- 選餐 ----------
  // 平常只看得到四格，要記的時候才打開這個視窗：先選餐點，再選份量。
  function openPicker(slot) {
    if (!mealDay()) return;
    picking = { slot, id: null };
    $('pick-title').textContent = `記${SLOT_NAMES[slot]}`;
    $('pick-search').value = '';
    $('pick-brand').value = Core.recentItemIds(food).some(findItem) ? RECENT : Meals.brands[0].id;
    renderPicker();
    $('pick-dialog').showModal();
  }
  function pickList() {
    const q = $('pick-search').value.trim().toLowerCase();
    if (q) return [...Meals.items.map(withOwn), ...food.custom].filter((it) => (it.fullName || it.name).toLowerCase().includes(q));
    const b = $('pick-brand').value;
    if (b === RECENT) return Core.recentItemIds(food).map(findItem).filter(Boolean).slice(0, 15);
    if (b === OWN) return food.custom;
    return Meals.items.filter((x) => x.brand === b).map(withOwn);
  }
  function renderPicker() {
    say('pick-msg', '');
    const it = picking.id && findItem(picking.id);
    if (picking.id && !it) picking.id = null; // 例如在別的分頁被刪掉
    $('pick-browse').hidden = !!it;
    $('pick-amount').hidden = !it;
    if (it) {
      $('amount-name').textContent = it.fullName || it.name;
      $('amount-info').textContent = `每份 ${describe(it)}`;
      $('amount-kcal-row').hidden = it.kcal !== null;
      $('amount-kcal').value = '';
      $('amount-other').value = '';
      return;
    }
    const list = pickList();
    const b = $('pick-brand').value;
    const searching = !!$('pick-search').value.trim();
    // 搜尋時會混到各家的，名稱前面要有品牌。
    const brand = searching ? null : Meals.brands.find((x) => x.id === b);
    $('pick-hint').textContent = searching ? (list.length ? '' : '找不到，可以自己新增。')
      : brand ? `${brand.hint}數字抄寫於 ${Meals.COPIED_ON}，請以包裝標示為準。`
        : list.length ? '' : b === RECENT ? '還沒有吃過的紀錄，請選品牌或搜尋。' : '還沒有自己新增的餐點。';
    $('pick-list').replaceChildren(...list.map((x) => {
      const pick = el('button', { type: 'button', id: `pick-${x.id}`, class: 'meal-main' }, brand ? x.name : x.fullName || x.name, el('small', {}, describe(x)));
      pick.addEventListener('click', () => { picking.id = x.id; renderPicker(); });
      return el('li', {}, pick);
    }));
  }
  function logPick(portion) {
    const d = mealDay();
    if (!d) return $('pick-dialog').close();
    load(); // 其他分頁可能剛改過數字
    const it = findItem(picking.id);
    if (!it) return renderPicker();
    let item = it;
    let override = null;
    // 沒有標示熱量的，記的同時把填的數字存起來，下次就不用再填。
    if (it.kcal === null) {
      const r = Core.parseInput('kcal', $('amount-kcal').value);
      if (r.error || r.value === null) return say('pick-msg', r.error || '請先照包裝填每份大卡。', true);
      item = { ...it, kcal: Math.round(r.value) };
      override = { kcal: item.kcal, protein: it.protein };
    }
    const mealId = `m-${crypto.randomUUID()}`;
    const { slot } = picking;
    const err = commit(null, (f) => Core.addMeal(override ? { ...f, overrides: { ...f.overrides, [it.id]: override } } : f, d, slot, item, mealId, portion));
    if (err) return say('pick-msg', err, true);
    $('pick-dialog').close();
    fill();
    sayMeal(`已記到${SLOT_NAMES[slot]}：${item.fullName || item.name} ${portionText(portion)} 份`, mealId);
  }
  $('portions').append(...PORTIONS.map(([v, label]) => button(`portion-${String(v).replace('.', '-')}`, '', label, `${label} 份`, () => logPick(v))));
  $('amount-log').addEventListener('click', () => {
    const r = Core.parseInput('portion', $('amount-other').value);
    if (r.error || r.value === null) return say('pick-msg', r.error || '請填份量。', true);
    logPick(r.value);
  });
  $('amount-back').addEventListener('click', () => { picking.id = null; renderPicker(); });
  $('amount-edit').addEventListener('click', () => {
    const custom = food.custom.some((c) => c.id === picking.id);
    openItem({ kind: custom ? 'custom' : 'builtin', id: picking.id });
  });
  $('pick-brand').append(el('option', { value: RECENT }, '最近吃過'), ...Meals.brands.map((b) => el('option', { value: b.id }, b.name)), el('option', { value: OWN }, '自己新增的'));
  $('pick-brand').addEventListener('change', () => { $('pick-search').value = ''; renderPicker(); });
  $('pick-search').addEventListener('input', renderPicker);
  $('pick-new').addEventListener('click', () => openItem({ kind: 'new' }));
  $('pick-close').addEventListener('click', () => $('pick-dialog').close());
  $('meals-on').addEventListener('change', () => {
    const on = $('meals-on').checked;
    try { localStorage.setItem(MEALS_ON, on ? '1' : '0'); }
    catch {
      $('meals-on').checked = mealsOn;
      return say('settings-msg', '設定無法儲存。', true);
    }
    mealsOn = on;
    sayMeal('');
    renderMeals();
    say('settings-msg', on ? '已打開，餐點區在「儲存」按鈕下方。' : '已隱藏，記過的餐點都還在。');
  });

  // ---------- 編輯餐點 ----------
  function openItem(target, hint) {
    const meal = target.kind === 'meal' ? Object.values(food.meals).flat().find((m) => m.id === target.id) : null;
    const it = meal || (target.kind === 'new' ? null : findItem(target.id));
    if (!it && target.kind !== 'new') return fill();
    editing = target;
    const named = target.kind === 'new' || target.kind === 'custom';
    $('item-title').textContent = target.kind === 'new' ? '新增餐點' : it.fullName || it.name;
    $('item-hint').textContent = hint || (meal ? `${SLOT_NAMES[meal.slot]}。只改這一筆，不會影響清單。` : '只影響之後記的，已經記過的不會變。');
    $('item-name-row').hidden = !named;
    $('item-servings-label').textContent = meal ? '吃了幾份' : '這包有幾份';
    $('item-name').value = named && it ? it.name : '';
    $('item-kcal').value = it && it.kcal !== null ? it.kcal : '';
    $('item-servings').value = meal ? meal.portion : '1';
    $('item-protein').value = it && it.protein !== null ? it.protein : '';
    const remove = meal ? '刪除這一筆' : target.kind === 'custom' ? '刪除這款餐點' : target.kind === 'builtin' && food.overrides[target.id] ? '恢復內建數字' : '';
    $('item-remove').textContent = remove;
    $('item-remove').hidden = !remove;
    say('item-msg', '');
    showPack();
    $('item-dialog').showModal();
  }
  // 餐點紀錄存「每份數字 × 份量」；清單項目存整包的數字。
  function readPack() {
    const texts = { kcal: $('item-kcal').value, servings: $('item-servings').value, portion: $('item-servings').value, protein: $('item-protein').value };
    return editing.kind === 'meal' ? Core.mealNumbers(texts) : Core.packTotals(texts);
  }
  function showPack() {
    const t = readPack();
    const kcal = t.portion ? Core.eatenKcal(t) : t.kcal;
    const protein = t.portion ? Core.eatenProtein(t) : t.protein;
    $('item-total').textContent = t.error ? '' : `${t.portion ? '共' : '整包'} ${kcal} 大卡` + (protein === null ? '' : `・蛋白質 ${protein} 公克`);
  }
  $('item-form').addEventListener('input', () => { say('item-msg', ''); showPack(); });
  function finishItem(change, then) {
    const err = commit(null, change);
    if (err) return say('item-msg', err, true);
    $('item-dialog').close();
    if (then) then();
    if ($('pick-dialog').open) renderPicker();
    sayMeal('');
    fill();
  }
  $('item-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const { kind, id } = editing;
    const name = $('item-name').value.trim();
    if ((kind === 'new' || kind === 'custom') && !name) return say('item-msg', '請填名稱。', true);
    const t = readPack();
    if (t.error) return say('item-msg', `${t.error}。`, true);
    if (kind === 'meal') return finishItem((f) => Core.changeMeal(f, id, (m) => ({ ...m, ...t })));
    if (kind === 'builtin') return finishItem((f) => ({ ...f, overrides: { ...f.overrides, [id]: t } }));
    if (kind === 'custom') return finishItem((f) => ({ ...f, custom: f.custom.map((c) => (c.id === id ? { id, name, ...t } : c)) }));
    // 從選餐視窗新增的，存好就直接選它，接著選份量。
    const newId = `c-${crypto.randomUUID()}`;
    finishItem((f) => ({ ...f, custom: [...f.custom, { id: newId, name, ...t }] }), () => { if (picking) picking.id = newId; });
  });
  $('item-remove').addEventListener('click', () => {
    const { kind, id } = editing;
    if (kind === 'meal') {
      if (!confirm('要刪除這一筆嗎？')) return;
      return finishItem((f) => Core.changeMeal(f, id, () => null));
    }
    if (kind === 'custom') {
      if (!confirm('要刪除這款餐點嗎？已經記過的紀錄會留著。')) return;
      if (picking && picking.id === id) picking.id = null;
      return finishItem((f) => ({ ...f, custom: f.custom.filter((c) => c.id !== id) }));
    }
    finishItem((f) => {
      const overrides = { ...f.overrides };
      delete overrides[id];
      return { ...f, overrides };
    });
  });
  $('item-cancel').addEventListener('click', () => $('item-dialog').close());

  // ---------- 升級前備份 ----------
  function openUpgrade() {
    say('upgrade-msg', '');
    $('upgrade-saved').hidden = true;
    $('upgrade-dialog').showModal();
  }
  // 匯出不等於存好，要使用者自己確認。放行後不自動補做剛才的動作，避免重複加。
  function allowUpgrade() {
    upgradeOk = true;
    $('upgrade-dialog').close();
    for (const id of ['meal-msg', 'pick-msg', 'item-msg', 'backup-msg']) {
      if ($(id).textContent === GATE) say(id, '可以繼續了，請再按一次。');
    }
  }
  $('upgrade-export').addEventListener('click', async () => {
    if (await exportBackup('upgrade-msg')) $('upgrade-saved').hidden = false;
  });
  $('upgrade-saved').addEventListener('click', allowUpgrade);
  $('upgrade-skip').addEventListener('click', allowUpgrade);
  $('upgrade-cancel').addEventListener('click', () => $('upgrade-dialog').close());

  // ---------- 趨勢 ----------
  function tabs(id, items, get, set) {
    for (const [value, label] of items) {
      const b = el('button', { type: 'button', 'aria-pressed': String(value === get()) }, label);
      b.addEventListener('click', () => {
        set(value);
        for (const o of $(id).children) o.setAttribute('aria-pressed', String(o === b));
        renderChart();
      });
      $(id).append(b);
    }
  }
  tabs('metric-tabs', KEYS.map((k) => [k, METRICS[k].label]), () => metric, (v) => { metric = v; });
  tabs('range-tabs', [[7, '7 天'], [30, '30 天'], [90, '90 天']], () => range, (v) => { range = v; });

  function niceStep(span) {
    const raw = span / 4;
    const p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].find((x) => x * p >= raw) * p;
  }
  function renderAverages() {
    const m = METRICS[metric];
    const short = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
    $('averages').replaceChildren(...Core.weeklyAverages(days, metric, today(), 4).map((w, n) => {
      const span = n ? `${short(w.start)}–${short(w.end)}` : '本週';
      const text = w.count ? `平均 ${+w.mean.toFixed(m.decimals ? 1 : 0)} ${m.unit}（記了 ${w.count} 天）` : '沒有紀錄';
      return el('li', {}, el('span', {}, span), el('span', {}, text));
    }));
  }
  function renderChart() {
    $('trend').dataset.metric = metric;
    renderAverages();
    const m = METRICS[metric];
    const box = $('chart');
    box.replaceChildren();
    const end = today();
    const pts = [];
    for (let i = 0; i < range; i++) {
      const day = Core.addDays(end, i - range + 1);
      if (days[day] && metric in days[day]) pts.push({ i, day, v: days[day][metric] });
    }
    if (!pts.length) { $('chart-read').textContent = `這段期間沒有${m.label}紀錄。`; return; }

    // 照實際寬度畫，寬螢幕才不會把字和線一起放大。
    const W = Math.max(240, Math.round(box.clientWidth) || 340);
    const wide = W > 520;
    const H = wide ? 280 : 190, L = 44, R = 12, T = 12, B = 26;
    const isLine = metric === 'weight';
    const vals = pts.map((p) => p.v);
    let lo = isLine ? Math.min(...vals) : 0;
    let hi = Math.max(...vals);
    if (isLine && hi - lo < 2) { const mid = (hi + lo) / 2; lo = Math.max(0, mid - 1); hi = mid + 1; }
    if (hi <= lo) hi = lo + 1;
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step - 1e-9) * step;
    const slot = (W - L - R) / range;
    const x = (i) => L + slot * (i + 0.5);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `近 ${range} 天${m.label}，單位${m.unit}，數值見下方所有紀錄` });
    for (let v = lo; v <= hi + step / 2; v += step) {
      svg.append(el('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }),
        el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(+v.toFixed(2))));
    }
    const short = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
    const ticks = wide ? (range === 7 ? 7 : 5) : 2;
    for (let n = 0; n < ticks; n++) {
      const i = Math.round(n * (range - 1) / (ticks - 1));
      const [tx, anchor] = range === 7 && wide ? [x(i), 'middle'] : n === 0 ? [L, 'start'] : n === ticks - 1 ? [W - R, 'end'] : [x(i), 'middle'];
      svg.append(el('text', { x: tx, y: H - 6, 'text-anchor': anchor }, short(Core.addDays(end, i - range + 1))));
    }

    const cursor = el('line', { class: 'cursor', y1: T, y2: H - B, visibility: 'hidden' });
    svg.append(cursor);
    if (isLine) {
      svg.append(el('path', { class: 'line', d: pts.map((p, n) => `${n ? 'L' : 'M'}${x(p.i)} ${y(p.v)}`).join('') }));
      pts.forEach((p, n) => {
        if (range < 90 || n === pts.length - 1) svg.append(el('circle', { class: 'dot', cx: x(p.i), cy: y(p.v), r: range === 7 ? 5 : 4 }));
      });
    } else {
      const w = Math.min(24, Math.max(1.5, slot - 2));
      for (const p of pts) {
        const h = y(lo) - y(p.v);
        const r = Math.min(4, w / 2, h);
        const x0 = x(p.i) - w / 2;
        if (h > 0) svg.append(el('path', { class: 'bar', d: `M${x0} ${y(lo)}v${r - h}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` }));
      }
    }
    const read = (p, note) => $('chart-read').replaceChildren(
      el('strong', {}, String(p.v), el('small', {}, m.unit)), el('span', {}, note));
    const pick = (e) => {
      const r = svg.getBoundingClientRect();
      const px = (e.clientX - r.left) * W / r.width;
      const p = pts.reduce((a, b) => (Math.abs(x(b.i) - px) < Math.abs(x(a.i) - px) ? b : a));
      cursor.setAttribute('x1', x(p.i));
      cursor.setAttribute('x2', x(p.i));
      cursor.setAttribute('visibility', 'visible');
      read(p, p.day);
    };
    svg.addEventListener('pointermove', pick);
    svg.addEventListener('pointerdown', pick);
    const last = pts[pts.length - 1];
    const canHover = matchMedia('(hover: hover)').matches;
    const idle = () => read(last, `最近一筆，${short(last.day)}。${canHover ? '滑鼠移到圖表上' : '點圖表'}可看每天的數字。`);
    svg.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      cursor.setAttribute('visibility', 'hidden');
      idle();
    });
    idle();
    box.append(svg);
  }
  // 視窗寬度改變時重畫圖表。
  let chartWidth = 0;
  if ('ResizeObserver' in window) {
    new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w === chartWidth) return;
      chartWidth = w;
      requestAnimationFrame(renderChart);
    }).observe($('chart'));
  }

  // ---------- 列表 ----------
  $('thead').append(el('th', { scope: 'col' }, '日期'), ...KEYS.map((k) => el('th', { scope: 'col' }, METRICS[k].label)));
  function renderRows() {
    const all = Object.keys(days).sort().reverse();
    $('rows').replaceChildren(...all.slice(0, shown).map((d) => {
      const b = el('button', { type: 'button', 'aria-label': `修改 ${d}` }, d);
      b.addEventListener('click', () => { if (openDate(d)) $('form').scrollIntoView({ block: 'center' }); });
      return el('tr', {}, el('td', {}, b), ...KEYS.map((k) => el('td', {}, k in days[d] ? String(days[d][k]) : '－')));
    }));
    $('empty').hidden = all.length > 0;
    $('records').hidden = all.length === 0;
    $('more').hidden = all.length <= shown;
  }
  $('more').addEventListener('click', () => { shown += 30; renderRows(); });
  function render() { renderChart(); renderRows(); }

  // ---------- 備份 ----------
  // 照目前的資料版本匯出，所以升級前匯出的檔案舊版也能讀。回傳有沒有交出檔案。
  async function exportBackup(msg) {
    load();
    if (blocked) return say(msg, '紀錄讀取失敗，無法匯出。', true);
    if (!Object.keys(days).length && Core.isFoodEmpty(food)) return say(msg, '還沒有紀錄可以匯出。', true);
    const name = `habit-log-${today()}.json`;
    const file = new File([Core.serialize(days, new Date().toISOString(), version === 2 ? food : undefined)], name, { type: 'application/json' });
    // iPhone 主畫面 App 的下載不可靠，改用系統分享選單，由使用者選「儲存到檔案」。
    if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        say(msg, '已交給你選的位置，請確認檔案有存好。');
        return true;
      } catch (e) { if (e.name === 'AbortError') return say(msg, '已取消匯出。'); }
    }
    const url = URL.createObjectURL(file);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    say(msg, `已開始下載 ${name}，請確認檔案有存好。`);
    return true;
  }
  $('export').addEventListener('click', () => exportBackup('backup-msg'));

  // 紀錄和餐點一起比對，畫面上合成一份新增數和一張衝突表。
  function mergeAll(useBackup) {
    const d = Core.merge(days, pending.days, useBackup);
    const f = Core.mergeFood(food, pending.food, useBackup);
    return { added: d.added + f.added, conflicts: [...d.conflicts, ...f.conflicts] };
  }
  function conflictCells(c) {
    if (!c.kind) return [c.day, `${METRICS[c.key].label}（${METRICS[c.key].unit}）`, String(c.device), String(c.backup)];
    const base = c.kind === 'override' ? Meals.items.find((x) => x.id === c.item) : null;
    const text = (x) => {
      const part = x.portion ? { kcal: Core.eatenKcal(x), protein: Core.eatenProtein(x) } : x;
      return [x.slot ? SLOT_NAMES[x.slot] : '', x.name, x.portion ? `${portionText(x.portion)} 份` : '', `${part.kcal} 大卡`, part.protein === null ? '' : `蛋白質 ${part.protein} 公克`].filter(Boolean).join(' ');
    };
    return [c.day || '－', c.kind === 'meal' ? '餐點' : c.kind === 'custom' ? '自訂餐點' : `${base ? base.fullName : '餐點'}的數字`, text(c.device), text(c.backup)];
  }

  let pending = null; // 已通過檢查、等使用者確認的備份內容
  let reviewed = ''; // 使用者看到的比對結果，用來發現確認前資料又變了
  function closeImport() {
    pending = null;
    $('import-review').hidden = true;
    $('conflict-rows').replaceChildren();
  }
  function showImport(r) {
    reviewed = JSON.stringify([r.added, r.conflicts]);
    const n = r.conflicts.length;
    $('import-summary').textContent = `會新增 ${r.added} 項紀錄。` + (n ? `有 ${n} 項和這台裝置上的數字不同：` : '現有紀錄不會變動。');
    $('conflict-box').hidden = !n;
    $('conflict-rows').replaceChildren(...r.conflicts.map((c) => el('tr', {}, ...conflictCells(c).map((t) => el('td', {}, t)))));
    $('keep-device').checked = true;
    $('import-review').hidden = false;
    $('import-review').focus();
  }
  $('import-cancel').addEventListener('click', () => {
    closeImport();
    say('backup-msg', '已取消匯入，紀錄沒有變動。');
  });
  $('import-ok').addEventListener('click', () => {
    if (!pending) return;
    load();
    if (blocked) return say('backup-msg', '紀錄讀取失敗，已停止匯入。', true);
    const useBackup = $('use-backup').checked;
    const r = mergeAll(useBackup);
    if (JSON.stringify([r.added, r.conflicts]) !== reviewed) {
      showImport(r);
      return say('backup-msg', '確認期間紀錄有變動，請再看一次比對結果。', true);
    }
    const incoming = pending;
    const err = commit((x) => Core.merge(x, incoming.days, useBackup).days, (f) => Core.mergeFood(f, incoming.food, useBackup).food);
    if (err) return say('backup-msg', err, true);
    closeImport();
    fill();
    render();
    const n = r.conflicts.length;
    say('backup-msg', `匯入完成：新增 ${r.added} 項` + (n ? `，${n} 項不同的數字${useBackup ? '已改用備份檔' : '保留裝置上的'}。` : '。')
      + (!mealsOn && !Core.isFoodEmpty(incoming.food) ? '裡面有餐點資料，到「設定」打開「記錄餐點熱量」就看得到。' : ''));
  });

  $('import').addEventListener('change', async () => {
    const file = $('import').files[0];
    if (!file) return;
    closeImport();
    say('backup-msg', '');
    try {
      if (file.size > Core.MAX_IMPORT_BYTES) throw new Error('檔案太大，不是正常的備份檔');
      const incoming = Core.parseStore(await file.text(), today());
      if (!Object.keys(incoming.days).length && Core.isFoodEmpty(incoming.food)) throw new Error('備份檔裡沒有任何紀錄');
      load();
      if (blocked) throw new Error('這台裝置上的紀錄讀取失敗，已停止寫入');
      pending = incoming;
      const r = mergeAll(false);
      if (!r.added && !r.conflicts.length) {
        pending = null;
        return say('backup-msg', '備份檔的內容這台裝置都有了，沒有變動。');
      }
      showImport(r);
    } catch (e) {
      say('backup-msg', `匯入失敗：${e.message}。原有紀錄沒有變動。`, true);
    } finally {
      $('import').value = '';
    }
  });

  $('wipe').addEventListener('click', () => {
    if (!confirm('要刪除這台裝置上的所有紀錄嗎？刪除後無法復原，建議先匯出備份。')) return;
    try { localStorage.removeItem(STORE); localStorage.removeItem(ORIGINAL); } catch { return say('backup-msg', '刪除失敗。', true); }
    upgradeOk = false;
    load();
    touched.clear();
    sayMeal('');
    fill();
    render();
    say('backup-msg', '已刪除所有紀錄。');
  });

  // ---------- 加到主畫面 ----------
  const HIDE = 'habit-log.hide-install';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let hidden = false;
  try { hidden = localStorage.getItem(HIDE) === '1'; } catch { /* 無法儲存時照常顯示 */ }
  if (!standalone && !hidden) {
    if (isIOS) {
      $('install-text').textContent = '用 Safari 的分享選單選「加入主畫面」，之後都從主畫面開啟。主畫面版和 Safari 的紀錄是分開存的；如果已經在這裡記過，請先匯出，再到主畫面版匯入。';
      $('install').hidden = false;
    }
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      $('install-text').textContent = '加到主畫面後可以直接開啟，沒有網路也能記。';
      $('install-btn').hidden = false;
      $('install').hidden = false;
      $('install-btn').onclick = () => { e.prompt(); $('install').hidden = true; };
    });
  }
  $('install-close').addEventListener('click', () => {
    $('install').hidden = true;
    try { localStorage.setItem(HIDE, '1'); } catch { /* 下次再顯示即可 */ }
  });

  // ---------- 同步分頁與跨日 ----------
  function refresh() {
    const t = today();
    $('date').max = t;
    load();
    const stale = formDate === lastToday && t !== lastToday;
    if (stale && !touched.size) openDate(t);
    else fill();
    // 有未儲存內容時先不更新 lastToday，讓儲存前的換日提示還會出現。
    if (!stale || !touched.size) lastToday = t;
    render();
  }
  addEventListener('storage', (e) => { if (e.key === STORE || e.key === null) refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  $('date').value = formDate;
  refresh();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
