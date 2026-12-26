(() => {
    'use strict';
    const URL = 'https://anlxihexciiyfgywcpjc.supabase.co', PUBLIC_KEY = 'sb_publishable_UcDDCHMQOgcwZnbtm0-lDw_0jVxk6wL';
    const box = document.createElement('section');
    box.innerHTML = '<p class="help" role="status" id="accountStatus">Подключение...</p><details id="access"><summary>Вход и регистрация</summary><div id="authFields"><label>Электронная почта<input id="authEmail" type="email" autocomplete="email"></label><label>Пароль<input id="authPassword" type="password" autocomplete="current-password" minlength="6"></label><button type="button" id="signIn">Войти</button> <button type="button" id="signUp">Создать аккаунт</button><button type="button" class="secondary" id="forgot">Забыли пароль?</button></div><form id="passwordForm" hidden><label>Новый пароль<input type="password" minlength="6" required id="newPassword" autocomplete="new-password"></label><label>Повторите пароль<input type="password" required id="repeatPassword" autocomplete="new-password"></label><label id="codeLabel" hidden>Код из письма<input id="emailCode" autocomplete="one-time-code" inputmode="numeric"></label><button>Сохранить пароль</button> <button type="button" class="secondary" id="cancelPassword">Отмена</button></form><div id="accountActions" hidden><button type="button" id="syncNow">Повторить синхронизацию</button> <button type="button" id="importLocal">Добавить записи из этого браузера</button> <button type="button" id="exportCopy">Скачать копию</button> <button type="button" id="signOut">Выйти</button> <button type="button" class="secondary" id="changePassword">Изменить пароль</button></div></details>';
    const recovery = document.createElement('button'), backup = document.createElement('button'); recovery.type = backup.type = 'button'; recovery.textContent = 'Загрузить версию аккаунта'; backup.textContent = 'Скачать копии конфликтов'; recovery.hidden = backup.hidden = true; box.querySelector('#accountActions').append(recovery, backup);
    const main = document.querySelector('main'), sections = Array.from(main.querySelectorAll(':scope > section'));
    box.id='account';main.prepend(box);
    const status = message => { $('accountStatus').textContent = message; };
    const blank = () => ({pets: [], records: [], current: ''});
    const valid = validState;
    const showSections = show => sections.forEach(s => { s.hidden = !show; });
    if (!window.supabase || URL === 'PROJECT_URL') { $('access').hidden=true;status('Аккаунты ещё не настроены. Записи остаются в браузере.'); return; }
    const client = window.supabase.createClient(URL, PUBLIC_KEY);
    let account = null, generation = 0, busy = false, timer = null, conflicted = false;
    const cacheKey = uid => 'pet-health-account-v1-' + uid;
    const recoveryKey = uid => cacheKey(uid) + '-recovery-backups'; let storageRevision = 0, cacheText=null;
    const readCache = uid => {cacheText=localStorage.getItem(cacheKey(uid));if(cacheText===null)return null; const v=JSON.parse(cacheText);if(!valid(v?.payload)||typeof v.dirty!=='boolean'||!(v.version===null||Number.isInteger(v.version)))throw Error();return v;};
    function storeCache(){const k=cacheKey(account.uid);if(cacheText!==localStorage.getItem(k))throw Error();const next=JSON.stringify({payload:state,version:account.version,dirty:account.dirty});localStorage.setItem(k,next);cacheText=next;}
    const guestSave = save;
    save = function() { if(!account)return $('accountActions').hidden&&guestSave();if(conflicted){status('Сначала разрешите конфликт версий.');return false;} try { const wasDirty = account.dirty; account.dirty = true; try { storeCache(); } catch (e) { account.dirty = wasDirty; throw e; } status('Сохранено в браузере. Ожидается синхронизация.'); schedule(); return true; } catch (_) { alert('Не удалось сохранить изменения в браузере.'); return false; } };
    function schedule() { clearTimeout(timer); if (!conflicted) timer = setTimeout(sync, 700); }
    async function sync() {
        const a = account; if (!a || a.busy || !a.dirty || conflicted) return;
        a.busy = true; const sent = JSON.stringify(state); let succeeded = false;
        try {
            const payload = JSON.parse(sent);
            const result = a.version === null ? await client.from('pet_health_state').insert({user_id: a.uid, payload}).select('version').maybeSingle() : await client.from('pet_health_state').update({payload}).eq('user_id', a.uid).eq('version', a.version).select('version').maybeSingle();
            if (account !== a || conflicted) return;
            if (result.error && result.error.code !== '23505') throw result.error;
            if (result.error || !result.data) { showSections(false);$('access').open=true;conflicted = true; recovery.hidden = false;status('Данные в аккаунте изменились на другом устройстве. Местная копия сохранена; скачайте её. Автосохранение остановлено.'); return; }
            a.version = result.data.version; a.dirty = JSON.stringify(state) !== sent;
            try { storeCache(); } catch (_) { conflicted = true; status('Сервер сохранил данные, но браузер не сохранил состояние синхронизации. Не очищайте данные браузера.'); return; }
            succeeded = true; status(a.dirty ? 'Сохранение новых изменений...' : 'Сохранено в аккаунте.');
        } catch (_) { if (account === a) status('Нет синхронизации. Изменения сохранены в браузере; повторите позже.'); }
        finally { a.busy = false; if (account === a && succeeded && a.dirty && !conflicted) schedule(); }

    }
    async function activate(session) {
        recovery.hidden = true; backup.hidden = !session;const g = ++generation; clearTimeout(timer); conflicted = false; account = null;
        state=blank();resetForms();render();showSections(false);$('codeLabel').hidden=true;$('passwordForm').reset();$('passwordForm').hidden=true;$('authPassword').value='';$('access').querySelector('summary').textContent=session?'Аккаунт · '+(session.user.email||'личные записи'):'Вход и регистрация';$('authFields').hidden = !!session; $('accountActions').hidden = !session;
        if (!session) { state=guestData();render(); showSections(true); status('Без входа данные остаются в этом браузере.'); return; }
        const uid=session.user.id;let cache;try{cache=readCache(uid);}catch{status('Проблема с копией аккаунта в браузере. Перезапись остановлена.');return;} status('Загружаем данные аккаунта...');
        let result; try { result = await client.from('pet_health_state').select('payload,version').eq('user_id', uid).maybeSingle(); } catch (_) { result = {error: true}; }
        if (g !== generation) return;if(cacheText!==localStorage.getItem(cacheKey(uid))){status('Копия изменилась в соседней вкладке. Повторите загрузку.');return;} if(result.data&&!Number.isInteger(result.data.version)){status('Ошибка версии аккаунта.');return;}
        if (result.error && !cache) { status('Не удалось загрузить аккаунт. Проверьте интернет и нажмите «Повторить синхронизацию».'); return; }
        const chosen = cache && (cache.dirty || result.error) ? cache : {payload: result.data ? result.data.payload : blank(), version: result.data ? result.data.version : null, dirty: false};
        if (!valid(chosen.payload)) { status('Не удалось прочитать данные аккаунта. Изменения не внесены.'); return; }
        account = {uid, version: chosen.version, dirty: chosen.dirty, busy: false}; state = chosen.payload;
        try { storeCache(); } catch (_) { account = null; status('Браузер не может сохранить копию. Освободите место и повторите.'); return; }
        render(); showSections(true); status(account.dirty ? 'Есть несохранённые в аккаунте изменения.' : result.error ? 'Показана копия из браузера; нет связи.' : 'Данные аккаунта загружены.');
        if (account.dirty) schedule();

    }
    let loadingUid = null, initialized = false;
    function transition(session, force = false) { const uid = session ? session.user.id : 'guest'; if (!force && (loadingUid === uid || (initialized && (account ? account.uid : 'guest') === uid))) return; loadingUid = uid; activate(session).catch(() => status('Не удалось открыть данные. Попробуйте снова.')).finally(() => { if (loadingUid === uid) loadingUid = null; initialized = true; }); }
    const redirectTo='https://kamila172002-ctrl.github.io/pet-health/';
    function passwordPanel(){
      $('access').open=true;$('passwordForm').hidden=false;$('newPassword').focus();
    }
    client.auth.onAuthStateChange((event, session) => {
      if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event)){
        setTimeout(()=>{
          transition(session,event==='SIGNED_OUT');
          if(event==='PASSWORD_RECOVERY'&&session)passwordPanel();
        },0);
      }
    });
    $('forgot').onclick=async()=>{
      const email=$('authEmail');
      if(!email.value.trim()||!email.reportValidity()){status('Введите адрес электронной почты.');return;}
      $('forgot').disabled=true;
      try{
        const r=await client.auth.resetPasswordForEmail(email.value.trim(),{redirectTo});
        if(r.error)throw r.error;
        status('Если адрес зарегистрирован, на него придёт ссылка для смены пароля. Проверьте почту.');
      }catch{status('Не удалось запросить письмо. Повторите позже.');}
      finally{$('forgot').disabled=false;}
    };
    $('changePassword').onclick=passwordPanel;
    $('cancelPassword').onclick=()=>{$('passwordForm').reset();$('codeLabel').hidden=true;$('passwordForm').hidden=true;};
    $('passwordForm').onsubmit=async e=>{
      e.preventDefault();
      const password=$('newPassword').value;
      if(password!==$('repeatPassword').value){status('Пароли не совпадают.');return;}
      const btn=$('passwordForm').querySelector('button');btn.disabled=true;
      const gen=generation;
      try{
        const nonce=$('emailCode').value.trim();
        const result=await client.auth.updateUser(nonce?{password,nonce}:{password});
        if(gen!==generation)return;
        if(result.error?.code==='reauthentication_needed'){
          const sent=await client.auth.reauthenticate();
          if(sent.error)throw sent.error;
          if(gen!==generation)return;
          $('codeLabel').hidden=false;
          status('Подтвердите смену пароля кодом из письма и нажмите «Сохранить пароль» ещё раз.');
          $('emailCode').focus();return;
        }
        if(result.error?.code==='reauthentication_not_valid'){status('Проверьте код из письма.');return;}
        if(result.error)throw result.error;
        if(gen===generation){$('cancelPassword').click();status('Пароль обновлён.');}
      }catch{if(gen===generation)status('Пароль не изменён. Проверьте ссылку и выберите другой пароль.');}
      finally{btn.disabled=false;}
    };
    $('authPassword').onkeydown=e=>{if(e.key==='Enter')$('signIn').click();};

    async function auth(signup) { const email = $('authEmail').value.trim(), password = $('authPassword').value; if (!email || password.length < 6) { status('Введите почту и пароль не короче 6 символов.'); return; } status('Подождите...'); try { const r = signup ? await client.auth.signUp({email, password, options: {emailRedirectTo: 'https://kamila172002-ctrl.github.io/pet-health/'}}) : await client.auth.signInWithPassword({email, password}); $('authPassword').value = ''; if (r.error) { status('Не удалось войти или создать аккаунт. Проверьте данные и попробуйте снова.'); return; } if (signup && !r.data.session) status('Проверьте почту и подтвердите адрес, затем войдите.'); } catch (_) { status('Не удалось связаться с сервером. Попробуйте позже.'); } }
    $('signIn').addEventListener('click', () => auth(false));
    $('signUp').addEventListener('click', () => auth(true));
    $('signOut').addEventListener('click', async () => { if (account && account.dirty && !confirm('Изменения ещё не синхронизированы. Они останутся в этом браузере. Выйти?')) return; const r = await client.auth.signOut(); if (r.error) status('Не удалось выйти.'); });
    $('syncNow').addEventListener('click', async () => { if (conflicted) { status('Синхронизация остановлена из-за разных версий. Скачайте местную копию.'); return; } if (account) { if (account.dirty) sync(); else if(!account.busy){const s=await client.auth.getSession();if(!account?.dirty)transition(s.data.session,true);} } else { const r = await client.auth.getSession(); transition(r.data.session, true); } });
    $('importLocal').addEventListener('click', () => { if (!account || conflicted) return; let local; try { local = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { local = null; } if (!valid(local) || !local.pets.length) { status('В этом браузере нет питомцев для добавления.'); return; } merge(local); });
    $('exportCopy').addEventListener('click', () => { if (!account) return; const blob = new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'}); const url = window.URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'pet-health-copy.json'; link.click(); setTimeout(() => window.URL.revokeObjectURL(url), 1000); });
    window.addEventListener('online', () => { if (account && account.dirty && !conflicted) schedule(); });
    window.addEventListener('storage', e => { if (!account || e.key !== cacheKey(account.uid)||e.newValue===cacheText) return; storageRevision++; recovery.hidden = true;try { localStorage.setItem(cacheKey(account.uid) + '-backup-' + Date.now(), JSON.stringify({payload: state, version: account.version, dirty: account.dirty})); } catch (_) {} conflicted = true; showSections(false); status('Другая вкладка изменила копию. Скачайте эту копию и закройте лишние вкладки.'); });
recovery.addEventListener('click', async () => { const a = account, rev = storageRevision; if (!a || !conflicted || recovery.hidden || a.busy) return; if (!confirm('Загрузить версию из аккаунта? Текущие изменения останутся в отдельной копии в этом браузере, но не попадут в аккаунт. Их можно скачать и внести вручную.')) return; const snapshot = JSON.stringify(state); a.busy = true; try { const r = await client.from('pet_health_state').select('payload,version').eq('user_id',a.uid).maybeSingle(); if (account !== a) return; if (rev !== storageRevision || recovery.hidden || JSON.stringify(state) !== snapshot) { status('Данные изменились во время загрузки. Ничего не заменено.'); return; } if (r.error || !r.data || !valid(r.data.payload) || !Number.isInteger(r.data.version)) { status('Не удалось прочитать версию аккаунта. Локальная копия не заменена.'); return; } const copies = JSON.parse(localStorage.getItem(recoveryKey(a.uid)) || '[]'); if (!Array.isArray(copies)) throw new Error('invalid backup'); copies.push({savedAt:new Date().toISOString(),payload:JSON.parse(snapshot),version:a.version}); localStorage.setItem(recoveryKey(a.uid),JSON.stringify(copies)); const next = {payload:r.data.payload,version:r.data.version,dirty:false}; if(localStorage.getItem(cacheKey(a.uid))!==cacheText)throw Error();localStorage.setItem(cacheKey(a.uid),JSON.stringify(next));cacheText=JSON.stringify(next); state = next.payload;resetForms(); a.version = next.version; a.dirty = false; conflicted = false; recovery.hidden = true; render(); showSections(true); status('Версия аккаунта загружена. Локальные изменения сохранены в копиях конфликтов.'); } catch (_) { if (account === a) status('Не удалось завершить загрузку. Проверьте локальную копию и повторите.'); } finally { a.busy = false; } });
backup.addEventListener('click', () => { if (!account) return; let copies; try { copies = localStorage.getItem(recoveryKey(account.uid)); } catch (_) { status('Не удалось прочитать копии.'); return; } if (!copies) { status('Копий конфликтов пока нет.'); return; } const url = window.URL.createObjectURL(new Blob([copies], {type:'application/json'})), link = document.createElement('a'); link.href = url; link.download = 'pet-health-conflict-copies.json'; link.click(); setTimeout(() => window.URL.revokeObjectURL(url), 1000); });
})();