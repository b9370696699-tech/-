#!/usr/bin/env node
'use strict';
/* =============================================================
   OPhone v3 — single-file server, zero dependencies
   Run:  node ophone.js
   Env:  PORT=3000 OPENAI_API_KEY=sk-... DB_PATH=./ophone-data.json
   ============================================================= */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const subtle = crypto.webcrypto.subtle; // WebCrypto API (Node 18+)

const PORT = +process.env.PORT || 3000;
const DB_FILE = process.env.DB_PATH || path.join(__dirname, 'ophone-data.json');
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini';
const LINK_INTERVAL = 4 * 3600 * 1000;
const WARN_DAYS = 7 * 24 * 3600 * 1000;
const LAST_CHANCE_DAYS = 3 * 24 * 3600 * 1000;

const now = () => Date.now();
const genChallenge = () => crypto.randomBytes(32).toString('base64url');

/* ---------- STORAGE ---------- */
let db = {
  users: {}, contacts: [], items: [], messages: [], settings: {}, changes: {}, challenges: {},
  nextId: { contacts: 1, items: 1, messages: 1, changes: 1 },
};

function loadDb() {
  if (!fs.existsSync(DB_FILE)) return;
  try { Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); }
  catch (e) { console.error('DB load:', e.message); }
}
function saveDb() {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); }
  catch (e) { console.error('DB save:', e.message); }
}
loadDb();

