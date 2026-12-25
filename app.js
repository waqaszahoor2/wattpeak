function safeParse(s){try{return JSON.parse(s||'null')}catch(e){return null}}
let RESULTS=null;
const fmt=(v,d=3)=>v===null||v===undefined?'—':Number(v).toLocaleString(undefined,{maximumFractionDigits:d});
function table(headers,rows){return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`}
function renderHorizon(h){
  const data=RESULTS.models.horizons[String(h)];
  const names=Object.keys(data.models);
  document.querySelector('#model-table').innerHTML=table(
    ['Model','MAE (kW)','RMSE (kW)','WAPE %','Bias (kW)','Train (s)'],
    names.map(n=>{const m=data.models[n];return `<tr class="${n===data.best_model_by_test_rmse?'best':''}"><td>${n.replaceAll('_',' ')}</td><td>${fmt(m.mae_kw,4)}</td><td>${fmt(m.rmse_kw,4)}</td><td>${fmt(m.wape_pct,2)}</td><td>${fmt(m.bias_kw,4)}</td><td>${fmt(m.train_seconds,2)}</td></tr>`}));
  document.querySelector('#peak-table').innerHTML=table(
    ['Model','Precision','Recall','F1','False alarms/day','Peak magnitude MAE (kW)'],
    names.map(n=>{const p=data.models[n].peak;return `<tr class="${n===data.best_model_by_test_rmse?'best':''}"><td>${n.replaceAll('_',' ')} (forecast threshold)</td><td>${fmt(p.precision)}</td><td>${fmt(p.recall)}</td><td>${fmt(p.f1)}</td><td>${fmt(p.false_alarms_per_day)}</td><td>${fmt(p.peak_magnitude_mae_kw,4)}</td></tr>`})
    .concat(Object.entries(data.peak_detector||{}).map(([n,row])=>{const p=row.test;return `<tr><td>${n.replaceAll('_',' ')}</td><td>${fmt(p.precision)}</td><td>${fmt(p.recall)}</td><td>${fmt(p.f1)}</td><td>${fmt(p.false_alarms_per_day)}</td><td>${fmt(p.peak_magnitude_mae_kw,4)}</td></tr>`})))
    +`<p class="small">Best model daily peak: magnitude MAE ${fmt(data.daily_peak.magnitude_mae_kw,4)} kW, timing MAE ${fmt(data.daily_peak.timing_mae_hours,2)} hours over ${data.daily_peak.days_evaluated} days. Peak threshold ${fmt(RESULTS.models.peak_threshold_kw_train_p95,3)} kW.</p>`;
  drawChart(data.chart_last_14_test_days);
}
function drawChart(chart){
  const c=document.querySelector('#chart'),ctx=c.getContext('2d');
  const W=c.width,H=c.height,pad=36;ctx.clearRect(0,0,W,H);
  const all=[...chart.actual_kw,...chart.predicted_kw],max=Math.max(...all)*1.1;
  const x=i=>pad+i*(W-2*pad)/(chart.actual_kw.length-1),y=v=>H-pad-(v/max)*(H-2*pad);
  ctx.strokeStyle='#26334d';ctx.fillStyle='#9fb0c3';ctx.font='13px system-ui';
  for(let g=0;g<=4;g++){const v=max*g/4;ctx.beginPath();ctx.moveTo(pad,y(v));ctx.lineTo(W-pad,y(v));ctx.stroke();ctx.fillText(v.toFixed(1)+' kW',2,y(v)+4)}
  const line=(vals,color)=>{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();vals.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)));ctx.stroke()};
  line(chart.actual_kw,'#38bdf8');line(chart.predicted_kw,'#f5b301');
}
fetch('results.json').then(r=>r.json()).then(data=>{
  RESULTS=data;const a=data.audit;
  document.querySelector('#audit-cards').innerHTML=[
    ['Minute readings',fmt(a.rows,0)],['Missing measurements',fmt(a.rows_with_any_missing_measurement_pct,2)+'%'],
    ['Duplicate timestamps',fmt(a.duplicate_timestamps,0)],['Mean power',fmt(a.summary.Global_active_power.mean,3)+' kW'],
    ['Max minute power',fmt(a.summary.Global_active_power.max,2)+' kW'],['Hourly rows',fmt(data.models.hourly_rows,0)]
  ].map(([k,v])=>`<div class="card"><b>${v}</b>${k}</div>`).join('');
  renderHorizon(1);
  document.querySelector('#scale-table').innerHTML=table(
    ['Scale','Minute records','Load/scan (s)','Feature rows','XGBoost train (s)','Inference 10k (s)','Peak RSS (MB)'],
    data.scalability.results.map(r=>`<tr><td>${r.scale}×</td><td>${fmt(r.minute_records_streamed,0)}</td><td>${fmt(r.load_and_scan_seconds,2)}</td><td>${fmt(r.hourly_feature_rows,0)}</td><td>${fmt(r.xgboost_train_seconds,2)}</td><td>${fmt(r.xgboost_inference_10k_seconds,4)}</td><td>${fmt(r.peak_rss_mb_process,0)}</td></tr>`));
}).catch(e=>{document.querySelector('main').insertAdjacentHTML('afterbegin',`<section>Results are being generated. ${e}</section>`)});
document.querySelectorAll('.toggle button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.toggle button').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');renderHorizon(b.dataset.horizon);
});

/* ===== Normal-user personal forecast: trains in the browser on the user's own home ===== */
let LANG='ur';
const COUNTRIES={PK:{cur:'Rs',rate:40},IN:{cur:'₹',rate:8},AE:{cur:'AED',rate:0.38},SA:{cur:'SAR',rate:0.18},GB:{cur:'£',rate:0.24},US:{cur:'$',rate:0.17},OTHER:{cur:'',rate:1}};
const PRESETS=[['AC',1500],['Fridge',150],['Washing machine',500],['Heater',2000],['Geyser / water heater',2000],['Fan',75],['Lights',100],['Water motor',750],['Iron',1000],['TV',120],['Other',500]];
const T={
 ur:{units:'units',tomorrow:'Kal ki bijli (andaza)',cost:'Kal ka andazan kharcha',month:'Mahinay ka andazan bill',peak:'Sab se zyada load (peak)',at:'bajay',confBill:'Ye andaza aapke bill aur appliances se bana hai. Meter readings upload karen to forecast aur mazboot hoga.',confCsv:n=>`Ye forecast aapki ${n} asal meter readings par train hua hai — is liye zyada bharosay wala hai.`,need:'Pehle mahinay ke units, bill amount, ya kam az kam ek appliance add karen.',saveTip:(name,h)=>`${name} ko peak time (${h}) se hata kar subah ya dopahar chalayen, bill aur load dono kam honge.`,billAns:(u,c)=>`Kal takreeban ${u} units lagenge, andazan kharcha ${c} hoga. Ye andaza hai, asal bill mausam aur istemal se badal sakta hai.`,peakAns:h=>`Sab se zyada load ${h} bajay ke aas paas hoga. Us waqt AC, heater, geyser aur motor ek saath na chalayen.`,learned:'System ne aapke ghar ka pattern seekh liya hai.'},
 en:{units:'units',tomorrow:'Tomorrow electricity (estimate)',cost:'Estimated cost tomorrow',month:'Estimated monthly bill',peak:'Highest load (peak)',at:"o'clock",confBill:'This estimate is from your bill and appliances. Upload meter readings for a stronger forecast.',confCsv:n=>`This forecast trained on your ${n} real meter readings — more trustworthy.`,need:'First add monthly units, bill amount, or at least one appliance.',saveTip:(name,h)=>`Move ${name} away from peak time (${h}) to morning or afternoon; bill and load both drop.`,billAns:(u,c)=>`Tomorrow about ${u} units, estimated cost ${c}. This is an estimate; weather and use can change the real bill.`,peakAns:h=>`Highest load will be around ${h}. Avoid running AC, heater, geyser and motor together then.`,learned:'The system has learned your home pattern.'}
};
let csvRows=[];
function applianceRow(name='AC',watt=1500,hours=6,start=20){
  const div=document.createElement('div');div.className='appliance';
  div.innerHTML=`<label>Appliance<select class="a-name">${PRESETS.map(([n,w])=>`<option ${n===name?'selected':''} value="${n}" data-w="${w}">${n}</option>`).join('')}</select></label>
  <label>Watt<input class="a-watt" type="number" min="0" placeholder="e.g. ${watt}" data-default="${watt}"></label>
  <label>${LANG==='ur'?'Roz kitnay ghantay':'Hours per day'}<input class="a-hours" type="number" min="0" max="24" step="0.5" placeholder="e.g. ${hours}" data-default="${hours}"></label>
  <label>${LANG==='ur'?'Shuru kis time (0-23)':'Start hour (0-23)'}<input class="a-start" type="number" min="0" max="23" placeholder="e.g. ${start}" data-default="${start}"></label>
  <button type="button" class="remove-btn" aria-label="Clear appliance" title="Clear">Clear</button>`;
  div.querySelector('.a-name').onchange=e=>{const w=div.querySelector('.a-watt');w.placeholder='e.g. '+e.target.selectedOptions[0].dataset.w;w.dataset.default=e.target.selectedOptions[0].dataset.w};
  div.querySelector('button').onclick=()=>div.remove();
  document.querySelector('#appliances').appendChild(div);
}
function readAppliances(){return [...document.querySelectorAll('.appliance')].map(d=>({name:d.querySelector('.a-name').value,watt:Math.max(0,+d.querySelector('.a-watt').value||+d.querySelector('.a-watt').dataset.default||0),hours:Math.min(24,Math.max(0,+d.querySelector('.a-hours').value||+d.querySelector('.a-hours').dataset.default||0)),start:((Math.floor((d.querySelector('.a-start').value===''?+d.querySelector('.a-start').dataset.default:+d.querySelector('.a-start').value)||0)%24)+24)%24})).filter(a=>a.watt>0&&a.hours>0)}
function typicalShape(type){
  const shapes={
    home:[0.45,0.4,0.38,0.36,0.38,0.5,0.7,0.85,0.8,0.7,0.65,0.7,0.8,0.75,0.7,0.7,0.8,0.95,1.25,1.6,1.9,1.8,1.35,0.8],
    shop:[0.15,0.12,0.1,0.1,0.12,0.2,0.35,0.6,1.0,1.3,1.45,1.5,1.45,1.4,1.45,1.5,1.55,1.6,1.7,1.75,1.6,1.2,0.6,0.3],
    tubewell:[0.3,0.3,0.3,0.35,0.6,1.2,1.6,1.7,1.7,1.6,1.5,1.4,1.3,1.4,1.5,1.6,1.6,1.4,1.0,0.7,0.5,0.4,0.35,0.3],
    chakki:[0.1,0.08,0.08,0.1,0.2,0.5,1.0,1.5,1.7,1.8,1.8,1.7,1.2,1.6,1.8,1.8,1.7,1.5,1.2,0.8,0.5,0.3,0.18,0.12]
  };
  return shapes[type]||shapes.home;
}
function billHistoryUnits(){
  const raw=(document.querySelector('#bill-history')?.value||'').split(/[^0-9.]+/).map(Number).filter(v=>v>0&&v<1000000);
  return raw.slice(-12);
}
function forecastNextMonth(hist){
  if(!hist.length)return 0;
  if(hist.length===1)return hist[0];
  const w=hist.map((_,i)=>i+1),ws=w.reduce((a,b)=>a+b,0);
  const wavg=hist.reduce((s,v,i)=>s+v*w[i],0)/ws;
  const last3=hist.slice(-3),prev3=hist.slice(-6,-3);
  let trend=0;
  if(prev3.length===3)trend=(last3.reduce((a,b)=>a+b,0)/3-prev3.reduce((a,b)=>a+b,0)/3)/3;
  return Math.max(0,wavg+trend);
}
function trainProfile(){
  if(csvRows.length>=24){
    const byHour=Array.from({length:24},()=>[]);
    csvRows.forEach(r=>{if(r.hour!==null)byHour[r.hour].push(r.kw)});
    const profile=byHour.map(v=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null);
    const known=profile.filter(v=>v!==null),avg=known.reduce((a,b)=>a+b,0)/known.length;
    return {profile:profile.map(v=>v===null?avg:v),source:'csv',n:csvRows.length};
  }
  const apps=readAppliances();
  const shape=typicalShape(document.querySelector('#bill-type')?.value||'home');
  const rate=Math.max(0,+document.querySelector('#rate').value||(COUNTRIES[document.querySelector('#country').value]?.rate||40));
  let monthlyUnits=Math.min(1000000,Math.max(0,+document.querySelector('#monthly-units').value||0));if(!isFinite(monthlyUnits))monthlyUnits=0;
  const monthlyBill=Math.max(0,+document.querySelector('#monthly-bill').value||0);
  if(!monthlyUnits&&monthlyBill&&rate>0)monthlyUnits=monthlyBill/rate;
  const hist=billHistoryUnits();
  if(hist.length>=2)monthlyUnits=forecastNextMonth(hist);
  const applianceDailyKwh=apps.reduce((s,a)=>s+a.watt*a.hours/1000,0);
  const dailyTarget=monthlyUnits?monthlyUnits/30:applianceDailyKwh;
  if(!dailyTarget)return null;
  let profile=shape.map(v=>v*0.35);
  apps.forEach(a=>{for(let i=0;i<Math.ceil(a.hours);i++){const h=(a.start+i)%24;profile[h]+=a.watt/1000*Math.min(1,a.hours-i)}});
  const sum=profile.reduce((a,b)=>a+b,0);
  profile=profile.map(v=>v*dailyTarget/sum);
  return {profile,source:'bill',n:0,apps};
}
let LAST=null;
function hourLabel(h){const hh=((h+11)%12)+1;return `${hh} ${h<12?'AM':'PM'}`}
function runPersonal(){
  const trained=trainProfile();
  const box=document.querySelector('#personal-result');box.hidden=false;
  if(!trained){document.querySelector('#answer').textContent=T[LANG].need;document.querySelector('#personal-cards').innerHTML='';return}
  const cur=COUNTRIES[document.querySelector('#country').value].cur;
  const rate=Math.max(0,+document.querySelector('#rate').value||(COUNTRIES[document.querySelector('#country').value]?.rate||40));
  const now=new Date(),startHour=(now.getHours()+1)%24;
  const next24=Array.from({length:24},(_,i)=>({hour:(startHour+i)%24,kw:trained.profile[(startHour+i)%24]}));
  const dailyUnits=next24.reduce((s,r)=>s+r.kw,0);
  const peak=next24.reduce((a,b)=>b.kw>a.kw?b:a);
  const apps=readAppliances().sort((a,b)=>b.watt*b.hours-a.watt*a.hours);
  LAST={dailyUnits,monthlyCost:0,peakHour:peak.hour,peakKw:peak.kw,rate,cur,topAppliance:apps[0]?.name||'AC',source:trained.source,n:trained.n};
  const money=v=>`${cur} ${v.toLocaleString(undefined,{maximumFractionDigits:0})}`;
  const slab=slabBill(document.querySelector('#country').value,document.querySelector('#bill-type')?.value||'home',dailyUnits*30);
  const monthlyCost=slab.cost!==null?slab.cost:dailyUnits*30*rate;LAST.monthlyCost=monthlyCost;
  const slabEl=document.querySelector('#slab-info');if(slabEl)slabEl.textContent=slab.note;
  document.querySelector('#personal-cards').innerHTML=[
    [dailyUnits.toFixed(1)+' '+T[LANG].units,T[LANG].tomorrow],
    [money(monthlyCost/30),T[LANG].cost],
    [money(monthlyCost),T[LANG].month],
    [hourLabel(peak.hour),T[LANG].peak+' · '+peak.kw.toFixed(2)+' kW']
  ].map(([v,k])=>`<div class="card"><b>${v}</b>${k}</div>`).join('');
  const c=document.querySelector('#personal-chart'),ctx=c.getContext('2d');
  const W=c.width,H=c.height,pad=44;ctx.clearRect(0,0,W,H);
  const max=Math.max(...next24.map(r=>r.kw))*1.15,bw=(W-2*pad)/24;
  next24.forEach((r,i)=>{const h=(r.kw/max)*(H-2*pad);ctx.fillStyle=r.hour===peak.hour?'#c2410c':'#10223a';ctx.fillRect(pad+i*bw+2,H-pad-h,bw-4,h);if(i%3===0){ctx.fillStyle='#9fb0c3';ctx.font='13px system-ui';ctx.fillText(hourLabel(r.hour),pad+i*bw,H-pad+20)}});
  document.querySelector('#confidence').textContent=T[LANG].learned+' '+(trained.source==='csv'?T[LANG].confCsv(trained.n):T[LANG].confBill);
  document.querySelector('#answer').textContent=T[LANG].billAns(dailyUnits.toFixed(1),money(monthlyCost/30));
  localStorage.setItem('wattpeak-profile',JSON.stringify({country:document.querySelector('#country').value,rate,units:document.querySelector('#monthly-units').value,bill:document.querySelector('#monthly-bill').value,apps:readAppliances()}));
}
document.querySelector('#run').onclick=()=>{
  const wait=document.querySelector('#model-wait');
  if(wait){wait.hidden=false;requestAnimationFrame(()=>wait.classList.add('open'))}
  /* Model asal mein background mein kaam karta hai jab waiting popup dikh raha hai */
  setTimeout(()=>{try{runPersonal();window.__WP_PRECOMPUTED=true}catch(e){window.__WP_PRECOMPUTED=false}},350);
  setTimeout(()=>{
    if(wait){wait.classList.remove('open');setTimeout(()=>wait.hidden=true,450)}
    showScreen(4);
  },2200);
};
document.querySelector('#add-appliance').onclick=()=>{if(document.querySelectorAll('.appliance').length>=12)return;applianceRow('Fridge',150,24,0)};
document.querySelectorAll('.chip').forEach(ch=>ch.onclick=()=>{
  if(!LAST){runPersonal();if(!LAST)return}
  const money=v=>`${LAST.cur} ${v.toLocaleString(undefined,{maximumFractionDigits:0})}`;
  document.querySelector('#answer').textContent=
    ch.dataset.q==='bill'?T[LANG].billAns(LAST.dailyUnits.toFixed(1),money((LAST.monthlyCost||LAST.dailyUnits*30*LAST.rate)/30)):
    ch.dataset.q==='peak'?T[LANG].peakAns(hourLabel(LAST.peakHour)):
    T[LANG].saveTip(LAST.topAppliance,hourLabel(LAST.peakHour));
});
document.querySelector('#country').onchange=e=>{
  const c=COUNTRIES[e.target.value];
  const st=document.querySelector('#in-state');if(st)st.closest('label').style.display=e.target.value==='IN'?'':'none';
  document.querySelector('#rate').placeholder='e.g. '+c.rate;
  document.querySelector('#currency-note').textContent=LANG==='ur'?`Currency: ${c.cur||'apni currency'} — per-unit rate apne bill ke mutabiq badal saktay hain.`:`Currency: ${c.cur||'your currency'} — change the per-unit rate to match your bill.`;
};
document.querySelector('#csv').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;if(file.size>5*1024*1024){document.querySelector('#csv-status').textContent=LANG==='ur'?'File boht bari hai (5MB se kam rakhen).':'File too large (keep under 5MB).';return}
  const text=await file.text();csvRows=[];
  const lines=text.split(/\r?\n/);const header=(lines[0]||'').toLowerCase();
  const dailyUnitsCsv=header.includes('units');
  lines.slice(1,20001).forEach(line=>{
    const parts=line.split(',').map(s=>s.trim());if(parts.length<2)return;
    const val=parseFloat(parts[1]);if(!isFinite(val)||val<0)return;
    const d=new Date(parts[0]);
    if(dailyUnitsCsv){const shape=typicalShape(document.querySelector('#bill-type')?.value||'home');const s=shape.reduce((a,b)=>a+b,0);shape.forEach((v,h)=>csvRows.push({hour:h,kw:val*v/s}));}
    else csvRows.push({hour:isNaN(d)?null:d.getHours(),kw:val});
  });
  document.querySelector('#csv-status').textContent=csvRows.length>=24
    ?(LANG==='ur'?`${csvRows.length} readings mil gayi. Ab "Mera forecast banao" dabayen — system in par train hoga.`:`${csvRows.length} readings loaded. Press "Make my forecast" — the system will train on them.`)
    :(LANG==='ur'?'Kam az kam 24 readings chahiye. Bill/appliances se bhi forecast ban sakta hai.':'At least 24 readings needed. Bill/appliances can still make a forecast.');
};
function setLang(lang){
  LANG=lang;document.documentElement.lang=lang==='ur'?'ur':'en';try{localStorage.setItem('wattpeak-lang',lang)}catch(e){}
  const sl=document.querySelector('#set-lang');if(sl)sl.value=lang;
  document.querySelector('#lang-ur')?.classList.toggle('active',lang==='ur');
  document.querySelector('#lang-en')?.classList.toggle('active',lang==='en');
  document.querySelectorAll('[data-ur]').forEach(el=>{el.textContent=el.dataset[lang]});
  const c=COUNTRIES[document.querySelector('#country').value];document.querySelector('#currency-note').textContent=lang==='ur'?`Currency: ${c.cur||'apni currency'}`:`Currency: ${c.cur||'your currency'}`;renderDashboard?.();
}
document.querySelector('#lang-ur')?.addEventListener('click',()=>setLang('ur'));
document.querySelector('#lang-en')?.addEventListener('click',()=>setLang('en'));
(function init(){
  let saved=null;try{saved=JSON.parse(localStorage.getItem('wattpeak-profile'))}catch(e){}
  if(saved){
    document.querySelector('#country').value=saved.country||'PK';
    document.querySelector('#rate').value=saved.rate||40;
    document.querySelector('#monthly-units').value=saved.units||'';
    document.querySelector('#monthly-bill').value=saved.bill||'';
    (saved.apps&&saved.apps.length?saved.apps:[{name:'AC',watt:1500,hours:6,start:20}]).forEach(a=>applianceRow(a.name,a.watt,a.hours,a.start));
  }else{
    applianceRow('AC',1500,6,20);
  }
  setLang(localStorage.getItem('wattpeak-lang')||'en');
})();



/* Country slab engine — researched tariffs, estimate only, asal bill final hai */
function telescopic(units,slabs){let cost=0,prev=0;for(const [limit,rate] of slabs){const inSlab=Math.max(0,Math.min(units,limit)-prev);cost+=inSlab*rate;prev=limit;if(units<=limit)break}return cost}
function slabBill(country,type,monthlyUnits){
  const u=Math.max(0,monthlyUnits);let cost=null,note='';
  if(country==='PK'){
    const hist=billHistoryUnits();
    const protectedUser=hist.length?hist.every(v=>v<=200):u<=200;
    if(type==='shop')cost=u*37.44+1000,note='Dukan A-2: Rs 37.44/unit + Rs 1,000 fixed. Tax/FCA alag.';
    else if(type==='tubewell')cost=Math.max(2000,u*28.90),note='Tubewell D-2: Rs 28.90/unit, minimum Rs 2,000 mahina. Tax alag.';
    else if(type==='chakki')cost=u*26.23,note='Industrial B-1: Rs 26.23/unit. Tax/FCA alag.';
    else if(protectedUser&&u<=200){cost=telescopic(u,[[100,10.54],[200,13.01]]);note='Protected slab: 1-100 Rs 10.54, 101-200 Rs 13.01. 200 se upar gaye to protected khatam aur rate saaray units par mehnga lagega.'}
    else{const slabs=[[100,22.44],[200,28.91],[300,33.10],[400,36.46],[500,38.95],[600,40.22],[700,41.85],[Infinity,47.20]];const rate=slabs.find(s=>u<=s[0])[1];cost=u*rate;note=`Unprotected: Rs ${rate}/unit saaray units par. Agla slab cross karne par poora bill mehnga rate par chala jayega. Fixed charge, FCA, GST alag.`}
  }else if(country==='IN'){
    const st=document.querySelector('#in-state')?.value||'other';
    if(st==='delhi'&&u<=200){cost=0;note='Delhi: 200 units tak free (opt-in). 201 par bill shuru ho jayega.'}
    else if(st==='punjab'&&u<=300){cost=0;note='Punjab: 300 units mahina free. Us se upar slab lagega.'}
    else if(st==='delhi'){cost=telescopic(u,[[200,3],[400,4.5],[800,6.5],[1200,7],[Infinity,8]]);note='Delhi slabs: 201-400 Rs 4.50, 401-800 Rs 6.50/unit. Fixed charge/duty alag.'}
    else if(st==='punjab'){cost=telescopic(u,[[300,3.85],[Infinity,7.05]]);note='Punjab: 300 ke baad Rs 7.05/unit. Fixed charge alag.'}
    else{cost=u*7;note='India har state ka rate alag hai — ye andaza hai, apna per-unit rate bill se check karen.'}
  }else if(country==='AE'){
    cost=telescopic(u,[[2000,0.23],[4000,0.28],[6000,0.32],[Infinity,0.38]]);
    note='Dubai DEWA slabs AED: 2,000 tak 0.23, 4,000 tak 0.28, 6,000 tak 0.32, upar 0.38/unit. Fuel surcharge + 5% VAT alag.';
  }else if(country==='SA'){
    const bands={home:[0.18,0.30],shop:[0.22,0.32],tubewell:[0.18,0.22],chakki:[0.20,0.20]};
    const [lo,hi]=bands[type]||bands.home;
    cost=Math.min(u,6000)*lo+Math.max(0,u-6000)*hi;
    note=`Saudi: 6,000 units tak SAR ${lo}/unit, upar SAR ${hi}/unit. 15% VAT alag.`;
  }else if(country==='GB'){
    cost=u*0.2632+30*0.5483;
    note='UK: 26.32p/unit + 54.83p roz standing charge (Ofgem cap). Slab nahi, free units nahi.';
  }else if(country==='US'){
    cost=u*0.1723+15;
    note='US average 17.23 cent/unit + takreeban $15 fixed. Har state ka rate alag hai.';
  }
  return {cost,note};
}

/* Bill upload: OCR reads past months + detects home/shop/tubewell/chakki */
function detectBillType(text){
  const t=text.toLowerCase();
  if(/tubewell|tube well|agricultur|zarai|scarp/.test(t))return 'tubewell';
  if(/chakki|flour mill|atta chakki|industrial/.test(t))return 'chakki';
  if(/commercial|general supply|a-2/.test(t))return 'shop';
  return 'home';
}
function parseBillText(text){
  const type=detectBillType(text);
  const nums=[...text.matchAll(/\b(\d{2,6})\b/g)].map(m=>+m[1]).filter(v=>v>=20&&v<=200000);
  const unitMatch=text.match(/(?:units?|kwh)[^0-9]{0,20}(\d{2,6})/i)||text.match(/(\d{2,6})\s*(?:units?|kwh)/i);
  const amountMatch=text.match(/(?:payable|amount due|total payable|net payable)[^0-9]{0,25}([0-9,]{4,9})/i);
  return {type,units:unitMatch?+unitMatch[1]:null,amount:amountMatch?+amountMatch[1].replaceAll(',',''):null,nums};
}
document.querySelector('#bill-file')?.addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;const status=document.querySelector('#bill-status');if(file.size>10*1024*1024){status.textContent=LANG==='ur'?'Photo boht bari hai (10MB se kam rakhen).':'Photo too large (keep under 10MB).';return}if(window.__ocrBusy)return;window.__ocrBusy=true;
  status.textContent=LANG==='ur'?'Bill parha ja raha hai, thora intezar karen...':'Reading your bill, please wait...';
  try{
    if(!window.Tesseract){
      await new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=res;s.onerror=rej;document.head.appendChild(s)});
    }
    const {data}=await Tesseract.recognize(file,'eng');
    const parsed=parseBillText(data.text||'');
    document.querySelector('#bill-type').value=parsed.type;
    if(parsed.units)document.querySelector('#monthly-units').value=parsed.units;
    if(parsed.amount)document.querySelector('#monthly-bill').value=parsed.amount;
    if(parsed.units&&parsed.amount&&parsed.units>0)document.querySelector('#rate').value=(parsed.amount/parsed.units).toFixed(2);
    const names={home:'Ghar (Domestic)',shop:'Dukan (Commercial)',tubewell:'Tubewell',chakki:'Atta Chakki / Mill'};
    status.textContent=(LANG==='ur'
      ?`Bill pehchan liya: ${names[parsed.type]}. ${parsed.units?parsed.units+' units mile. ':''}${parsed.amount?'Amount '+parsed.amount+' mila, per-unit rate khud update ho gaya. ':''}Pichlay mahinon ke units neeche wale khane mein check kar len, galat hon to theek kar den.`
      :`Detected: ${names[parsed.type]}. ${parsed.units?parsed.units+' units found. ':''}${parsed.amount?'Amount '+parsed.amount+' found, per-unit rate auto-updated. ':''}Check past months below and correct if needed.`);
    window.__ocrBusy=false;try{localStorage.setItem('wattpeak-bill',JSON.stringify({type:parsed.type,units:parsed.units,amount:parsed.amount,at:new Date().toISOString()}))}catch(err){}
  }catch(err){
    window.__ocrBusy=false;status.textContent=LANG==='ur'?'Bill saaf parha nahi gaya. Photo roshni mein dobara len, ya pichlay mahinon ke units khud likh den — forecast phir bhi banega.':'Bill could not be read clearly. Retake in good light, or type past months units yourself — forecast will still work.';
  }
});


/* Peak reminder: saved bill/profile se roz peak time check, peak se 1 ghanta pehle reminder */
function peakHourForType(type){
  const shape=typicalShape(type);return shape.indexOf(Math.max(...shape));
}
async function notifyPeak(){
  const saved=safeParse(localStorage.getItem('wattpeak-profile'));
  const type=document.querySelector('#bill-type')?.value||'home';
  const peak=peakHourForType(type);
  const now=new Date();
  const today=now.toISOString().slice(0,10);
  if(localStorage.getItem('wattpeak-reminded')===today)return;
  if(now.getHours()!==((peak+23)%24))return;
  localStorage.setItem('wattpeak-reminded',today);
  const title='WattPeak peak time';
  const body=LANG==='ur'?`Aglay ghantay peak time hai (${hourLabel(peak)}). Baray appliances thora ruk kar chalayen, bill bachega.`:`Peak time is next hour (${hourLabel(peak)}). Delay big appliances to save on your bill.`;
  if('Notification' in window&&Notification.permission==='granted'){
    try{const reg=await navigator.serviceWorker?.getRegistration();if(reg)reg.showNotification(title,{body,icon:'logo.png'});else new Notification(title,{body,icon:'logo.png'});}catch(e){new Notification(title,{body})}
  }
  const el=document.querySelector('#reminder-status');if(el)el.textContent=body;
}
document.querySelector('#reminder-btn')?.addEventListener('click',async()=>{
  const el=document.querySelector('#reminder-status');
  const type=document.querySelector('#bill-type')?.value||'home';
  const peak=peakHourForType(type);
  localStorage.setItem('wattpeak-reminder','1');
  if('Notification' in window&&Notification.permission!=='granted')await Notification.requestPermission();
  el.textContent=LANG==='ur'
    ?`Reminder on hai. Roz peak time (${hourLabel(peak)}) se 1 ghanta pehle yaad dilayenge. Bill/result save ho gaya hai, peak time roz dobara check hoga.`
    :`Reminder on. We will remind you 1 hour before daily peak (${hourLabel(peak)}). Your bill/result is saved and peak time is rechecked daily.`;
  notifyPeak();
});
setInterval(notifyPeak,60000);
if(localStorage.getItem('wattpeak-reminder')==='1')notifyPeak();


/* Monthly bill check: naya mahina ho to naya bill/units poochho, history update karo */
(function monthlyCheck(){
  const box=document.querySelector('#monthly-check');if(!box)return;
  const now=new Date(),monthKey=now.getFullYear()+'-'+(now.getMonth()+1);
  const savedBill=safeParse(localStorage.getItem('wattpeak-bill'));
  const hasProfile=!!localStorage.getItem('wattpeak-profile');
  const lastAsked=localStorage.getItem('wattpeak-monthly-asked');
  if(hasProfile&&lastAsked!==monthKey)box.hidden=false;
  document.querySelector('#new-month-save')?.addEventListener('click',()=>{
    if(localStorage.getItem('wattpeak-monthly-asked')===monthKey)return;const units=Math.max(0,+document.querySelector('#new-month-units').value||0);
    const el=document.querySelector('#monthly-status');
    if(!units){el.textContent=LANG==='ur'?'Units likhen pehle.':'Enter units first.';return}
    const histEl=document.querySelector('#bill-history');
    const hist=billHistoryUnits();hist.push(units);
    histEl.value=hist.slice(-12).join(', ');
    document.querySelector('#monthly-units').value=units;
    localStorage.setItem('wattpeak-monthly-asked',monthKey);
    localStorage.setItem('wattpeak-bill',JSON.stringify({units,at:now.toISOString(),history:hist.slice(-12)}));
    el.textContent=LANG==='ur'
      ?`Save ho gaya. Ab ${hist.length} mahinon ki history hai — next month ka andaza takreeban ${Math.round(forecastNextMonth(hist))} units. Forecast dobara chalayen.`
      :`Saved. History now ${hist.length} months — next month estimate about ${Math.round(forecastNextMonth(hist))} units. Run forecast again.`;
  });
})();


/* Screens: 1 Bill, 2 Appliances, 3 Result — ek waqt mein ek screen */
let CURRENT_SCREEN=1;
function showScreen(n){
  const back=n<CURRENT_SCREEN;CURRENT_SCREEN=n;
  document.querySelectorAll('[data-screen]').forEach(s=>{
    const show=+s.dataset.screen===n;
    s.hidden=!show;
    if(show){s.classList.remove('screen-enter','screen-enter-back');void s.offsetWidth;s.classList.add(back?'screen-enter-back':'screen-enter')}
  });
  document.querySelectorAll('[data-dot]').forEach(d=>d.classList.toggle('active',+d.dataset.dot<=n));
  const labels=LANG==='ur'?{1:'Bill aur maloomat',2:'Appliances',3:'Forecast tayyar',4:'Result'}:{1:'Bill and details',2:'Appliances',3:'Ready',4:'Result'};
  document.querySelector('#screen-label').textContent=labels[n];
  document.body.classList.add('app-mode');
  window.scrollTo({top:0,behavior:'instant'});
  if(n===4){if(window.__WP_PRECOMPUTED){window.__WP_PRECOMPUTED=false}else runPersonal()}
}
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>showScreen(+b.dataset.goto));


/* Default dashboard screen: saved bill, type, peak, history — sab ek jagah */
function renderDashboard(){
  const box=document.querySelector('#dashboard');if(!box)return;
  const profile=safeParse(localStorage.getItem('wattpeak-profile'));
  const bill=safeParse(localStorage.getItem('wattpeak-bill'));
  if(!profile&&!bill){box.hidden=true;return}
  box.hidden=false;
  const type=document.querySelector('#bill-type')?.value||bill?.type||'home';
  const names={home:'Ghar',shop:'Dukan',tubewell:'Tubewell',chakki:'Atta Chakki'};
  const hist=bill?.history||billHistoryUnits();
  const peak=peakHourForType(type);
  const reminder=localStorage.getItem('wattpeak-reminder')==='1';
  document.querySelector('#dash-cards').innerHTML=[
    [names[type]||type,LANG==='ur'?'Bill type':'Bill type'],
    [bill?.units?bill.units+' units':'—',LANG==='ur'?'Aakhri bill':'Last bill'],
    [hist.length?Math.round(forecastNextMonth(hist))+' units':'—',LANG==='ur'?'Next month':'Next month'],
    [hourLabel(peak),LANG==='ur'?'Peak time':'Peak time'],
    [reminder?(LANG==='ur'?'On':'On'):(LANG==='ur'?'Off':'Off'),LANG==='ur'?'Peak reminder':'Peak reminder'],
    [hist.length+' '+(LANG==='ur'?'mahinay':'months'),LANG==='ur'?'History':'History']
  ].map(([v,k])=>`<div class="card"><b>${v}</b>${k}</div>`).join('');
  }
renderDashboard();


/* Settings: language + theme dark/light/system */
function applyTheme(t){
  const dark=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('dark',dark);
  try{localStorage.setItem('wattpeak-theme',t)}catch(e){}
  const st=document.querySelector('#set-theme');if(st)st.value=t;
}
applyTheme(localStorage.getItem('wattpeak-theme')||'system');
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if((localStorage.getItem('wattpeak-theme')||'system')==='system')applyTheme('system')});
document.querySelector('#menu-btn')?.addEventListener('click',()=>{const p=document.querySelector('#settings-panel');p.hidden=!p.hidden});
document.querySelector('#settings-close')?.addEventListener('click',()=>document.querySelector('#settings-panel').hidden=true);
document.querySelector('#set-lang')?.addEventListener('change',e=>setLang(e.target.value));
document.querySelector('#set-theme')?.addEventListener('change',e=>applyTheme(e.target.value));

/* First-visit welcome popup: shows once, Skip or Get started both remember */
(function(){
  const box=document.querySelector('#welcome');
  if(!box) return;
  let seen=false; try{seen=localStorage.getItem('wattpeak-welcome-seen')==='1'}catch(e){}
  if(!seen){box.hidden=false;document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden'}
  const close=(go)=>{
    box.hidden=true;document.body.style.overflow='';document.documentElement.style.overflow='';
    try{localStorage.setItem('wattpeak-welcome-seen','1')}catch(e){}
    if(go) document.querySelector('#forecast')?.scrollIntoView({behavior:'smooth'});
  };
  document.querySelector('#welcome-skip').onclick=()=>close(false);
  document.querySelector('#welcome-start').onclick=()=>close(true);
  document.querySelector('#welcome-close').onclick=()=>close(false);
  box.addEventListener('click',e=>{if(e.target===box)close(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden)close(false)});
})();

if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});


/* New-screen navigation: koi button neeche scroll nahi karega */
(function(){
  const slot=document.querySelector('#result-slot');
  const result=document.querySelector('#personal-result');
  if(slot&&result)slot.appendChild(result);
  const start=e=>{e.preventDefault();showScreen(1)};
  document.querySelector('#hero-start')?.addEventListener('click',start);
  const getPopup=()=>document.querySelector('#how-popup');
  const openHow=e=>{e.preventDefault();e.stopPropagation();const popup=getPopup();if(!popup)return;popup.hidden=false;popup.removeAttribute('hidden');popup.style.display='flex';popup.style.opacity='1';popup.classList.add('open')};
  const closeHow=()=>{const popup=getPopup();if(!popup)return;popup.classList.remove('open');popup.style.opacity='0';setTimeout(()=>{popup.hidden=true;popup.style.display='none'},450)};
  const howBtn=document.querySelector('#how-open');if(howBtn){howBtn.addEventListener('click',openHow);howBtn.onclick=openHow}
  document.querySelector('#how-close')?.addEventListener('click',closeHow);
  document.addEventListener('click',e=>{if(e.target&&e.target.id==='how-popup')closeHow()});
  document.querySelector('#how-start')?.addEventListener('click',()=>{closeHow();showScreen(1)});
  const goHome=()=>{document.body.classList.remove('app-mode');window.scrollTo({top:0,behavior:'instant'})};
  document.querySelector('#home-btn')?.addEventListener('click',goHome);
  document.querySelector('#go-home')?.addEventListener('click',()=>{
    document.body.classList.remove('app-mode');
    window.scrollTo({top:0,behavior:'instant'});
  });
})();


/* Back button har screen ke upar */
(function(){
  document.querySelectorAll('[data-screen]').forEach(screen=>{
    const back=[...screen.querySelectorAll('button[data-goto]')].find(b=>+b.dataset.goto<+screen.dataset.screen);
    if(!back)return;
    const top=document.createElement('div');top.className='top-nav';
    screen.prepend(top);top.appendChild(back);
    back.classList.add('back-top');
  });
})();


/* Popup buttons delegation: X aur start hamesha kaam karen */
document.addEventListener('click',e=>{
  const popup=document.querySelector('#how-popup');if(!popup)return;
  if(e.target.closest('#how-close')){popup.classList.remove('open');popup.style.opacity='0';setTimeout(()=>{popup.hidden=true;popup.style.display='none'},450)}
  if(e.target.closest('#how-start')){popup.classList.remove('open');popup.style.opacity='0';setTimeout(()=>{popup.hidden=true;popup.style.display='none'},450);showScreen(1)}
});
