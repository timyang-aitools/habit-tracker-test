// 純邏輯：驗證、匯出、匯入。不碰畫面，方便測試。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_ID = 'habit-log';
  const VERSION = 1;
  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  const METRICS = {
    weight: { label: '體重', unit: '公斤', min: 2, max: 400, decimals: 1 },
    sleep: { label: '睡眠', unit: '小時', min: 0, max: 24, decimals: 2 },
    exercise: { label: '運動', unit: '分鐘', min: 0, max: 1440, decimals: 0 },
    water: { label: '喝水', unit: '毫升', min: 0, max: 15000, decimals: 0 },
  };
  const KEYS = Object.keys(METRICS);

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
    const m = METRICS[key];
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
    if (!/^\d+(\.\d+)?$/.test(s)) return { error: `${METRICS[key].label}必須是數字` };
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

  function parseBackup(text, today) {
    let data;
    try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
    catch { throw new Error('檔案損壞，或不是備份檔'); }
    if (!isObject(data) || data.app !== APP_ID) throw new Error('這不是本 App 的備份檔');
    if (data.version !== VERSION) throw new Error('備份檔版本不支援，請先更新 App');
    return validateDays(data.days, today);
  }

  function serialize(days, exportedAt) {
    const data = { app: APP_ID, version: VERSION };
    if (exportedAt) data.exportedAt = exportedAt;
    data.days = days;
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

  return { METRICS, KEYS, MAX_IMPORT_BYTES, dateKey, addDays, isDateKey, parseInput, parseBackup, serialize, merge, setEntry, buildPatch, weeklyAverages };
});