function seed() {
  if (Object.keys(db.users).length) return;
  const subs = [
    { phone:'79370696699', display_name:'Алексей Дмитриев', avatar_url:'https://i.pravatar.cc/300?img=12',
      bio:'Мастер по ремонту бытовой техники. Выезд по Москве.',
      address:'г. Москва, ул. Тверская, 12', lat:55.7577, lng:37.6097, is_org:0,
      items:[
        { kind:'service', title:'Ремонт стиральных машин', price:'2500', image_url:'https://placehold.co/300x300/3498db/fff?text=Ремонт', description:'Выезд, диагностика бесплатно.' },
        { kind:'product', title:'Набор инструментов 108 шт', price:'4500', image_url:'https://placehold.co/300x300/e74c3c/fff?text=Tools', description:'Профессиональный набор.' },
      ]},
    { phone:'79031234567', display_name:'Стоматология «Улыбка»', avatar_url:'https://placehold.co/300x300/1abc9c/fff?text=%D0%A3%D0%BB%D1%8B%D0%B1%D0%BA%D0%B0',
      bio:'Стоматологическая клиника премиум-класса.', address:'г. Москва, Ленинский пр-т, 45',
      lat:55.7082, lng:37.5855, is_org:1,
      items:[
        { kind:'service', title:'Чистка зубов ультразвуком', price:'3900', image_url:'https://placehold.co/300x300/1abc9c/fff?text=%D0%A7%D0%B8%D1%81%D1%82%D0%BA%D0%B0', description:'Без боли. 45 минут.' },
        { kind:'service', title:'Имплантация Straumann', price:'45000', image_url:'https://placehold.co/300x300/16a085/fff?text=%D0%98%D0%BC%D0%BF%D0%BB%D0%B0%D0%BD%D1%82', description:'Гарантия 10 лет.' },
        { kind:'product', title:'Отбеливающая паста', price:'890', image_url:'https://placehold.co/300x300/27ae60/fff?text=%D0%9F%D0%B0%D1%81%D1%82%D0%B0', description:'Домашний уход.' },
      ]},
    { phone:'79051112233', display_name:'Автосервис «Мотор»', avatar_url:'https://placehold.co/300x300/e67e22/fff?text=%D0%9C%D0%BE%D1%82%D0%BE%D1%80',
      bio:'Ремонт и ТО автомобилей.', address:'г. Москва, ул. Автозаводская, 23',
      lat:55.7064, lng:37.6566, is_org:1,
      items:[
        { kind:'service', title:'Замена масла', price:'1500', image_url:'https://placehold.co/300x300/e67e22/fff?text=%D0%9C%D0%B0%D1%81%D0%BB%D0%BE', description:'За 30 минут.' },
        { kind:'product', title:'Моторное масло 5W-40', price:'3200', image_url:'https://placehold.co/300x300/d35400/fff?text=5W-40', description:'4 литра.' },
      ]},
    { phone:'79067778899', display_name:'Мария Иванова', avatar_url:'https://i.pravatar.cc/300?img=45',
      bio:'Репетитор английского языка.', address:'г. Москва, ул. Арбат, 15',
      lat:55.7520, lng:37.5928, is_org:0,
      items:[{ kind:'service', title:'Урок английского 60 мин', price:'1800', image_url:'https://placehold.co/300x300/9b59b6/fff?text=English', description:'Онлайн или офлайн.' }]},
    { phone:'79098887766', display_name:'Доставка «Вкусно»', avatar_url:'https://placehold.co/300x300/c0392b/fff?text=%D0%92%D0%BA%D1%83%D1%81%D0%BD%D0%BE',
      bio:'Доставка еды из ресторанов.', address:'г. Москва, ул. Новый Арбат, 8',
      lat:55.7527, lng:37.5869, is_org:1,
      items:[
        { kind:'service', title:'Доставка за 30 минут', price:'199', image_url:'https://placehold.co/300x300/c0392b/fff?text=%D0%94%D0%BE%D1%81%D1%82%D0%B0%D0%B2%D0%BA%D0%B0', description:'По всей Москве.' },
        { kind:'product', title:'Пицца Маргарита', price:'590', image_url:'https://placehold.co/300x300/e74c3c/fff?text=%D0%9F%D0%B8%D1%86%D1%86%D0%B0', description:'40 см.' },
      ]},
    { phone:'79014445566', display_name:'Иван Петров', avatar_url:'https://i.pravatar.cc/300?img=33',
      bio:'Электрик, выезд 24/7.', address:'г. Москва, ул. Профсоюзная, 100',
      lat:55.6678, lng:37.5583, is_org:0,
      items:[{ kind:'service', title:'Установка розетки', price:'800', image_url:'https://placehold.co/300x300/f39c12/fff?text=%D0%A0%D0%BE%D0%B7%D0%B5%D1%82%D0%BA%D0%B0', description:'Выезд в течение часа.' }]},
  ];
  for (const s of subs) {
    db.users[s.phone] = {
      phone: s.phone, display_name: s.display_name, avatar_url: s.avatar_url, bio: s.bio,
      address: s.address, lat: s.lat, lng: s.lng, is_org: s.is_org, created_at: now(),
    };
    for (const it of s.items) {
      const id = db.nextId.items++;
      db.items.push({
        id, subscriber_phone: s.phone, ...it, currency:'RUB',
        full_url:'', address: s.address, lat: s.lat, lng: s.lng,
        priority: { myContacts:3, orgs:3, men:3, women:3 },
        fail_count: 0, last_check: 0, warning_since: 0, delete_since: 0, deleted: 0, updated_at: now(),
      });
    }
  }
  const mid = db.nextId.messages++;
  db.messages.push({ id: mid, user_phone:'79370696699', from_phone:'79031234567',
    channel:'sms', kind:'text', body:'Здравствуйте! Хочу записаться на чистку зубов.',
    status:'new', created_at: now() - 60000 });
  db.settings['79370696699'] = { theme:'light', lang:'ru' };
  saveDb();
}
seed();

/* ---------- HELPERS ---------- */
const json = (res, data, code = 200) => { res.writeHead(code, { 'Content-Type':'application/json' }); res.end(JSON.stringify(data)); };
const raw = (res, body, type = 'text/plain') => {
  const ct = /charset/i.test(type) ? type : type + '; charset=utf-8';
  res.writeHead(200, { 'Content-Type': ct });
  res.end(body);
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 5e6) reject(new Error('too big')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch(e) { reject(e); } });
    req.on('error', reject);
  });
}

async function verifySig(jwkStr, data, sigB64) {
  try {
    const jwk = typeof jwkStr === 'string' ? JSON.parse(jwkStr) : jwkStr;
    const key = await subtle.importKey('jwk', jwk, { name:'ECDSA', namedCurve:'P-256' }, false, ['verify']);
    const sig = Buffer.from(sigB64.replace(/-/g,'+').replace(/_/g,'/'), 'base64');
    return await subtle.verify({ name:'ECDSA', hash:'SHA-256' }, key, sig, new TextEncoder().encode(data));
  } catch(e) { console.error('verifySig:', e.message); return false; }
}

