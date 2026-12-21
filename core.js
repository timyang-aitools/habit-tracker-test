// 純邏輯：驗證、匯出、匯入。不碰畫面，方便測試。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_ID = 'habit-log';
  const VERSION = 2;
  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  const METRICS = {
    weight: { label: '體重', unit: '公斤', min: 2, max: 400, decimals: 1 },
    sleep: { label: '睡眠', unit: '小時', min: 0, max: 24, decimals: 2 },
    exercise: { label: '運動', unit: '分鐘', min: 0, max: 1440, decimals: 0 },
    water: { label: '喝水', unit: '毫升', min: 0, max: 15000, decimals: 0 },
  };
  const KEYS = Object.keys(METRICS);
  // 餐點表單的欄位，和上面四項共用同一套數字檢查。
  const FIELDS = {
    ...METRICS,
    kcal: { label: '大卡', unit: '大卡', min: 0, max: 10000, decimals: 1 },
    servings: { label: '份數', unit: '份', min: 0.1, max: 100, decimals: 2 },
    protein: { label: '蛋白質', unit: '公克', min: 0, max: 1000, decimals: 1 },
    portion: { label: '份量', unit: '份', min: 0.1, max: 10, decimals: 2 },
  };
  const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];

  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function addDays(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d + n, 12));
  }

  function isDateKey(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1900-01-01') return false;
    const [y, m, d] = s.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d, 12)) === s;
  }

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function checkNumber(key, n) {
    const m = FIELDS[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) return `${m.label}必須是數字`;
    if (n < m.min || n > m.max) return `${m.label}請輸入 ${m.min} 到 ${m.max} ${m.unit}之間的數字`;
    const scaled = n * 10 ** m.decimals;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
      return m.decimals ? `${m.label}最多 ${m.decimals} 位小數` : `${m.label}請輸入整數`;
    }
    return null;
  }

  // 空白代表沒有紀錄，跟 0 不同。
  function parseInput(key, text) {
    const s = String(text).trim()
      .replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/^(\d+),(\d{1,2})$/, '$1.$2');
    if (s === '') return { value: null };
    if (!/^\d+(\.\d+)?$/.test(s)) return { error: `${FIELDS[key].label}必須是數字` };
    const value = Number(s);
    const error = checkNumber(key, value);
    return error ? { error } : { value };
  }

  function validateDays(days, today) {
    if (!isObject(days)) throw new Error('檔案裡沒有紀錄資料');
    const out = {};
    for (const day of Object.keys(days)) {
      if (!isDateKey(day)) throw new Error(`日期不正確：${day.slice(0, 20)}`);
      if (today && day > today) throw new Error(`有未來日期的紀錄：${day}`);
      if (!isObject(days[day])) throw new Error(`${day} 的紀錄格式不正確`);
      const entry = {};
      for (const k of Object.keys(days[day])) {
        if (!KEYS.includes(k)) throw new Error(`${day} 有不認得的項目：${k.slice(0, 20)}`);
        const err = checkNumber(k, days[day][k]);
        if (err) throw new Error(`${day}：${err}`);
        entry[k] = days[day][k];
      }
      if (Object.keys(entry).length) out[day] = entry;
    }
    return out;
  }

  // ---------- 餐點 ----------
  // meals：每天吃了什麼，每筆自帶名稱、每份的數字和份量，不受清單之後的修改影響。
  // custom：自己新增的。overrides：使用者改過的內建數字。
  const emptyFood = () => ({ meals: {}, custom: [], overrides: {} });
  const isFoodEmpty = (f) => !Object.keys(f.meals).length && !f.custom.length && !Object.keys(f.overrides).length;
  // 一定要有連字號，避免 constructor 這類名稱被當成編號。
  const isId = (s) => typeof s === 'string' && s.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)+$/i.test(s);

  function checkShape(o, keys, what) {
    if (!isObject(o)) throw new Error(`${what}的格式不正確`);
    for (const k of Object.keys(o)) if (!keys.includes(k)) throw new Error(`${what}有不認得的項目：${k.slice(0, 20)}`);
  }
  function readNumbers(o, what) {
    const err = checkNumber('kcal', o.kcal) || (Number.isInteger(o.kcal) ? null : '大卡必須是整數') || (o.protein === null ? null : checkNumber('protein', o.protein));
    if (err) throw new Error(`${what}：${err}`);
    return { kcal: o.kcal, protein: o.protein };
  }
  function readName(s, what) {
    if (typeof s !== 'string' || !s.trim() || s.length > 80) throw new Error(`${what}的名稱不正確`);
    return s;
  }
  function readId(s, seen, what) {
    if (!isId(s)) throw new Error(`${what}的編號不正確`);
    if (seen.has(s)) throw new Error(`${what}的編號重複`);
    seen.add(s);
    return s;
  }
  function validateFood(data, today) {
    const out = emptyFood();
    checkShape(data, ['app', 'version', 'exportedAt', 'days', 'meals', 'custom', 'overrides'], '檔案');
    if (!isObject(data.meals) || !Array.isArray(data.custom) || !isObject(data.overrides)) throw new Error('餐點資料的格式不正確');
    const ids = new Set();
    for (const day of Object.keys(data.meals)) {
      if (!isDateKey(day)) throw new Error(`日期不正確：${day.slice(0, 20)}`);
      if (today && day > today) throw new Error(`有未來日期的紀錄：${day}`);
      if (!Array.isArray(data.meals[day])) throw new Error(`${day} 的餐點格式不正確`);
      const list = data.meals[day].map((m) => {
        const what = `${day} 的餐點`;
        checkShape(m, ['id', 'item', 'slot', 'name', 'kcal', 'protein', 'portion'], what);
        if (!isId(m.item) || !SLOTS.includes(m.slot)) throw new Error(`${what}的格式不正確`);
        const err = checkNumber('portion', m.portion);
        if (err) throw new Error(`${what}：${err}`);
        return { id: readId(m.id, ids, what), item: m.item, slot: m.slot, name: readName(m.name, what), ...readNumbers(m, what), portion: m.portion };
      });
      if (list.length) out.meals[day] = list;
    }
    const custom = new Set();
    out.custom = data.custom.map((c) => {
      checkShape(c, ['id', 'name', 'kcal', 'protein'], '自訂餐點');
      return { id: readId(c.id, custom, '自訂餐點'), name: readName(c.name, '自訂餐點'), ...readNumbers(c, '自訂餐點') };
    });
    for (const id of Object.keys(data.overrides)) {
      if (!isId(id)) throw new Error('改過的數字編號不正確');
      checkShape(data.overrides[id], ['kcal', 'protein'], '改過的數字');
      out.overrides[id] = readNumbers(data.overrides[id], '改過的數字');
    }
    return out;
  }

  const round1 = (n) => Math.round(n * 10) / 10;
  const eatenKcal = (m) => Math.round(m.kcal * m.portion);
  const eatenProtein = (m) => (m.protein === null ? null : round1(m.protein * m.portion));
  const totalKcal = (list) => (list || []).reduce((sum, m) => sum + eatenKcal(m), 0);

  // keys 是要讀的欄位，need 是必填的。回傳數字，或合併後的錯誤訊息。
  function readFields(texts, keys, need) {
    const errors = [];
    const out = {};
    for (const k of keys) {
      const r = parseInput(k, texts[k]);
      if (r.error) errors.push(r.error);
      else if (need.includes(k) && r.value === null) errors.push(`請填${FIELDS[k].label}`);
      out[k] = r.value;
    }
    return errors.length ? { error: errors.join('；') } : out;
  }
  // 一筆餐點：每份的大卡和蛋白質，加上吃了幾份。
  function mealNumbers(texts) {
    const r = readFields(texts, ['kcal', 'portion', 'protein'], ['kcal', 'portion']);
    return r.error ? r : { kcal: Math.round(r.kcal), protein: r.protein, portion: r.portion };
  }
  // 標示是「每份」的數字，乘上份數才是整包。
  function packTotals(texts) {
    const r = readFields(texts, ['kcal', 'servings', 'protein'], ['kcal', 'servings']);
    if (r.error) return r;
    const { kcal, servings, protein } = r;
    const total = { kcal: Math.round(kcal * servings), protein: protein === null ? null : round1(protein * servings) };
    const error = checkNumber('kcal', total.kcal) || (total.protein === null ? null : checkNumber('protein', total.protein));
    return error ? { error: `整包${error}` } : total;
  }

  function addMeal(food, day, slot, item, id, portion) {
    const meal = { id, item: item.id, slot, name: item.fullName || item.name, kcal: item.kcal, protein: item.protein, portion };
    return { ...food, meals: { ...food.meals, [day]: [...(food.meals[day] || []), meal] } };
  }
  // change 回傳 null 就刪掉那一筆，其他筆不動。
  function changeMeal(food, id, change) {
    const meals = {};
    for (const day of Object.keys(food.meals)) {
      const list = food.meals[day].map((m) => (m.id === id ? change(m) : m)).filter(Boolean);
      if (list.length) meals[day] = list;
    }
    return { ...food, meals };
  }
  // 每天的紀錄加上餐點熱量合計。沒記餐點的日子不加，不能當成 0。
  function withKcal(days, food) {
    const out = { ...days };
    for (const day of Object.keys(food.meals)) out[day] = { ...out[day], kcal: totalKcal(food.meals[day]) };
    return out;
  }
  // 最近吃過的餐點編號，新的在前，不重複。
  function recentItemIds(food) {
    const seen = new Set();
    for (const day of Object.keys(food.meals).sort().reverse()) {
      for (const m of [...food.meals[day]].reverse()) seen.add(m.item);
    }
    return [...seen];
  }

  function mergeFood(current, incoming, useBackup) {
    const food = { meals: {}, custom: [...current.custom], overrides: { ...current.overrides } };
    const conflicts = [];
    let added = 0;
    const same = (a, b) => ['slot', 'name', 'kcal', 'protein', 'portion'].every((k) => a[k] === b[k]);
    const where = new Map(); // 紀錄編號 → 那一筆在哪裡
    for (const day of Object.keys(current.meals)) {
      food.meals[day] = [...current.meals[day]];
      food.meals[day].forEach((m, i) => where.set(m.id, [day, i]));
    }
    for (const day of Object.keys(incoming.meals).sort()) {
      for (const m of incoming.meals[day]) {
        const at = where.get(m.id);
        if (!at) {
          added++;
          (food.meals[day] = food.meals[day] || []).push(m);
          continue;
        }
        const mine = food.meals[at[0]][at[1]];
        if (same(mine, m)) continue;
        conflicts.push({ kind: 'meal', day: at[0], device: mine, backup: m });
        if (useBackup) food.meals[at[0]][at[1]] = m;
      }
    }
    for (const c of incoming.custom) {
      const i = food.custom.findIndex((x) => x.id === c.id);
      if (i < 0) { added++; food.custom.push(c); continue; }
      if (same(food.custom[i], c)) continue;
      conflicts.push({ kind: 'custom', device: food.custom[i], backup: c });
      if (useBackup) food.custom[i] = c;
    }
    for (const id of Object.keys(incoming.overrides)) {
      const mine = food.overrides[id];
      const backup = incoming.overrides[id];
      if (!mine) { added++; food.overrides[id] = backup; continue; }
      if (same(mine, backup)) continue;
      conflicts.push({ kind: 'override', item: id, device: mine, backup });
      if (useBackup) food.overrides[id] = backup;
    }
    return { food, added, conflicts };
  }

  // ---------- 檔案格式 ----------
  // 第 1 版只有 days；第 2 版多了餐點。兩版都要能讀。
  function parseStore(text, today) {
    let data;
    try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
    catch { throw new Error('檔案損壞，或不是備份檔'); }
    if (!isObject(data) || data.app !== APP_ID) throw new Error('這不是本 App 的備份檔');
    if (data.version !== 1 && data.version !== VERSION) throw new Error('備份檔版本不支援，請先更新 App');
    return { version: data.version, days: validateDays(data.days, today), food: data.version === 1 ? emptyFood() : validateFood(data, today) };
  }
  const parseBackup = (text, today) => parseStore(text, today).days;

  // 有給 food 才存成第 2 版。
  function serialize(days, exportedAt, food) {
    const data = { app: APP_ID, version: food ? VERSION : 1 };
    if (exportedAt) data.exportedAt = exportedAt;
    data.days = days;
    if (food) Object.assign(data, { meals: food.meals, custom: food.custom, overrides: food.overrides });
    return JSON.stringify(data, null, exportedAt ? 2 : 0);
  }

  // 合併：只存在於其中一邊的都保留；同日同項不同數字時預設保留裝置上的，useBackup 才改用備份檔。
  function merge(current, incoming, useBackup) {
    const days = {};
    const conflicts = [];
    let added = 0;
    for (const d of Object.keys(current)) days[d] = { ...current[d] };
    for (const d of Object.keys(incoming).sort()) {
      days[d] = days[d] || {};
      for (const k of Object.keys(incoming[d])) {
        const backup = incoming[d][k];
        if (!(k in days[d])) {
          added++;
          days[d][k] = backup;
        } else if (days[d][k] !== backup) {
          conflicts.push({ day: d, key: k, device: days[d][k], backup });
          if (useBackup) days[d][k] = backup;
        }
      }
    }
    return { days, added, conflicts };
  }

  function setEntry(days, day, patch) {
    const next = { ...days };
    const entry = { ...(days[day] || {}) };
    for (const k of Object.keys(patch)) {
      if (patch[k] === null) delete entry[k];
      else entry[k] = patch[k];
    }
    if (Object.keys(entry).length) next[day] = entry;
    else delete next[day];
    return next;
  }

  // 只處理使用者動過的欄位。沒動過的空白欄位不能當成刪除，因為匯入或其他分頁可能剛寫入資料。
  function buildPatch(texts, touched) {
    const patch = {};
    const errors = {};
    for (const k of KEYS) {
      if (!touched.has(k)) continue;
      const r = parseInput(k, texts[k]);
      if (r.error) errors[k] = r.error;
      else patch[k] = r.value;
    }
    return { patch, errors };
  }

  function weekStart(day) {
    const [y, m, d] = day.split('-').map(Number);
    return addDays(day, -((new Date(y, m - 1, d, 12).getDay() + 6) % 7));
  }

  // 每週（週一到週日）平均，由新到舊。只除以有記的天數；整週沒記時 mean 為 null。
  function weeklyAverages(days, key, today, weeks) {
    const out = [];
    for (let w = 0; w < weeks; w++) {
      const start = addDays(weekStart(today), -7 * w);
      const end = w === 0 ? today : addDays(start, 6);
      let sum = 0;
      let count = 0;
      for (let d = start; d <= end; d = addDays(d, 1)) {
        if (days[d] && key in days[d]) { sum += days[d][key]; count++; }
      }
      out.push({ start, end, count, mean: count ? sum / count : null });
    }
    return out;
  }

  return { METRICS, KEYS, MAX_IMPORT_BYTES, dateKey, addDays, isDateKey, parseInput, parseBackup, serialize, merge, setEntry, buildPatch, weeklyAverages,
    SLOTS, parseStore, emptyFood, isFoodEmpty, eatenKcal, eatenProtein, totalKcal, mealNumbers, packTotals, addMeal, changeMeal, recentItemIds, withKcal, mergeFood };
});
