const element = id => document.getElementById(id);
const monthsPerPage = 12;
let sheets = [], active, page = 0;

function goToSheet() {
  const requested = location.hash.slice(1);
  active = sheets.find((_, i) => 'sheet-' + (i + 1) === requested)
    || sheets.find(sheet => sheet.name === '全球制造业PMI') || sheets[0];
  page = 0;
  [...element('sheets').children].forEach((link, i) => {
    if (sheets[i] === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  render();
}

function drawSparkline(cell, row, index) {
  const values = row.slice(1, index).reverse();
  const points = values.filter(Number.isFinite);
  if (!points.length) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'sparkline';
  canvas.width = 180;
  canvas.height = 48;
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  const low = Math.min(49, ...points), high = Math.max(51, ...points);
  const x = i => 4 + i * 172 / Math.max(1, values.length - 1);
  const y = value => 4 + 40 * (high - value) / (high - low);
  context.strokeStyle = '#c5d3e0';
  context.beginPath(); context.moveTo(4, y(50)); context.lineTo(176, y(50)); context.stroke();
  context.strokeStyle = '#346283';
  context.lineWidth = 2.5;
  context.beginPath();
  values.forEach((value, i) => {
    if (!Number.isFinite(value)) return;
    if (Number.isFinite(values[i - 1])) context.lineTo(x(i), y(value));
    else context.moveTo(x(i), y(value));
  });
  context.stroke();
  cell.append(canvas);
}

function render() {
  element('title').textContent = active.name;
  const {rows, header, fixed, width} = active;
  const paged = header >= 0 && width - fixed > monthsPerPage + 1;
  const start = paged ? fixed + page * monthsPerPage : fixed;
  const end = paged ? Math.min(start + monthsPerPage, width) : width;
  element('pages').hidden = !paged;
  element('prev').disabled = page === 0;
  element('next').disabled = end === width;
  element('page').textContent = (page + 1) + ' / ' + Math.ceil((width - fixed) / monthsPerPage);
  const columns = Array.from({length: fixed}, (_, i) => i);
  for (let i = start; i < end; i++) columns.push(i);
  const grid = element('grid');
  grid.replaceChildren();
  function addRow(group, row, headings = false) {
    const tr = group.insertRow();
    for (const index of columns) {
      const value = row[index];
      const cell = document.createElement(headings || index < fixed ? 'th' : 'td');
      if (headings) cell.scope = 'col';
      else if (index < fixed) cell.scope = 'row';
      cell.textContent = value === null || value === undefined || value === '#N/A' || value === '--' ? '' : value;
      if (typeof value === 'number' && index >= fixed) cell.className = 'number';
      if (index === 0) cell.classList.add('row-label');
      if (!headings && rows[header]?.[index] === '12 个月走势') drawSparkline(cell, row, index);
      tr.append(cell);
    }
  }
  if (header > 0) {
    const p = document.createElement('caption');
    p.textContent = rows.slice(0, header).flat().filter(Boolean).join(' · ');
    grid.append(p);
  }
  if (header >= 0) addRow(grid.createTHead(), rows[header], true);
  const body = grid.createTBody();
  for (const row of rows.slice(header + 1)) addRow(body, row);
  element('panel').hidden = false;
  drawSeason();
}
function drawSeason() {
  const canvas = element('season'), legend = element('legend');
  const seasonal = active.name.includes('季节图');
  canvas.hidden = legend.hidden = !seasonal;
  legend.replaceChildren();
  if (!seasonal) return;
  const lines = active.rows.slice(active.header + 1).filter(row =>
    typeof row[0] === 'number' && row.slice(1, 13).some(Number.isFinite));
  const values = lines.flatMap(row => row.slice(1, 13).filter(Number.isFinite));
  if (!values.length) return;
  const width = canvas.clientWidth, height = 248, ratio = devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '11px system-ui';
  const min = Math.min(48, Math.floor(Math.min(...values)));
  const max = Math.max(52, Math.ceil(Math.max(...values)));
  const x = i => 35 + i * (width - 57) / 11;
  const y = n => 15 + (max - n) * 198 / (max - min);
  for (const n of [min, 50, max]) {
    ctx.strokeStyle = n === 50 ? '#8396a9' : '#d7e1eb';
    ctx.beginPath(); ctx.moveTo(x(0), y(n)); ctx.lineTo(x(11), y(n)); ctx.stroke();
    ctx.fillStyle = '#526579'; ctx.fillText(n, 7, y(n) + 3);
  }
  for (let i = 0; i < 12; i++) {
    if (width > 480 || i % 2 === 0 || i === 11) ctx.fillText(i + 1, x(i) - 3, 237);
  }
  const colors = ['#7d95ad', '#95634b', '#527663', '#234b7a', '#875d86'];
  lines.forEach((row, series) => {
    const color = colors[series % colors.length];
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 2;
    row.slice(1, 13).forEach((value, i) => {
      if (!Number.isFinite(value)) return;
      if (i > 0 && Number.isFinite(row[i])) {
        ctx.beginPath(); ctx.moveTo(x(i - 1), y(row[i])); ctx.lineTo(x(i), y(value)); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x(i), y(value), 2.6, 0, 2 * Math.PI); ctx.fill();
    });
    const item = document.createElement('span');
    item.style.color = color;
    item.textContent = '● ' + row[0];
    legend.append(item);
  });
}

async function start() {
  try {
    const response = await fetch('sheets.json', {cache: 'no-cache'});
    if (!response.ok) throw new Error(response.status);
    const workbook = await response.json();
    sheets = workbook.sheets;
    if (!sheets.length) throw new Error('Empty workbook');
    element('status').textContent = sheets.length + ' 张工作表'
      + (workbook.latest ? ' · 最新数据月份 ' + workbook.latest : '');
    sheets.forEach((sheet, i) => {
      const link = document.createElement('a');
      link.href = '#sheet-' + (i + 1);
      link.textContent = sheet.name;
      element('sheets').append(link);
    });
    window.addEventListener('hashchange', goToSheet);
    window.addEventListener('resize', drawSeason);
    element('prev').onclick = () => { page--; render(); };
    element('next').onclick = () => { page++; render(); };
    element('size').oninput = event => document.documentElement.style.setProperty('--reading-size', event.target.value + 'px');
    goToSheet();
  } catch (error) {
    element('status').textContent = '工作簿读取失败，请稍后刷新。';
    console.error(error);
  }
}
start();

