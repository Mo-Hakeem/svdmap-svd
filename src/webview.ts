import { ParsedSvd } from './parser';

export function getSvdWebviewContent(parsed: ParsedSvd, fileName: string, baselineDiff?: unknown): string {
  const payload = JSON.stringify({ fileName, ...parsed, baselineDiff }).replace(/<\//g, '<\\/');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>
  :root { color-scheme: dark light; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
    font-size: 12px; background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-editor-foreground, #d4d4d4); display: flex; flex-direction: column; overflow: hidden;
  }
  .mono { font-family: var(--vscode-editor-font-family, 'Cascadia Code', Consolas, monospace); }
  #toolbar {
    display: flex; gap: 8px; align-items: center; padding: 8px 12px;
    background: var(--vscode-editorWidget-background, #252526);
    border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c); flex: 0 0 auto;
  }
  input[type="text"], button {
    background: var(--vscode-input-background, #3c3c3c); color: var(--vscode-input-foreground, #d4d4d4);
    border: 1px solid var(--vscode-input-border, #555); padding: 3px 8px; border-radius: 3px; font: inherit;
  }
  input[type="text"] { width: 240px; }
  button { cursor: pointer; }
  .right { margin-left: auto; }
  #main { flex: 1 1 auto; display: flex; overflow: hidden; }
  #sidebar { width: 240px; overflow-y: auto; border-right: 1px solid var(--vscode-panel-border, #3c3c3c); padding: 6px; }
  #detail { flex: 1 1 auto; overflow-y: auto; padding: 12px; }
  .p-item { padding: 5px 8px; border-radius: 4px; cursor: pointer; display: flex; justify-content: space-between; }
  .p-item:hover { background: var(--vscode-list-hoverBackground, #2a2d2e); }
  .p-item.active { background: var(--vscode-list-activeSelectionBackground, #094771); color: #fff; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--vscode-panel-border, #2d2d2d); vertical-align: top; }
  th { background: var(--vscode-editorWidget-background, #252526); color: #aaa; font-size: 11px; }
  tr.reg-row { cursor: pointer; }
  tr.reg-row:hover td { background: var(--vscode-list-hoverBackground, #2a2d2e); }
  .addr { color: var(--vscode-textLink-foreground, #569cd6); cursor: pointer; }
  .sec-name { color: var(--vscode-symbolIcon-structForeground, #c586c0); font-weight: 600; }
  .muted { color: var(--vscode-descriptionForeground, #888); }
  #toast {
    position: fixed; bottom: 18px; right: 18px; padding: 4px 10px;
    background: var(--vscode-notifications-background, #333); color: #fff;
    border: 1px solid var(--vscode-focusBorder, #007fd4); border-radius: 3px;
    font-size: 11px; opacity: 0; pointer-events: none; transition: opacity 0.15s;
  }
  #toast.show { opacity: 1; }
  .bitpanel { margin-top:8px; }
  .bitrow { display:flex; gap:2px; overflow-x:auto; padding-bottom:2px; }
  .bitlegend { font-size:10px; color:#888; width:34px; flex:0 0 auto; padding-top:1px; }
  .bitcells { display:flex; }
  .bitcell { font-size:9px; color:#888; width:14px; text-align:center; flex:0 0 auto; }
  .fbarrow { position:relative; height:16px; margin:4px 0 2px 36px; background:rgba(128,128,128,0.12); border-radius:3px; overflow:hidden; }
  .fbar { position:absolute; top:0; bottom:0; font-size:9px; line-height:16px; padding:0 3px; white-space:nowrap; overflow:hidden; background:rgba(86,156,214,0.35); color:#9cdcfe; border-right:1px solid rgba(128,128,128,0.4); }
  .codec { display:flex; gap:6px; align-items:center; margin:6px 0 0 36px; flex-wrap:wrap; }
  .codec input[type="text"], .codec input:not([type]) { width:180px; }
  .codec button { padding:2px 8px; }
  .svd-out { width:100%; font-size:11px; }
  .svd-f { display:inline-flex; gap:4px; align-items:center; margin:2px 8px 2px 0; }
  .svd-f input { width:70px; }
</style>
</head>
<body>
<div id="toolbar">
  <span id="title" class="mono" style="font-weight:600;font-size:13px;"></span>
  <input id="search" type="text" placeholder="Filter peripherals or registers...">
  <span class="right"><button id="liveBtn" type="button" title="Read register values from the active debug session">Live Values</button><button id="expCBtn" type="button">Export C Header</button><button id="openRawBtn" type="button">Open Raw XML</button></span>
</div>
<div id="main">
  <div id="sidebar"></div>
  <div id="detail"></div>
</div>
<div id="toast"></div>
<script>
const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
let DATA = ${payload};
let selectedIdx = 0;
let LIVE = {};
let expandedRegs = new Set();
const titleEl = document.getElementById('title');
const searchEl = document.getElementById('search');
const sidebarEl = document.getElementById('sidebar');
const detailEl = document.getElementById('detail');
const liveBtnEl = document.getElementById('liveBtn');
const expCBtnEl = document.getElementById('expCBtn');
const toastEl = document.getElementById('toast');

function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function hex(n) { if (!Number.isFinite(n)) return '-'; return '0x' + BigInt(Math.trunc(n)).toString(16).toUpperCase().padStart(8, '0'); }
function showToast(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(showToast._t); showToast._t = setTimeout(() => toastEl.classList.remove('show'), 1400); }

function diffBannerHtml() {
  const d = DATA.baselineDiff;
  if (!d) return '';
  const parts = [];
  if (d.addedPeripherals && d.addedPeripherals.length) parts.push('<span style="color:#6a9955;">+' + d.addedPeripherals.length + ' peripherals</span> ' + esc(d.addedPeripherals.slice(0, 6).join(', ')) + (d.addedPeripherals.length > 6 ? '…' : ''));
  if (d.removedPeripherals && d.removedPeripherals.length) parts.push('<span style="color:#f48771;">-' + d.removedPeripherals.length + ' peripherals</span> ' + esc(d.removedPeripherals.slice(0, 6).join(', ')) + (d.removedPeripherals.length > 6 ? '…' : ''));
  if (d.changed && d.changed.length) {
    const det = d.changed.slice(0, 4).map(c => esc(c.name) + ' (+' + c.addedRegs.length + '/-' + c.removedRegs.length + '/~' + c.changedRegs.length + ')').join(', ');
    parts.push('<span style="color:#dcdcaa;">' + d.changed.length + ' changed peripherals</span> ' + det + (d.changed.length > 4 ? '…' : ''));
  }
  if (!parts.length) return '<div class="warn-banner" style="margin-bottom:8px;">No differences vs baseline.</div>';
  return '<div class="warn-banner" style="margin-bottom:8px;"><strong>SVD baseline diff:</strong> ' + parts.join(' &nbsp;|&nbsp; ') + '</div>';
}

function render() {
  titleEl.textContent = DATA.deviceName + ' (' + DATA.peripherals.length + ' peripherals)';
  const q = searchEl.value.trim().toLowerCase();
  const matchField = (f) => !q || f.name.toLowerCase().includes(q) || (f.description || '').toLowerCase().includes(q);
  const periphs = DATA.peripherals
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q) ||
      p.registers.some(r => r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q) || r.fields.some(matchField)));
  if (!periphs.length) {
    sidebarEl.innerHTML = '';
    detailEl.innerHTML = '<div class="muted">No peripherals match.</div>';
    return;
  }
  if (!periphs.some(x => x.idx === selectedIdx)) selectedIdx = periphs[0].idx;

  sidebarEl.innerHTML = periphs.map(({ p, idx }) =>
    '<div class="p-item' + (idx === selectedIdx ? ' active' : '') + '" data-p="' + idx + '">' +
      '<span class="mono">' + esc(p.name) + '</span>' +
      '<span class="mono muted">' + hex(p.baseAddress) + '</span>' +
    '</div>'
  ).join('');

  const cur = DATA.peripherals[selectedIdx];
  if (!cur) { detailEl.innerHTML = '<div class="muted">Select a peripheral.</div>'; return; }

  const regs = cur.registers.filter(r => !q || cur.name.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q) || r.fields.some(matchField));
  let html = diffBannerHtml();
  html += '<h2 class="mono sec-name" style="margin:0 0 4px;">' + esc(cur.name) + ' <span class="addr" data-copy="' + hex(cur.baseAddress) + '">' + hex(cur.baseAddress) + '</span></h2>';
  if (cur.description) html += '<div class="muted" style="margin-bottom:8px;">' + esc(cur.description) + '</div>';
  html += '<div style="display:flex;gap:6px;align-items:center;margin:8px 0 4px;">' +
    '<button id="expandRegsBtn" type="button">Expand All</button>' +
    '<button id="collapseRegsBtn" type="button">Collapse All</button>' +
    '<span class="muted mono">Registers (' + regs.length + ')</span>' +
  '</div>';
  html += '<table><thead><tr><th>Register</th><th>Address</th><th>Offset</th><th>Reset</th><th>Live</th><th>Access</th><th>Description</th></tr></thead><tbody>';
  for (const r of regs) {
    const abs = cur.baseAddress + r.offset;
    const rk = cur.name + '.' + r.name;
    const open = expandedRegs.has(rk);
    html += '<tr class="reg-row" data-reg="' + esc(rk) + '">' +
      '<td class="mono sec-name">' + (r.fields.length ? (open ? '&#9662; ' : '&#9656; ') : '') + esc(r.name) + '</td>' +
      '<td class="mono addr" data-copy="' + hex(abs) + '">' + hex(abs) + '</td>' +
      '<td class="mono muted">0x' + r.offset.toString(16).toUpperCase() + '</td>' +
      '<td class="mono">' + (r.resetValue !== undefined ? hex(r.resetValue) : '-') + '</td>' +
      '<td class="mono" style="color:#4ec9b0;">' + (LIVE[String(abs)] ? esc(LIVE[String(abs)]) : (Object.keys(LIVE).length ? '-' : '')) + '</td>' +
      '<td class="mono muted">' + esc(r.access || '-') + '</td>' +
      '<td class="muted">' + esc(r.description || '') + '</td>' +
    '</tr>';
    if (open && r.fields.length) {
      html += '<tr><td colspan="7" style="padding:6px 12px 10px 24px;background:rgba(128,128,128,0.05);">' +
        '<table style="margin:0;"><thead><tr><th>Bits</th><th>Field</th><th>Access</th><th>Description</th></tr></thead><tbody>' +
        r.fields.map(f => {
          const msb = f.lsb + f.width - 1;
          const bits = f.width === 1 ? '[' + f.lsb + ']' : '[' + msb + ':' + f.lsb + ']';
          const enums = (f.enumeratedValues || []).map(e => e.name + '=' + hex(e.value) + (e.description ? ' (' + e.description + ')' : '')).join('; ');
          const desc = esc(f.description || '') + (enums ? '<div class="muted" style="font-size:11px;margin-top:2px;">' + esc(enums) + '</div>' : '');
          return '<tr><td class="mono addr">' + bits + '</td><td class="mono"><strong>' + esc(f.name) + '</strong></td><td class="mono muted">' + esc(f.access || '-') + '</td><td class="muted">' + desc + '</td></tr>';
        }).join('') +
        '</tbody></table>' + bitPanelHtml(r) + '</td></tr>';
    }
  }
  html += '</tbody></table>';
  detailEl.innerHTML = html;
}

sidebarEl.addEventListener('click', (e) => {
  const it = e.target.closest('[data-p]');
  if (it) { selectedIdx = parseInt(it.dataset.p, 10); render(); }
});
detailEl.addEventListener('click', (e) => {
  if (e.target.id === 'expandRegsBtn' || e.target.id === 'collapseRegsBtn') {
    const cur = DATA.peripherals[selectedIdx];
    const q = searchEl.value.trim().toLowerCase();
    if (cur) {
      const regs = cur.registers.filter(r => !q || cur.name.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
      for (const r of regs) {
        const k = cur.name + '.' + r.name;
        if (e.target.id === 'expandRegsBtn') { if (r.fields.length) expandedRegs.add(k); }
        else expandedRegs.delete(k);
      }
    }
    render();
    return;
  }
  const cp = e.target.closest('[data-copy]');
  if (cp) {
    e.stopPropagation();
    if (vscode) vscode.postMessage({ type: 'copy', text: cp.dataset.copy });
    showToast('Copied ' + cp.dataset.copy);
    return;
  }
  const rr = e.target.closest('tr[data-reg]');
  if (rr) {
    const k = rr.dataset.reg;
    if (expandedRegs.has(k)) expandedRegs.delete(k); else expandedRegs.add(k);
    render();
  }
});
searchEl.addEventListener('input', render);
document.getElementById('openRawBtn').addEventListener('click', () => { if (vscode) vscode.postMessage({ type: 'openRaw' }); });

function cIdent(s) { return String(s).replace(/[^A-Za-z0-9_]/g, '_').replace(/^([0-9])/, '_$1'); }
function genHeader() {
  const guard = 'SVD_' + cIdent(DATA.deviceName).toUpperCase() + '_H';
  const out = ['#ifndef ' + guard, '#define ' + guard, '#include <stdint.h>', ''];
  for (const p of DATA.peripherals) {
    const pn = cIdent(p.name).toUpperCase();
    out.push('/* ' + p.name + ' @ ' + hex(p.baseAddress) + ' */');
    out.push('#define ' + pn + '_BASE 0x' + p.baseAddress.toString(16).toUpperCase().padStart(8, '0') + 'UL');
    for (const r of p.registers) {
      const rn = cIdent(r.name).toUpperCase();
      out.push('#define ' + pn + '_' + rn + ' 0x' + r.offset.toString(16).toUpperCase() + 'UL');
      if (r.resetValue !== undefined) out.push('#define ' + pn + '_' + rn + '_RESET 0x' + r.resetValue.toString(16).toUpperCase() + 'UL');
      for (const f of r.fields) {
        const fn = cIdent(f.name).toUpperCase();
        const mask = f.width >= 32 ? '0xFFFFFFFFUL' : '0x' + ((2 ** f.width) - 1).toString(16).toUpperCase() + 'UL';
        out.push('#define ' + pn + '_' + rn + '_' + fn + '_Pos ' + f.lsb);
        out.push('#define ' + pn + '_' + rn + '_' + fn + '_Msk (' + mask + ' << ' + pn + '_' + rn + '_' + fn + '_Pos)');
      }
    }
    out.push('');
  }
  out.push('#endif /* ' + guard + ' */');
  return out.join('\\n');
}
liveBtnEl.addEventListener('click', () => {
  const cur = DATA.peripherals[selectedIdx];
  if (!cur) return;
  const reads = cur.registers.slice(0, 200).map(r => ({
    addr: cur.baseAddress + r.offset,
    count: Math.min(Math.max(Math.ceil((r.size || 32) / 8), 1), 8),
    key: String(cur.baseAddress + r.offset),
  }));
  if (vscode) vscode.postMessage({ type: 'readLive', reads });
  showToast('Reading ' + reads.length + ' registers from debug session...');
});
expCBtnEl.addEventListener('click', () => {
  const text = genHeader();
  if (vscode) vscode.postMessage({ type: 'copy', text });
  showToast('Copied C header (' + DATA.peripherals.length + ' peripherals)');
});
window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'update' && e.data.payload) {
    DATA = e.data.payload;
    render();
  } else if (e.data && e.data.type === 'liveValues' && e.data.values) {
    if (e.data.error) showToast(e.data.error);
    LIVE = e.data.values;
    render();
  }
});
function escH(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function bitPanelHtml(r) {
  const size = r.size || 32;
  if (!r.fields.length || size <= 0 || size > 64) return '';
  let cells = '';
  for (let i = size - 1; i >= 0; i--) cells += '<span class="bitcell">' + i + '</span>';
  const bars = r.fields.map(f => {
    const left = (f.lsb / size) * 100;
    const width = Math.max(0.8, (f.width / size) * 100);
    return '<div class="fbar" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;" title="' + escH(f.name) + '">' + escH(f.name) + '</div>';
  }).join('');
  const fieldsJson = JSON.stringify(r.fields.map(f => ({ n: f.name, l: f.lsb, w: f.width, ev: (f.enumeratedValues || []).map(e => [e.name, e.value]) })));
  const reset = r.resetValue !== undefined ? '0x' + r.resetValue.toString(16).toUpperCase() : '';
  return '<div class="bitpanel" data-size="' + size + '" data-fields="' + escH(fieldsJson) + '">' +
    '<div class="bitrow"><div class="bitlegend">bits</div><div class="bitcells">' + cells + '</div></div>' +
    '<div class="fbarrow">' + bars + '</div>' +
    '<div class="codec"><input type="text" class="svd-val" value="' + reset + '" placeholder="value hex"><button class="svd-dec" type="button">Decode</button><button class="svd-enc" type="button">Encode</button><div class="svd-out muted"></div></div>' +
  '</div>';
}

function svdDecode(panel) {
  const inp = panel.querySelector('.svd-val');
  const out = panel.querySelector('.svd-out');
  const t = (inp.value || '').trim();
  if (!t) { out.innerHTML = ''; return; }
  let v;
  try { v = BigInt(t.toLowerCase().startsWith('0x') ? t : '0x' + t); } catch { out.textContent = 'bad value'; return; }
  const fields = JSON.parse(panel.dataset.fields || '[]');
  out.innerHTML = fields.map(f => {
    const mask = (1n << BigInt(f.w)) - 1n;
    const val = Number((v >> BigInt(f.l)) & mask);
    const en = (f.ev || []).find(e => e[1] === val);
    return '<span class="svd-f"><span class="mono">' + escH(f.n) + '</span><input class="svd-fv" data-l="' + f.l + '" data-w="' + f.w + '" value="' + val + '"><span class="muted">' + (en ? escH(en[0]) : '') + '</span></span>';
  }).join('');
}

function svdEncode(panel) {
  const inp = panel.querySelector('.svd-val');
  let acc = 0n;
  for (const f of panel.querySelectorAll('.svd-fv')) {
    let x;
    try { x = BigInt((f.value || '0').trim() || '0'); } catch { continue; }
    const l = parseInt(f.dataset.l, 10), w = parseInt(f.dataset.w, 10);
    const mask = (1n << BigInt(w)) - 1n;
    acc |= (x & mask) << BigInt(l);
  }
  inp.value = '0x' + acc.toString(16).toUpperCase();
}

detailEl.addEventListener('click', (e) => {
  const dec = e.target.closest('.svd-dec');
  const enc = e.target.closest('.svd-enc');
  if (dec) { const p = dec.closest('.bitpanel'); if (p) svdDecode(p); }
  if (enc) { const p = enc.closest('.bitpanel'); if (p) svdEncode(p); }
});
render();
</script>
</body>
</html>`;
}
