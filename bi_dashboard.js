/* Рабочий экран контроля: нарушения и сроки повторного отбора. */
const BI_WORK_BLOCKS={risk:"Где сосредоточены нарушения",queue:"Проверить повторно",issues:"Нарушения и мастер",schedule:"Что и когда проверить"};
const BI_WORK_ORDER=Object.keys(BI_WORK_BLOCKS);
const biWork = {ceh:"",period:"all",expanded:"",settingsOpen:false,order:[...BI_WORK_ORDER],hidden:[],widgets:[],editing:null,rules:[],syncedOwner:"",revision:0,savePending:Promise.resolve()};
const biWorkEl = id => document.getElementById(id);
const biWorkEsc = value => String(value ?? "").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const biWorkCeh = pr => pr.cn || CEHS[pr.c] || "Без цеха";
const biWorkDate = d => d ? d.split("-").reverse().join(".") : "—";
const biWorkNoun = (n,one,few,many) => n%10===1&&n%100!==11?one:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?few:many;
function biWorkToday(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function biWorkAddDays(day,days){
  const [year,month,date]=day.split("-").map(Number);
  const result=new Date(year,month-1,date+days,12);
  return [result.getFullYear(),String(result.getMonth()+1).padStart(2,"0"),String(result.getDate()).padStart(2,"0")].join("-");
}
function biWorkDaysFrom(day){
  const [year,month,date]=day.split("-").map(Number);
  const today=new Date();today.setHours(12,0,0,0);
  return Math.round((today-new Date(year,month-1,date,12))/86400000);
}
function biWorkLoad(){
  try{
    const saved=JSON.parse(localStorage.getItem("smyvy_bi_work_v1_"+(ME.login||"demo").toLowerCase())||"{}");
    if(typeof saved.ceh==="string")biWork.ceh=saved.ceh;
    if(["all","90","365"].includes(saved.period))biWork.period=saved.period;
    if(Array.isArray(saved.widgets))biWork.widgets=saved.widgets.filter(biWorkValidWidget).slice(0,8);
    const ids=[...BI_WORK_ORDER,...biWork.widgets.map(w=>w.id)];
    if(Array.isArray(saved.order)&&saved.order.length===ids.length&&new Set(saved.order).size===ids.length&&saved.order.every(x=>ids.includes(x)))biWork.order=saved.order;
    if(Array.isArray(saved.hidden))biWork.hidden=saved.hidden.filter(x=>ids.includes(x)).slice(0,ids.length-1);
  }catch(e){}
}
function biWorkSave(){
  try{localStorage.setItem("smyvy_bi_work_v1_"+(ME.login||"demo").toLowerCase(),JSON.stringify({ceh:biWork.ceh,period:biWork.period,order:biWork.order,hidden:biWork.hidden,widgets:biWork.widgets}));}catch(e){}
}
function biWorkValidWidget(w){return w&&typeof w.id==="string"&&/^custom_[a-z0-9]+$/.test(w.id)&&typeof w.title==="string"&&w.title.length<=60&&["bad","total","elev","missing"].includes(w.metric)&&["ceh","point","indicator","master","month"].includes(w.group)&&["bars","table","number"].includes(w.view)&&[1,2].includes(w.width);}
async function biWorkSync(){
  if(!SERVER||!ME.login||ME.role==="pending"||biWork.syncedOwner===ME.login)return;
  biWork.order=[...BI_WORK_ORDER];biWork.hidden=[];biWork.widgets=[];biWork.ceh="";biWork.period="all";
  biWorkLoad();
  biWork.syncedOwner=ME.login;
  const revision=biWork.revision;
  try{
    const [layout,rules]=await Promise.all([fetch("/api/dashboard/layout").then(r=>{if(!r.ok)throw Error("layout");return r.json();}),fetch("/api/dashboard/rules").then(r=>{if(!r.ok)throw Error("rules");return r.json();})]);
    if(biWork.syncedOwner!==ME.login)return;
    if(layout.layout&&revision===biWork.revision){biWork.widgets=layout.layout.widgets||[];biWork.order=layout.layout.order;biWork.hidden=layout.layout.hidden;}
    biWork.rules=Array.isArray(rules.rules)?rules.rules:[];
    biWorkSave();renderDashboard();
  }catch(e){biWork.syncedOwner="";}
}
function biWorkSaveLayout(){
  biWork.revision++;
  biWorkSave();
  if(SERVER&&ME.login){
    const payload=JSON.stringify({order:biWork.order,hidden:biWork.hidden,widgets:biWork.widgets});
    biWork.savePending=biWork.savePending.catch(()=>{}).then(()=>fetch("/api/dashboard/layout",{method:"POST",headers:{"Content-Type":"application/json"},body:payload}).then(r=>{if(!r.ok)throw Error("Не удалось сохранить расположение блоков");}));
    biWork.savePending.catch(e=>toast(e.message));
  }
}
function biWorkLayout(){
  const panel=biWorkEl("bi-work-panels");
  panel.querySelectorAll('[data-bi-work-block^="custom_"]').forEach(node=>node.remove());
  biWork.widgets.forEach(w=>{
    const section=document.createElement("section");section.className="card bi-work-section "+(w.width===1?"bi-work-compact":"");
    section.dataset.biWorkBlock=w.id;section.innerHTML=`<div class="bi-work-head"><div><h2>${biWorkEsc(w.title)}</h2><p>${{bad:"Нарушения",total:"Пробы с результатом",elev:"Повышенные",missing:"Без указанного мастера"}[w.metric]} · ${{ceh:"цеха",point:"точки",indicator:"показатели",master:"мастера",month:"месяцы"}[w.group]}</p></div></div><div class="bi-work-custom-body" id="body-${w.id}"></div>`;
    panel.appendChild(section);
  });
  biWork.order.forEach(id=>{
    const section=panel.querySelector(`[data-bi-work-block="${id}"]`);
    panel.appendChild(section);
    section.hidden=biWork.hidden.includes(id);
  });
  biWorkEl("bi-work-settings").hidden=!biWork.settingsOpen;
  biWorkEl("bi-work-settings-toggle").textContent=biWork.settingsOpen?"Готово":"Настроить экран";
  biWorkEl("bi-work-settings-toggle").setAttribute("aria-expanded",String(biWork.settingsOpen));
  if(!biWork.settingsOpen)return;
  biWorkEl("bi-work-settings-list").innerHTML=biWork.order.map((id,i)=>{const label=BI_WORK_BLOCKS[id]||biWork.widgets.find(w=>w.id===id)?.title||"Блок";return `<div class="bi-work-settings-row" data-bi-layout-id="${id}"><label><input type="checkbox" data-bi-visible="${id}" ${biWork.hidden.includes(id)?"":"checked"}>${biWorkEsc(label)}</label>${id.startsWith("custom_")?`<button type="button" data-bi-edit="${id}" aria-label="Изменить ${biWorkEsc(label)}">⚙</button><button type="button" data-bi-remove="${id}" aria-label="Убрать ${biWorkEsc(label)}">×</button>`:""}<button type="button" data-bi-move="up" aria-label="Поднять ${biWorkEsc(label)}" ${i===0?"disabled":""}>↑</button><button type="button" data-bi-move="down" aria-label="Опустить ${biWorkEsc(label)}" ${i===biWork.order.length-1?"disabled":""}>↓</button></div>`;}).join("");
}
function biWorkSignals(pr){
  return String(pr.s||"").split("").map((ch,i)=>IND[i]&&/[xo]/.test(ch)?IND[i]:"").filter(Boolean);
}
function biWorkProbeRows(){
  const cutoff=biWork.period==="all"?"":biWorkAddDays(biWorkToday(),1-Number(biWork.period));
  return allProbes().filter(pr=>pr&&pr.d&&!isTaken(pr)&&(!biWork.ceh||biWorkCeh(pr)===biWork.ceh)&&(!cutoff||pr.d>=cutoff));
}
function biWorkIssues(rows){
  return rows.filter(pr=>biWorkSignals(pr).length).sort((a,b)=>b.d.localeCompare(a.d)||biWorkCeh(a).localeCompare(biWorkCeh(b),"ru"));
}
function biWorkLast(probes){
  const shops=new Map();
  probes.forEach(pr=>{
    if(!pr||!pr.d)return;
    const ceh=biWorkCeh(pr);
    if(!shops.has(ceh))shops.set(ceh,{last:"",points:new Map()});
    const shop=shops.get(ceh),point=pr.p||"Без точки отбора";
    if(pr.d>shop.last)shop.last=pr.d;
    if(!shop.points.has(point)||pr.d>shop.points.get(point).last)shop.points.set(point,{last:pr.d,master:pr.foreman||""});
  });
  return shops;
}
function biWorkStatus(last,ceh,point=""){
  const rule=biWork.rules.find(r=>r.workshop===ceh&&r.point===point);
  if(!rule)return {due:"",days:null,label:"График не задан",tone:""};
  if(!last)return {due:"",days:null,label:"Нет смывов",tone:"warning"};
  const due=biWorkAddDays(last,rule.interval_days),days=biWorkDaysFrom(due);
  return {due,days,label:days>0?"Просрочено на "+days+" дн.":days===0?"Проверить сегодня":"Через "+Math.abs(days)+" дн.",tone:days>0?"critical":days>=-7?"warning":"good"};
}
function biWorkPointDetail(shop,ceh){
  const points=[...shop.points].map(([name,value])=>({name,...value}))
    .sort((a,b)=>a.last.localeCompare(b.last)||a.name.localeCompare(b.name,"ru"));
  return `<div class="bi-work-point-list"><h3>Точки этого цеха</h3><p class="bi-work-note">Срок точки появляется только после назначения ей отдельного правила.</p><div class="bi-table-scroll"><table><thead><tr><th>Точка отбора</th><th>Последний смыв</th><th>Проверить до</th><th>Мастер в последней записи</th></tr></thead><tbody>${points.map(p=>`<tr><td>${biWorkEsc(p.name)}</td><td>${biWorkDate(p.last)}</td><td>${biWorkDate(biWorkStatus(p.last,ceh,p.name).due)}</td><td>${biWorkEsc(p.master||"Не указан")}</td></tr>`).join("")}</tbody></table></div></div>`;
}
function biWorkVisuals(issues,shops){
  const selected=[...shops].filter(([ceh])=>!biWork.ceh||ceh===biWork.ceh);
  const issueCounts=new Map(),issuePoints=new Set(),followups=new Map();
  issues.forEach(pr=>{
    const ceh=biWorkCeh(pr);issueCounts.set(ceh,(issueCounts.get(ceh)||0)+1);
    const point=pr.p||"Без точки отбора",key=ceh+"\u0000"+point;
    issuePoints.add(key);
    if((shops.get(ceh)?.points.get(point)?.last||"")<=pr.d){
      if(!followups.has(key)||followups.get(key).d<pr.d)followups.set(key,{ceh,point,d:pr.d,indicator:biWorkSignals(pr).join(", ")});
    }
  });
  const queue=[...followups.values()].sort((a,b)=>a.d.localeCompare(b.d)||a.ceh.localeCompare(b.ceh,"ru"));
  const coverage=issues.filter(x=>x.foreman).length;
  const cards=[
    [issues.length,"Проб с нарушениями","critical"],
    [issuePoints.size,"Затронутых точек","critical"],
    [queue.length,"Без повторного смыва","warning"],
    [coverage+" / "+issues.length,"С указанным мастером",""]
  ];
  biWorkEl("bi-work-kpis").innerHTML=cards.map(([value,label,tone])=>`<div class="card bi-work-kpi ${tone}"><strong>${biWorkEsc(value)}</strong><span>${label}</span></div>`).join("");
  const ranked=selected.map(([ceh])=>({ceh,bad:issueCounts.get(ceh)||0,follow:[...followups.values()].filter(x=>x.ceh===ceh).length}))
    .filter(x=>x.bad||x.follow).sort((a,b)=>b.bad-a.bad||b.follow-a.follow).slice(0,8);
  const maxBad=Math.max(1,...ranked.map(x=>x.bad)),maxFollow=Math.max(1,...ranked.map(x=>x.follow));
  biWorkEl("bi-work-risk").innerHTML=ranked.length?`<div class="bi-work-risk-legend"><span><i class="bad"></i> Нарушения</span><span><i class="late"></i> Без повторного смыва</span></div><div class="bi-work-risk-rows">${ranked.map(x=>`<button type="button" data-bi-focus-ceh="${biWorkEsc(x.ceh)}" title="Показать ${biWorkEsc(x.ceh)}"><span class="bi-work-risk-name">${biWorkEsc(x.ceh)}</span><span class="bi-work-risk-bars"><i><em class="bad" style="width:${100*x.bad/maxBad}%"></em></i><i><em class="late" style="width:${100*x.follow/maxFollow}%"></em></i></span><b>${x.bad} / ${x.follow}</b></button>`).join("")}</div><p class="bi-work-note">Числа справа: нарушения / точки без более позднего смыва. Нажмите на цех для общего фильтра.</p>`:'<p class="bi-work-empty">Нарушений по выбранным фильтрам нет.</p>';
  biWorkEl("bi-work-queue").innerHTML=queue.length?`<div class="bi-work-queue-list">${queue.slice(0,8).map(x=>`<button type="button" data-bi-focus-ceh="${biWorkEsc(x.ceh)}" title="Открыть ${biWorkEsc(x.ceh)}"><span><b>${biWorkEsc(x.point)}</b><small>${biWorkEsc(x.ceh)} · ${biWorkEsc(x.indicator)}</small></span><span class="bi-work-queue-date bi-work-critical">${biWorkDate(x.d)}<small>дата нарушения</small></span></button>`).join("")}</div><p class="bi-work-note">В журнале не найден смыв этой точки позже даты нарушения. Это не подтверждает, что повторный контроль не проводился вне журнала.</p>`:'<p class="bi-work-empty">После каждого нарушения в журнале есть более поздний смыв той же точки либо нарушений нет.</p>';
}
function biWorkCustom(rows){
  for(const w of biWork.widgets){
    const target=biWorkEl("body-"+w.id);if(!target)continue;
    const matches=pr=>w.metric==="total"||w.metric==="bad"&&biWorkSignals(pr).length>0||w.metric==="elev"&&String(pr.s||"").includes("e")||w.metric==="missing"&&!pr.foreman;
    const matching=rows.filter(matches);
    if(w.view==="number"){
      target.innerHTML=`<div class="bi-work-custom-number">${matching.length.toLocaleString("ru")}</div><p class="bi-work-note">Проб в выбранных фильтрах</p>`;
      continue;
    }
    const groups=new Map();
    matching.forEach(pr=>{
      let labels=[];
      if(w.group==="ceh")labels=[biWorkCeh(pr)];
      if(w.group==="point")labels=[biWorkCeh(pr)+" · "+(pr.p||"Без точки")];
      if(w.group==="master")labels=[pr.foreman||"Не указан"];
      if(w.group==="month")labels=[pr.d.slice(0,7)];
      if(w.group==="indicator")labels=String(pr.s||"").split("").map((ch,i)=>IND[i]&&ch!=="."&&(w.metric==="total"||w.metric==="missing"||w.metric==="bad"&&/[xo]/.test(ch)||w.metric==="elev"&&ch==="e")?IND[i]:"").filter(Boolean);
      labels.forEach(label=>groups.set(label,(groups.get(label)||0)+1));
    });
    const ranked=[...groups].sort((a,b)=>w.group==="month"?a[0].localeCompare(b[0]):b[1]-a[1]).slice(0,10);
    if(!ranked.length){target.innerHTML='<p class="bi-work-empty">Нет данных по выбранным фильтрам.</p>';continue;}
    if(w.view==="table")target.innerHTML=`<div class="bi-table-scroll"><table><thead><tr><th>Категория</th><th>Проб</th></tr></thead><tbody>${ranked.map(([label,count])=>`<tr><td>${biWorkEsc(label)}</td><td>${count}</td></tr>`).join("")}</tbody></table></div>`;
    else {const max=Math.max(...ranked.map(([,n])=>n));target.innerHTML=`<div class="bi-work-custom-bars">${ranked.map(([label,count])=>`<div><span title="${biWorkEsc(label)}">${biWorkEsc(label)}</span><i><em style="width:${100*count/max}%"></em></i><b>${count}</b></div>`).join("")}</div>`;}
  }
}
function renderDashboard(){
  biWorkSync();
  biWorkLayout();
  const probes=allProbes(),cehs=[...new Set([...CEHS,...probes.map(biWorkCeh)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
  if(biWork.ceh&&!cehs.includes(biWork.ceh))biWork.ceh="";
  biWorkEl("bi-work-ceh").innerHTML='<option value="">Все цеха</option>'+cehs.map(x=>`<option value="${biWorkEsc(x)}">${biWorkEsc(x)}</option>`).join("");
  biWorkEl("bi-work-ceh").value=biWork.ceh;
  biWorkEl("bi-work-period").value=biWork.period;
  biWorkRuleEditor(cehs,probes);
  const rows=biWorkProbeRows(),issues=biWorkIssues(rows),withMaster=issues.filter(x=>x.foreman).length;
  biWorkCustom(rows);
  biWorkEl("bi-work-issue-count").textContent=issues.length+" "+biWorkNoun(issues.length,"проба","пробы","проб")+" с нарушениями";
  biWorkEl("bi-work-master-note").textContent=`Мастер указан у ${withMaster} из ${issues.length} проб с нарушениями. «Не указан» означает отсутствие поля в записи, а не отсутствие ответственного.`;
  biWorkEl("bi-work-issues").innerHTML=issues.length?issues.map(pr=>`<tr><td>${biWorkDate(pr.d)}</td><td>${biWorkEsc(biWorkCeh(pr))}</td><td>${biWorkEsc(pr.p||"—")}</td><td>${biWorkEsc(biWorkSignals(pr).join(", "))}</td><td class="${pr.foreman?"":"bi-work-missing"}">${biWorkEsc(pr.foreman||"Не указан")}</td></tr>`).join(""):'<tr><td colspan="5" class="bi-work-empty">В выбранном периоде нарушений нет.</td></tr>';
  const shops=biWorkLast(probes),schedule=cehs.filter(x=>!biWork.ceh||x===biWork.ceh).flatMap(ceh=>{
    const shop=shops.get(ceh),base={ceh,point:"",shop,status:biWorkStatus(shop?.last||"",ceh)};
    return [base,...biWork.rules.filter(r=>r.workshop===ceh&&r.point).map(r=>({ceh,point:r.point,shop,status:biWorkStatus(shop?.points.get(r.point)?.last||"",ceh,r.point)}))];
  })
    .sort((a,b)=>(b.status.days??-999999)-(a.status.days??-999999)||a.ceh.localeCompare(b.ceh,"ru"));
  biWorkVisuals(issues,shops);
  const dueCount=schedule.filter(x=>x.status.days!==null&&x.status.days>=0).length;
  biWorkEl("bi-work-due-count").textContent=dueCount?dueCount+" "+biWorkNoun(dueCount,"позиция","позиции","позиций")+" к проверке":"Нет просрочки по заданным правилам";
  biWorkEl("bi-work-schedule").innerHTML=schedule.map(({ceh,point,shop,status})=>`<tr><td>${point?`<span class="bi-work-schedule-point">${biWorkEsc(ceh)} · ${biWorkEsc(point)}</span>`:`<button type="button" class="bi-work-shop" data-bi-work-ceh="${biWorkEsc(ceh)}" aria-expanded="${biWork.expanded===ceh}">${biWorkEsc(ceh)} <span aria-hidden="true">${biWork.expanded===ceh?"▴":"▾"}</span></button>`}</td><td>${biWorkDate(point?shop?.points.get(point)?.last:shop?.last)}</td><td>${biWorkDate(status.due)}</td><td class="bi-work-${status.tone}">${biWorkEsc(status.label)}</td></tr>${!point&&biWork.expanded===ceh&&shop?`<tr><td colspan="4">${biWorkPointDetail(shop,ceh)}</td></tr>`:""}`).join("");
}
function biWorkRuleEditor(cehs,probes){
  const editor=biWorkEl("bi-work-rule-editor");
  editor.hidden=!SERVER||!ME.login||!["quality","admin"].includes(ME.role);
  if(editor.hidden)return;
  const cehSelect=biWorkEl("bi-work-rule-ceh"),pointSelect=biWorkEl("bi-work-rule-point");
  const current=cehSelect.value;
  cehSelect.innerHTML=cehs.map(x=>`<option value="${biWorkEsc(x)}">${biWorkEsc(x)}</option>`).join("");
  cehSelect.value=cehs.includes(current)?current:(biWork.ceh||cehs[0]||"");
  const point=pointSelect.value;
  const points=[...new Set(probes.filter(pr=>biWorkCeh(pr)===cehSelect.value).map(pr=>pr.p).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
  pointSelect.innerHTML='<option value="">Весь цех</option>'+points.map(x=>`<option value="${biWorkEsc(x)}">${biWorkEsc(x)}</option>`).join("");
  pointSelect.value=points.includes(point)?point:"";
  const rule=biWork.rules.find(r=>r.workshop===cehSelect.value&&r.point===pointSelect.value);
  biWorkEl("bi-work-rule-days").value=rule?String(rule.interval_days):"";
  biWorkEl("bi-work-rule-status").textContent=rule?"Сейчас: каждые "+rule.interval_days+" дней":"Для выбранного уровня график не задан";
}
document.addEventListener("DOMContentLoaded",()=>{
  biWorkLoad();
  biWorkEl("bi-work-export").addEventListener("click",async()=>{
    const button=biWorkEl("bi-work-export");button.disabled=true;
    try{
      await biWork.savePending;
      const query=new URLSearchParams({period:biWork.period,ceh:biWork.ceh});
      const response=await fetch("/api/dashboard/export?"+query);
      if(!response.ok){const data=await response.json();throw Error(data.error||"Не удалось сформировать Excel");}
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement("a");link.href=url;link.download="Смывы_дашборд.xlsx";document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){toast(error.message||"Не удалось сформировать Excel");}finally{button.disabled=false;}
  });
  biWorkEl("bi-work-settings-toggle").addEventListener("click",()=>{biWork.settingsOpen=!biWork.settingsOpen;biWorkLayout();});
  biWorkEl("bi-work-settings-reset").addEventListener("click",()=>{biWork.order=[...BI_WORK_ORDER];biWork.hidden=[];biWork.widgets=[];biWork.editing=null;biWorkSaveLayout();renderDashboard();});
  const cancelEdit=()=>{biWork.editing=null;biWorkEl("bi-work-widget-form").reset();biWorkEl("bi-work-widget-submit").textContent="Добавить блок";biWorkEl("bi-work-widget-cancel").hidden=true;};
  biWorkEl("bi-work-widget-cancel").addEventListener("click",cancelEdit);
  biWorkEl("bi-work-widget-form").addEventListener("submit",event=>{
    event.preventDefault();
    if(!biWork.editing&&biWork.widgets.length>=8){toast("Можно добавить не более восьми блоков");return;}
    const widget={id:biWork.editing||"custom_"+Date.now().toString(36),title:biWorkEl("bi-work-widget-title").value.trim(),metric:biWorkEl("bi-work-widget-metric").value,group:biWorkEl("bi-work-widget-group").value,view:biWorkEl("bi-work-widget-view").value,width:Number(biWorkEl("bi-work-widget-width").value)};
    if(!biWorkValidWidget(widget)||!widget.title){toast("Проверьте настройки блока");return;}
    if(biWork.editing)biWork.widgets[biWork.widgets.findIndex(w=>w.id===biWork.editing)]=widget;
    else {biWork.widgets.push(widget);biWork.order.push(widget.id);}
    cancelEdit();biWorkSaveLayout();renderDashboard();
  });
  biWorkEl("bi-work-settings-list").addEventListener("change",event=>{
    const id=event.target.dataset.biVisible;if(!biWork.order.includes(id))return;
    if(event.target.checked)biWork.hidden=biWork.hidden.filter(x=>x!==id);
    else if(biWork.hidden.length<biWork.order.length-1)biWork.hidden.push(id);
    else {event.target.checked=true;return;}
    biWorkSaveLayout();renderDashboard();
  });
  biWorkEl("bi-work-settings-list").addEventListener("click",event=>{
    const edit=event.target.closest("[data-bi-edit]");
    if(edit){
      const widget=biWork.widgets.find(w=>w.id===edit.dataset.biEdit);if(!widget)return;
      biWork.editing=widget.id;
      for(const field of ["title","metric","group","view","width"])biWorkEl("bi-work-widget-"+field).value=String(widget[field]);
      biWorkEl("bi-work-widget-submit").textContent="Сохранить блок";biWorkEl("bi-work-widget-cancel").hidden=false;biWorkEl("bi-work-widget-title").focus();return;
    }
    const remove=event.target.closest("[data-bi-remove]");
    if(remove){
      const id=remove.dataset.biRemove;biWork.widgets=biWork.widgets.filter(w=>w.id!==id);biWork.order=biWork.order.filter(x=>x!==id);biWork.hidden=biWork.hidden.filter(x=>x!==id);
      if(biWork.editing===id)cancelEdit();biWorkSaveLayout();renderDashboard();return;
    }
    const button=event.target.closest("[data-bi-move]");if(!button)return;
    const id=button.closest("[data-bi-layout-id]").dataset.biLayoutId;
    const from=biWork.order.indexOf(id),to=from+(button.dataset.biMove==="up"?-1:1);
    if(from<0||to<0||to>=biWork.order.length)return;
    [biWork.order[from],biWork.order[to]]=[biWork.order[to],biWork.order[from]];
    biWorkSaveLayout();renderDashboard();
  });
  for(const [id,key] of [["bi-work-ceh","ceh"],["bi-work-period","period"]]){
    biWorkEl(id).addEventListener("change",event=>{
      biWork[key]=event.target.value;
      if(key==="ceh")biWork.expanded="";
      biWorkSave();renderDashboard();
    });
  }
  biWorkEl("bi-work-rule-ceh").addEventListener("change",()=>biWorkRuleEditor([...new Set([...CEHS,...allProbes().map(biWorkCeh)])].sort((a,b)=>a.localeCompare(b,"ru")),allProbes()));
  biWorkEl("bi-work-rule-point").addEventListener("change",()=>biWorkRuleEditor([...new Set([...CEHS,...allProbes().map(biWorkCeh)])].sort((a,b)=>a.localeCompare(b,"ru")),allProbes()));
  for(const [id,remove] of [["bi-work-rule-save",false],["bi-work-rule-delete",true]])biWorkEl(id).addEventListener("click",async()=>{
    const days=Number(biWorkEl("bi-work-rule-days").value);
    if(!remove&&(!Number.isInteger(days)||days<1||days>365)){biWorkEl("bi-work-rule-status").textContent="Укажите период от 1 до 365 дней";return;}
    try{
      const response=await fetch("/api/dashboard/rules",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workshop:biWorkEl("bi-work-rule-ceh").value,point:biWorkEl("bi-work-rule-point").value,interval_days:remove?null:days})});
      const data=await response.json();if(!response.ok)throw Error(data.error||"Не удалось сохранить");
      biWork.rules=data.rules;renderDashboard();
    }catch(error){biWorkEl("bi-work-rule-status").textContent=error.message;}
  });
  biWorkEl("bi-work-schedule").addEventListener("click",event=>{
    const button=event.target.closest("[data-bi-work-ceh]");if(!button)return;
    biWork.expanded=biWork.expanded===button.dataset.biWorkCeh?"":button.dataset.biWorkCeh;
    renderDashboard();
  });
  for(const id of ["bi-work-risk","bi-work-queue"]){
    biWorkEl(id).addEventListener("click",event=>{
      const button=event.target.closest("[data-bi-focus-ceh]");if(!button)return;
      biWork.ceh=button.dataset.biFocusCeh;
      biWork.expanded=biWork.ceh;
      biWorkSave();renderDashboard();
    });
  }
});
