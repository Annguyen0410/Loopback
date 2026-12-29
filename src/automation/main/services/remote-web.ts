// Self-contained mobile control page (dark, installable PWA). Served by remote-control.ts.
import type { AppLanguage } from '@shared/types'

interface PhoneLabels {
  connecting: string
  noData: string
  today: string
  streak: string
  runCheckIns: string
  undo: string
  markDone: string
  /** Titles for the built-in routine steps (custom steps send their own). */
  steps: Record<string, string>
  clickerTitle: string
  clickerIdle: string
  clickerPicking: string
  clickerRunning: string
  clicks: string
  mouseFree: string
  start: string
  cancel: string
  stop: string
  tasks: string
  noTasks: string
  run: string
  actions: string
  leetcode: string
  check: string
  testAlert: string
  send: string
  msgPlaceholder: string
  notifyPc: string
  recent: string
  noNotifications: string
  errKey: string
  errReach: string
  errHints: string
  noKey: string
  doneAlert: string
  sentToPc: string
  started: string
  refresh: string
  installApp: string
  installHint: string
  installed: string
  offlineData: string
  lastUpdated: string
  connected: string
  offline: string
  keyTitle: string
  keyPlaceholder: string
  keySave: string
  keyHint: string
}

const EN_LABELS: PhoneLabels = {
    connecting: 'Connecting…',
    noData: 'No data',
    today: 'Today',
    streak: 'day streak',
    runCheckIns: 'Run all check-ins',
    undo: 'Mark as not done',
    markDone: 'Mark as done',
    steps: {
      leetcode: 'LeetCode daily challenge',
      draft: 'Write the solution draft',
      images: 'Add screenshots / images',
      medium: 'Publish on Medium',
      linkedin: 'Post on LinkedIn',
      linkedinGroup: 'Share to LinkedIn groups',
      browserCheckIn: 'Daily claim'
    },
    clickerTitle: 'Auto Clicker',
    clickerIdle: 'Idle',
    clickerPicking: 'Waiting for you to pick a point…',
    clickerRunning: 'Running',
    clicks: 'clicks',
    mouseFree: 'mouse free',
    start: '▶ Start (last settings)',
    cancel: '■ Cancel',
    stop: '■ Stop',
    tasks: 'Tasks',
    noTasks: 'No scheduled tasks',
    run: 'Run',
    actions: 'Actions',
    leetcode: 'LeetCode daily',
    check: 'Check',
    testAlert: 'Test phone alert',
    send: 'Send',
    msgPlaceholder: 'Send a message to the PC…',
    notifyPc: 'Notify PC',
    recent: 'Recent notifications',
    noNotifications: 'No notifications',
    errKey: 'Wrong key — check Settings → Phone Control or reopen the QR link',
    errReach: 'Cannot reach TaskOrbit',
    errHints: 'Same Wi-Fi as the PC? PC awake? Key in link correct?',
    noKey: 'No access key — open the link from the QR code or paste the key below',
    doneAlert: 'Done — check Discord/Telegram',
    sentToPc: 'Sent to PC',
    started: 'Started',
    refresh: 'Refresh',
    installApp: 'Install on phone',
    installHint: 'Add TaskOrbit Control to your Home screen for a full-screen, app-like experience.',
    installed: 'Installed on this device',
    offlineData: 'Offline — showing the last synced data',
    lastUpdated: 'Updated',
    connected: 'Connected to PC',
    offline: 'PC unreachable',
    keyTitle: 'Connect this phone',
    keyPlaceholder: 'Paste the access key from Settings → Phone Control',
    keySave: 'Connect',
    keyHint: 'The key stays on this phone and is sent only to your PC on the local network.'
}

const LABELS: Record<AppLanguage, PhoneLabels> = { en: EN_LABELS, vi: EN_LABELS }

