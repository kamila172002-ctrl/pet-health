(() => {
    'use strict';
    // Черновик: параметры проекта задаются отдельно перед проверкой.
    const URL = 'https://anlxihexciiyfgywcpjc.supabase.co', PUBLIC_KEY = 'sb_publishable_UcDDCHMQOgcwZnbtm0-lDw_0jVxk6wL';
    const box = document.createElement('section');
    box.innerHTML = '<h2>Аккаунт</h2><p class="help" id="accountStatus">Подключение...</p><div id="authFields"><label>Электронная почта<input id="authEmail" type="email" autocomplete="email"></label><label>Пароль<input id="authPassword" type="password" autocomplete="current-password" minlength="6"></label><button type="button" id="signIn">Войти</button> <button type="button" id="signUp">Создать аккаунт</button></div><div id="accountActions" hidden><button type="button" id="syncNow">Повторить синхронизацию</button> <button type="button" id="importLocal">Добавить записи из этого браузера</button> <button type="button" id="exportCopy">Скачать копию</button> <button type="button" id="signOut">Выйти</button></div>';
    const recovery = document.createElement('button'), backup = document.createElement('button'); recovery.type = backup.type = 'button'; recovery.textContent = 'Загрузить версию аккаунта'; backup.textContent = 'Скачать копии конфликтов'; recovery.hidden = backup.hidden = true; box.querySelector('#accountActions').append(recovery, backup);
    const main = document.querySelector('main'), sections = Array.from(main.querySelectorAll(':scope > section'));
    main.prepend(box);
    const status = message => { $('accountStatus').textContent = message; };
    const blank = () => ({pets: [], records: [], current: ''});
    const valid = s => s && Array.isArray(s.pets) && Array.isArray(s.records);
    const showSections = show => sections.forEach(s => { s.hidden = !show; });
    if (!window.supabase || URL === 'PROJECT_URL') { status('Аккаунты ещё не настроены. Записи остаются в браузере.'); return; }
    const client = window.supabase.createClient(URL, PUBLIC_KEY);
    let account = null, generation = 0, busy = false, timer = null, conflicted = false;
    const cacheKey = uid => 'pet-health-account-v1-' + uid;
    const recoveryKey = uid => cacheKey(uid) + '-recovery-backups'; let storageRevision = 0;
    const readCache = uid => { try { const v = JSON.parse(localStorage.getItem(cacheKey(uid))); return v && valid(v.payload) && typeof v.dirty === 'boolean' ? v : null; } catch (_) { return null; } };
    const storeCache = () => { localStorage.setItem(cacheKey(account.uid), JSON.stringify({payload: state, version: account.version, dirty: account.dirty})); };
    const guestSave = save;
    save = function() { if (!account) return guestSave(); try { const wasDirty = account.dirty; account.dirty = true; try { storeCache(); } catch (e) { account.dirty = wasDirty; throw e; } status('Сохранено в браузере. Ожидается синхронизация.'); schedule(); return true; } catch (_) { alert('Не удалось сохранить изменения в браузере.'); return false; } };
    function schedule() { clearTimeout(timer); if (!conflicted) timer = setTimeout(sync, 700); }
    async function sync() {
        const a = account; if (!a || a.busy || !a.dirty || conflicted) return;
        a.busy = true; const sent = JSON.stringify(state); let succeeded = false;
        try {
            const payload = JSON.parse(sent);
            const result = a.version === null ? await client.from('pet_health_state').insert({user_id: a.uid, payload}).select('version').maybeSingle() : await client.from('pet_health_state').update({payload}).eq('user_id', a.uid).eq('version', a.version).select('version').maybeSingle();
            if (account !== a || conflicted) return;
            if (result.error && result.error.code !== '23505') throw result.error;
            if (result.error || !result.data) { conflicted = true; recovery.hidden = false;status('Данные в аккаунте изменились на другом устройстве. Местная копия сохранена; скачайте её. Автосохранение остановлено.'); return; }
            a.version = result.data.version; a.dirty = JSON.stringify(state) !== sent;
            try { storeCache(); } catch (_) { conflicted = true; status('Сервер сохранил данные, но браузер не сохранил состояние синхронизации. Не очищайте данные браузера.'); return; }
            succeeded = true; status(a.dirty ? 'Сохранение новых изменений...' : 'Сохранено в аккаунте.');
        } catch (_) { if (account === a) status('Нет синхронизации. Изменения сохранены в браузере; повторите позже.'); }
        finally { a.busy = false; if (account === a && succeeded && a.dirty && !conflicted) schedule(); }

    }
    async function activate(session) {
        recovery.hidden = true; backup.hidden = !session;const g = ++generation; clearTimeout(timer); conflicted = false; account = null;
        showSections(false); $('authFields').hidden = !!session; $('accountActions').hidden = !session;
        if (!session) { let local; try { local = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { local = null; } state = valid(local) ? local : blank(); render(); showSections(true); status('Без входа данные остаются в этом браузере.'); return; }
        const uid = session.user.id, cache = readCache(uid); status('Загружаем данные аккаунта...');
        let result; try { result = await client.from('pet_health_state').select('payload,version').eq('user_id', uid).maybeSingle(); } catch (_) { result = {error: true}; }
        if (g !== generation) return;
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
    client.auth.onAuthStateChange((event, session) => { if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(() => transition(session, event === 'SIGNED_OUT'), 0); });
    async function auth(signup) { const email = $('authEmail').value.trim(), password = $('authPassword').value; if (!email || password.length < 6) { status('Введите почту и пароль не короче 6 символов.'); return; } status('Подождите...'); try { const r = signup ? await client.auth.signUp({email, password, options: {emailRedirectTo: 'https://kamila172002-ctrl.github.io/pet-health/'}}) : await client.auth.signInWithPassword({email, password}); $('authPassword').value = ''; if (r.error) { status('Не удалось войти или создать аккаунт. Проверьте данные и попробуйте снова.'); return; } if (signup && !r.data.session) status('Проверьте почту и подтвердите адрес, затем войдите.'); } catch (_) { status('Не удалось связаться с сервером. Попробуйте позже.'); } }
    $('signIn').addEventListener('click', () => auth(false));
    $('signUp').addEventListener('click', () => auth(true));
    $('signOut').addEventListener('click', async () => { if (account && account.dirty && !confirm('Изменения ещё не синхронизированы. Они останутся в этом браузере. Выйти?')) return; const r = await client.auth.signOut(); if (r.error) status('Не удалось выйти.'); });
    $('syncNow').addEventListener('click', async () => { if (conflicted) { status('Синхронизация остановлена из-за разных версий. Скачайте местную копию.'); return; } if (account) { if (account.dirty) sync(); else status('Нет ожидающих изменений.'); } else { const r = await client.auth.getSession(); transition(r.data.session, true); } });
    $('importLocal').addEventListener('click', () => { if (!account || conflicted) return; let local; try { local = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { local = null; } if (!valid(local) || !local.pets.length) { status('В этом браузере нет питомцев для добавления.'); return; } if (!confirm('Добавить записи из браузера в аккаунт? Оригиналы останутся в браузере.')) return; commit(() => { const pets = new Set(state.pets.map(p => p.id)), records = new Set(state.records.map(r => r.id)); local.pets.forEach(p => { if (!pets.has(p.id)) state.pets.push(p); }); local.records.forEach(r => { if (!records.has(r.id)) state.records.push(r); }); }); });
    $('exportCopy').addEventListener('click', () => { if (!account) return; const blob = new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'}); const url = window.URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'pet-health-copy.json'; link.click(); setTimeout(() => window.URL.revokeObjectURL(url), 1000); });
    window.addEventListener('online', () => { if (account && account.dirty && !conflicted) schedule(); });
    window.addEventListener('storage', e => { if (!account || e.key !== cacheKey(account.uid)) return; storageRevision++; recovery.hidden = true;try { localStorage.setItem(cacheKey(account.uid) + '-backup-' + Date.now(), JSON.stringify({payload: state, version: account.version, dirty: account.dirty})); } catch (_) {} conflicted = true; showSections(false); status('Другая вкладка изменила копию. Скачайте эту копию и закройте лишние вкладки.'); });
recovery.addEventListener('click', async () => { const a = account, rev = storageRevision; if (!a || !conflicted || recovery.hidden || a.busy) return; if (!confirm('Загрузить версию из аккаунта? Текущие изменения останутся в отдельной копии в этом браузере, но не попадут в аккаунт. Их можно скачать и внести вручную.')) return; const snapshot = JSON.stringify(state); a.busy = true; try { const r = await client.from('pet_health_state').select('payload,version').eq('user_id',a.uid).maybeSingle(); if (account !== a) return; if (rev !== storageRevision || recovery.hidden || JSON.stringify(state) !== snapshot) { status('Данные изменились во время загрузки. Ничего не заменено.'); return; } if (r.error || !r.data || !valid(r.data.payload) || !Number.isInteger(r.data.version)) { status('Не удалось прочитать версию аккаунта. Локальная копия не заменена.'); return; } const copies = JSON.parse(localStorage.getItem(recoveryKey(a.uid)) || '[]'); if (!Array.isArray(copies)) throw new Error('invalid backup'); copies.push({savedAt:new Date().toISOString(),payload:JSON.parse(snapshot),version:a.version}); localStorage.setItem(recoveryKey(a.uid),JSON.stringify(copies)); const next = {payload:r.data.payload,version:r.data.version,dirty:false}; localStorage.setItem(cacheKey(a.uid),JSON.stringify(next)); state = next.payload; a.version = next.version; a.dirty = false; conflicted = false; recovery.hidden = true; render(); showSections(true); status('Версия аккаунта загружена. Локальные изменения сохранены в копиях конфликтов.'); } catch (_) { if (account === a) status('Не удалось завершить загрузку. Проверьте локальную копию и повторите.'); } finally { a.busy = false; } });
backup.addEventListener('click', () => { if (!account) return; let copies; try { copies = localStorage.getItem(recoveryKey(account.uid)); } catch (_) { status('Не удалось прочитать копии.'); return; } if (!copies) { status('Копий конфликтов пока нет.'); return; } const url = window.URL.createObjectURL(new Blob([copies], {type:'application/json'})), link = document.createElement('a'); link.href = url; link.download = 'pet-health-conflict-copies.json'; link.click(); setTimeout(() => window.URL.revokeObjectURL(url), 1000); });
})();