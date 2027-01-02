'use strict';
const $=id=>document.getElementById(id), uid=()=>crypto.randomUUID(), key='pet-health-v1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const blank=()=>({pets:[],records:[],current:''});
let state=blank(),member=null,ready=false;
function validDate(s){
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))return false;
  const d=new Date(s+'T00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
}
function validState(s){
  if(!s||!Array.isArray(s.pets)||!Array.isArray(s.records))return false;
  const pets=new Set(), records=new Set();
  function unique(set,id){
    if(typeof id!=='string'||!/^[\w-]{1,100}$/.test(id)||set.has(id))return false;
    set.add(id);return true;
  }
  const str=(v,n)=>typeof v==='string'&&v.length<=n;
  return s.pets.every(p=>p&&unique(pets,p.id)&&str(p.breed??'',80)&&str(p.sex??'',60)&&(!p.birth||validDate(p.birth))&&str(p.name,60)&&p.name.trim()&&str(p.type??'',60)&&
    (p.photo==null||p.photo===''||(str(p.photo,2000000)&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photo))))&&
  s.records.every(r=>r&&unique(records,r.id)&&pets.has(r.petId)&&str(r.kind,100)&&r.kind.trim()&&
    validDate(r.date)&&str(r.note??'',500)&&(r.reminder==null||r.reminder===''||(str(r.reminder,16)&&validDate(r.reminder.slice(0,10))&&
    (r.reminder.length===10||/^T(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.reminder.slice(10))))));
}

