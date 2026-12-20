function mountFigures(objects, gallery, pictureGallery, panelId) {
  gallery.replaceChildren();
  pictureGallery.replaceChildren();
  const lines = (objects || []).filter(item => item.kind === 'line');
  const pictures = (objects || []).filter(item => item.kind === 'image');
  gallery.hidden = !lines.length;
  pictureGallery.hidden = !pictures.length;
  for (const object of [...lines.filter(item => item.overview), ...lines.filter(item => !item.overview)]) {
    const figure = document.createElement('figure');
    const id = regionId(object);
    if (id) {
      figure.id = panelId === 'sheet-1' ? id : panelId + '-' + id;
      figure.classList.add('regional-chart');
    }
    if (object.overview) figure.classList.add('excel-overview');
    mountLine(figure, object);
    gallery.append(figure);
  }
  for (const picture of pictures) {
    const figure = document.createElement('figure');
    mountPicture(figure, picture);
    pictureGallery.append(figure);
  }
}

function mountPicture(figure, picture) {
  figure.className = 'camera';
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const image = document.createElement('img');
  image.src = 'figures/' + encodeURIComponent(picture.file);
  image.alt = picture.title;
  image.loading = 'lazy';
  summary.append(image);
  details.append(summary);
  figure.append(details);
  if (!picture.rows.length) return;
  const section = document.createElement('div');
  section.className = 'table-scroll';
  section.tabIndex = 0;
  const table = document.createElement('table');
  const caption = table.createCaption();
  caption.textContent = '图片引用范围 ' + picture.address;
  for (const row of picture.rows) {
    if (!row.some(value => value !== null && value !== '')) continue;
    const tr = table.insertRow();
    for (const value of row) tr.insertCell().textContent = value ?? '';
  }
  section.append(table);
  details.append(section);
}

function mountLine(figure, chart) {
  const title = document.createElement('figcaption');
  title.textContent = chart.title;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', chart.title + '，点击图中月份查看读数');
  const legend = document.createElement('div');
  legend.className = 'excel-legend';
  const controls = document.createElement('div');
  controls.className = 'excel-readout';
  const monthLabel = document.createElement('label');
  monthLabel.textContent = '读数月份 ';
  const select = document.createElement('select');
  const readout = document.createElement('ul');
  readout.setAttribute('aria-live', 'polite');
  select.append(new Option('请选择', ''));
  chart.periods.forEach((period, i) => select.append(new Option(period, String(i))));
  monthLabel.append(select);
  controls.append(monthLabel, readout);
  figure.append(title);
  if (chart.legend === 't') figure.append(legend);
  figure.append(canvas);
  if (chart.legend !== 't') figure.append(legend);
  figure.append(controls);
  if(chart.note){
    const p=document.createElement('p');
    p.style.cssText='line-height:1.8;background:#f0f5fa;color:#243855;padding:14px;text-align:left';
    p.textContent=chart.note;
    figure.append(p);
  }

  for (const series of chart.traces) {
    const item = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.style.borderColor = series.color;
    swatch.style.borderTopStyle = series.dash === 'solid' ? 'solid' : 'dashed';
    item.append(swatch, series.name);
    legend.append(item);
  }

  let selected = null;
  const padding = {left: 42, right: 25};
  const last = chart.periods.length - 1;
  function draw() {
    const width = canvas.clientWidth;
    if (!width) return;
    const height = canvas.clientHeight, ratio = devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const top = 17, bottom = height - 37;
    const x = i => padding.left + i * (width - padding.left - padding.right) / Math.max(1, last);
    const y = value => top + (chart.maximum - value) * (bottom - top) / (chart.maximum - chart.minimum);
    const fontSize = Math.max(11, Math.min(14, Math.round(width / 65)));
    context.font = fontSize + 'px "Microsoft YaHei", sans-serif';
    context.fillStyle = '#50627e';
    context.lineWidth = 1;
    for (let value = chart.minimum; value <= chart.maximum + 1e-6; value += chart.step) {
      const position = y(value);
      context.textAlign = 'right';
      context.fillText(Number(value.toFixed(6)), padding.left - 7, position + 4);
      context.strokeStyle = chart.grid ? '#e1e6ee' : '#50627e';
      context.beginPath();
      context.moveTo(x(0), position);
      context.lineTo(chart.grid ? x(last) : x(0) + 4, position);
      context.stroke();
    }
    context.strokeStyle = '#50627e';
    context.beginPath();
    context.moveTo(x(0), top);
    context.lineTo(x(0), bottom);
    context.lineTo(x(last), bottom);
    context.stroke();
    context.textAlign = 'center';
    const step = Math.max(chart.tick_skip, Math.ceil(chart.periods.length * (fontSize * 2.8 + 5) / Math.max(1, width - 67)));
    chart.periods.forEach((period, i) => {
      if (i % step === 0) context.fillText(/^\d{4}-\d{2}$/.test(period) ? period.slice(2) : period, x(i), bottom + 20);
    });
    context.save();
    context.beginPath();
    context.rect(x(0) - 4, top - 4, x(last) - x(0) + 8, bottom - top + 8);
    context.clip();
    if (selected !== null) {
      context.strokeStyle = '#899bad';
      context.setLineDash([4, 4]);
      context.beginPath();
      context.moveTo(x(selected), top);
      context.lineTo(x(selected), bottom);
      context.stroke();
    }
    for (const series of chart.traces) {
      context.strokeStyle = context.fillStyle = series.color;
      context.lineWidth = series.width;
      context.lineCap = 'round';
      context.setLineDash(series.dash === 'solid' ? [] : [6, 4]);
      context.beginPath();
      series.values.forEach((value, i) => {
        if (!Number.isFinite(value)) return;
        const previous = series.values[i - 1];
        if (!Number.isFinite(previous)) {
          context.moveTo(x(i), y(value));
          return;
        }
        if(chart.note){context.lineTo(x(i),y(value));return;}
        const before = Number.isFinite(series.values[i - 2]) ? series.values[i - 2] : previous;
        const after = Number.isFinite(series.values[i + 1]) ? series.values[i + 1] : value;
        const third = (x(i) - x(i - 1)) / 3;
        context.bezierCurveTo(x(i - 1) + third, y(previous + (value - before) / 6),
          x(i) - third, y(value - (after - previous) / 6), x(i), y(value));
      });
      context.stroke();
      context.setLineDash([]);
      series.values.forEach((value, i) => {
        if (!Number.isFinite(value) || (series.marker === 'none' && selected !== i)) return;
        context.beginPath();
        context.arc(x(i), y(value), selected === i ? 4 : series.size * 2 / 3, 0, 2 * Math.PI);
        context.fill();
      });
    }
    context.restore();
  }
  function choose(index) {
    selected = index;
    select.value = index === null ? '' : String(index);
    readout.replaceChildren();
    if (index !== null) {
      for (const series of chart.traces) {
        const item = document.createElement('li');
        const value = series.values[index];
        item.style.borderLeftColor = series.color;
        item.textContent = series.name + ' ' + (value ?? '—');
        readout.append(item);
      }
    }
    draw();
  }
  select.onchange = () => choose(select.value === '' ? null : Number(select.value));
  canvas.onclick = event => {
    const fraction = (event.offsetX - padding.left) / (canvas.clientWidth - padding.left - padding.right);
    choose(Math.round(Math.max(0, Math.min(1, fraction)) * last));
  };
  const observer = new ResizeObserver(() => {
    if (!figure.isConnected) observer.disconnect();
    else draw();
  });
  observer.observe(canvas);
}