async function checkLink(url) {
  if (!url || !/^https?:/i.test(url)) return true;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(url, { method:'HEAD', signal: ctrl.signal, redirect:'follow' });
    clearTimeout(t);
    return r.ok;
  } catch { return false; }
}

function logChange(phone, field, oldV, newV) {
  const id = db.nextId.changes++;
  db.changes[id] = { id, subscriber_phone: phone, field,
    old_value: JSON.stringify(oldV ?? null), new_value: JSON.stringify(newV ?? null), created_at: now() };
}

/* ---------- ROUTES ---------- */
async function handle(req, res) {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname, m = req.method;
  const q = Object.fromEntries(u.searchParams);
  try {
    if (p === '/' || p === '/index.html') return serveFile(res, 'index.html');
    if (p === '/sw.js') return raw(res, SW_JS, 'application/javascript');
    if (p === '/manifest.json') return raw(res, JSON.stringify(MANIFEST), 'application/json');
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (p.startsWith('/pay/') && m === 'GET') return handlePay(res, p.split('/')[2], q.system);

    if (p === '/api/auth/register' && m === 'POST') return authRegister(req, res);
    if (p === '/api/auth/login/options' && m === 'POST') return authLoginOpts(req, res);
    if (p === '/api/auth/login/verify' && m === 'POST') return authLoginVerify(req, res);

    if (p === '/api/me' && m === 'GET') return apiMe(res, q.phone);
    if (p === '/api/me' && m === 'PATCH') return apiMePatch(req, res, q.phone);
    if (p === '/api/settings' && m === 'PATCH') return apiSettings(req, res, q.phone);

    if (p.startsWith('/api/lookup/') && m === 'GET') return apiLookup(res, p.split('/')[3], q.ownerPhone);

    if (p === '/api/contacts' && m === 'GET') return json(res, db.contacts.filter(c => c.owner_phone === q.ownerPhone).sort((a,b) => (a.display_name||'').localeCompare(b.display_name||'')));
    if (p === '/api/contacts' && m === 'POST') return apiContactUpsert(req, res, true);
    if (p.startsWith('/api/contacts/') && m === 'PATCH') return apiContactUpsert(req, res, false, +p.split('/')[3]);

    if (p === '/api/items' && m === 'GET') return json(res, db.items.filter(i => i.subscriber_phone === q.subscriberPhone && !i.deleted));
    if (p === '/api/items' && m === 'POST') return apiItemPost(req, res);
    if (p.startsWith('/api/items/') && m === 'PATCH') return apiItemPatch(req, res, +p.split('/')[3]);
    if (p.startsWith('/api/items/') && m === 'DELETE') return apiItemDelete(res, +p.split('/')[3]);

    if (p === '/api/messages' && m === 'GET') return json(res, db.messages.filter(x => x.user_phone === q.userPhone).sort((a,b) => b.created_at - a.created_at).slice(0, 20));
    if (p.startsWith('/api/messages/') && p.endsWith('/status') && m === 'POST') {
      const id = +p.split('/')[3];
      const { status } = await readBody(req);
      const msg = db.messages.find(x => x.id === id);
      if (msg) { msg.status = status; saveDb(); }
      return json(res, { ok:true });
    }
    if (p === '/api/webhook/incoming' && m === 'POST') return apiIncoming(req, res);

    if (p === '/api/changes' && m === 'GET') return apiChanges(res, q.ownerPhone);
    if (p.startsWith('/api/ai-search/') && m === 'POST') return apiAiSearch(res, p.split('/')[3]);
    if (p === '/api/map' && m === 'GET') return apiMap(res, q.phone);
    if (p === '/api/export' && m === 'GET') return apiExport(res, q.phone);
    if (p === '/api/import' && m === 'POST') return apiImport(req, res, q.phone);
    if (p === '/api/admin/check-links' && m === 'POST') return apiCheckLinks(res);

    json(res, { error:'Not found' }, 404);
  } catch (e) {
    console.error(p, e.message);
    json(res, { error: e.message }, 500);
  }
}

function serveFile(res, name) {
  try {
    const data = fs.readFileSync(path.join(__dirname, name));
    res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' });
    res.end(data);
  } catch (e) {
    res.writeHead(404, { 'Content-Type':'text/plain' });
    res.end('Not found: ' + name + '\n(hint: index.html must be in the same folder as ophone.js)');
  }
}

