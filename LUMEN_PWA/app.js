const C = { game: "539", title: "LUMEN｜今彩539", short: "LUMEN539" };
const KEY = "LOTTERY_" + C.game + "_V01";
const $ = id => document.getElementById(id);
const initialState = () => ({ history: [], draws: [], current: [] });

function validNumbers(value) {
  return C.game === "539" ? /^\\d{10}$/.test(value) : /^\\d{4}$/.test(value);
}
function normalizeLoadedState(value) {
  if (!value || typeof value !== "object") return initialState();
  const state = initialState();
  state.history = Array.isArray(value.history) ? value.history.filter(x =>
    x && typeof x === "object" && validNumbers(String(x.numbers || "")) &&
    typeof x.at === "string" && (x.period == null || typeof x.period === "string")
  ) : [];
  state.draws = Array.isArray(value.draws) ? value.draws.filter(d => {
    if (!d || typeof d.period !== "string" || !d.period) return false;
    if (C.game === "539") return Array.isArray(d.numbers) && d.numbers.length === 5 &&
      d.numbers.every(n => Number.isInteger(n) && n >= 1 && n <= 39) &&
      new Set(d.numbers).size === 5;
    return typeof d.result === "string" && /^\\d{4}$/.test(d.result);
  }) : [];
  state.current = Array.isArray(value.current)
    ? value.current.filter(x => validNumbers(String(x))).slice(0, 2).map(String)
    : [];
  return state;
}
let S = initialState();
try { S = normalizeLoadedState(JSON.parse(localStorage.getItem(KEY) || "null")); } catch {}
function persist() { localStorage.setItem(KEY, JSON.stringify(S)); }
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]
  );
}
function balls(values) {
  return values.map(n => `<span class="ball">${escapeHtml(n)}</span>`).join("");
}
function compareCandidate(candidate, draw) {
  if (!draw) return "尚未對獎";
  if (C.game === "539") {
    const selected = candidate.numbers.match(/.{2}/g).map(Number);
    const hits = selected.filter(n => draw.numbers.includes(n)).length;
    return `期別 ${escapeHtml(draw.period)}：${hits} 個號碼相同`;
  }
  const hits = candidate.numbers.split("").filter((n, i) => n === draw.result[i]).length;
  return `期別 ${escapeHtml(draw.period)}：${hits} 個位置相同`;
}
function render() {
  $("current").innerHTML = S.current.map((value, i) => {
    const digits = C.game === "539" ? value.match(/.{2}/g) || [] : value.split("");
    return `<div class="set"><b>第 ${i + 1} 組</b><div class="balls">${balls(digits)}</div></div>`;
  }).join("");
  $("hist").innerHTML = S.history.map(x => {
    const draw = x.period ? S.draws.find(d => String(d.period) === String(x.period)) : null;
    const periodLabel = x.period ? `期別 ${escapeHtml(x.period)}` : "未指定期別";
    return `<div class="record">${escapeHtml(new Date(x.at).toLocaleString("zh-TW"))} · ${periodLabel} · ${escapeHtml(x.numbers)} · ${compareCandidate(x, draw)}</div>`;
  }).join("") || "尚無候選紀錄";
  $("drawlist").innerHTML = S.draws.slice(-30).reverse().map(d =>
    `<div class="record">期別 ${escapeHtml(d.period)} · ${escapeHtml(d.date || "")} · ${C.game === "539" ? d.numbers.join(" ") : escapeHtml(d.result)}</div>`
  ).join("") || "尚無開獎資料";
}
function randomBelow(max) {
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const value = new Uint32Array(1);
  do { crypto.getRandomValues(value); } while (value[0] >= limit);
  return value[0] % max;
}
function pick() {
  if (C.game === "539") {
    const pool = Array.from({ length: 39 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randomBelow(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 5).sort((a, b) => a - b)
      .map(n => String(n).padStart(2, "0")).join("");
  }
  return Array.from({ length: 4 }, () => String(randomBelow(10))).join("");
}
$("gen").onclick = () => { S.current = [pick(), pick()]; render(); };
$("save").onclick = () => {
  if (!S.current.length) S.current = [pick(), pick()];
  const period = $("candidatePeriod").value.trim();
  S.current.forEach((numbers, i) => S.history.unshift({
    id: crypto.randomUUID(), at: new Date().toISOString(),
    group: i + 1, numbers, period: period || null
  }));
  try { persist(); render(); alert("已保存到本裝置"); }
  catch (err) { alert("保存失敗：" + err.message); }
};
document.querySelectorAll("nav button").forEach(button => {
  button.onclick = () => {
    document.querySelectorAll("main section").forEach(section => {
      section.hidden = section.id !== button.dataset.tab;
    });
  };
});
function downloadFile(name, content, type) {
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(new Blob([content], { type }));
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\\s]*[=+\\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function toCsv(rows) { return rows.map(row => row.map(csvCell).join(",")).join("\r\n"); }
$("csv").onclick = () => downloadFile(
  C.game + "_candidates.csv",
  toCsv([["created_at", "group", "period", "numbers"], ...S.history.map(x => [x.at, x.group, x.period || "", x.numbers])]),
  "text/csv;charset=utf-8"
);
$("drawcsv").onclick = () => {
  const rows = C.game === "539"
    ? [["period", "draw_date", "n1", "n2", "n3", "n4", "n5"], ...S.draws.map(d => [d.period, d.date, ...d.numbers])]
    : [["period", "draw_date", "result"], ...S.draws.map(d => [d.period, d.date, d.result])];
  downloadFile(C.game + "_draws.csv", toCsv(rows), "text/csv;charset=utf-8");
};
$("export").onclick = () => downloadFile(
  C.game + "_backup.json",
  JSON.stringify({ schema: "LOTTERY_BACKUP_V1", game: C.game, ...S }, null, 2),
  "application/json;charset=utf-8"
);
function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  text = text.replace(/^\\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(cell => cell !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error("CSV 引號未配對");
  row.push(field);
  if (row.some(cell => cell !== "")) rows.push(row);
  if (!rows.length) throw new Error("CSV 沒有資料");
  const headers = rows.shift().map(h => h.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error("CSV 欄位名稱重複");
  return rows.map(cells => Object.fromEntries(headers.map((h, i) => [h, (cells[i] || "").trim()])));
}
$("restore").onchange = async event => {
  try {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const value = JSON.parse(await file.text());
    if (value.schema !== "LOTTERY_BACKUP_V1" || value.game !== C.game)
      throw new Error("備份 App 身分不符");
    if (!Array.isArray(value.history) || !Array.isArray(value.draws) || !Array.isArray(value.current))
      throw new Error("備份資料結構不完整");
    const restored = normalizeLoadedState(value);
    if (restored.history.length !== value.history.length ||
        restored.draws.length !== value.draws.length ||
        restored.current.length !== value.current.length)
      throw new Error("備份包含格式錯誤的資料，未套用還原");
    S = restored; persist(); render(); alert("還原完成");
  } catch (err) { alert("還原失敗：" + err.message); }
  finally { event.target.value = ""; }
};
$("drawfile").onchange = async event => {
  try {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const rows = parseCsv(await file.text());
    const imported = rows.map(row => {
      const period = row.period || row.issue;
      const date = row.draw_date || row.date || "";
      if (!period) throw new Error("缺少期別");
      if (C.game === "539") {
        const numbers = ["n1", "n2", "n3", "n4", "n5"].map(key => Number(row[key]));
        if (numbers.some(n => !Number.isInteger(n) || n < 1 || n > 39) ||
            new Set(numbers).size !== 5) throw new Error("今彩539號碼格式錯誤");
        return { period, date, numbers: numbers.sort((a, b) => a - b) };
      }
      const result = row.result || row.numbers || "";
      if (!/^\\d{4}$/.test(result)) throw new Error("四星彩必須是四位數字，保留前導零");
      return { period, date, result };
    });
    const merged = new Map(S.draws.map(draw => [String(draw.period), draw]));
    imported.forEach(draw => merged.set(String(draw.period), draw));
    S.draws = [...merged.values()].sort((a, b) =>
      String(a.period).localeCompare(String(b.period), undefined, { numeric: true })
    );
    persist(); render();
    alert("已匯入 " + imported.length + " 期；請自行核對官方來源");
  } catch (err) { alert("匯入失敗：" + err.message); }
  finally { event.target.value = ""; }
};
render();
if ("serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(error => console.error("Service Worker registration failed", error));
}