export function appHtml(_language: AppLanguage = 'en'): string {
  const L = LABELS.en
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0f1117">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="TaskOrbit">
<meta name="description" content="Phone control for Loopback TaskOrbit">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" href="/icon-192.png">
<link rel="apple-touch-icon" href="/icon-192.png">
<title>TaskOrbit Control</title>
<style>
:root{--bg:#0f1117;--card:#161a23;--line:#262c3a;--txt:#e2e6ee;--mut:#8b93a7;--acc:#5b8cff;--ok:#46c78c;--warn:#e5a13d;--dng:#e5484d;color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html{background:var(--bg);overscroll-behavior-y:contain}
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--txt);padding:calc(14px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) calc(56px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left));min-height:100dvh;touch-action:manipulation}
.top{display:flex;align-items:center;gap:9px;margin:2px 0 14px}
.top h1{font-size:19px;margin:0;flex:1;min-width:0;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top button{padding:9px 12px;font-size:12px;border-radius:10px;background:#1d2230;border:1px solid var(--line);color:var(--txt);min-height:40px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--dng);box-shadow:0 0 8px currentColor;flex:0 0 auto}
.dot.on{background:var(--ok)}.dot.off{background:var(--dng)}.dot.ping{background:var(--acc)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:14px}
.card.install{border-color:#33436b;background:linear-gradient(180deg,#171d2c,#141822)}
.row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(38,44,58,.5)}
.row:last-child{border-bottom:none}
.label{flex:1;min-width:0;font-size:14px;line-height:1.35;word-break:break-word}
.sub{font-size:12px;color:var(--mut);font-weight:400;display:block;margin-top:2px}
button{font-family:inherit;font-size:14px;font-weight:600;color:#fff;background:var(--acc);border:none;border-radius:10px;padding:11px 16px;cursor:pointer;min-height:44px;touch-action:manipulation}
button.ghost{background:#1d2230;color:var(--txt);border:1px solid var(--line)}
button.stop{background:var(--dng)}
button:active{transform:scale(.97)}
button:disabled{opacity:.5}
button:focus-visible,.toggle:focus-visible,input:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.big{width:100%;padding:15px;font-size:15px;margin-top:4px}
.badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:20px;background:#1d2230;color:var(--mut);white-space:nowrap}
.badge.ok{color:var(--ok)}.badge.warn{color:var(--warn)}
.nlist{max-height:240px;overflow:auto;-webkit-overflow-scrolling:touch}
.bar{height:6px;border-radius:3px;background:#2a3140;overflow:hidden;margin-top:8px}
.bar i{display:block;height:100%;background:var(--ok);border-radius:3px;transition:width .3s linear}
.n{padding:9px 0;border-bottom:1px solid rgba(38,44,58,.5);font-size:13px}
.n b{display:block;font-size:13.5px}.n span{color:var(--mut);font-size:11.5px}
input{width:100%;background:var(--bg);border:1px solid var(--line);border-radius:10px;color:var(--txt);padding:12px;font-size:16px;font-family:inherit;min-height:44px}
.toggle{width:46px;height:28px;border-radius:14px;background:#2a3140;position:relative;flex:0 0 auto;cursor:pointer;transition:background .15s}
.toggle.on{background:var(--acc)}
.toggle::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s}
.toggle.on::after{left:21px}
.muted{color:var(--mut);font-size:12px}
.banner{border-radius:11px;padding:9px 12px;font-size:12px;margin:0 0 12px;line-height:1.4}
.banner.offline{background:#2b2114;border:1px solid #6b4a1f;color:#f0ce9a}
.keyform{display:flex;flex-direction:column;gap:10px;margin-top:10px}
#msg{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(8px);max-width:calc(100% - 32px);background:#1d2230;border:1px solid var(--line);border-radius:999px;padding:8px 14px;font-size:12px;color:var(--txt);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;z-index:10;text-align:center}
#msg.show{opacity:1;transform:translateX(-50%) translateY(0)}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style></head><body>
<div class="top"><span class="dot off" id="conn" role="status" aria-label="${L.offline}"></span><h1>TaskOrbit Control</h1><button type="button" data-action="refresh" aria-label="${L.refresh}" title="${L.refresh}">↻</button></div>
<div id="app"><div class="muted">${L.connecting}</div></div>
<div id="msg" role="status" aria-live="polite"></div>
<script>
const L=${JSON.stringify(L)};
const TOKEN_KEY='taskorbit.control.token';
const CACHE_KEY='taskorbit.control.state';
const $=(s)=>document.querySelector(s);
function readHashToken(){try{const raw=(location.hash||'').replace(/^#/,'');return raw?decodeURIComponent(raw):''}catch(e){return ''}}
let T=readHashToken();
if(T){try{localStorage.setItem(TOKEN_KEY,T)}catch(e){} try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
if(!T){try{T=localStorage.getItem(TOKEN_KEY)||''}catch(e){}}
let ST=null,LAST_OK=0,OFFLINE=false,AUTH_FAILED=false,DEFERRED_INSTALL=null,REFRESHING=false,DRAFT='';
function loadCache(){try{const raw=localStorage.getItem(CACHE_KEY);if(!raw)return null;const c=JSON.parse(raw);if(c&&c.state){LAST_OK=Number(c.at)||0;return c.state}}catch(e){}return null}
function saveCache(s){try{localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),state:s}))}catch(e){}}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,(m)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]))}
let MSG_TIMER=null;
function setMsg(m){const el=$('#msg');if(!el)return;if(MSG_TIMER){clearTimeout(MSG_TIMER);MSG_TIMER=null}if(!m){el.textContent='';el.classList.remove('show');return}el.textContent=m;el.classList.add('show');MSG_TIMER=setTimeout(()=>{el.classList.remove('show')},2600)}
function haptic(){try{if(navigator.vibrate)navigator.vibrate(10)}catch(e){}}
function setConn(on,label){const el=$('#conn');if(!el)return;el.className='dot '+(on?'on':'off');el.setAttribute('aria-label',label);el.title=label}
async function api(path,body){
  const headers={'Authorization':'Bearer '+T};
  const opt=body?{method:'POST',headers:Object.assign({'Content-Type':'application/json'},headers),body:JSON.stringify(body||{})}:{method:'GET',headers};
  const r=await fetch(path,Object.assign({cache:'no-store'},opt));
  if(r.status===401){AUTH_FAILED=true;throw new Error(L.errKey)}
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
function keyForm(){
  return '<div class="card"><b>'+esc(L.keyTitle)+'</b><div class="muted" style="margin:6px 0 10px">'+esc(L.noKey)+'</div><div class="keyform"><input id="keyInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="'+esc(L.keyPlaceholder)+'"><button type="button" data-action="save-key">'+esc(L.keySave)+'</button></div><div class="muted" style="margin-top:10px">'+esc(L.keyHint)+'</div></div>';
}
function render(){
  if(!T||AUTH_FAILED){$('#app').innerHTML=keyForm();return}
  if(!ST){$('#app').innerHTML='<div class="muted">'+esc(L.connecting)+'</div>';return}
  const active=document.activeElement;
  const noteFocus=active&&active.id==='ntxt';
  const noteSel=noteFocus&&typeof active.selectionStart==='number'?active.selectionStart:null;
  const noteVal=$('#ntxt')?$('#ntxt').value:DRAFT;
  const c=ST.clicker||{phase:'idle',clicks:0};
  const run=c.phase==='running';const pick=c.phase==='picking';
  const tasks=(ST.tasks||[]).map(t=>
    '<div class="row"><div class="label"><b>'+esc(t.name)+'</b><span class="sub">'+esc(t.cron)+(t.lastStatus?(' · '+esc(t.lastStatus)):'')+'</span></div>'+
    '<div class="toggle '+(t.enabled?'on':'')+'" role="switch" aria-checked="'+(t.enabled?'true':'false')+'" tabindex="0" aria-label="'+esc(t.name)+'" data-action="toggle-task" data-id="'+esc(t.id)+'" data-enabled="'+(!t.enabled)+'"></div>'+
    '<button type="button" class="ghost" data-action="run-task" data-id="'+esc(t.id)+'">'+esc(L.run)+'</button></div>'
  ).join('');
  const notes=(ST.notifications||[]).slice(0,8).map(n=>'<div class="n"><b>'+esc(n.title)+'</b><span>'+esc(n.body)+' · '+new Date(n.createdAt).toLocaleTimeString()+'</span></div>').join('')||'<div class="muted">'+esc(L.noNotifications)+'</div>';
  const routine=ST.routine;
  let routineCard='';
  if(routine){
    const rows=(routine.steps||[]).map(s=>{
      const label=s.kind==='custom'?s.title:(L.steps[s.kind]||s.title);
      return '<div class="row"><div class="label"'+(s.done?' style="opacity:.5;text-decoration:line-through"':'')+'>'+esc(label)+'</div>'+
        '<button type="button" class="ghost" aria-label="'+(s.done?esc(L.undo):esc(L.markDone))+'" title="'+(s.done?esc(L.undo):esc(L.markDone))+'" data-action="tick" data-id="'+esc(s.id)+'" data-done="'+(!s.done)+'">'+(s.done?'↺':'✓')+'</button></div>';
    }).join('');
    const pct=routine.total?Math.round(routine.done/routine.total*100):0;
    routineCard='<div class="card"><b>'+esc(L.today)+' · '+routine.done+'/'+routine.total+(routine.streak?' · 🔥 '+routine.streak+' '+esc(L.streak):'')+'</b>'+
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i style="width:'+pct+'%"></i></div>'+
      '<div style="margin-top:6px">'+rows+'</div>'+
      (routine.checkInCount>0?'<button type="button" class="big" data-action="checkins">⚡ '+esc(L.runCheckIns)+'</button>':'')+'</div>';
  }
  const clickerState=run
    ? esc(L.clickerRunning)+' · '+c.clicks+' '+esc(L.clicks)+(c.config&&c.config.method==='virtual'?(' · '+esc(L.mouseFree)):'')
    : pick ? esc(L.clickerPicking) : esc(L.clickerIdle);
  const banner=OFFLINE?'<div class="banner offline">'+esc(L.offlineData)+(LAST_OK?' · '+esc(L.lastUpdated)+' '+new Date(LAST_OK).toLocaleTimeString():'')+'</div>':'';
  const install=DEFERRED_INSTALL?'<div class="card install"><b>'+esc(L.installApp)+'</b><div class="muted" style="margin:6px 0 4px">'+esc(L.installHint)+'</div><button type="button" class="big" data-action="install">'+esc(L.installApp)+'</button></div>':'';
  const updated=!OFFLINE&&LAST_OK?'<div class="muted" style="margin:-6px 0 10px">'+esc(L.lastUpdated)+' '+new Date(LAST_OK).toLocaleTimeString()+'</div>':'';
  $('#app').innerHTML=banner+install+
    '<div class="card"><div class="row"><div class="label"><b>'+esc(L.clickerTitle)+'</b><span class="sub">'+clickerState+'</span></div><span class="badge '+(run?'ok':'warn')+'">'+esc(c.phase||'idle')+'</span></div>'+
    (run?'<button type="button" class="big stop" data-action="clicker" data-mode="stop">'+esc(L.stop)+'</button>':'<button type="button" class="big" data-action="clicker" data-mode="'+(pick?'stop':'start')+'">'+(pick?esc(L.cancel):esc(L.start))+'</button>')+'</div>'+
    routineCard+
    '<div class="card"><b>'+esc(L.tasks)+'</b><div style="margin-top:6px">'+(tasks||'<div class="muted">'+esc(L.noTasks)+'</div>')+'</div></div>'+
    '<div class="card"><b>'+esc(L.actions)+'</b><div class="row"><div class="label">'+esc(L.leetcode)+'</div><button type="button" class="ghost" data-action="act" data-act="leetcode">'+esc(L.check)+'</button></div>'+
    '<div class="row"><div class="label">'+esc(L.testAlert)+'</div><button type="button" class="ghost" data-action="act" data-act="alert">'+esc(L.send)+'</button></div>'+
    '<div class="row" style="flex-direction:column;align-items:stretch;gap:8px"><input id="ntxt" aria-label="'+esc(L.msgPlaceholder)+'" placeholder="'+esc(L.msgPlaceholder)+'" value="'+esc(noteVal)+'"><button type="button" data-action="notify">'+esc(L.notifyPc)+'</button></div></div>'+
    '<div class="card"><b>'+esc(L.recent)+'</b><div class="nlist" style="margin-top:6px">'+notes+'</div></div>'+updated;
  if(noteFocus){const el=$('#ntxt');if(el){el.focus();try{const pos=noteSel==null?el.value.length:Math.min(noteSel,el.value.length);el.setSelectionRange(pos,pos)}catch(e){}}}
}
async function refresh(){
  if(REFRESHING)return;
  if(!T||AUTH_FAILED){if(!document.querySelector('#keyInput'))render();return}
  REFRESHING=true;
  try{
    const s=await api('/api/state');
    ST=s;OFFLINE=false;AUTH_FAILED=false;LAST_OK=Date.now();saveCache(s);setConn(true,L.connected);render();
  }catch(e){
    if(AUTH_FAILED){setConn(false,L.offline);render();setMsg(L.errKey);return}
    OFFLINE=true;setConn(false,L.offline);
    if(ST){render()}else{$('#app').innerHTML='<div class="card"><b>'+esc(L.errReach)+'</b><div class="muted" style="margin:6px 0">'+esc(e&&e.message?e.message:L.errReach)+'</div><div class="muted">'+esc(L.errHints)+'</div></div>'}
  }finally{REFRESHING=false}
}
async function clicker(mode){try{haptic();await api('/api/clicker/'+mode);setMsg('clicker '+mode);await refresh()}catch(e){setMsg(e.message)}}
async function runTask(id){try{haptic();const r=await api('/api/task/run',{id});setMsg(r.ok?L.started+' '+id:r.error);await refresh()}catch(e){setMsg(e.message)}}
async function toggleTask(id,enabled){try{haptic();await api('/api/task/toggle',{id,enabled});await refresh()}catch(e){setMsg(e.message)}}
async function act(a){try{haptic();if(a==='leetcode')await api('/api/leetcode');else await api('/api/alert');setMsg(L.doneAlert)}catch(e){setMsg(e.message)}}
async function notifyPc(){const input=$('#ntxt');const v=input?input.value.trim():'';if(!v)return;try{haptic();await api('/api/notify',{title:'Phone',body:v});DRAFT='';if(input)input.value='';setMsg(L.sentToPc);await refresh()}catch(e){setMsg(e.message)}}
async function tick(id,done){try{haptic();await api('/api/routine/step',{stepId:id,done});await refresh()}catch(e){setMsg(e.message)}}
async function runCheckIns(){try{haptic();const r=await api('/api/routine/checkins');setMsg(r.ok?'Started — watch the notifications':r.error);await refresh()}catch(e){setMsg(e.message)}}
async function saveKey(){
  const input=$('#keyInput');const value=input?input.value.trim():'';
  if(!value){setMsg(L.noKey);return}
  T=value;try{localStorage.setItem(TOKEN_KEY,T)}catch(e){}
  AUTH_FAILED=false;setMsg('');
  await refresh();
  if(AUTH_FAILED)setMsg(L.errKey);
}
async function installApp(){
  if(!DEFERRED_INSTALL)return;
  try{await DEFERRED_INSTALL.prompt();const choice=await DEFERRED_INSTALL.userChoice;if(choice&&choice.outcome==='accepted'){setMsg(L.installed)}}catch(e){}
  DEFERRED_INSTALL=null;if(ST)render();
}
document.addEventListener('click',function(ev){
  const el=ev.target&&ev.target.closest?ev.target.closest('[data-action]'):null;
  if(!el)return;
  const a=el.getAttribute('data-action');
  if(a==='refresh'){void refresh()}
  else if(a==='install'){void installApp()}
  else if(a==='save-key'){void saveKey()}
  else if(a==='clicker'){void clicker(el.getAttribute('data-mode')||'stop')}
  else if(a==='run-task'){void runTask(el.getAttribute('data-id'))}
  else if(a==='toggle-task'){void toggleTask(el.getAttribute('data-id'),el.getAttribute('data-enabled')==='true')}
  else if(a==='act'){void act(el.getAttribute('data-act'))}
  else if(a==='notify'){void notifyPc()}
  else if(a==='tick'){void tick(el.getAttribute('data-id'),el.getAttribute('data-done')==='true')}
  else if(a==='checkins'){void runCheckIns()}
});
document.addEventListener('keydown',function(ev){
  if(ev.key!=='Enter'&&ev.key!==' ')return;
  const el=ev.target&&ev.target.closest?ev.target.closest('[data-action]'):null;
  if(!el||el.tagName==='BUTTON'||el.tagName==='INPUT')return;
  ev.preventDefault();el.click();
});
document.addEventListener('input',function(ev){
  if(ev.target&&ev.target.id==='ntxt')DRAFT=ev.target.value;
});
window.addEventListener('beforeinstallprompt',function(ev){ev.preventDefault();DEFERRED_INSTALL=ev;if(ST&&!AUTH_FAILED)render()});
window.addEventListener('appinstalled',function(){DEFERRED_INSTALL=null;setMsg(L.installed);if(ST&&!AUTH_FAILED)render()});
document.addEventListener('visibilitychange',function(){if(!document.hidden)void refresh()});
window.addEventListener('online',function(){void refresh()});
const cached=loadCache();if(cached){ST=cached;OFFLINE=true}
if(!T){render()}else{render();void refresh();setInterval(function(){if(!document.hidden)void refresh()},4000)}
if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(function(){})}
</script></body></html>`
}

export function manifest(): string {
  return JSON.stringify({
    id: './',
    name: 'TaskOrbit Control',
    short_name: 'TaskOrbit',
    description: 'Control Loopback TaskOrbit from your phone.',
    lang: 'en',
    dir: 'ltr',
    start_url: './',
    scope: './',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: '#0f1117',
    theme_color: '#0f1117',
    categories: ['productivity', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      {
        name: 'Today',
        short_name: 'Today',
        url: './',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]
      }
    ]
  })
}

/** Offline-capable app-shell service worker (registered where the browser allows it). */
export function serviceWorker(): string {
  const cache = 'taskorbit-shell-v2'
  return `const CACHE='${cache}';
const SHELL=['/','/manifest.webmanifest','/icon.png','/icon-192.png','/icon-512.png','/icon-maskable-512.png'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(SHELL)}).catch(function(){}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(keys){return Promise.all(keys.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('fetch',function(e){
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin)return;
  if(url.pathname.indexOf('/api/')===0)return;
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).then(function(r){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(function(c){return c.put('/',copy)}).catch(function(){}));return r}).catch(function(){return caches.match('/').then(function(r){return r||Response.error()})}));
    return;
  }
  e.respondWith(caches.match(req).then(function(cached){
    if(cached)return cached;
    return fetch(req).then(function(r){
      if(r&&r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(function(c){return c.put(req,copy)}).catch(function(){}))}
      return r;
    }).catch(function(){return Response.error()});
  }));
});`
}