/* ---------- AUTH ---------- */
async function authRegister(req, res) {
  const { phone, publicKeyJwk } = await readBody(req);
  if (!phone || !publicKeyJwk) return json(res, { error:'bad request' }, 400);
  if (!db.users[phone]) db.users[phone] = { phone, display_name:'Пользователь ' + phone.slice(-4), created_at: now() };
  db.users[phone].public_key_jwk = typeof publicKeyJwk === 'string' ? publicKeyJwk : JSON.stringify(publicKeyJwk);
  if (!db.settings[phone]) db.settings[phone] = { theme:'light', lang:'ru' };
  saveDb();
  json(res, { ok:true });
}

async function authLoginOpts(req, res) {
  const { phone } = await readBody(req);
  const u = db.users[phone];
  if (!u || !u.public_key_jwk) return json(res, { error:'no key' }, 404);
  const ch = genChallenge();
  db.challenges[phone] = { challenge: ch, expires_at: now() + 5*60*1000 };
  saveDb();
  json(res, { challenge: ch });
}

async function authLoginVerify(req, res) {
  const { phone, signature } = await readBody(req);
  const row = db.challenges[phone];
  if (!row || row.expires_at < now()) return json(res, { error:'expired' }, 400);
  const u = db.users[phone];
  if (!u) return json(res, { error:'no user' }, 404);
  const ok = await verifySig(u.public_key_jwk, row.challenge, signature);
  if (!ok) return json(res, { error:'bad sig' }, 401);
  delete db.challenges[phone];
  saveDb();
  json(res, { ok:true });
}

/* ---------- ME / SETTINGS ---------- */
function apiMe(res, phone) {
  const u = db.users[phone];
  if (!u) return json(res, { error:'not found' }, 404);
  if (!db.settings[phone]) { db.settings[phone] = { theme:'light', lang:'ru' }; saveDb(); }
  const items = db.items.filter(i => i.subscriber_phone === phone && !i.deleted);
  const broken = items.filter(i => i.fail_count >= 3 || i.warning_since);
  json(res, { user: u, settings: db.settings[phone], items, broken });
}

async function apiMePatch(req, res, phone) {
  const cur = db.users[phone];
  if (!cur) return json(res, { error:'not found' }, 404);
  const body = await readBody(req);
  const allowed = ['display_name','avatar_url','bio','address','lat','lng','is_org'];
  for (const k of allowed) {
    if (k in body) {
      if (cur[k] !== body[k]) logChange(phone, k, cur[k], body[k]);
      cur[k] = body[k];
    }
  }
  saveDb();
  json(res, { ok:true });
}

async function apiSettings(req, res, phone) {
  const body = await readBody(req);
  if (!db.settings[phone]) db.settings[phone] = { theme:'light', lang:'ru' };
  if (body.theme) db.settings[phone].theme = body.theme;
  if (body.lang) db.settings[phone].lang = body.lang;
  saveDb();
  json(res, { ok:true });
}

/* ---------- LOOKUP ---------- */
function apiLookup(res, phone, ownerPhone) {
  const contact = ownerPhone ? db.contacts.find(c => c.owner_phone === ownerPhone && c.target_phone === phone) : null;
  const subscriber = db.users[phone];
  const source = contact ? 'contact' : (subscriber ? 'subscriber' : 'none');
  const profile = contact || subscriber || { phone, display_name:'', avatar_url:'', bio:'', address:'', lat:null, lng:null };
  const items = db.items.filter(i => i.subscriber_phone === phone && !i.deleted);
  const broken = items.filter(i => i.fail_count >= 3 || i.warning_since);
  json(res, { source, profile, items, broken });
}

