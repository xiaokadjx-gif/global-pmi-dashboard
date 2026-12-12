const el = id => document.getElementById(id);
const options = (id, values) => el(id).replaceChildren(...values.map(value => new Option(value)));
const unique = values => [...new Set(values)];
const fmt = value => value.toLocaleString('zh-CN',{maximumFractionDigits: 4});
const offset = (month, delta) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0,7);
};
let data = [];
function selectType(){
  const group = data.filter(item => item.type === el('type').value);
  options('month',unique(group.map(item => item.month)).sort().reverse());
  options('economy',unique(group.map(item => item.economy)).sort((a,b)=>a.localeCompare(b,'zh-CN')));
  render();
}
function render(){
  const month = el('month').value;
  const group = data.filter(item => item.type === el('type').value);
  const current = group.filter(item => item.month === month).sort((a,b)=>b.pmi-a.pmi);
  const previous = new Map(group.filter(item => item.month === offset(month,-1)).map(item => [item.economy,item.pmi]));
  el('cards').replaceChildren(...[['已更新系列',current.length],['高于 50',current.filter(x=>x.pmi>50).length],['低于 50',current.filter(x=>x.pmi<50).length]].map(([name,value])=>{
    const card=document.createElement('div'), number=document.createElement('strong');
    number.textContent=value;
    card.append(name,number);
    return card;
  }));
  el('rows').replaceChildren(...current.map(item=>{
    const tr=document.createElement('tr');
    const change=previous.has(item.economy)?item.pmi-previous.get(item.economy):null;
    for(const value of [item.economy,fmt(item.pmi),change===null?'—':(change>0?'+':'')+fmt(change),item.source]) tr.insertCell().textContent=value;
    if(item.url){
      const a=document.createElement('a');
      a.textContent=item.source;
      a.href=item.url;
      tr.lastElementChild.replaceChildren(a);
    }
    return tr;
  }));
  draw();
}
function draw(){
  if(el('trend').hidden)return;
  const canvas=el('chart'), context=canvas.getContext('2d');
  const width=canvas.clientWidth,height=canvas.clientHeight, ratio=devicePixelRatio||1;
  canvas.width=width*ratio;
  canvas.height=height*ratio;
  context.scale(ratio,ratio);
  const economy=el('economy').value;
  const map=new Map(data.filter(x=>x.economy===economy&&x.type===el('type').value).map(x=>[x.month,x.pmi]));
  const months=Array.from({length:24},(_,i)=>offset(el('month').value,i-23));
  const values=months.map(month=>map.get(month));
  const observed=values.filter(Number.isFinite);
  canvas.setAttribute('aria-label',economy+' '+el('type').value+'，'+months.map((m,i)=>m+' '+(values[i]??'缺失')).join('，'));
  context.font='12px system-ui';
  context.fillStyle='#526780';
  if(!observed.length){context.fillText('所选区间暂无读数',12,30);return;}
  const low=Math.max(0,Math.min(48,Math.floor(Math.min(...observed)))), high=Math.min(100,Math.max(52,Math.ceil(Math.max(...observed))));
  const x=i=>36+i*(width-48)/23, y=v=>16+(high-v)*(height-48)/(high-low);
  for(const level of [low,50,high]){
    context.strokeStyle=level===50?'#8698a9':'#dde6ee';
    context.setLineDash(level===50?[5,4]:[]);
    context.beginPath();context.moveTo(x(0),y(level));context.lineTo(x(23),y(level));context.stroke();
    context.fillText(level,4,y(level)+4);
  }
  context.setLineDash([]);
  for(const i of (width<500?[0,11,23]:[0,5,11,17,23]))context.fillText(months[i],Math.min(x(i),width-50),height-6);
  context.strokeStyle=context.fillStyle='#087e76';
  context.lineWidth=2;
  values.forEach((value,i)=>{
    if(!Number.isFinite(value))return;
    if(Number.isFinite(values[i-1])){
      context.beginPath();context.moveTo(x(i-1),y(values[i-1]));context.lineTo(x(i),y(value));context.stroke();
    }
    context.beginPath();context.arc(x(i),y(value),3,0,2*Math.PI);context.fill();
  });
}
async function start(){
  try{
    const response=await fetch('data.json',{cache:'no-cache'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    data=await response.json();
    if(!data.length){
      el('status').textContent='等待首次上传 Excel';
      const row=el('rows').insertRow(), cell=row.insertCell();
      cell.colSpan=4;
      cell.textContent='数据发布后，可按指标和月份查看各经济体读数、环比与历史走势。';
      return;
    }
    el('status').textContent='最新收录月份 '+data.map(x=>x.month).sort().at(-1)+' · 同一指标下可能收录不同机构口径，来源见表格。';
    for(const id of ['controls','cards','trend'])el(id).hidden=false;
    options('type',['制造业','服务业','综合'].filter(type=>data.some(x=>x.type===type)));
    el('type').onchange=selectType;
    el('month').onchange=render;
    el('economy').onchange=draw;
    window.addEventListener('resize',draw);
    selectType();
  }catch(error){
    el('status').textContent='数据读取失败，请稍后刷新。';
    console.error(error);
  }
}
start();

