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