/* ---------- CONTACTS ---------- */
async function apiContactUpsert(req, res, isNew, id) {
  const b = await readBody(req);
  if (isNew) {
    const exist = db.contacts.find(c => c.owner_phone === b.ownerPhone && c.target_phone === b.targetPhone);
    if (exist) {
      Object.assign(exist, { display_name:b.display_name, avatar_url:b.avatar_url, bio:b.bio,
        address:b.address, lat:b.lat, lng:b.lng, watch_updates:b.watch_updates ? 1 : 0, updated_at: now() });
    } else {
      db.contacts.push({
        id: db.nextId.contacts++, owner_phone: b.ownerPhone, target_phone: b.targetPhone,
        display_name: b.display_name, avatar_url: b.avatar_url, bio: b.bio,
        address: b.address, lat: b.lat, lng: b.lng,
        watch_updates: b.watch_updates ? 1 : 0, updated_at: now(),
      });
    }
  } else {
    const c = db.contacts.find(c => c.id === id);
    if (!c) return json(res, { error:'not found' }, 404);
    const allowed = ['display_name','avatar_url','bio','address','lat','lng','watch_updates'];
    for (const k of allowed) if (k in b) c[k] = b[k];
    c.updated_at = now();
  }
  saveDb();
  json(res, { ok:true });
}

/* ---------- ITEMS ---------- */
async function apiItemPost(req, res) {
  const b = await readBody(req);
  const u = db.users[b.subscriberPhone] || {};
  const id = db.nextId.items++;
  db.items.push({
    id, subscriber_phone: b.subscriberPhone, kind: b.kind, title: b.title,
    description: b.description || '', price: b.price || '', currency: 'RUB',
    image_url: b.image_url || '', full_url: b.full_url || '',
    address: u.address || '', lat: u.lat, lng: u.lng,
    priority: b.priority || { myContacts:3, orgs:3, men:3, women:3 },
    fail_count:0, last_check:0, warning_since:0, delete_since:0, deleted:0, updated_at: now(),
  });
  logChange(b.subscriberPhone, 'item_added', null, b.title);
  saveDb();
  json(res, { id });
}

async function apiItemPatch(req, res, id) {
  const cur = db.items.find(i => i.id === id);
  if (!cur) return json(res, { error:'not found' }, 404);
  const b = await readBody(req);
  const allowed = ['title','description','price','image_url','full_url','priority','address','lat','lng'];
  let imageChanged = false;
  for (const k of allowed) {
    if (k in b) {
      const ov = cur[k], nv = b[k];
      if (JSON.stringify(ov) !== JSON.stringify(nv)) {
        logChange(cur.subscriber_phone, k, ov, nv);
        if (k === 'image_url') imageChanged = true;
      }
      cur[k] = nv;
    }
  }
  if (imageChanged) { cur.fail_count = 0; cur.warning_since = 0; cur.delete_since = 0; }
  cur.updated_at = now();
  saveDb();
  json(res, { ok:true });
}

function apiItemDelete(res, id) {
  const it = db.items.find(i => i.id === id);
  if (it) { it.deleted = 1; saveDb(); }
  json(res, { ok:true });
}

/* ---------- MESSAGES ---------- */
async function apiIncoming(req, res) {
  const b = await readBody(req);
  const id = db.nextId.messages++;
  db.messages.push({
    id, user_phone: b.userPhone, from_phone: b.fromPhone,
    channel: b.channel || 'sms', kind: b.kind || 'text',
    body: b.body || '', status: 'new', created_at: now(),
  });
  saveDb();
  json(res, { id });
}

/* ---------- CHANGES ---------- */
function apiChanges(res, ownerPhone) {
  const watched = db.contacts.filter(c => c.owner_phone === ownerPhone && c.watch_updates).map(c => c.target_phone);
  if (!watched.length) return json(res, []);
  const list = Object.values(db.changes)
    .filter(c => watched.includes(c.subscriber_phone))
    .sort((a,b) => b.created_at - a.created_at).slice(0, 50);
  json(res, list);
}

