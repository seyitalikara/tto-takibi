// ============================================================
// TTO TAKİP · OTOMATİK PATENT TARAMA SERVİSİ (Cloudflare Worker)
// ------------------------------------------------------------
// TTO Takip (GitHub Pages) ile EPO Open Patent Services (OPS) arasındaki
// küçük ara servis. EPO anahtarları yalnızca burada, Cloudflare'in şifreli
// "secret" alanlarında durur; tarayıcıya ve GitHub deposuna hiç gitmez.
//
// Güvenlik:
//  • İstek, Firebase oturum kimliği (ID token) ile gelir. İmza Google'ın
//    açık anahtarlarıyla doğrulanır (proje, yayıncı, süre kontrolü).
//  • Kullanıcının Realtime Database'te AKTİF TTO PERSONELİ olduğu kendi
//    oturumuyla okunarak kontrol edilir (buluşçular tarama yapamaz).
//  • Yalnızca ALLOWED_ORIGINS içindeki sitelerden tarayıcı isteği kabul edilir.
//  • Arama terimleri günlüğe (log) yazılmaz; hiçbir veri saklanmaz.
//
// Ortam değişkenleri (wrangler.toml → [vars]):
//   FIREBASE_PROJECT_ID   örn. tto-takip-karabuk
//   FIREBASE_DB_URL       örn. https://tto-takip-karabuk-default-rtdb.europe-west1.firebasedatabase.app
//   ALLOWED_ORIGINS       örn. https://seyitalikara.github.io
// Gizli değerler (wrangler secret put ...):
//   EPO_OPS_KEY, EPO_OPS_SECRET
// Kurulum: KURULUM.md
// ============================================================

const OPS = 'https://ops.epo.org/3.2';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const EPO = 'EPO Open Patent Services';
const LIMIT = 6;            // rapora önerilen en fazla belge
const PER_QUERY = 25;       // sorgu başına EPO sonucu
const MAX_TERMS = 24;
const UTILITY = /^(?:TR|DE|CN|ES|JP|KR|TW|RU|UA|PL|CZ|AT|DK|FI|BR|PT|IT)\d+[UY]\d*$/;
const RATE = {max: 20, windowMs: 10 * 60 * 1000};   // kullanıcı başına 10 dakikada en fazla 20 tarama (yaklaşık)

// Isolate içinde önbellek (en iyi çaba; Worker yeniden başlarsa boşalır)
let jwksCache = {keys: null, exp: 0};
let epoToken = {value: null, exp: 0};
const staffCache = new Map();   // uid -> {ok, name, exp}
const rateMap = new Map();      // uid -> [zaman damgaları]

// ---------------------------------------------------------------- HTTP
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const okOrigin = !origin || allowed.includes(origin);
    const cors = origin && allowed.includes(origin) ? {
      'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400'
    } : {};
    const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cors}});

    if (request.method === 'OPTIONS') return new Response(null, {status: okOrigin ? 204 : 403, headers: cors});
    if (!okOrigin) return json({error: 'Bu siteden gelen isteklere izin verilmiyor (ALLOWED_ORIGINS).'}, 403);

    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    try {
      if (path === '/durum' && request.method === 'GET') {
        const out = {ok: true, servis: 'TTO Takip tarama servisi', epo: !!(env.EPO_OPS_KEY && env.EPO_OPS_SECRET)};
        if (request.headers.get('Authorization')) {
          try { const u = await authorize(request, env); out.user = u.name || u.email; }
          catch (e) { out.ok = false; out.error = e.message; return json(out, e.status || 401); }
        }
        return json(out);
      }
      if (path === '/tara' && request.method === 'POST') {
        const user = await authorize(request, env);
        rateLimit(user.uid);
        let body; try { body = await request.json(); } catch { throw httpError(400, 'Geçersiz istek gövdesi.'); }
        const terms = cleanTerms(body && body.terms);
        const kind = String((body && body.kind) || 'patent');
        if (kind === 'marka' || kind === 'tasarim') throw httpError(400, 'Otomatik tarama patent ve faydalı model dosyalarında kullanılabilir.');
        return json(await scan(terms, kind, env));
      }
      return json({error: 'Bulunamadı.'}, 404);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error('tarama-servisi', e && e.name, e && e.message && e.message.slice(0, 200));
      return json({error: status >= 500 ? 'Servis hatası. Daha sonra tekrar deneyin.' : e.message}, status);
    }
  }
};

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

