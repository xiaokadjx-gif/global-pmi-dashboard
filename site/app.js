const element = id => document.getElementById(id);
const monthsPerPage = 12;
let sheets = [], figures = {}, active, page = 0;
const regions = [
  ['americas', '美洲'], ['europe', '欧洲'], ['asia-pacific', '亚太'], ['economy-groups', '主要经济体组别']
];

function regionId(chart) {
  return regions.find(([, label]) => chart.kind === 'line' && chart.title.startsWith(label))?.[0];
}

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
  const objects = figures[active.name] || [];
  mountFigures(objects);
  const links = objects.flatMap(chart => {
    const id = regionId(chart);
    if (!id) return [];
    const link = document.createElement('a');
    link.href = '#' + id;
    link.textContent = chart.title;
    return [link];
  });
  element('regional-links').replaceChildren(...links);
  element('regional-links').hidden = !links.length;
  const target = document.getElementById(requested);
  if (target?.matches('.regional-chart')) target.scrollIntoView({block: 'start'});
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

function pmiColor(value) {
  const endpoint = value < 50 ? [217, 231, 253] : [249, 213, 222];
  const intensity = Math.min(1, Math.abs(value - 50) / 5);
  return 'rgb(' + endpoint.map(channel => Math.round(255 + (channel - 255) * intensity)).join(',') + ')';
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
  const heatmap = ["全球制造业PMI", "全球服务业PMI"].includes(active.name);
  grid.classList.toggle("pmi-heatmap", heatmap);
  function addRow(group, row, headings = false) {
    const tr = group.insertRow();
    if (heatmap && !headings && row[0] && row.slice(1).every(value => value === null || value === '')) {
      const th = document.createElement('th');
      th.colSpan = columns.length;
      th.scope = 'rowgroup';
      th.textContent = row[0];
      tr.className = 'pmi-group';
      tr.append(th);
      return;
    }
    if (heatmap && row[0] === '全球') tr.className = 'pmi-global';
    for (const index of columns) {
      const value = row[index];
      const cell = document.createElement(headings || index < fixed ? 'th' : 'td');
      if (headings) cell.scope = 'col';
      else if (index < fixed) cell.scope = 'row';
      cell.textContent = value === null || value === undefined || value === '#N/A' || value === '--' ? '' : value;
      if (typeof value === 'number' && index >= fixed) cell.className = 'number';
      if (heatmap && typeof value === 'number' && index >= fixed) {
        cell.style.backgroundColor = pmiColor(value);
        cell.textContent = value.toFixed(1);
      }
      if (index === 0) cell.classList.add('row-label');
      if (!headings && rows[header]?.[index] === '12 个月走势') drawSparkline(cell, row, index);
      tr.append(cell);
    }
  }
  if (header > 0) {
    const p = document.createElement('caption');
    p.textContent = heatmap ? rows[0][0] : rows.slice(0, header).flat().filter(Boolean).join(' · ');
    grid.append(p);
  }
  if (header >= 0) addRow(grid.createTHead(), rows[header], true);
  const body = grid.createTBody();
  for (const row of rows.slice(header + 1)) {
    if (heatmap && row[0] === rows[0][0] && row.length === 1) continue;
    addRow(body, row);
  }
  element('panel').hidden = false;

}
async function start() {
  try {
    const response = await fetch('sheets.json', {cache: 'no-cache'});
    if (!response.ok) throw new Error(response.status);
    const workbook = await response.json();
    const art = await fetch('figures/index.json', {cache: 'no-cache'});
    if (!art.ok) throw new Error(art.status);
    figures = await art.json();
    const hiddenSheets = new Set(['read me', '底稿_全球pmi', 'raw_全球pmi']);
    sheets = workbook.sheets.filter(sheet => !hiddenSheets.has(sheet.name.trim().toLowerCase()));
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
