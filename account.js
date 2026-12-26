(() => {
    'use strict';
    const URL = 'https://anlxihexciiyfgywcpjc.supabase.co', PUBLIC_KEY = 'sb_publishable_UcDDCHMQOgcwZnbtm0-lDw_0jVxk6wL';
const client=window.supabase?.createClient(URL,PUBLIC_KEY),redirectTo=location.origin==='https://mylapy.pages.dev'?'https://mylapy.pages.dev/':'https://kamila172002-ctrl.github.io/pet-health/';
const notice=t=>$('notice').textContent=t;
let generation=0,cacheKey='',version=null,base=null,dirty=false,busy=false,snapshot=null,timer,conflict=null,initialized=false,imported=false;
const norm=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(norm):Object.fromEntries(Object.keys(v).sort().map(k=>[k,norm(v[k])])):v;
const same=(a,b)=>JSON.stringify(norm(a))===JSON.stringify(norm(b));
const cache=(payload,ver,changed,origin)=>JSON.stringify(member?{payload,version:ver,dirty:changed,base:changed?origin:null}:payload);
function persist(payload,ver,changed,origin){
 if(localStorage.getItem(cacheKey)!==snapshot)throw Error('tab');
 const next=cache(payload,ver,changed,origin);
 localStorage.setItem(cacheKey,next);snapshot=next;
 state=payload;version=ver;dirty=changed;base=origin;
}
function schedule(delay=350){clearTimeout(timer);timer=setTimeout(()=>sync(),delay)}
function reloadCache(){
 const raw=localStorage.getItem(cacheKey),c=raw===null?null:JSON.parse(raw);
 const data=raw===null?blank():member?c.payload:c;
 if(!validState(data)||member&&raw!==null&&typeof c.dirty!=='boolean')throw Error();
 snapshot=raw;state=data;version=member?c?.version??null:null;dirty=!!member&&!!c?.dirty;
 base=dirty?c.base||null:data;
}
function commit(fn){
 if(!ready||conflict){alert('Дождитесь загрузки или выберите версию записи.');return false}
 try{
 const next=structuredClone(state);fn(next);
 if(!validState(next))throw Error();
 persist(next,version,!!member,base);
 if(member)schedule();render();return true;
 }catch{alert('Не удалось сохранить. Проверьте поля, свободное место и изменения в других вкладках.');return false}
}
window.commit=commit;
function combine(old,local,remote,choice){
 let clash=false;
 function join(b,l,r){
 if(same(l,r)||same(r,b))return l;
 if(same(l,b))return r;
 if(l&&r&&typeof l==='object'&&typeof r==='object'&&!Array.isArray(l)&&!Array.isArray(r)){
 const pairs=[...new Set([...Object.keys(l),...Object.keys(r)])].map(k=>[k,join(b?.[k],l[k],r[k])]);return Object.fromEntries(pairs.filter(x=>x[1]!==undefined))}
 clash=true;return choice==='remote'?r:l;
 }
 const result=blank();
 for(const key of ['pets','records']){
 const map=s=>new Map(s[key].map(x=>[x.id,x]));
 const b=map(old||blank()),l=map(local),r=map(remote);
 for(const id of new Set([...l.keys(),...r.keys()])){
 const item=join(b.get(id),l.get(id),r.get(id));if(item)result[key].push(item);
 }}
 for(const rec of [...result.records]){
 if(result.pets.some(p=>p.id===rec.petId))continue;
 clash=true;const p=(choice==='remote'?remote:local).pets.find(x=>x.id===rec.petId);
 if(p)result.pets.push(p);else result.records=result.records.filter(x=>x.id!==rec.id);
 }
 return {clash,result};
}
function reconcile(remote,ver,choice){
 const {clash,result}=combine(base,state,remote,choice);
 if(clash&&!choice){
 conflict={remote,ver};$('conflict').hidden=false;notice('Есть несовместимые изменения. Остальные записи объединятся автоматически.');return;
 }
 if(!validState(result))throw Error();
 persist(result,ver,true,remote);conflict=null;$('conflict').hidden=true;render();schedule();
}
for(const id of ['here','there'])$(id).onclick=()=>{try{reconcile(conflict.remote,conflict.ver,id==='here'?'local':'remote')}catch{notice('Не удалось объединить записи. Обновите страницу.')}};
function offerImport(){
 if(!member||imported||dirty||!ready||conflict||$('modal').open)return;
 imported=true;
 try{
 const flag=cacheKey+'-imported',data=JSON.parse(localStorage.getItem(key));
 if(!validState(data)||!data.pets.length||localStorage.getItem(flag)===JSON.stringify(data.pets.map(p=>p.id)))return;
 const tag=JSON.stringify(data.pets.map(p=>p.id));
 const fresh=data.pets.filter(p=>!pet(p.id)),rec=data.records.filter(r=>!record(r.id));
 if((fresh.length||rec.length)&&confirm('В браузере есть гостевые записи. Добавить их в ваш аккаунт? Исходные данные останутся на устройстве.')){
 if(!commit(s=>{s.pets.push(...fresh);s.records.push(...rec)}))return;
 }
 localStorage.setItem(flag,tag);
 }catch{}
}
async function sync(){
 if(!member||busy||conflict||!cacheKey||$('modal').open&&!dirty)return;
 const g=generation,id=member.id;busy=true;
 try{
 if(!navigator.onLine)throw Error();
 if(snapshot!==localStorage.getItem(cacheKey)){reloadCache();render()}
 if(dirty){
 const sent=state;
 const q=client.from('pet_health_state');
 const write=version===null?q.insert({user_id:id,payload:sent}):q.update({payload:sent}).eq('user_id',id).eq('version',version);
 const res=await write.select('version').maybeSingle();
 if(g!==generation)return;
 if(res.error&&res.error.code!=='23505')throw res.error;
 if(res.data){
 if(localStorage.getItem(cacheKey)!==snapshot){reloadCache();render();schedule();return}
 persist(state,res.data.version,!same(sent,state),sent);
 notice('');if(dirty)schedule();else offerImport();return;
 }}
 if(ready&&!dirty){
 const check=await client.from('pet_health_state').select('version').eq('user_id',id).maybeSingle();
 if(g!==generation)return;
 if(check.error)throw check.error;
 if(dirty){schedule();return}
 if((check.data?.version??null)===version){notice('');offerImport();return}
 }
 const res=await client.from('pet_health_state').select('payload,version').eq('user_id',id).maybeSingle();
 if(g!==generation)return;
 if(res.error)throw res.error;
 const remote=res.data?.payload??blank(),ver=res.data?.version??null;
 if(!validState(remote)||res.data&&!Number.isSafeInteger(ver))throw Error();
 if($('modal').open&&ready){schedule(2500);return}
 if(dirty){
 if(version===ver){schedule();return}
 if(!base&&!same(remote,state)){
 conflict={remote,ver};$('conflict').hidden=false;notice('Сохранены разные версии старого дневника. Выберите нужную.');return}
 reconcile(remote,ver);if(conflict)return;
 }else if(!ready||ver!==version||!same(remote,state)){
 persist(remote,ver,false,remote);ready=true;render()
 }
 notice('');offerImport()
 }catch(e){
 if(g===generation){notice(!ready?'Дневник пока недоступен. Повторим загрузку автоматически.':dirty?'Изменения на устройстве. Повторим сохранение автоматически.':'Сейчас показаны данные с устройства. Связь с аккаунтом временно недоступна.');schedule(7000)}
 }finally{if(g===generation)busy=false}
}
function activate(user){
 if(initialized&&member?.id===user?.id){member=user;render();return}
 initialized=true;generation++;clearTimeout(timer);busy=false;dirty=false;ready=false;imported=false;conflict=null;
 $('modal').close();$('conflict').hidden=true;notice('');state=blank();member=user;cacheKey=user?'pet-health-account-v1-'+user.id:key;
 $('account').textContent=user?.user_metadata?.name||(user?'Профиль':'Войти');
 try{reloadCache();ready=!user||snapshot!==null;if(!user&&!client)notice('Вход временно недоступен. Открыт гостевой режим.');render();if(user)sync()}
 catch{cacheKey='';render();notice('Не удалось открыть данные браузера. Перезапись заблокирована.')}
}
window.addEventListener('storage',e=>{if(e.key!==cacheKey||e.newValue===snapshot)return;
 if($('modal').open){notice('Данные изменились в другой вкладке. Закройте форму и повторите изменение.');return}
 try{reloadCache();render();if(member)schedule()}catch{notice('Обновите страницу, чтобы открыть изменения.')}});
$('modal').addEventListener('close',()=>{if(cacheKey&&snapshot!==localStorage.getItem(cacheKey)){try{reloadCache();render()}catch{}}if(member)schedule()});
addEventListener('online',()=>schedule(10));addEventListener('focus',()=>schedule(250));
setInterval(()=>{if(!document.hidden)sync()},20000);
setInterval(()=>{if(ready&&!$('modal').open)render()},60000);

const pass=(id,t,auto='new-password')=>field(t,id,'',`required type="password" autocomplete="${auto}" minlength="6"`);
function login(signup=false){
 modal(signup?'Регистрация':'Вход', (signup?field('Ваше имя','owner','','required autocomplete="given-name" maxlength="40"'):'')+
 field('Электронная почта','email','','required type="email" autocomplete="email"')+pass('password','Пароль',signup?'new-password':'current-password')+(signup?pass('confirmPass','Повторите пароль'):'')+
 `<div class="actions">${saveBtn(signup?'Создать аккаунт':'Войти')}${btn(signup?'login':'signup',signup?'Уже есть аккаунт':'Регистрация')}${signup?'':btn('forgot','Забыли пароль?')}</div>`,async()=>{
 const email=$('email').value.trim(),password=$('password').value,name=$('owner')?.value.trim();
 if(signup&&!name)fail('Укажите имя.');
 if(signup&&password!==$('confirmPass').value)fail('Пароли не совпадают.');
 const r=signup?await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo,data:{name}}}):await client.auth.signInWithPassword({email,password});
 if(r.error)fail('Не удалось войти или создать аккаунт. Проверьте почту и пароль.');
 if(r.data.session){$('modal').close();activate(r.data.session.user)}else modal('Проверьте почту','<p>Подтвердите адрес по ссылке из письма.</p>'+btn('login','Войти'))
 });
}
function settings(){
 modal('Настройки',`<p>${esc(member.email)}</p>`+field('Ваше имя','owner',member.user_metadata?.name,'required maxlength="40"')+saveBtn('Сохранить имя')+'<div class="actions">'+btn('password','Изменить пароль')+btn('logout','Выйти','','danger')+'</div>',async()=>{
 const name=$('owner').value.trim();if(!name)fail('Введите имя.');
 const r=await client.auth.updateUser({data:{name}});if(r.error)fail('Имя не сохранено. Проверьте соединение.');
 member=r.data.user;$('modal').close();render()
 })
}
function password(){
 modal('Новый пароль',pass('password','Пароль')+pass('confirmPass','Повторите пароль')+'<div hidden id="confirmCode">'+field('Код из письма','nonce','','autocomplete="one-time-code"')+'</div>'+saveBtn(),async()=>{
 const password=$('password').value,nonce=$('nonce').value.trim();
 if(password!==$('confirmPass').value)fail('Пароли не совпадают.');
 const r=await client.auth.updateUser(nonce?{password,nonce}:{password});
 if(r.error?.code==='reauthentication_needed'){const send=await client.auth.reauthenticate();if(send.error)throw send.error;$('confirmCode').hidden=false;fail('Введите код из письма.')}
 if(r.error)fail('Пароль не изменён. Проверьте код или запросите новую ссылку.');
 modal('Пароль изменён','<p>Для следующего входа используйте новый пароль.</p>')
 })
}
Object.assign(actions,{login:()=>login(),signup:()=>login(true),password,
 forgot:async()=>{if(!$('email').reportValidity())return;try{const r=await client.auth.resetPasswordForEmail($('email').value.trim(),{redirectTo});if(r.error)throw r.error;modal('Проверьте почту','<p>Если адрес зарегистрирован, придёт ссылка для смены пароля.</p>')}catch{$('error').textContent='Письмо не отправлено. Повторите позже.'}},
 logout:async()=>{if(dirty&&!confirm('Есть несохранённые в облаке изменения. Они останутся на этом устройстве. Выйти?'))return;
 try{const r=await client.auth.signOut({scope:'local'});if(r.error)throw r.error;activate(null);location.hash='home'}catch{$('error').textContent='Не удалось выйти. Повторите позже.'}}
});
$('account').onclick=()=>member?settings():login();
if(client){
 client.auth.onAuthStateChange((event,session)=>setTimeout(()=>{
 if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','USER_UPDATED','PASSWORD_RECOVERY'].includes(event)){
 activate(session?.user||null);if(event==='PASSWORD_RECOVERY'&&session)password()
 }},0))
}else {activate(null);$('account').disabled=true;}
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='127.0.0.1'))navigator.serviceWorker.register('./worker.js').catch(()=>{});
// Guest transfer is initiated by a click on the old site. No tokens or URL payloads.
const oldSite='https://kamila172002-ctrl.github.io',newSite='https://mylapy.pages.dev';
const migration=$('moveSite');
if(location.origin===oldSite){
 migration.hidden=false;
 migration.onclick=()=>{
 if(!ready||dirty||conflict){alert('Сначала дождитесь сохранения дневника в аккаунте.');return}
 if(member||!state.pets.length){window.open(newSite+'/','_blank','noopener');return}
 if(!confirm('Скопировать гостевые записи и фото на mylapy.pages.dev? Оригиналы останутся здесь.'))return;
 const target=window.open(newSite+'/#transfer','_blank');
 if(!target){alert('Разрешите открытие новой вкладки для переноса.');return}
 const payload=structuredClone(state);
 function send(e){
 if(e.source!==target||e.origin!==newSite||e.data!=='lapy-ready')return;
 window.removeEventListener('message',send);
 target.postMessage({type:'lapy-import',payload},newSite);
 }
 window.addEventListener('message',send);
 setTimeout(()=>window.removeEventListener('message',send),90000);
 };
}
if(location.origin===newSite&&location.hash==='#transfer'&&window.opener){
 const from=window.opener;
 function receive(e){
 if(e.source!==from||e.origin!==oldSite||e.data?.type!=='lapy-import')return;
 window.removeEventListener('message',receive);
 const data=e.data.payload;
 if(!validState(data)||!ready||conflict){alert('Перенос недоступен. Данные остались на прежнем сайте.');return}
 const pets=data.pets.filter(p=>!pet(p.id)),entries=data.records.filter(r=>!record(r.id));
 const changed=data.pets.some(p=>pet(p.id)&&!same(p,pet(p.id)))||data.records.some(r=>record(r.id)&&!same(r,record(r.id)));
 if(!pets.length&&!entries.length){alert(changed?'Есть разные версии одних записей. Обе сохранены на своих сайтах.':'Все записи уже здесь.');location.hash='home';return}
 if(confirm('Добавить '+(member?'в аккаунт':'в этот браузер')+' питомцев: '+pets.length+', записей: '+entries.length+'?'+(changed?' Совпадающие записи останутся без изменений.':''))){
 if(commit(s=>{s.pets.push(...pets);s.records.push(...entries)})){location.hash='home';alert('Записи добавлены. Оригиналы остались на прежнем сайте.')}
 }
 }
 window.addEventListener('message',receive);
 const ping=setInterval(()=>{if(ready){clearInterval(ping);from.postMessage('lapy-ready',oldSite)}},200);
 setTimeout(()=>{clearInterval(ping);window.removeEventListener('message',receive)},85000);
}
})();