// ---------------------------------------------------------------- Yetki
function b64urlToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function b64urlJson(s) { return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))); }

async function googleKeys() {
  const now = Date.now();
  if (jwksCache.keys && jwksCache.exp > now) return jwksCache.keys;
  const r = await fetch(JWKS_URL);
  if (!r.ok) throw httpError(503, 'Kimlik doğrulama anahtarları alınamadı.');
  const data = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get('Cache-Control') || '');
  jwksCache = {keys: data.keys || [], exp: now + (m ? Math.min(+m[1], 21600) : 3600) * 1000};
  return jwksCache.keys;
}

async function verifyIdToken(token, projectId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw httpError(401, 'Oturum bilgisi geçersiz.');
  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch { throw httpError(401, 'Oturum bilgisi okunamadı.'); }
  if (header.alg !== 'RS256' || !header.kid) throw httpError(401, 'Oturum imzası desteklenmiyor.');
  let jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) { jwksCache.exp = 0; jwk = (await googleKeys()).find(k => k.kid === header.kid); }
  if (!jwk) throw httpError(401, 'Oturum imza anahtarı bulunamadı.');
  const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw httpError(401, 'Oturum imzası doğrulanamadı.');
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== 'https://securetoken.google.com/' + projectId) throw httpError(401, 'Oturum bu kuruma ait değil.');
  if (!payload.sub || typeof payload.sub !== 'string') throw httpError(401, 'Oturum kimliği eksik.');
  if (!(payload.exp > now) || payload.iat > now + 300 || (payload.auth_time && payload.auth_time > now + 300)) throw httpError(401, 'Oturum süresi dolmuş. Sayfayı yenileyip tekrar deneyin.');
  if (!payload.email) throw httpError(403, 'Hesapta e-posta bilgisi yok.');
  return payload;
}

async function authorize(request, env) {
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_DB_URL) throw httpError(500, 'Servis yapılandırılmamış (FIREBASE_PROJECT_ID / FIREBASE_DB_URL).');
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) throw httpError(401, 'Giriş yapılmamış.');
  const token = m[1].trim();
  const claims = await verifyIdToken(token, env.FIREBASE_PROJECT_ID);
  const uid = claims.sub, email = String(claims.email).toLowerCase();
  const cached = staffCache.get(uid);
  if (cached && cached.exp > Date.now()) { if (!cached.ok) throw httpError(403, 'Bu işlem yalnızca aktif TTO personeline açıktır.'); return {uid, email, name: cached.name}; }
  // Personel kaydını kullanıcının kendi oturumuyla okur (güvenlik kuralları bunu yalnızca kendi kaydı için izin verir)
  const ek = email.replace(/\./g, ',');
  const url = String(env.FIREBASE_DB_URL).replace(/\/+$/, '') + '/staff/' + encodeURIComponent(ek) + '.json?auth=' + encodeURIComponent(token);
  const r = await fetch(url);
  if (r.status === 401 || r.status === 403) throw httpError(403, 'Bu işlem yalnızca aktif TTO personeline açıktır.');
  if (!r.ok) throw httpError(503, 'Personel kaydı kontrol edilemedi.');
  const rec = await r.json();
  const ok = !!(rec && rec.active === true && rec.uid === uid);
  staffCache.set(uid, {ok, name: rec && rec.name, exp: Date.now() + 5 * 60 * 1000});
  if (!ok) throw httpError(403, 'Bu işlem yalnızca aktif TTO personeline açıktır.');
  return {uid, email, name: rec.name};
}

function rateLimit(uid) {
  const now = Date.now(); const xs = (rateMap.get(uid) || []).filter(t => t > now - RATE.windowMs);
  if (xs.length >= RATE.max) throw httpError(429, 'Kısa sürede çok fazla tarama yapıldı. Birkaç dakika sonra tekrar deneyin.');
  xs.push(now); rateMap.set(uid, xs);
}

