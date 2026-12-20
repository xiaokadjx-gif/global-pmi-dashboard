const element = id => document.getElementById(id);
const monthsPerPage = 12;

const regions = [
  ['americas', '美洲'], ['europe', '欧洲'], ['asia-pacific', '亚太'], ['economy-groups', '主要经济体组别']
];

function regionId(chart) {
  return regions.find(([, label]) => chart.kind === 'line' && chart.title.startsWith(label))?.[0];
}

function mountSheet(sheet, objects, id) {
  const panel = element('sheet-template').content.firstElementChild.cloneNode(true);
  panel.id = id;
  const part = name => panel.querySelector('[data-part="' + name + '"]');
  part('title').id = id + '-title';
  panel.setAttribute('aria-labelledby', id + '-title');
  panel.querySelector('.table-scroll').setAttribute('aria-labelledby', id + '-title');
  let page = 0;
  part('prev').onclick = () => { page--; render(sheet, part, page); };
  part('next').onclick = () => { page++; render(sheet, part, page); };
  render(sheet, part, page);
  mountFigures(objects, part('workbook-figures'), part('workbook-pictures'), id);
  const links = objects.flatMap(chart => {
    const region = regionId(chart);
    if (!region) return [];
    const link = document.createElement('a');
    link.href = '#' + (id === 'sheet-1' ? region : id + '-' + region);
    link.textContent = chart.title;
    return [link];
  });
  part('regional-links').replaceChildren(...links);
  part('regional-links').hidden = !links.length;
  element('panels').append(panel);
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

function render(sheet, part, page) {
  part('title').textContent = sheet.name;
  const {rows, header, fixed, width} = sheet;
  const paged = header >= 0 && width - fixed > monthsPerPage + 1;
  const start = paged ? fixed + page * monthsPerPage : fixed;
  const end = paged ? Math.min(start + monthsPerPage, width) : width;
  part('pages').hidden = !paged;
  part('prev').disabled = page === 0;
  part('next').disabled = end === width;
  part('page').textContent = (page + 1) + ' / ' + Math.ceil((width - fixed) / monthsPerPage);
  const columns = Array.from({length: fixed}, (_, i) => i);
  for (let i = start; i < end; i++) columns.push(i);
  const grid = part('grid');
  grid.replaceChildren();
  const heatmap = ["全球制造业PMI", "全球服务业PMI"].includes(sheet.name);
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

}
async function start() {
  try {
    const response = await fetch('sheets.json', {cache: 'no-cache'});
    if (!response.ok) throw new Error(response.status);
    const workbook = await response.json();
    const art = await fetch('figures/index.json', {cache: 'no-cache'});
    if (!art.ok) throw new Error(art.status);
    const figures = await art.json();
    const hiddenSheets = new Set(['read me', '底稿_全球pmi', 'raw_全球pmi']);
    const seasonal = /全球(?:标普)?制造业\s*PMI\s*季节图/i;
    const sheets = workbook.sheets.filter(sheet => !hiddenSheets.has(sheet.name.trim().toLowerCase()) && !seasonal.test(sheet.name));
    if (!sheets.length) throw new Error('Empty workbook');
    element('status').textContent = workbook.latest ? '最新数据月份 ' + workbook.latest : '';
    sheets.forEach((sheet, i) => {
      const link = document.createElement('a');
      link.href = '#sheet-' + (i + 1);
      link.textContent = sheet.name;
      element('sheets').append(link);
      // The manufacturing Excel camera images repeat the live table and charts.
      const manufacturing = sheet.name === '全球制造业PMI';
      const objects = (figures[sheet.name] || []).filter(figure =>
        !seasonal.test(figure.title) && !(manufacturing && figure.kind === 'image'));
      if (manufacturing) objects.unshift(...(figures['全球制造业PMI季节图'] || []));
      mountSheet(sheet, objects, 'sheet-' + (i + 1));
    });
    element('size').oninput = event => document.documentElement.style.setProperty('--reading-size', event.target.value + 'px');
    const target = element(location.hash.slice(1));
    if (target) target.scrollIntoView({block: "start"});
  } catch (error) {
    element('status').textContent = '工作簿读取失败，请稍后刷新。';
    console.error(error);
  }
}
start();