/* ---------- AI ---------- */
async function apiAiSearch(res, phone) {
  const existingUser = db.users[phone];
  const existing = db.items.filter(i => i.subscriber_phone === phone && !i.deleted);
  if (existingUser && (existingUser.display_name || existing.length)) {
    return json(res, { source:'db', profile: existingUser, items: existing });
  }
  if (OPENAI_API_KEY) {
    try {
      const prompt = `Найди публичную информацию о российском номере ${phone}. Верни JSON:
{"display_name":"","avatar_url":"https://","bio":"","address":"","lat":0,"lng":0,"items":[{"kind":"service|product","title":"","price":"","description":"","image_url":"https://"}]}
До 10 позиций. Только JSON.`;
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method:'POST',
        headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${OPENAI_API_KEY}` },
        body: JSON.stringify({ model: AI_MODEL, response_format:{ type:'json_object' }, messages:[{ role:'user', content: prompt }] })
      });
      const j = await r.json();
      const p = JSON.parse(j.choices[0].message.content);
      if (!db.users[phone]) db.users[phone] = { phone, created_at: now() };
      Object.assign(db.users[phone], { display_name:p.display_name||'', avatar_url:p.avatar_url||'',
        bio:p.bio||'', address:p.address||'', lat:p.lat||null, lng:p.lng||null });
      for (const it of (p.items || [])) {
        const id = db.nextId.items++;
        db.items.push({ id, subscriber_phone: phone, kind: it.kind==='product'?'product':'service',
          title: it.title||'', description: it.description||'', price: it.price||'', currency:'RUB',
          image_url: it.image_url||'', full_url:'', address: p.address||'', lat:p.lat, lng:p.lng,
          priority:{myContacts:3,orgs:3,men:3,women:3}, fail_count:0, deleted:0, updated_at: now() });
      }
      saveDb();
      return json(res, { source:'ai', profile: db.users[phone], items: db.items.filter(i => i.subscriber_phone === phone && !i.deleted) });
    } catch(e) { console.error('AI:', e.message); }
  }
  await new Promise(r => setTimeout(r, 900));
  const others = Object.values(db.users).filter(u => u.phone !== phone && u.display_name);
  const h = parseInt(phone.replace(/\D/g,'').slice(-4), 10) || 0;
  if (others.length && h % 3 !== 0) {
    const pick = others[h % others.length];
    const items = db.items.filter(i => i.subscriber_phone === pick.phone && !i.deleted).slice(0, 10);
    return json(res, { source:'ai-mock', profile:{ ...pick, phone }, items: items.map(i => ({ ...i, subscriber_phone: phone })) });
  }
  json(res, { source:'ai-mock', profile:{ phone, display_name:'', avatar_url:'', bio:'' }, items:[] });
}

/* ---------- MAP ---------- */
function apiMap(res, phone) {
  const subs = Object.values(db.users).filter(u => u.lat != null && u.lng != null)
    .map(u => ({ phone: u.phone, display_name: u.display_name, avatar_url: u.avatar_url,
      address: u.address, lat: u.lat, lng: u.lng, is_org: u.is_org, kind: 'subscriber' }));
  const contacts = db.contacts.filter(c => c.owner_phone === phone && c.lat != null && c.lng != null)
    .map(c => ({ phone: c.target_phone, display_name: c.display_name, avatar_url: c.avatar_url,
      address: c.address, lat: c.lat, lng: c.lng, is_org: 0, kind: 'contact' }));
  const map = new Map();
  for (const u of subs) map.set(u.phone, u);
  for (const c of contacts) map.set(c.phone, c);
  json(res, Array.from(map.values()));
}

/* ---------- EXPORT / IMPORT ---------- */
function apiExport(res, phone) {
  const user = db.users[phone];
  const items = db.items.filter(i => i.subscriber_phone === phone && !i.deleted);
  const contacts = db.contacts.filter(c => c.owner_phone === phone);
  const messages = db.messages.filter(m => m.user_phone === phone).sort((a,b) => b.created_at - a.created_at).slice(0, 20);
  res.setHeader('Content-Disposition', `attachment; filename="ophone-${phone}-${Date.now()}.json"`);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), user, items, contacts, messages }, null, 2));
}

async function apiImport(req, res, phone) {
  const data = await readBody(req);
  if (!data || data.version !== 1) return json(res, { error:'bad version' }, 400);
  let imported = 0;
  for (const c of (data.contacts || [])) {
    try {
      const ex = db.contacts.find(x => x.owner_phone === phone && x.target_phone === c.target_phone);
      if (ex) Object.assign(ex, c, { id: ex.id, owner_phone: phone, updated_at: now() });
      else db.contacts.push({ ...c, id: db.nextId.contacts++, owner_phone: phone, updated_at: now() });
      imported++;
    } catch(e) {}
  }
  for (const it of (data.items || [])) {
    try {
      const ex = db.items.find(x => x.subscriber_phone === phone && x.title === it.title && x.kind === it.kind && !x.deleted);
      if (ex) continue;
      const u = db.users[phone] || {};
      db.items.push({ ...it, id: db.nextId.items++, subscriber_phone: phone,
        address: it.address || u.address || '', lat: it.lat || u.lat, lng: it.lng || u.lng,
        priority: it.priority || { myContacts:3, orgs:3, men:3, women:3 }, deleted: 0, updated_at: now() });
      imported++;
    } catch(e) {}
  }
  saveDb();
  json(res, { ok:true, imported });
}

/* ---------- PAYMENT ---------- */
function handlePay(res, itemId, system) {
  const item = db.items.find(i => i.id === +itemId);
  if (!item) return raw(res, 'Not found');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Оплата</title>
<style>body{font-family:system-ui;background:#f5f5f7;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
.c{background:#fff;padding:40px;border-radius:16px;box-shadow:0 4px 24px rgba(0,0,0,.1);text-align:center;max-width:420px;width:100%}
h2{margin:0 0 16px;font-size:22px}p{color:#555;margin:8px 0}.btn{margin-top:24px;padding:12px 28px;background:#1a73e8;color:#fff;border:none;border-radius:8px;font-size:16px;cursor:pointer;width:100%}
.tag{display:inline-block;background:#e8f0fe;color:#1a73e8;padding:4px 12px;border-radius:12px;font-size:13px;margin-bottom:12px}</style>
</head><body><div class="c"><div class="tag">Демо · ${esc(system||'card')}</div><h2>${esc(item.title)}</h2>
<p>Сумма: <b>${esc(item.price)} ${esc(item.currency)}</b></p>
<p style="font-size:13px;color:#888">Реальный платёж не производится.</p>
<button class="btn" onclick="window.close()">Закрыть</button></div></body></html>`);
}

/* ---------- LINK CHECK ---------- */
async function runLinkCheck(force) {
  const t = now();
  for (const it of db.items) {
    if (it.deleted || !it.image_url) continue;
    if (!force && it.last_check && t - it.last_check < LINK_INTERVAL) continue;
    const ok = await checkLink(it.image_url);
    if (ok) {
      Object.assign(it, { fail_count:0, last_check: t, warning_since: 0, delete_since: 0 });
    } else {
      it.fail_count = (it.fail_count || 0) + 1;
      it.last_check = t;
      if (it.fail_count < 3) { /* waiting */ }
      else if (!it.warning_since) it.warning_since = t;
      else if (!it.delete_since && t - it.warning_since >= WARN_DAYS) it.delete_since = t;
      else if (it.delete_since && t - it.delete_since >= LAST_CHANCE_DAYS) it.deleted = 1;
    }
  }
  saveDb();
}

async function apiCheckLinks(res) {
  await runLinkCheck(true);
  const broken = db.items.filter(i => !i.deleted && i.fail_count >= 3)
    .map(i => ({ id: i.id, subscriber_phone: i.subscriber_phone, title: i.title,
      fail_count: i.fail_count, warning_since: i.warning_since, delete_since: i.delete_since }));
  json(res, { broken });
}

/* ---------- SW / MANIFEST ---------- */
const SW_JS = `
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'show-notification') {
    const d = e.data.payload;
    self.registration.showNotification('OPhone · входящее', {
      body: (d.fromName || d.fromPhone) + ' — ' + (d.body || ''),
      icon: d.avatar || '', tag: 'ophone-msg', data: d
    });
  }
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('/')));
});
`;

const MANIFEST = {
  name: 'OPhone', short_name: 'OPhone', start_url: '/', scope: '/',
  display: 'standalone', background_color: '#f6f8fc', theme_color: '#1a73e8',
  icons: [{ src: 'data:image/svg+xml;base64,' + Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="40" fill="#1a73e8"/><text x="96" y="120" font-family="system-ui,sans-serif" font-size="96" font-weight="700" text-anchor="middle" fill="#fff">O</text></svg>'
  ).toString('base64'), sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' }],
};

/* ---------- START ---------- */
http.createServer(handle).listen(PORT, () => {
  console.log(`\n  OPhone → http://localhost:${PORT}`);
  console.log(`  DB: ${DB_FILE}\n`);
});
setInterval(() => runLinkCheck(false).catch(()=>{}), 60 * 60 * 1000);