// ---------------------------------------------------------------- Terimler
export function normalize(text) {
  return (String(text || '').replace(/İ/g, 'i').toLocaleLowerCase('tr').replace(/ı/g, 'i').match(/[\p{L}\p{N}]+/gu) || []).join(' ');
}
export function cleanTerms(input) {
  if (!Array.isArray(input)) throw httpError(400, 'Terim listesi gerekli.');
  const terms = [...new Set(input.slice(0, 200).map(t => normalize(t).slice(0, 100).trim()))].filter(t => t.length >= 3);
  if (!terms.length) throw httpError(400, 'Tarama için en az bir teknik anahtar kelime girin.');
  if (terms.length > MAX_TERMS) throw httpError(400, 'Otomatik tarama için en fazla ' + MAX_TERMS + ' farklı anahtar ifade girin.');
  return terms;
}

// ---------------------------------------------------------------- EPO OPS
async function epoAccessToken(env) {
  if (epoToken.value && epoToken.exp > Date.now() + 30000) return epoToken.value;
  const basic = btoa(env.EPO_OPS_KEY + ':' + env.EPO_OPS_SECRET);
  const r = await fetch(OPS + '/auth/accesstoken', {method: 'POST', headers: {'Authorization': 'Basic ' + basic, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'grant_type=client_credentials'});
  if (!r.ok) { const e = new Error('EPO kimlik doğrulaması başarısız'); e.http = r.status; throw e; }
  const d = await r.json();
  epoToken = {value: d.access_token, exp: Date.now() + (parseInt(d.expires_in, 10) || 1200) * 1000};
  return epoToken.value;
}

// JSON (BadgerFish) yardımcıları: {"$": "metin", "@attr": "değer"}; tekil/çoğul düğümler
const arr = x => Array.isArray(x) ? x : (x == null ? [] : [x]);
function text(x) {
  if (x == null) return '';
  if (typeof x === 'string' || typeof x === 'number') return String(x);
  if (Array.isArray(x)) return x.map(text).filter(Boolean).join(' ');
  if (typeof x === 'object') { if ('$' in x) return String(x.$); return Object.entries(x).filter(([k]) => !k.startsWith('@')).map(([, v]) => text(v)).filter(Boolean).join(' '); }
  return '';
}
function findAll(node, key, out = []) {
  if (Array.isArray(node)) node.forEach(n => findAll(n, key, out));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { if (k === key || k.endsWith(':' + key)) arr(v).forEach(x => out.push(x)); else findAll(v, key, out); }
  return out;
}
const child = (node, key) => node ? (node[key] ?? Object.entries(node).find(([k]) => k.endsWith(':' + key))?.[1]) : undefined;
function localized(nodes) { nodes = arr(nodes); return nodes.find(n => n && n['@lang'] === 'en') || nodes[0]; }
function parties(biblio, role) {
  const nodes = findAll(child(biblio, 'parties'), role);
  const docdb = nodes.filter(n => n['@data-format'] === 'docdb').map(n => text(child(child(n, role + '-name'), 'name')).replace(/\s+/g, ' ').trim());
  const all = nodes.map(n => text(child(child(n, role + '-name'), 'name')).replace(/\s+/g, ' ').trim());
  return [...new Set((docdb.length ? docdb : all).filter(Boolean))].slice(0, 25);
}
function makeDocument(number, title, abstract, inventors, applicants, date, family) {
  number = String(number || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{2}\d[A-Z0-9]{3,30}$/.test(number) || !String(title || '').trim()) return null;
  date = String(date || ''); if (/^\d{8}$/.test(date)) date = date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6);
  return {number, title: String(title).trim().slice(0, 1000), abstract: String(abstract || '').trim().slice(0, 8000), inventors, applicants,
    date: String(date || ''), family: String(family || ''), sources: [EPO], url: 'https://patents.google.com/patent/' + number};
}
export function parseOps(data) {
  const docs = findAll(data, 'exchange-document');
  if (!docs.length && !findAll(data, 'biblio-search').length) throw new Error('EPO yanıtında arama verisi bulunamadı.');
  const out = [];
  for (const doc of docs) {
    const biblio = child(doc, 'bibliographic-data'); if (!biblio) continue;
    const ids = arr(child(child(biblio, 'publication-reference'), 'document-id'));
    const ref = ids.find(d => d['@document-id-type'] === 'docdb') || ids[0] || {};
    const number = (doc['@country'] || text(ref.country)) + (doc['@doc-number'] || text(ref['doc-number'])) + (doc['@kind'] || text(ref.kind));
    const absNode = localized(child(doc, 'abstract'));
    const item = makeDocument(number, text(localized(child(biblio, 'invention-title'))), absNode ? text(child(absNode, 'p') ?? absNode) : '',
      parties(biblio, 'inventor'), parties(biblio, 'applicant'), text(ref.date), doc['@family-id'] || '');
    if (item) out.push(item);
  }
  return out;
}

