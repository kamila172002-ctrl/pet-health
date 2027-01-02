"""Local-only browser smoke tests. All HTTP requests are intercepted; no production access."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
MOCK = r"""
window.mock = {uid:null, rows:{}, writes:0, calls:0, offline:false, failWrite:false};
window.supabase = {createClient(_url,_key,_options) {
  let handler;
  const user = id => ({id,email:id+'@example.invalid',user_metadata:{name:id}});
  const session = () => mock.uid ? {user:user(mock.uid)} : null;
  const fire = e => handler?.(e, session());
  return {auth:{
    onAuthStateChange(cb){handler=cb;setTimeout(()=>fire('INITIAL_SESSION'),0)},
    async signInWithPassword({email,password}){
      mock.calls++;
      if(password!=='TestPassword12!')return {error:{code:'invalid_credentials'}};
      mock.uid=email.startsWith('alice')?'alice':'bob';fire('SIGNED_IN');return {data:{session:session()}};
    },
    async signUp(){mock.calls++;return {data:{session:null}}},
    async signOut(){mock.uid=null;fire('SIGNED_OUT');return {error:null}},
    async resetPasswordForEmail(){return {error:null}},
    async updateUser(){return {data:{user:user(mock.uid)}}},
  },from(table){
    if(table!=='pet_health_state')throw Error('unknown table');
    let op='read',incoming,fields,filters={};
    const q={select(v){fields=v;return q},eq(k,v){filters[k]=v;return q},
      insert(v){op='insert';incoming=v;return q},update(v){op='update';incoming=v;return q},
      async maybeSingle(){
        if(mock.offline)return {error:{code:'offline'}};
        const id=op==='insert'?incoming.user_id:filters.user_id;
        if(id!==mock.uid)return {error:{code:'42501'}};
        let row=mock.rows[id];
        if(op!=='read'){
          mock.writes++;
          if(mock.failWrite)return {error:{code:'503'}};
          if(op==='insert'&&row)return {error:{code:'23505'}};
          if(op==='update'&&(!row||row.version!==filters.version))return {data:null};
          row=mock.rows[id]={payload:JSON.parse(JSON.stringify(incoming.payload)),version:(row?.version||0)+1};
        }
        return {data:row?Object.fromEntries(fields.split(',').map(k=>[k,row[k]])):null,error:null};
      }};
    return q;
  }};
}};
"""
MIME = {'.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.jpg':'image/jpeg'}
def route_local(route):
    from urllib.parse import urlsplit
    u = urlsplit(route.request.url)
    if u.hostname not in ('127.0.0.1','mylapy.pages.dev'):
        route.abort()
        return
    name = u.path.strip('/') or 'index.html'
    if name == 'supabase.js':
        route.fulfill(status=200, content_type='application/javascript', body=MOCK)
        return
    f = ROOT / name
    if f.parent != ROOT or not f.is_file():
        route.fulfill(status=404, body='Not found')
        return
    route.fulfill(status=200, content_type=MIME.get(f.suffix,'text/plain'), body=f.read_bytes())

def add_pet(page, name):
    page.locator('[data-act="addPet"]').click()
    page.locator('#petName').fill(name)
    page.locator('#type').fill('Кошка')
    page.locator('#form button[type=submit]').click()
    page.locator('h1',has_text=name).wait_for()

def login(page, email, password='TestPassword12!'):
    page.locator('#account').click()
    page.locator('#email').fill(email)
    page.locator('#password').fill(password)
    page.locator('#form button[type=submit]').click()

def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,args=['--no-sandbox'])
        ctx=browser.new_context(service_workers='block',accept_downloads=True)
        ctx.route('**/*',route_local)
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('dialog',lambda d:d.accept())
        page.goto('http://127.0.0.1:8765/')
        page.locator('[data-act="addPet"]').wait_for()
        assert page.locator('#account').is_disabled()
        # User-controlled markup must be rendered as text, not executed.
        add_pet(page,'<img src=x onerror=alert(1)>')
        assert page.locator('h1').inner_text()=='<img src=x onerror=alert(1)>'
        assert page.locator('h1 img').count()==0
        page.locator('[data-act="addEvent"]').click()
        page.locator('#note').fill('Проверка записи')
        page.locator('#form button[type=submit]').click()
        page.get_by_text('Проверка записи',exact=True).wait_for()
        page.locator('[data-act="weight"]').click()
        page.locator('#kg').fill('4,25')
        page.locator('#form button[type=submit]').click()
        page.get_by_text('Вес · 4.25 кг',exact=True).wait_for()
        # Validate invalid shape, weights, duplicate ids, excessive size.
        result=page.evaluate("""() => {
          const p={id:'one',name:'Кот',type:'Кошка'};
          const make=(pets,records=[])=>({pets,records,current:''});
          return [validState(make([p])),validState(make([{...p,weights:{'2026-01-01':-3}}])),
            validState(make([p,p])),validState(make([p],[{id:'r',petId:'other',kind:'Р',date:'2026-01-01'}])),
            validState(make(Array.from({length:51},(_,i)=>({...p,id:'p'+i})))),
            validState(make([{...p,photo:'data:image/jpeg;base64,'+'A'.repeat(1000001)}])),
            validState(make([{...p,unexpected:'x'}]))]
        }""")
        assert result==[True,False,False,False,False,False,False],result
        with page.expect_download() as dl:
            page.locator('#exportDiary').click()
        data=json.loads(Path(dl.value.path()).read_text())
        assert data['pets'][0]['name']=='<img src=x onerror=alert(1)>'
        assert len(data['records'])==1
        page.reload()
        page.get_by_text('Проверка записи',exact=True).wait_for()
        print('PASS guest: pet/event/weight, escaped UI, validation, JSON export, reload')
        # Fully intercepted production-shaped origin with fake auth and DB.
        acct=ctx.new_page()
        acct.on('pageerror',lambda e:errors.append(str(e)))
        acct.on('dialog',lambda d:d.dismiss())
        acct.goto('https://mylapy.pages.dev/')
        acct.locator('#account').click()
        acct.locator('[data-act="signup"]').click()
        acct.locator('#owner').fill('Test')
        acct.locator('#email').fill('alice@example.invalid')
        acct.locator('#password').fill('TestPassword12!')
        acct.locator('#confirmPass').fill('TestPassword12!')
        acct.locator('#form button[type=submit]').click()
        acct.get_by_text('Проверьте почту',exact=True).wait_for()
        acct.locator('.close').click()
        acct.wait_for_timeout(2100)
        login(acct,'alice@example.invalid','wrong')
        acct.wait_for_function("document.getElementById('error').textContent.includes('Не удалось войти или создать аккаунт')")
        acct.locator('.close').click()
        acct.wait_for_timeout(2100)
        login(acct,'alice@example.invalid')
        acct.locator('[data-act="addPet"]').wait_for()
        add_pet(acct,'Alice pet')
        acct.wait_for_function("mock.rows.alice?.payload.pets.length===1")
        acct.wait_for_timeout(500)
        acct.evaluate('mock.failWrite=true')
        acct.locator('[data-act="addEvent"]').click()
        acct.locator('#note').fill('retry')
        acct.locator('#form button[type=submit]').click()
        acct.wait_for_function("document.getElementById('notice').textContent.includes('Повторим сохранение')")
        acct.evaluate('mock.failWrite=false')
        acct.wait_for_function("mock.rows.alice?.payload.records.length===1",timeout=15000)
        assert acct.evaluate("mock.rows.alice.payload.records.length") == 1
        acct.locator('#account').click()
        acct.locator('[data-act="logout"]').click()
        acct.wait_for_function("document.getElementById('account').textContent==='Войти'")
        assert acct.evaluate("localStorage.getItem('pet-health-account-v1-alice')") is None
        acct.wait_for_timeout(2100)
        login(acct,'bob@example.invalid')
        acct.locator('[data-act="addPet"]').wait_for()
        assert not acct.get_by_text('Alice pet',exact=True).count()
        add_pet(acct,'Bob pet')
        acct.wait_for_function("mock.rows.bob?.payload.pets.length===1")
        assert acct.evaluate("mock.rows.alice.payload.pets[0].name")=='Alice pet'
        assert not errors,errors
        print('PASS mock: signup, invalid and valid login, write retry, no duplicates, logout cache cleanup, account switching')
        print('NOTE: mock RLS is not a production RLS test; external HTTP was blocked.')
        browser.close()

if __name__=='__main__':
    main()
