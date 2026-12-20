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

  let days = {};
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
    try { days = raw === null ? {} : Core.parseBackup(raw); }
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
  function commit(change) {
    load();
    if (blocked) return '目前無法儲存，請看頁面上方的說明。';
    const next = change(days);
    try { localStorage.setItem(STORE, Core.serialize(next)); }
    catch { return '儲存失敗，可能是空間不足。原有紀錄沒有變動。'; }
    days = next;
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
  setInterval(() => { if (today() !== labelDay) updateDayLabel(); }, 60000);

  // 更新沒動過的欄位；使用者正在輸入的內容不動。
  function fill() {
    updateDayLabel();
    const entry = days[formDate] || {};
    for (const k of KEYS) {
      if (touched.has(k)) continue;
      $(k).value = k in entry ? entry[k] : '';
      showError(k, '');
    }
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
      const span = `${n ? '' : '本週 '}${short(w.start)}–${short(w.end)}`;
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
  $('export').addEventListener('click', async () => {
    load();
    if (blocked) return say('backup-msg', '紀錄讀取失敗，無法匯出。', true);
    if (!Object.keys(days).length) return say('backup-msg', '還沒有紀錄可以匯出。', true);
    const name = `habit-log-${today()}.json`;
    const file = new File([Core.serialize(days, new Date().toISOString())], name, { type: 'application/json' });
    // iPhone 主畫面 App 的下載不可靠，改用系統分享選單，由使用者選「儲存到檔案」。
    if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return say('backup-msg', '已交給你選的位置，請確認檔案有存好。'); }
      catch (e) { if (e.name === 'AbortError') return say('backup-msg', '已取消匯出。'); }
    }
    const url = URL.createObjectURL(file);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    say('backup-msg', `已開始下載 ${name}，請確認檔案有存好。`);
  });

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
    $('conflict-rows').replaceChildren(...r.conflicts.map((c) => el('tr', {},
      el('td', {}, c.day), el('td', {}, `${METRICS[c.key].label}（${METRICS[c.key].unit}）`), el('td', {}, String(c.device)), el('td', {}, String(c.backup)))));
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
    const r = Core.merge(days, pending, useBackup);
    if (JSON.stringify([r.added, r.conflicts]) !== reviewed) {
      showImport(r);
      return say('backup-msg', '確認期間紀錄有變動，請再看一次比對結果。', true);
    }
    const incoming = pending;
    const err = commit((x) => Core.merge(x, incoming, useBackup).days);
    if (err) return say('backup-msg', err, true);
    closeImport();
    fill();
    render();
    const n = r.conflicts.length;
    say('backup-msg', `匯入完成：新增 ${r.added} 項` + (n ? `，${n} 項不同的數字${useBackup ? '已改用備份檔' : '保留裝置上的'}。` : '。'));
  });

  $('import').addEventListener('change', async () => {
    const file = $('import').files[0];
    if (!file) return;
    closeImport();
    say('backup-msg', '');
    try {
      if (file.size > Core.MAX_IMPORT_BYTES) throw new Error('檔案太大，不是正常的備份檔');
      const incoming = Core.parseBackup(await file.text(), today());
      if (!Object.keys(incoming).length) throw new Error('備份檔裡沒有任何紀錄');
      load();
      if (blocked) throw new Error('這台裝置上的紀錄讀取失敗，已停止寫入');
      const r = Core.merge(days, incoming);
      if (!r.added && !r.conflicts.length) return say('backup-msg', '備份檔的內容這台裝置都有了，沒有變動。');
      pending = incoming;
      showImport(r);
    } catch (e) {
      say('backup-msg', `匯入失敗：${e.message}。原有紀錄沒有變動。`, true);
    } finally {
      $('import').value = '';
    }
  });

  $('wipe').addEventListener('click', () => {
    if (!confirm('要刪除這台裝置上的所有紀錄嗎？刪除後無法復原，建議先匯出備份。')) return;
    try { localStorage.removeItem(STORE); } catch { return say('backup-msg', '刪除失敗。', true); }
    load();
    touched.clear();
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