async function scanEpo(terms, env) {
  const token = await epoAccessToken(env);
  const results = [], failures = [];
  const queries = []; for (let i = 0; i < terms.length; i += 4) queries.push(terms.slice(i, i + 4).map(t => `ta="${t}"`).join(' or '));
  for (const q of queries) {
    let r;
    try {
      r = await fetch(OPS + '/rest-services/published-data/search/biblio?q=' + encodeURIComponent(q), {headers: {'Authorization': 'Bearer ' + token, 'Accept': 'application/json', 'X-OPS-Range': '1-' + PER_QUERY}});
    } catch { failures.push('Bağlantı kurulamadı'); break; }
    if (r.status === 404) continue;     // OPS sonuçsuz sorguda 404 döndürür; hata değildir
    if (!r.ok) { failures.push('HTTP ' + r.status); if ([401, 403, 429, 503].includes(r.status)) break; continue; }
    try { results.push(...parseOps(await r.json())); } catch { failures.push('Yanıt okunamadı'); }
  }
  return {results, failures};
}

export function rank(documents, terms, kind) {
  const byNumber = new Map();
  for (const d of documents) {
    const saved = byNumber.get(d.number);
    if (!saved) { byNumber.set(d.number, {...d}); continue; }
    saved.sources = [...new Set([...saved.sources, ...d.sources])];
    for (const k of ['abstract', 'inventors', 'applicants', 'date', 'family']) if (!saved[k] || (Array.isArray(saved[k]) && !saved[k].length)) saved[k] = d[k];
  }
  const docs = [...byNumber.values()];
  for (const d of docs) {
    const title = ' ' + normalize(d.title) + ' ', abs = ' ' + normalize(d.abstract) + ' ';
    d.matches = terms.filter(t => title.includes(' ' + t + ' ') || abs.includes(' ' + t + ' '));
    d.score = d.matches.reduce((s, t) => s + (title.includes(' ' + t + ' ') ? 3 : 1), 0);
    d.utility = UTILITY.test(d.number);
  }
  const key = d => [d.score > 0 ? 1 : 0, (kind === 'faydali' && d.utility) ? 1 : 0, d.score, d.abstract ? 1 : 0, d.date, d.number];
  docs.sort((a, b) => { const A = key(a), B = key(b); for (let i = 0; i < A.length; i++) { if (A[i] < B[i]) return 1; if (A[i] > B[i]) return -1; } return 0; });
  const selected = [], seen = new Set();
  for (const d of docs) {
    if (!d.score) continue;
    const k = d.family || d.number; if (seen.has(k)) continue;
    seen.add(k); selected.push(d); if (selected.length === LIMIT) break;
  }
  return selected;
}

async function scan(terms, kind, env) {
  let epoStatus, docs = [];
  if (!(env.EPO_OPS_KEY && env.EPO_OPS_SECRET)) epoStatus = {source: EPO, status: 'Yapılandırma gerekli', count: 0};
  else {
    try {
      const {results, failures} = await scanEpo(terms, env);
      const count = new Set(results.map(d => d.number)).size;
      epoStatus = {source: EPO, status: failures.length ? (count ? 'Kısmi sonuç' : 'Tarama tamamlanamadı') + ' · ' + [...new Set(failures)].join(', ') : 'Tarandı', count};
      docs = results;
    } catch (e) {
      epoStatus = {source: EPO, status: 'Kaynak hatası' + (e.http ? ' (HTTP ' + e.http + ')' : ''), count: 0};
    }
  }
  return {terms, sources: [epoStatus,
    {source: 'WIPO PATENTSCOPE', status: 'Web arayüzü otomatik sorguya kapalı', count: 0},
    {source: 'TÜRKPATENT', status: 'Doğrudan bağlantı yok — hazır sorguları kullanın', count: 0},
    {source: 'USPTO Patent Public Search', status: 'Doğrudan bağlantı yok — hazır sorguları kullanın', count: 0}],
    documents: rank(docs, terms, kind)};
}