function download(content,name,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function localDate(d=new Date()){
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
const alarm=r=>r.reminder.length===10?r.reminder+'T09:00':r.reminder;
function calendar(r,pet){
  const escape=s=>s.replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
  const title=escape(pet.name+' — '+r.kind);
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Pet Health//Diary RU//RU','BEGIN:VEVENT',
    'UID:'+r.id+'@kamila172002-ctrl.github.io','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z',
    'DTSTART:'+alarm(r).replace(/[-:]/g,'')+'00','DURATION:PT15M','SUMMARY:'+title,
    'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:'+title,'END:VALARM','END:VEVENT','END:VCALENDAR'];
  const encoder=new TextEncoder();
  function fold(s){
    let result='',length=0;
    for(const ch of s){
      const n=encoder.encode(ch).length;
      if(length+n>75){result+='\r\n ';length=1;}
      length+=n;result+=ch;
    }
    return result;
  }
  download(lines.map(fold).join('\r\n')+'\r\n','pet-'+r.reminder.slice(0,10)+'.ics','text/calendar;charset=utf-8');
}

const today=()=>localDate(), date=s=>s?.slice(0,10).split('-').reverse().join('.')||'';
const kinds=['Прививка','Дегельминтизация','Обработка от клещей и блох','Приём лекарства','Осмотр у ветеринара','Заметка','Другое'];
const breeds={'Кошка':'Британская короткошёрстная|Сибирская|Мейн-кун|Бенгальская|Сиамская|Персидская|Шотландская вислоухая|Сфинкс|Русская голубая','Собака':'Лабрадор|Корги|Такса|Немецкая овчарка|Шпиц|Мопс|Бигль|Пудель|Чихуахуа|Джек-рассел-терьер|Золотистый ретривер|Йоркширский терьер|Хаски','Кролик':'Баран|Рекс|Ангорский','Хорёк':'Домашний хорёк','Морская свинка':'Абиссинская|Перуанская|Шелти','Хомяк':'Сирийский|Джунгарский','Крыса':'Дамбо|Рекс','Птица':'Корелла|Волнистый попугай|Канарейка','Рептилия':'Геккон|Бородатая агама'};
const opt=(arr,v)=>[...new Set([...arr,...(v?[v]:[])])].map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
const btn=(a,t,id='',c='soft')=>`<button type="button" data-act="${a}" data-id="${esc(id)}" class="${c}">${esc(t)}</button>`;
const pet=id=>state.pets.find(p=>p.id===id),record=id=>state.records.find(r=>r.id===id);
const weights=p=>Object.entries(p.weights||{}).filter(([d,w])=>validDate(d)&&Number.isFinite(w)).sort(([a],[b])=>a.localeCompare(b));
function age(p,now=today()){
 if(!validDate(p.birth)||p.birth>now)return '';
 const [y,m,d]=p.birth.split('-').map(Number),[Y,M,D]=now.split('-').map(Number);
 const months=(Y-y)*12+M-m-(D<Math.min(d,new Date(Y,M,0).getDate())?1:0);
 function unit(n,a,b,c){return n+' '+(n%100>=11&&n%100<=14?c:n%10===1?a:n%10>=2&&n%10<=4?b:c)}
 return (p.approx?'≈ ':'')+(!months?'меньше месяца':[months>=12?unit(Math.floor(months/12),'год','года','лет'):'',months%12?unit(months%12,'месяц','месяца','месяцев'):''].filter(Boolean).join(' '));
}
const art=`<div class="art"><svg viewBox="0 0 270 190" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M45 84Q22 63 30 22Q68 30 82 49Q103 43 121 51L154 23L155 76Q177 135 98 140Q28 141 45 84ZM64 85q8-10 16 0M112 85q8-10 16 0M90 96l9 7 8-8zM99 104q-8 18-19 6M99 104q9 16 19 5M50 99L12 90M48 111L14 119M140 96l28-8M140 109l24 6M61 136Q48 148 49 170M136 135Q153 147 155 170M176 68Q205 52 230 82Q271 135 219 153Q170 169 156 127M187 59Q173 30 149 41M226 75Q258 75 259 124Q246 145 231 105M181 100v5M211 100v5M189 118q7-6 13 0l-7 7zM195 126q0 9-11 7M195 126q4 9 13 7M178 154l-5 16M224 152l9 18M177 23Q165 2 151 16Q145 32 177 46Q206 27 200 15Q187 4 177 23" /></svg></div>`;
const picture=p=>p.photo?`<img class="portrait" src="${esc(p.photo)}" alt="${esc(p.name)}">`:art;
const pending=()=>state.records.filter(r=>r.reminder&&!r.done).sort((a,b)=>alarm(a).localeCompare(alarm(b)));
function when(r){
 const t=alarm(r),day=t.slice(0,10);
 return (new Date(t)<new Date()?'Срок прошёл · ':'')+(day===today()?'Сегодня':date(day))+' в '+t.slice(11);
}
let month=today().slice(0,7),selected='',filter='',lastRoute='';
function home(){
  const upcoming=pending().filter(r=>alarm(r).slice(0,10)>=today()).slice(0,3);
  const events=upcoming.length?`<ul class="lapy-events-list">${upcoming.map(r=>`<li><a href="#pet/${r.petId}"><span class="lapy-event-date">${esc(when(r))}</span><span><strong>${esc(r.kind)}</strong><small>${esc(pet(r.petId)?.name||'Питомец')}</small></span><span aria-hidden="true">↗</span></a></li>`).join('')}</ul>`:`<p class="lapy-empty">${state.pets.length?'Пока нет запланированных напоминаний. Добавьте их в записи питомца.':'Добавьте питомца, чтобы вести записи и планировать напоминания.'}</p>`;
  return originalHome()+`
  <section class="lapy-upcoming" aria-labelledby="lapy-upcoming-title">
  <div class="lapy-section-head"><div><p class="lapy-eyebrow">Всё под рукой</p><h2 id="lapy-upcoming-title">Ближайшие события</h2></div><a href="#calendar">Открыть календарь <span aria-hidden="true">→</span></a></div>
  ${events}
  </section>
  <section class="lapy-guide" aria-labelledby="lapy-guide-title">
  <div class="lapy-section-head"><div><p class="lapy-eyebrow">Дневник заботы</p><h2 id="lapy-guide-title">Как это работает</h2></div><p>Всё важное о здоровье питомца — в одном месте</p></div>
  <ol class="lapy-steps">
  <li><div class="lapy-illustration" aria-hidden="true"><svg viewBox="0 0 96 72"><circle cx="48" cy="36" r="30" fill="#f5dfc5"/><path d="M34 45c0-8 8-13 14-13s14 5 14 13c0 6-5 9-9 7-3-1-7-1-10 0-4 2-9-1-9-7Z" fill="#b86a47"/><ellipse cx="32" cy="28" rx="5" ry="7" fill="#b86a47" transform="rotate(-25 32 28)"/><ellipse cx="42" cy="22" rx="5" ry="7" fill="#b86a47"/><ellipse cx="54" cy="22" rx="5" ry="7" fill="#b86a47"/><ellipse cx="64" cy="28" rx="5" ry="7" fill="#b86a47" transform="rotate(25 64 28)"/></svg></div><span class="lapy-step-no">01</span><h3>Добавьте питомца</h3><p>Укажите имя, вид и фотографию.</p></li>
  <li><div class="lapy-illustration" aria-hidden="true"><svg viewBox="0 0 96 72"><circle cx="48" cy="36" r="30" fill="#dcebe0"/><rect x="28" y="13" width="40" height="47" rx="5" fill="#fffaf1" stroke="#416b58" stroke-width="2"/><path d="M38 28h20M38 35h20M38 42h12" stroke="#416b58" stroke-width="2" stroke-linecap="round"/><path d="M55 46v10m-5-5h10" stroke="#b86a47" stroke-width="3" stroke-linecap="round"/></svg></div><span class="lapy-step-no">02</span><h3>Соберите историю</h3><p>Записывайте прививки, осмотры и вес.</p></li>
  <li><div class="lapy-illustration" aria-hidden="true"><svg viewBox="0 0 96 72"><circle cx="48" cy="36" r="30" fill="#f5e8c6"/><rect x="26" y="19" width="44" height="39" rx="5" fill="#fffaf1" stroke="#9b7942" stroke-width="2"/><path d="M26 29h44M37 15v8M59 15v8" stroke="#9b7942" stroke-width="3" stroke-linecap="round"/><circle cx="49" cy="43" r="9" fill="#e2b66b"/><path d="M49 38v5l4 3" fill="none" stroke="#fffaf1" stroke-width="2" stroke-linecap="round"/></svg></div><span class="lapy-step-no">03</span><h3>Следите за датами</h3><p>Ставьте напоминания и смотрите календарь.</p></li>
  </ol></section>`;
}

function originalHome(){
 const name=member?.user_metadata?.name,hr=new Date().getHours();
 const greet=(hr<5?'Доброй ночи':hr<12?'Доброе утро':hr<18?'Добрый день':'Добрый вечер')+(name?', '+esc(name):'')+'!';
 const n=pending().filter(r=>r.reminder.startsWith(today())).length;
 if(!state.pets.length)return `<div class="hero"><div><div class="kicker">${member?greet:'Дневник здоровья питомцев'}</div><h1>Всё о тех,<br>у кого лапы</h1><p>Соберите прививки, вес и даты осмотров в личной книжке каждого питомца.</p>${btn('addPet','＋ Добавить питомца','','')}${member?'':'<p class="muted" style="font-size:14px">Без входа записи доступны только в этом браузере.</p>'}</div><figure><img src="pet-friends.jpg" alt="Кот и собака спят рядом"><small>Alec Favale / Unsplash</small></figure></div>`;
 return `<div class="between intro"><div><div class="kicker">Мои питомцы</div><h1>${greet}</h1><p>${n?'Напоминаний на сегодня — '+n:'На сегодня напоминаний нет.'} ${member?'':'Записи хранятся в этом браузере.'}</p></div>${btn('addPet','＋ Добавить питомца','','')}</div><div class="cards">`+state.pets.map(p=>{
 const next=pending().find(r=>r.petId===p.id);
 return `<a class="card" href="#pet/${p.id}">${picture(p)}<div class="caption"><small>${esc([p.type,age(p)].filter(Boolean).join(' · '))}</small><h2>${esc(p.name)}</h2><div class="next">${next?esc(next.kind)+' · '+when(next):'Открыть медицинскую книжку'}</div></div></a>`}).join('')+'</div>';
}
function entry(r,all=false){
 const id=r.id;
 return `<article class="event"><div class="between"><h3>${all?`<a href="#pet/${r.petId}">${esc(pet(r.petId).name)}</a> · `:''}${esc(r.kind)}</h3><small>${date(r.date)}</small></div>${r.note?'<p>'+esc(r.note)+'</p>':''}${r.reminder?`<p class="${!r.done&&new Date(alarm(r))<new Date()?'late':''}">${r.done?'Напоминание закрыто':when(r)}</p>`:''}<div class="actions">${r.reminder?(r.done?'':btn('ics','В календарь',id))+btn('done',r.done?'Вернуть напоминание':'Готово',id,''):''}${btn('editEvent','Изменить',id)}${btn('delEvent','Удалить',id,'danger')}</div></article>`
}
function chart(p){
 const list=weights(p),v=list.map(x=>x[1]),lo=Math.min(...v),hi=Math.max(...v);
 const points=list.map(([d,w])=>[list.length<2?200:32+336*(Date.parse(d)-Date.parse(list[0][0]))/(Date.parse(list.at(-1)[0])-Date.parse(list[0][0])),hi===lo?63:104-76*(w-lo)/(hi-lo)]);
 return `<section class="block"><div class="between"><h2>Вес${list.length?' · '+v.at(-1)+' кг':''}</h2>${btn('weight','＋ Взвешивание',p.id)}</div>${list.length>1?`<svg viewBox="0 0 400 145" class="chart" role="img" aria-label="Динамика веса в килограммах"><polyline stroke="#006439" stroke-width="3" fill="none" points="${points.join(' ')}"/>${points.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="5" fill="#bf4809"><title>${date(list[i][0])} · ${v[i]} кг</title></circle>${i===0||i===v.length-1?`<text x="${x}" y="${y-12}" text-anchor="middle">${v[i]}</text>`:''}`).join('')}<text y="140">${date(list[0][0])}</text><text x="400" y="140" text-anchor="end">${date(list.at(-1)[0])}</text></svg>`:'<p>График появится после двух взвешиваний в разные дни.</p>'}<details><summary>История веса (${list.length})</summary>${list.reverse().map(([d,w])=>`<p>${date(d)} · ${w} кг ${btn('delWeight','Удалить',d,'danger')}</p>`).join('')}</details></section>`
}
function profile(p){
 const list=state.records.filter(r=>r.petId===p.id).sort((a,b)=>b.date.localeCompare(a.date));
 const next=pending().filter(r=>r.petId===p.id);
 const groups=[...new Set(list.map(r=>r.kind))];
 return `<a href="#home">‹ Все питомцы</a><div class="profile">${picture(p)}<div><div class="kicker">Медицинская книжка</div><h1>${esc(p.name)}</h1><p>${esc([p.type,p.breed,p.sex].filter(Boolean).join(' · '))}</p><p>${age(p)} ${p.birth?' · '+(p.approx?'примерно ':'')+date(p.birth):''}</p><div class="actions">${btn('addEvent','＋ Добавить событие',p.id,'')}${btn('editPet','Изменить анкету',p.id)}</div></div></div>
 <div class="split"><section class="block"><h2>Напоминания</h2>${next.map(r=>`<p>${esc(r.kind)}<br>${when(r)}</p>${btn('editEvent','Перенести',r.id)} ${btn('done','Готово',r.id,'')}`).join('')||'<p>Активных напоминаний нет.</p>'}</section>${chart(p)}</div>
 <div class="between intro"><h2>История</h2><select aria-label="Категория" id="filter" style="width:auto;max-width:100%"><option value="">Все категории</option>${opt(groups,groups.includes(filter)?filter:'')}</select></div>${groups.filter(k=>!groups.includes(filter)||filter===k).map(k=>`<section><p class="kicker">${esc(k)}</p>${list.filter(r=>r.kind===k).map(r=>entry(r)).join('')}</section>`).join('')||'<p>Здесь появятся первые записи.</p>'}`;
}
function calendarView(){
 const first=new Date(month+'-01T12:00'),all=pending(),count=d=>all.filter(r=>r.reminder.startsWith(d)).length;
 const list=selected?all.filter(r=>r.reminder.startsWith(selected)):all;
 return `<h1>Календарь</h1><div class="block"><div class="between">${btn('month','‹','-1')}<h3>${first.toLocaleString('ru',{month:'long',year:'numeric'})}</h3>${btn('month','›','1')}</div><div class="calendar">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(x=>'<b>'+x+'</b>').join('')}${'<i></i>'.repeat((first.getDay()+6)%7)}${Array.from({length:new Date(first.getFullYear(),first.getMonth()+1,0).getDate()},(_,i)=>{
 const d=month+'-'+String(i+1).padStart(2,'0');return btn('day',String(i+1)+(count(d)?' •':''),d,'day '+(count(d)?'due ':'')+(d===selected?'chosen ':'')+(d===today()?'today':''))}).join('')}</div></div>
 <div class="between intro"><h2>${selected?date(selected):'Все напоминания'}</h2>${selected?btn('day','Показать все'):''}</div><p class="muted">Чтобы получить сигнал при закрытом сайте, откройте файл «В календарь» и включите оповещения. При изменении дат обновите календарь устройства вручную.</p>${list.map(r=>entry(r,true)).join('')||'<p>Нет напоминаний.</p>'}`
}
const route=()=>location.hash.slice(1)||'home',current=()=>pet(route().split('/')[1]);
function render(){
 if(!ready){$('view').textContent='Открываем дневник…';$('strip').hidden=true;return}
 const r=route(),first=pending()[0];
 $('strip').hidden=!first;
 if(first){$('strip').textContent=pet(first.petId).name+' · '+first.kind+' · '+when(first);$('strip').onclick=()=>{selected=first.reminder.slice(0,10);month=selected.slice(0,7);location.hash='calendar';render()}}
 $('account').textContent=member?.user_metadata?.name||(member?'Профиль':'Войти');
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash===(r==='calendar'?'#calendar':'#home')));
 if(lastRoute!==r){filter='';lastRoute=r;scrollTo(0,0)}
 $('view').innerHTML=r==='calendar'?calendarView():current()?profile(current()):home();
 if($('filter'))$('filter').onchange=e=>{filter=e.target.value;render()};
}
window.onhashchange=()=>{$('modal').close();render()};
function modal(title,html,submit){
 $('error').textContent='';$('panel').innerHTML=`<h2>${esc(title)}</h2><form id="form">${html}</form>`;
 $('form').onsubmit=async e=>{e.preventDefault();const form=e.target,b=form.querySelector('[type=submit]');if(b)b.disabled=true;
 try{await submit?.(new FormData(form))}catch(err){$('error').textContent=err.user||'Не получилось сохранить. Проверьте подключение и попробуйте снова.'}finally{if(b)b.disabled=false}};
 if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;
}
document.querySelector('nav a[href="#calendar"]').onclick=()=>{selected='';month=today().slice(0,7);if(route()==='calendar')render()};
document.querySelector('.close').onclick=()=>$('modal').close();
const field=(label,id,v='',attrs='')=>`<label>${label}<input id="${id}" name="${id}" value="${esc(v)}" ${attrs}></label>`;
const saveBtn=(s='Сохранить')=>`<button type="submit">${s}</button>`;
const fail=user=>{throw {user}};
function checkWeight(s){
 const n=Number(s.replace(',','.'));if(!(n>0&&n<=10000&&/^\d+([,.]\d{1,4})?$/.test(s)))fail('Введите вес в кг, например 4,25.');return n;
}
const weightField=w=>field('Вес, кг','kg',w,'inputmode="decimal" placeholder="Например, 4,25"');
function petForm(p){
 let photo=p?.photo||'',serial=0,processing=false;
 const w=p?weights(p).at(-1)?.[1]:'';
 modal(p?'Анкета питомца':'Новый питомец',`<div class="grid">${field('Кличка','petName',p?.name,'required maxlength="60"')}${field('Вид животного','type',p?.type,'list="types" required maxlength="60" placeholder="Выберите или введите"')}<datalist id="types">${opt(Object.keys(breeds))}</datalist>
 ${field('Порода','breed',p?.breed,'list="breeds" maxlength="80" placeholder="Выберите или введите"')}<datalist id="breeds"></datalist>
 <label>Пол<select id="sex">${opt(['Неизвестен','Самец','Самка'],p?.sex)}</select></label>
 ${field('Дата рождения','birth',p?.birth,`type="date" min="1800-01-01" max="${today()}"`)}${weightField(w)}</div>
 <label><input type="checkbox" id="approx" ${p?.approx?'checked':''}> Дата рождения приблизительная</label>
 <label>Фото питомца<input type="file" accept="image/*" id="photo"></label><img id="preview" style="max-height:120px;max-width:100%;border-radius:20px" alt="Предпросмотр"><button class="soft" id="removePhoto" type="button">Убрать фото</button>
 <p class="muted">Обязательны кличка и вид. Остальные сведения можно добавить позже.</p><div class="actions">${saveBtn()}${p?btn('delPet','Удалить питомца',p.id,'danger'):''}</div>`,()=>{
 if(processing)fail('Дождитесь обработки фото.');
 const name=$('petName').value.trim(),type=$('type').value.trim(),kg=$('kg').value.trim();
 if(!name||!type)fail('Укажите кличку и вид.');
 const data={name,type,breed:$('breed').value.trim(),sex:$('sex').value,birth:$('birth').value,approx:$('approx').checked,photo};
 if(p)for(const [k,v] of Object.entries(data))if(!(k in p)&&(!v||k==='sex'&&v==='Неизвестен'))delete data[k];if(kg&&checkWeight(kg)!==w)data.weights={...p?.weights,[today()]:checkWeight(kg)};
 const id=p?.id||uid();
 if(commit(s=>{if(p)Object.assign(s.pets.find(x=>x.id===id),data);else s.pets.push({...data,id})})){
 $('modal').close();location.hash='pet/'+id}
 });
 const update=()=>{$('breeds').innerHTML=opt([...(breeds[$('type').value]?.split?.('|')||[]),'Метис','Порода неизвестна'])};
 $('type').oninput=()=>{update();$('breed').value=''};update();
 const preview=()=>{$('preview').hidden=$('removePhoto').hidden=!photo;$('preview').src=photo||'data:,'};preview();
 $('removePhoto').onclick=()=>{serial++;processing=false;photo='';$('photo').value='';preview()};
 $('photo').onchange=async e=>{
 const file=e.target.files[0],n=++serial;if(!file){processing=false;return}processing=true;
 try{
 if(file.size>20971520)throw Error();
 const img=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,850/Math.max(img.width,img.height));
 canvas.width=Math.max(1,img.width*scale);canvas.height=Math.max(1,img.height*scale);
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
 if(n===serial&&e.target.isConnected){photo=canvas.toDataURL('image/jpeg',.79);preview();$('error').textContent=''}
 }catch{if(e.target.isConnected)$('error').textContent='Выберите другое фото до 20 МБ.'}finally{if(n===serial)processing=false}
 };
}
const intervals={'7':'Через неделю','30':'Через месяц','90':'Через 3 месяца','180':'Через полгода','365':'Через год',manual:'Своя дата'};
function offsetDate(value,period){
 if(!validDate(value)||!Object.hasOwn(intervals,period)||period==='manual')return '';
 const d=new Date(value+'T12:00:00Z');
 if(period==='7')d.setUTCDate(d.getUTCDate()+7);
 else{
 const day=d.getUTCDate(),months={'30':1,'90':3,'180':6,'365':12}[period];
 d.setUTCMonth(d.getUTCMonth()+months+1,0);
 d.setUTCDate(Math.min(day,d.getUTCDate()));
 }
 return d.getUTCFullYear()>9999?'':d.toISOString().slice(0,10)
}
let chooseInterval;
function eventForm(p,r){
 let period=r?.period&&r.reminder&&offsetDate(r.date,r.period)===r.reminder.slice(0,10)?r.period:'manual';

 modal((r?'Изменить запись · ':'Новое событие · ')+p.name,`<label>Категория<select id="kind">${opt(kinds,r?.kind)}</select></label>
 ${field('Дата события','eventDate',r?.date||today(),'type="date" required')}
 <fieldset class="intervals"><legend>Когда напомнить?</legend><div class="actions">${Object.entries(intervals).map(([id,label])=>btn('interval',label,id)).join('')}</div></fieldset>
 <div class="grid">${field('Дата напоминания','reminder',r?.reminder?.slice(0,10),'type="date"') }${field('Время','time',r?.reminder?alarm(r).slice(11):'09:00','type="time"')}</div>
 <div id="wormHelp" hidden><p class="muted">Интервал от даты события выберите по инструкции или с ветеринаром.</p><p class="muted"><a href="https://mypetandi.elanco.com/ru/nashi-preparaty/drontal/drontal-dlja-koshek" target="_blank" rel="noopener">Дронтал для кошек</a> · <a href="https://mypetandi.elanco.com/ru/nashi-preparaty/milbemax/milbemax-dlja-sobak" target="_blank" rel="noopener">Мильбемакс для собак</a></p></div>
 <label>Заметки<textarea rows="3" maxlength="500" id="note">${esc(r?.note)}</textarea></label>${saveBtn()}`,()=>{
 const reminder=$('reminder').value?$('reminder').value+'T'+($('time').value||'09:00'):'';
 const data={period:reminder?period:null,id:r?.id||uid(),petId:p.id,kind:$('kind').value,date:$('eventDate').value,reminder,note:$('note').value.trim(),done:!!(r?.done&&r.reminder&&alarm(r)===reminder)};
 if(commit(s=>{if(r)Object.assign(s.records.find(x=>x.id===r.id),data);else s.records.push(data)})){$('modal').close();filter='';render()}
 });
 const start=$('eventDate'),end=$('reminder');
 function paint(){document.querySelectorAll('.intervals button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===period)))}
 function recalc(){
 if(period==='manual')return;
 end.value=offsetDate(start.value,period);
 end.setCustomValidity(start.value&&!end.value?'Выберите более раннюю дату события.':'');
 }
 chooseInterval=id=>{
 period=id;end.setCustomValidity('');paint();
 if(id==='manual'){end.focus();try{end.showPicker?.()}catch{}}
 else{recalc();if(!start.value)start.reportValidity()}
 };
 start.oninput=start.onchange=recalc;
 end.oninput=end.onchange=()=>{period='manual';end.setCustomValidity('');paint()};
 paint();
 $('kind').onchange=()=>{$('wormHelp').hidden=$('kind').value!==kinds[1]};$('kind').onchange();
}
const actions={
 addPet:()=>petForm(),editPet:id=>petForm(pet(id)),addEvent:id=>eventForm(pet(id)),editEvent:id=>eventForm(pet(record(id).petId),record(id)),
 delPet:id=>{if(confirm('Удалить питомца и все его записи?')&&commit(s=>{s.pets=s.pets.filter(p=>p.id!==id);s.records=s.records.filter(r=>r.petId!==id)})){$('modal').close();location.hash='home'}},
 delEvent:id=>confirm('Удалить запись?')&&commit(s=>{s.records=s.records.filter(r=>r.id!==id)}),
 done:id=>commit(s=>{const r=s.records.find(x=>x.id===id);r.done=!r.done}),
 ics:id=>calendar(record(id),pet(record(id).petId)),
 month:id=>{const d=new Date(month+'-01T12:00');d.setMonth(d.getMonth()+Number(id));month=localDate(d).slice(0,7);selected='';render()},
 day:id=>{selected=id;render()},
 interval:id=>chooseInterval(id),
 weight:id=>modal('Взвешивание',field('Дата','wd',today(),`required type="date" max="${today()}"`)+weightField('')+saveBtn(),()=>{const d=$('wd').value,w=checkWeight($('kg').value.trim());if(pet(id).weights?.[d]&&!confirm('Заменить вес за эту дату?'))return;if(commit(s=>{const p=s.pets.find(x=>x.id===id);p.weights={...p.weights,[d]:w}}))$('modal').close()}),
 delWeight:d=>confirm('Удалить взвешивание?')&&commit(s=>{delete s.pets.find(p=>p.id===current().id).weights[d]})
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)actions[b.dataset.act]?.(b.dataset.id)});



