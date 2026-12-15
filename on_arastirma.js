// ============================================================
// TTO TAKİP · ÖN ARAŞTIRMA MODÜLÜ (patent / faydalı model / tasarım / marka)
// ------------------------------------------------------------
// TTO Arama Arşivi uygulamasının TTO Takip'e taşınmış hâli.
// Veriler: internal/{dosyaId}/arastirma  → yalnızca aktif TTO personeli okur/yazar
// (database.rules.json'daki mevcut "internal" kuralı; buluşçular göremez).
//
//   strategy  : arama stratejisi (terimler, sınıflar, teknik özet)
//   runs      : tarama günlüğü (kaynak, sorgu, sonuç sayısı, not)
//   hits      : incelenen belgeler (X / Y / A ya da marka benzerliği)
//   scans     : otomatik tarama sonuçları (EPO OPS ara servisi)
//   eval      : değerlendirme (ölçüt bazında + genel öneri)
//   events    : etkinlik kaydı
// ============================================================

const OA_STATUS = {
  acik:     {label:'Açık',         cls:'bg-slate-100 text-slate-700',     icon:'fa-folder-open',        bar:'#94a3b8'},
  inceleme: {label:'İncelemede',   cls:'bg-blue-100 text-blue-700',       icon:'fa-magnifying-glass',   bar:'#3b82f6'},
  rapor:    {label:'Rapor hazır',  cls:'bg-emerald-100 text-emerald-700', icon:'fa-file-circle-check',  bar:'#10b981'},
  kapali:   {label:'Kapatıldı',    cls:'bg-slate-200 text-slate-500',     icon:'fa-box-archive',        bar:'#64748b'}
};
const OA_CATS = {
  X: {label:'X', long:'Tek başına yeniliği / buluş basamağını etkileyebilir', cls:'bg-red-100 text-red-700 ring-1 ring-red-200'},
  Y: {label:'Y', long:'Başka bir belgeyle birlikte buluş basamağını etkileyebilir', cls:'bg-amber-100 text-amber-800 ring-1 ring-amber-200'},
  A: {label:'A', long:'Genel teknik durum (arka plan)', cls:'bg-slate-100 text-slate-600 ring-1 ring-slate-200'}
};
const OA_MARK_CATS = {
  yuksek: {label:'Yüksek', long:'Yüksek benzerlik', cls:'bg-red-100 text-red-700 ring-1 ring-red-200'},
  orta:   {label:'Orta',   long:'Orta benzerlik',   cls:'bg-amber-100 text-amber-800 ring-1 ring-amber-200'},
  dusuk:  {label:'Düşük',  long:'Düşük benzerlik',  cls:'bg-slate-100 text-slate-600 ring-1 ring-slate-200'}
};
const OA_CAT_ORDER = {X:0, Y:1, A:2, yuksek:0, orta:1, dusuk:2};
const OA_VERDICT = {
  uygun:       {label:'Uygun görünüyor',  cls:'bg-emerald-100 text-emerald-700'},
  supheli:     {label:'Şüpheli / riskli', cls:'bg-amber-100 text-amber-800'},
  uygun_degil: {label:'Uygun görünmüyor', cls:'bg-red-100 text-red-700'}
};
const OA_IPC = /^[A-H]\d{2}[A-Z](\d{1,4}\/\d{1,6})?$/;
const OA_SCAN_KEEP = 5;          // saklanan otomatik tarama sayısı
const OA_DEFAULT_DAYS = 15;      // ön araştırma için varsayılan hedef süre (gün)

// ---------- yardımcılar ----------
function oaRec(fid){ return ((S.internal||{})[fid]||{}).arastirma || null; }
function oaBase(fid){ return 'internal/'+fid+'/arastirma'; }
function oaKind(f){ return f.type==='marka' ? 'marka' : (f.type==='tasarim' ? 'tasarim' : 'patent'); }
function oaArr(x){ return Array.isArray(x) ? x.filter(v=>v!=null) : (x && typeof x==='object' ? Object.keys(x).sort((a,b)=>(+a)-(+b)).map(k=>x[k]).filter(v=>v!=null) : []); }
function oaList(obj){ return Object.entries(obj||{}).filter(([,v])=>v).map(([id,v])=>({id, ...v})); }
function oaWords(v){ return [...new Set(String(v||'').split(/[,;\n]/).map(t=>t.trim()).filter(Boolean))]; }
function oaLines(v){ return String(v||'').split('\n').map(t=>t.replace(/^\s*[-•*\d.)]+\s*/,'').trim()).filter(Boolean); }
function oaClass(c){ return String(c||'').replace(/\s+/g,'').toUpperCase(); }
function oaNorm(n){ return String(n||'').toUpperCase().replace(/[^A-Z0-9]/g,''); }
function oaPlain(o){ return JSON.parse(JSON.stringify(o, (k,v)=>v===undefined?null:v)); }
function oaPhrase(t){ t=String(t).replace(/"/g,'').trim(); return /[\s\-\/]/.test(t) ? `"${t}"` : t; }
function oaQS(pairs){ const p=new URLSearchParams(); (Array.isArray(pairs)?pairs:Object.entries(pairs)).forEach(([k,v])=>p.append(k,v)); return p.toString(); }
function oaMe(){ return (S.me && S.me.name) || S.user.email; }
function oaStaffList(){ return list(S.staff).filter(s=>s.active).sort((a,b)=>String(a.name).localeCompare(String(b.name),'tr')); }
function oaTargetDays(){ const d = parseInt((S.settings||{}).oaDays,10); return d>0 ? d : OA_DEFAULT_DAYS; }
function oaAddDays(s, n){ const d=toDate(s); d.setDate(d.getDate()+n); return dStr(d); }
function oaSafeUrl(u){ u=String(u||'').trim(); return /^https:\/\/[^\s"'<>\\]+$/i.test(u) ? u : ''; }
function oaLink(url, text){ const u=oaSafeUrl(url); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline">${text}</a>` : text; }
function oaAutoUrl(number){ const n=oaNorm(number); return /^[A-Z]{2}\d[A-Z0-9]{3,30}$/.test(n) ? 'https://patents.google.com/patent/'+n : ''; }
function oaCatsFor(f){ return oaKind(f)==='marka' ? OA_MARK_CATS : OA_CATS; }
function oaCatChip(f, c){ const C=oaCatsFor(f)[c]; return C ? `<span class="chip ${C.cls} !font-bold" title="${esc(C.long)}">${esc(C.label)}</span>` : `<span class="chip bg-white text-slate-400 ring-1 ring-slate-200" title="Değerlendirilmedi">–</span>`; }
function oaStatusChip(st){ const s=OA_STATUS[st]||OA_STATUS.acik; return `<span class="chip ${s.cls}"><i class="fas ${s.icon}"></i>${s.label}</span>`; }

// Türkçe büyük/küçük harf duyarsız normalleştirme (otomatik tarama terimleri)
function oaNormText(t){ return (String(t||'').replace(/İ/g,'i').toLocaleLowerCase('tr').replace(/ı/g,'i').match(/[\p{L}\p{N}]+/gu)||[]).join(' '); }

// ============================================================
// ARAMA STRATEJİSİ ALANLARI
// ============================================================
// [anahtar, etiket, ipucu, satır]
const OA_FIELDS = {
  patent: [
    ['Teknik içerik', [
      ['problem','Çözülmek istenen problem','',3], ['principle','Çalışma prensibi','',3],
      ['features','Yenilikçi olduğu düşünülen 2–5 özellik','Her satıra bir özellik yazın.',4],
      ['purpose','Amaç ve hedef','',2], ['area','Uygulama alanları','',2]]],
    ['Arama terimleri', [
      ['tr','Türkçe anahtar kelimeler','Virgülle ayırın. Örn. ökzetik kafes, çarpışma kutusu',2],
      ['en','İngilizce anahtar kelimeler ve eş anlamlılar','Virgülle ayırın. Sorgular ve otomatik tarama en çok bu alanı kullanır.',3],
      ['classes','IPC / CPC kodları','Virgülle ayırın. Yalnız sınıf kodu yazın, örn. B60R 19/34, F16F 7/12',1]]],
    ['Kişiler', [
      ['inventors','Buluşçular (buluşçu sorguları için)','Virgülle ayırın; unvanlar sorgudan otomatik çıkarılır.',1],
      ['owner','Başvuru sahibi / birim','',1]]]
  ],
  tasarim: [
    ['Tasarım bilgileri', [
      ['features','Tasarımın ayırt edici görsel özellikleri','Her satıra bir özellik yazın (biçim, çizgi, renk, doku, malzeme).',4],
      ['area','Ürün ve kullanım alanı','',2]]],
    ['Arama terimleri', [
      ['tr','Türkçe ürün adı ve terimler','Virgülle ayırın.',2],
      ['en','İngilizce ürün adı ve terimler','Virgülle ayırın. Uluslararası veri tabanları İngilizce terimle daha iyi sonuç verir.',2],
      ['classes','Locarno sınıfı','Örn. 06-01, 12-16',1]]],
    ['Kişiler', [['inventors','Tasarımcılar','Virgülle ayırın.',1], ['owner','Başvuru sahibi','',1]]]
  ],
  marka: [
    ['Marka bilgileri', [
      ['variants','Yazım ve ses benzerleri','Virgülle ayırın. Örn. InnoLab, Inno Lab, İnolab',2],
      ['classes','Nice sınıfları','Virgülle ayırın. Örn. 9, 41, 42',1],
      ['area','Mal ve hizmetler','',3], ['owner','Başvuru sahibi','',1]]]
  ]
};
function oaFieldLabel(kind, key){ for (const [,fs] of OA_FIELDS[kind]) for (const x of fs) if (x[0]===key) return x[1]; return key; }

// ============================================================
// ARAMA MOTORLARI (arama_motorlari.py'nin JavaScript karşılığı)
// ============================================================
function oaTerms(st, f){
  return {
    en: oaWords(st.en).slice(0,10), tr: oaWords(st.tr).slice(0,10),
    classes: oaWords(st.classes).map(oaClass).filter(c=>OA_IPC.test(c)).slice(0,8),
    inventors: [...new Set(oaWords(st.inventors).map(n=>plainName(n).trim()).filter(n=>n.length>2))].slice(0,3),
    title: String(f.title||'').trim()
  };
}
const oaQ = (label, text, url) => ({label, text, url:url||null});

function oaEspacenet(t){
  const url = s => 'https://worldwide.espacenet.com/patent/search?q='+encodeURIComponent(s);
  const out=[], en=t.en;
  if (en.length) {
    const broad = en.map(x=>'ta='+oaPhrase(x)).join(' OR ');
    out.push(oaQ('Geniş · İngilizce terimler başlık+özette', broad, url(broad)));
    if (en.length>=2) { const n=`ta=${oaPhrase(en[0])} AND ta=${oaPhrase(en[1])}`; out.push(oaQ('Dar · ilk iki terim birlikte', n, url(n))); }
  }
  if (t.classes.length) {
    const cls = t.classes.map(c=>`cpc=${c} OR ipc=${c}`).join(' OR ');
    out.push(oaQ('Sınıf · IPC/CPC', cls, url(cls)));
    if (en.length) { const combo = `(${en.slice(0,4).map(x=>'ta='+oaPhrase(x)).join(' OR ')}) AND (${cls})`; out.push(oaQ('Terim + sınıf kesişimi', combo, url(combo))); }
  }
  t.inventors.forEach(n => { const s='in='+oaPhrase(n); out.push(oaQ('Buluşçu · '+n, s, url(s))); });
  if (!out.length && t.title) out.push(oaQ('Başlık', t.title, url(t.title)));
  return out;
}
function oaGoogle(t){
  const base='https://patents.google.com/?', group = xs => '('+xs.map(oaPhrase).join(' OR ')+')';
  const out=[], en=t.en, tr=t.tr;
  if (en.length) {
    const broad=group(en);
    out.push(oaQ('Geniş · İngilizce terimler', broad, base+oaQS({q:broad})));
    if (en.length>=2) { const pairs=[['q',group([en[0]])],['q',group([en[1]])]]; out.push(oaQ('Dar · ilk iki terim birlikte', pairs.map(p=>p[1]).join(' AND '), base+oaQS(pairs))); }
    out.push(oaQ('Patent + patent dışı literatür', broad, base+oaQS({q:broad})+'&scholar'));
  }
  if (tr.length) { const s=group(tr); out.push(oaQ('Türkçe terimler · TR yayınları', s, base+oaQS({q:s, country:'TR'}))); }
  t.inventors.forEach(n => out.push(oaQ('Buluşçu · '+n, n, base+oaQS({inventor:n}))));
  if (!out.length && t.title) out.push(oaQ('Başlık', t.title, base+oaQS({q:t.title})));
  return out;
}
function oaPatentscope(t){
  const url = s => 'https://patentscope.wipo.int/search/en/result.jsf?'+oaQS({query:s});
  const out=[], en=t.en;
  if (en.length) {
    const broad='FP:('+en.map(oaPhrase).join(' OR ')+')'; out.push(oaQ('Geniş · ön sayfa (başlık, özet)', broad, url(broad)));
    if (en.length>=2) { const n=`FP:(${oaPhrase(en[0])}) AND FP:(${oaPhrase(en[1])})`; out.push(oaQ('Dar · ilk iki terim birlikte', n, url(n))); }
    const full='EN_ALL:('+en.slice(0,4).map(oaPhrase).join(' OR ')+')'; out.push(oaQ('Tam metin · ilk dört terim', full, url(full)));
  }
  if (t.classes.length) { const c=t.classes.map(x=>`IC:(${x})`).join(' OR '); out.push(oaQ('Sınıf · IPC', c, url(c))); }
  t.inventors.forEach(n => { const s=`IN:(${oaPhrase(n)})`; out.push(oaQ('Buluşçu · '+n, s, url(s))); });
  if (!out.length && t.title) out.push(oaQ('Başlık', t.title, url(t.title)));
  return out;
}
function oaTurkpatent(t){
  const out=[];
  if (t.title) out.push(oaQ('Buluş başlığı', t.title));
  t.tr.slice(0,4).forEach(x=>out.push(oaQ('Türkçe terim', x)));
  t.classes.forEach(c=>out.push(oaQ('IPC sınıfı', c)));
  t.inventors.forEach(n=>out.push(oaQ('Buluşçu', n)));
  return out;
}
function oaUspto(t){
  const out=[], en=t.en;
  if (en.length) {
    out.push(oaQ('Geniş · İngilizce terimler', en.map(oaPhrase).join(' OR ')));
    if (en.length>=2) out.push(oaQ('Dar · ilk iki terim', `${oaPhrase(en[0])} AND ${oaPhrase(en[1])}`));
    out.push(oaQ('Başlık+özet alanında', '('+en.slice(0,4).map(oaPhrase).join(' OR ')+').ti,ab.'));
  }
  if (t.classes.length) out.push(oaQ('CPC sınıfı', t.classes.map(c=>c+'.cpc.').join(' OR ')));
  t.inventors.forEach(n=>out.push(oaQ('Buluşçu · '+n, oaPhrase(n)+'.in.')));
  return out;
}
function oaScholar(t){
  const url = s => 'https://scholar.google.com/scholar?'+oaQS({q:s});
  const out=[], en=t.en;
  if (en.length) {
    const s=en.slice(0,6).map(oaPhrase).join(' OR '); out.push(oaQ('Google Scholar · İngilizce terimler', s, url(s)));
    if (en.length>=2) { const s2=`${oaPhrase(en[0])} ${oaPhrase(en[1])}`; out.push(oaQ('Google Scholar · ilk iki terim birlikte', s2, url(s2))); }
  }
  if (t.tr.length) {
    const s=t.tr.slice(0,6).map(oaPhrase).join(' OR ');
    out.push(oaQ('Google Scholar · Türkçe terimler', s, url(s)));
    out.push(oaQ('DergiPark · Türkçe terimler', s, 'https://dergipark.org.tr/tr/search?'+oaQS({q:s})));
  }
  return out;
}
// ---------- Tasarım ----------
function oaDesignTerms(st, f){ return {title:String(f.title||'').trim(), tr:oaWords(st.tr).slice(0,6), en:oaWords(st.en).slice(0,6), loc:oaWords(st.classes).slice(0,6)}; }
function oaTpDesign(st, f){ const t=oaDesignTerms(st,f), out=[]; if (t.title) out.push(oaQ('Ürün adı', t.title)); t.tr.forEach(x=>out.push(oaQ('Türkçe terim', x))); t.loc.forEach(c=>out.push(oaQ('Locarno sınıfı', c))); return out; }
function oaGdd(st, f){ const t=oaDesignTerms(st,f), out=[]; t.en.forEach(x=>out.push(oaQ('Ürün terimi (İngilizce)', x))); t.loc.forEach(c=>out.push(oaQ('Locarno sınıfı', c))); if (!out.length && t.title) out.push(oaQ('Ürün adı', t.title)); return out; }
function oaDsview(st, f){ const t=oaDesignTerms(st,f), out=[]; t.en.slice(0,4).forEach(x=>out.push(oaQ('Ürün göstergesi (İngilizce)', x))); t.loc.forEach(c=>out.push(oaQ('Locarno sınıfı', c))); return out; }
function oaGoogleDesign(st, f){ const t=oaDesignTerms(st,f), out=[]; if (t.en.length) { const s='('+t.en.map(oaPhrase).join(' OR ')+')'; out.push(oaQ('İngilizce terimler (tasarım patentleri dahil)', s, 'https://patents.google.com/?'+oaQS({q:s}))); } return out; }
function oaImageSearch(st, f){ const t=oaDesignTerms(st,f), out=[]; [...t.tr.slice(0,2), ...t.en.slice(0,2)].forEach(x=>out.push(oaQ('Görsel arama · '+x, x, 'https://www.google.com/search?'+oaQS({tbm:'isch', q:x})))); return out; }
// ---------- Marka ----------
function oaMarkTerms(st, f){ return [String(f.title||'').trim(), ...oaWords(st.variants)].filter(Boolean); }
function oaTpMark(st, f){ return [...oaMarkTerms(st,f).map(x=>oaQ('Marka adı / benzer yazım', x)), ...oaWords(st.classes).map(c=>oaQ('Nice sınıfı', c))]; }
function oaWipoMark(st, f){ return [...oaMarkTerms(st,f).map(x=>oaQ('Marka adı / benzer yazım', x)), ...oaWords(st.classes).map(c=>oaQ('Nice sınıfı', c))]; }
function oaTmview(st, f){ return oaMarkTerms(st,f).map(x=>oaQ('Marka adı / benzer yazım', x)); }
function oaUsptoMark(st, f){ return oaMarkTerms(st,f).map(x=>oaQ('Marka adı / benzer yazım', x, 'https://tmsearch.uspto.gov/search/search-results?'+oaQS({q:x}))); }

const OA_ENGINES = {
  patent: [
    {name:'Espacenet', org:'Avrupa Patent Ofisi (EPO)', home:'https://worldwide.espacenet.com/', direct:true, build:(st,f)=>oaEspacenet(oaTerms(st,f)),
     note:'Aile, sınıflandırma ve benzer doküman kontrolü için ana kaynak. ta = başlık+özet, cpc/ipc = sınıf, in = buluşçu.'},
    {name:'Google Patents', org:'Google', home:'https://patents.google.com/', direct:true, build:(st,f)=>oaGoogle(oaTerms(st,f)),
     note:'Tam metin ve çok dilli arama. Sol panelden tarih, ülke ve tür filtreleri eklenebilir.'},
    {name:'WIPO PATENTSCOPE', org:'Dünya Fikri Mülkiyet Örgütü', home:'https://patentscope.wipo.int/search/en/search.jsf', direct:true, build:(st,f)=>oaPatentscope(oaTerms(st,f)),
     note:'PCT (WO) başvuruları ve ulusal koleksiyonlar. FP = ön sayfa, IC = IPC, IN = buluşçu.'},
    {name:'TÜRKPATENT', org:'Türk Patent ve Marka Kurumu', home:'https://patent.turkpatent.gov.tr/', direct:false, build:(st,f)=>oaTurkpatent(oaTerms(st,f)),
     note:'Doğrudan sorgu bağlantısı yok. Terimi kopyalayıp araştırma ekranındaki ilgili alana yapıştırın; patent ve faydalı modeli ayrı kontrol edin.'},
    {name:'USPTO', org:'ABD Patent ve Marka Ofisi', home:'https://ppubs.uspto.gov/pubwebapp/', direct:false, build:(st,f)=>oaUspto(oaTerms(st,f)),
     note:'Patent Public Search kayıtlı kullanıcı girişi ister. Sorguyu Advanced Search alanına yapıştırın. .ti. başlık, .ab. özet, .clm. istem, .in. buluşçu.'},
    {name:'Patent dışı literatür', org:'Google Scholar · DergiPark', home:'https://scholar.google.com/', direct:true, build:(st,f)=>oaScholar(oaTerms(st,f)),
     note:'Makale, tez ve bildiriler yeniliği etkileyebilir; patent taramasına ek olarak kontrol edin.'}
  ],
  tasarim: [
    {name:'TÜRKPATENT Tasarım', org:'Türk Patent ve Marka Kurumu', home:'https://www.turkpatent.gov.tr/research', direct:false, build:oaTpDesign,
     note:'Tasarım araştırmasında ürün adı ve Locarno sınıfını ayrı ayrı deneyin; görselleri tek tek inceleyin.'},
    {name:'WIPO Global Design Database', org:'WIPO', home:'https://designdb.wipo.int/designdb/en/', direct:false, build:oaGdd,
     note:'Lahey sistemi ve ulusal tasarım koleksiyonları. Locarno sınıfı ve ürün göstergesiyle filtreleyin.'},
    {name:'DesignView', org:'EUIPO · TMDN', home:'https://www.tmdn.org/tmdsview-web/#/dsview', direct:false, build:oaDsview,
     note:'AB ve katılımcı ofislerin tasarımları. Görselle arama özelliği de vardır.'},
    {name:'Google Patents', org:'Google', home:'https://patents.google.com/', direct:true, build:oaGoogleDesign,
     note:'Tasarım patentleri (özellikle ABD) ve benzer ürün tarifnameleri.'},
    {name:'İnternet / görsel arama', org:'Google Görseller', home:'https://images.google.com/', direct:true, build:oaImageSearch,
     note:'Satışta veya yayımlanmış benzer ürünler tasarımın yeniliğini etkileyebilir.'}
  ],
  marka: [
    {name:'TÜRKPATENT Marka', org:'Türk Patent ve Marka Kurumu', home:'https://www.turkpatent.gov.tr/research', direct:false, build:oaTpMark,
     note:'Marka adını ve benzer yazımları ayrı ayrı deneyin; Nice sınıfını sınıf alanına girin.'},
    {name:'WIPO Global Brand Database', org:'WIPO', home:'https://branddb.wipo.int/', direct:false, build:oaWipoMark,
     note:'Uluslararası (Madrid) ve ulusal marka kayıtları. Benzer ses ve görsel aramaları da deneyin.'},
    {name:'TMview', org:'EUIPO · TMDN', home:'https://www.tmdn.org/tmview/#/tmview', direct:false, build:oaTmview,
     note:'AB ve katılımcı ofislerin markaları; görselle arama özelliği de vardır.'},
    {name:'USPTO Trademark Search', org:'USPTO', home:'https://tmsearch.uspto.gov/search/', direct:true, build:oaUsptoMark,
     note:'ABD marka kayıtları.'}
  ]
};
function oaEngines(f, st){ return OA_ENGINES[oaKind(f)].map(e => ({...e, queries:e.build(st||{}, f)})); }
function oaSources(f){ return [...OA_ENGINES[oaKind(f)].map(e=>e.name), 'Diğer']; }

// ============================================================
// KALİTE KONTROL LİSTESİ VE DEĞERLENDİRME ÖLÇÜTLERİ
// ============================================================
function oaChecklist(f, a){
  const k=oaKind(f), st=a.strategy||{}, runs=oaList(a.runs), hits=oaList(a.hits), ev=a.eval||{};
  const src = new Set(runs.map(r=>r.source)); const nSrc=[...src].filter(s=>s && s!=='Diğer').length;
  const items = [];
  if (k==='patent') {
    items.push(['Arama terimleri tanımlandı (en az 3 İngilizce terim)', oaWords(st.en).length>=3]);
    items.push(['IPC/CPC sınıfı belirlendi', oaTerms(st,f).classes.length>0]);
    items.push(['En az 3 farklı kaynakta tarama kaydı', nSrc>=3]);
    items.push(['TÜRKPATENT kontrol edildi (patent + faydalı model)', src.has('TÜRKPATENT')]);
    items.push(['Espacenet ile aile ve sınıf kontrolü', src.has('Espacenet')]);
    items.push(['Patent dışı literatür tarandı', src.has('Patent dışı literatür')]);
  } else if (k==='tasarim') {
    items.push(['Ürün terimleri ve Locarno sınıfı tanımlandı', oaWords(st.tr).length+oaWords(st.en).length>0 && oaWords(st.classes).length>0]);
    items.push(['TÜRKPATENT Tasarım kontrol edildi', src.has('TÜRKPATENT Tasarım')]);
    items.push(['Uluslararası tasarım veri tabanı tarandı', src.has('WIPO Global Design Database') || src.has('DesignView')]);
    items.push(['İnternette benzer ürün kontrolü', src.has('İnternet / görsel arama')]);
  } else {
    items.push(['Benzer yazımlar ve Nice sınıfları tanımlandı', oaWords(st.variants).length>0 && oaWords(st.classes).length>0]);
    items.push(['TÜRKPATENT Marka kontrol edildi', src.has('TÜRKPATENT Marka')]);
    items.push(['Uluslararası marka veri tabanı tarandı', src.has('WIPO Global Brand Database') || src.has('TMview')]);
  }
  items.push(['İncelenen belgeler kategorize edildi', (hits.length>0 || runs.length>0) && hits.every(h=>h.category)]);
  items.push(['Değerlendirme ve sonuç önerisi yazıldı', !!ev.overall && !!String(ev.text||'').trim()]);
  return items;
}
function oaProgress(f, a){ const c=oaChecklist(f,a); return Math.round(c.filter(x=>x[1]).length/c.length*100); }
function oaCriteria(f){
  if (f.type==='marka') return [['distinct','Ayırt edicilik (mutlak ret nedenleri)'],['confusion','Önceki markalarla karıştırılma ihtimali (nispi ret)']];
  if (f.type==='tasarim') return [['novelty','Yenilik'],['distinct','Ayırt edici nitelik']];
  if (f.type==='faydali') return [['novelty','Yenilik'],['industrial','Sanayiye uygulanabilirlik']];
  return [['novelty','Yenilik'],['inventive','Buluş basamağı'],['industrial','Sanayiye uygulanabilirlik']];
}
function oaOverallOpts(f){
  const k=oaKind(f);
  if (k==='marka') return {basvur:'Başvuru yapılması önerilir', daralt:'Mal/hizmet listesi daraltılarak başvuru önerilir', onerilmez:'Başvuru önerilmez'};
  if (k==='tasarim') return {basvur:'Başvuru yapılması önerilir', gelistir:'Tasarımın farklılaştırılması ve yeniden değerlendirilmesi önerilir', onerilmez:'Başvuru önerilmez'};
  const o = {basvur:'Başvuru yapılması önerilir', daralt:'Kapsam daraltılarak / istemler yeniden kurgulanarak başvuru önerilir'};
  if (f.type==='patent') o.fm = 'Patent yerine faydalı model başvurusu önerilir';
  return {...o, gelistir:'Buluşun geliştirilmesi ve yeniden değerlendirilmesi önerilir', onerilmez:'Başvuru önerilmez'};
}
function oaOverallCls(k){ return {basvur:'bg-emerald-100 text-emerald-700', daralt:'bg-blue-100 text-blue-700', fm:'bg-cyan-100 text-cyan-700', gelistir:'bg-amber-100 text-amber-800', onerilmez:'bg-red-100 text-red-700'}[k]||'bg-slate-100 text-slate-600'; }

// ============================================================
// VERİ İŞLEMLERİ
// ============================================================
async function oaUpdate(fid, changes, action){
  const upd = {...changes, updatedAt:Date.now(), updatedByName:oaMe()};
  if (action) upd['events/'+B.newKey('internal')] = {at:Date.now(), byName:oaMe(), action};
  await B.update(oaBase(fid), oaPlain(upd));
}
async function oaSeedStrategy(fid){
  const f = S.files[fid]; const st = {inventors: inventorsOf(f).map(p=>p.name).join(', '), owner: f.owner||setting().ownerDefault||''};
  let form = null; try { form = await B.get('forms/'+fid); } catch(e){ console.warn(e); }
  if (form) {
    if (form.keywords) st.tr = oaWords(form.keywords).join(', ');
    if (form.q3) st.problem = form.q3;
    if (form.q2) st.area = form.q2;
    const units = oaArr(form.units).filter(u=>u && u.name && (u.isNew||u.critical));
    if (units.length) st.features = units.map(u=>u.name+(u.func?' — '+u.func:'')).join('\n');
    else if (form.q4) st.features = form.q4;
    const c = form.commercial||{}; if (c.amac) st.purpose = c.amac;
    st.principle = c.ozet || f.summary || '';
  } else if (f.summary) st.principle = f.summary;
  return st;
}
async function oaStart(fid, open){
  const f = S.files[fid]; if (!f || !isStaff()) return;
  if (oaRec(fid)) return open!==false && oaOpen(fid);
  try {
    const strategy = await oaSeedStrategy(fid);
    const assigneeEk = f.responsible || S.user.ek; const st = S.staff[assigneeEk];
    const rec = {status:'inceleme', assignee:assigneeEk, assigneeName:(st&&st.name)||f.responsibleName||oaMe(), due:oaAddDays(today(), oaTargetDays()),
      startedAt:Date.now(), startedByName:oaMe(), updatedAt:Date.now(), updatedByName:oaMe(), strategy,
      events:{[B.newKey('internal')]:{at:Date.now(), byName:oaMe(), action:'Ön araştırma başlatıldı'+(Object.keys(strategy).length>2?' (strateji Buluş Bildirim Formundan dolduruldu)':'')}}};
    await B.set(oaBase(fid), oaPlain(rec));
    S.internal[fid] = {...(S.internal[fid]||{}), arastirma:rec}; // dinleyici gelmeden önce aç
    toast('Ön araştırma başlatıldı.','success');
    if (open!==false) oaOpen(fid, 'strateji');
  } catch(e){ toast('Başlatılamadı: '+errMsg(e),'error'); }
}

// ============================================================
// DOSYA AYRINTISINDAKİ BÖLÜM, LİSTE ÇİPİ, SÜRE, GENEL BAKIŞ KARTI
// ============================================================
function oaSectionHtml(fid){
  const f=S.files[fid], a=oaRec(fid);
  if (!a) return `<div class="rounded-xl border border-dashed border-violet-200 bg-violet-50/40 p-3">
    <p class="text-xs text-slate-600 mb-2.5">Bu dosya için henüz ön araştırma (yenilik / benzerlik taraması) başlatılmadı. Arama stratejisi Buluş Bildirim Formundan otomatik doldurulur.</p>
    <button onclick="oaStart('${fid}')" class="btn btn-p !py-1.5 text-xs !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-magnifying-glass-chart"></i> Ön araştırmayı başlat</button></div>`;
  const hits=oaList(a.hits), runs=oaList(a.runs), pr=oaProgress(f,a), ev=a.eval||{};
  const cnt = c => hits.filter(h=>h.category===c).length;
  const cats = oaKind(f)==='marka' ? ['yuksek','orta','dusuk'] : ['X','Y','A'];
  const ov = ev.overall ? oaOverallOpts(f)[ev.overall] : '';
  return `<div class="rounded-xl border border-violet-100 bg-violet-50/40 p-3">
    <div class="flex items-center justify-between gap-2 mb-2">${oaStatusChip(a.status)}<span class="text-[11px] text-slate-500">${esc(a.assigneeName||'')}${a.due&&['acik','inceleme'].includes(a.status)?' · '+dueChip(a.due):''}</span></div>
    <div class="flex items-center justify-between text-[11px] text-slate-500 mb-1"><span>Kontrol listesi</span><span>%${pr}</span></div>
    <div class="h-1.5 bg-white rounded-full overflow-hidden mb-2.5"><div class="h-full rounded-full ${pr>=100?'bg-emerald-500':'bg-violet-500'}" style="width:${pr}%"></div></div>
    <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 mb-2.5"><span><b>${runs.length}</b> tarama</span><span class="text-slate-300">·</span><span><b>${hits.length}</b> belge</span>${cats.map(c=>cnt(c)?`<span class="ml-1">${oaCatChip(f,c)} ${cnt(c)}</span>`:'').join('')}</div>
    ${ov?`<div class="mb-2.5"><span class="chip ${oaOverallCls(ev.overall)} !whitespace-normal !rounded-md !text-left">${esc(ov)}</span></div>`:''}
    <div class="flex flex-wrap gap-1.5"><button onclick="oaOpen('${fid}')" class="btn btn-p !py-1.5 text-xs !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-magnifying-glass-chart"></i> Çalışma alanını aç</button>
      <button onclick="oaOpen('${fid}','rapor')" class="btn btn-s !py-1.5 text-xs"><i class="fas fa-file-lines"></i> Rapor</button></div>
  </div>`;
}
function oaChip(f){
  const a = oaRec(f.id);
  if (!a) return ['basvuru','on_inceleme'].includes(f.stage) ? ' <span class="chip bg-violet-50 text-violet-700 ml-1" title="Ön araştırma başlatılmadı"><i class="fas fa-magnifying-glass-chart"></i>Araştırma yok</span>' : '';
  const s = OA_STATUS[a.status]||OA_STATUS.acik;
  const late = ['acik','inceleme'].includes(a.status) && a.due && daysBetween(today(), a.due) < 0;
  return ` <span class="chip ${late?'bg-red-50 text-red-700':s.cls} ml-1" title="Ön araştırma: ${esc(s.label)}"><i class="fas fa-magnifying-glass-chart"></i>${late?'Araştırma gecikti':s.label}</span>`;
}
function oaDeadline(f){
  const a = oaRec(f.id); if (!a || !a.due || !['acik','inceleme'].includes(a.status)) return null;
  return {auto:true, title:'Ön araştırma raporu hedef tarihi', date:a.due, hint:'Sorumlu: '+(a.assigneeName||'—')};
}
function oaDashCard(){
  const fs = list(S.files);
  const withR = fs.filter(f=>oaRec(f.id)).map(f=>({f, a:oaRec(f.id)}));
  const open = withR.filter(x=>['acik','inceleme'].includes(x.a.status));
  const late = open.filter(x=>x.a.due && daysBetween(today(), x.a.due)<0);
  const mine = open.filter(x=>x.a.assignee===S.user.ek);
  const notStarted = fs.filter(f=>['basvuru','on_inceleme'].includes(f.stage) && !oaRec(f.id));
  const rows = [...late, ...mine.filter(x=>!late.includes(x))].slice(0,5);
  return `<div class="card p-5 border-violet-200">
    <div class="flex items-center justify-between mb-3"><h3 class="font-bold"><i class="fas fa-magnifying-glass-chart mr-2 text-violet-600"></i>Ön araştırma</h3><button onclick="goto('arastirma')" class="text-xs text-violet-700 hover:underline">Tümü →</button></div>
    <div class="grid grid-cols-3 gap-2 mb-3 text-center">
      <div class="rounded-lg bg-blue-50 py-2"><div class="text-lg font-bold text-blue-700">${open.length}</div><div class="text-[10px] text-slate-500">Açık</div></div>
      <div class="rounded-lg ${late.length?'bg-red-50':'bg-slate-50'} py-2"><div class="text-lg font-bold ${late.length?'text-red-700':'text-slate-500'}">${late.length}</div><div class="text-[10px] text-slate-500">Geciken</div></div>
      <div class="rounded-lg bg-violet-50 py-2"><div class="text-lg font-bold text-violet-700">${notStarted.length}</div><div class="text-[10px] text-slate-500">Başlatılmadı</div></div>
    </div>
    ${rows.length?`<div class="space-y-1.5">${rows.map(({f,a})=>`<button onclick="oaOpen('${f.id}')" class="w-full text-left p-2 rounded-lg border border-slate-100 hover:bg-slate-50"><div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold truncate">${esc(f.title)}</span>${a.due?dueChip(a.due):''}</div><div class="text-[11px] text-slate-400">${esc(f.ttoNo||'')} · ${esc(a.assigneeName||'')}${a.assignee===S.user.ek?' (siz)':''}</div></button>`).join('')}</div>`
      : (notStarted.length?`<button onclick="S.oaF={...(S.oaF||{}),st:'yok'};goto('arastirma')" class="text-xs text-violet-700 hover:underline">${notStarted.length} dosyada ön araştırma başlatılmadı →</button>`:'<p class="text-xs text-slate-400">Bekleyen ön araştırma yok.</p>')}
  </div>`;
}

// ============================================================
// ÇALIŞMA ALANI (büyük pencere)
// ============================================================
const OA = {fid:null, tab:'ozet', draft:null, dirty:false, sig:'', runDraft:{}, engines:[], scanBusy:false, form:null, scanConfirm:false};
const OA_TABS = [
  ['ozet','fa-gauge','Genel bakış'], ['strateji','fa-chess','Arama stratejisi'], ['motorlar','fa-globe','Arama motorları'],
  ['gunluk','fa-list-check','Tarama günlüğü'], ['otomatik','fa-robot','Otomatik tarama'], ['belgeler','fa-file-lines','İncelenen belgeler'],
  ['degerlendirme','fa-scale-balanced','Değerlendirme'], ['rapor','fa-file-signature','Rapor'], ['etkinlik','fa-clock-rotate-left','Etkinlik kaydı']
];
function oaFreshDraft(a){ const d = JSON.parse(JSON.stringify({strategy:a.strategy||{}, eval:a.eval||{}})); d.eval.c = d.eval.c||{}; return d; }
function oaSig(fid){ const f=S.files[fid]; return JSON.stringify([oaRec(fid), f&&f.title, f&&f.type, f&&f.stage, f&&f.ttoNo]); }
async function oaOpen(fid, tab){
  const f = S.files[fid]; if (!f || !isStaff()) return;
  const a = oaRec(fid); if (!a) return oaStart(fid);
  const ex = S.modalStack.find(m=>m.oa); if (ex) { if (OA.dirty && !confirm('Kaydedilmemiş değişiklikler var. Yine de başka dosyaya geçilsin mi?')) return; OA.dirty=false; closeModal(ex.id); }
  Object.assign(OA, {fid, tab:tab||'ozet', draft:oaFreshDraft(a), dirty:false, sig:oaSig(fid), runDraft:{source:oaSources(f)[0]}, scanBusy:false, form:null, scanConfirm:false});
  openModal('', {wide:true, sticky:true, onClose:()=>{ OA.fid=null; OA.dirty=false; }, refresh:()=>oaOnData()});
  S.modalStack[S.modalStack.length-1].oa = true;
  oaRender();
  try { OA.form = await B.get('forms/'+fid); if (OA.fid===fid && ['strateji','degerlendirme','rapor'].includes(OA.tab)) oaRenderPane(); } catch(e){ OA.form=null; }
}
function oaBody(){ const m=S.modalStack.find(x=>x.oa); return m ? $(m.id)?.querySelector('.modal-body') : null; }
function oaClose(){ if (OA.dirty && !confirm('Kaydedilmemiş değişiklikler var. Kapatılsın mı?')) return; OA.dirty=false; const m=S.modalStack.find(x=>x.oa); if (m) closeModal(m.id); }
function oaOnData(){
  if (!OA.fid) return;
  const fid=OA.fid, a=oaRec(fid);
  if (!S.files[fid] || !a) { OA.dirty=false; const m=S.modalStack.find(x=>x.oa); if (m) closeModal(m.id); return; }
  const sig = oaSig(fid); if (sig===OA.sig) return; OA.sig = sig;
  if (!OA.dirty) OA.draft = oaFreshDraft(a);
  oaRenderHead();
  if (!(OA.dirty && ['strateji','degerlendirme'].includes(OA.tab))) oaRenderPane();
}
function oaTabBadge(k, f, a){
  if (k==='gunluk') return oaList(a.runs).length; if (k==='belgeler') return oaList(a.hits).length; if (k==='otomatik') return oaList(a.scans).length;
  return '';
}
function oaRender(){
  const body=oaBody(); if (!body) return;
  const f=S.files[OA.fid], a=oaRec(OA.fid);
  body.innerHTML = `<div id="oa-head"></div>
    <div class="flex min-h-[72vh]">
      <div class="w-56 border-r border-slate-100 p-3 space-y-1 flex-shrink-0 bg-slate-50/50" id="oa-nav"></div>
      <div class="flex-1 min-w-0 p-6 overflow-y-auto" id="oa-pane"></div>
    </div>`;
  oaRenderHead(); oaRenderPane();
}
function oaRenderHead(){
  const el=$('oa-head'), nav=$('oa-nav'); if (!el) return;
  const f=S.files[OA.fid], a=oaRec(OA.fid); const pr=oaProgress(f,a);
  const staffOpts = oaStaffList().map(s=>`<option value="${esc(ek(s.email))}" ${a.assignee===ek(s.email)?'selected':''}>${esc(s.name)}</option>`).join('');
  el.innerHTML = `<div class="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
    <div class="flex-1 min-w-[260px]"><div class="text-[11px] font-semibold text-violet-700 uppercase tracking-wide"><i class="fas fa-magnifying-glass-chart mr-1"></i>Ön Araştırma · ${esc(typeOf(f).label)} ${f.ttoNo?'· <span class="font-mono">'+esc(f.ttoNo)+'</span>':''}</div><h3 class="font-bold text-lg leading-snug truncate" title="${esc(f.title)}">${esc(f.title)}</h3></div>
    <div><label class="lbl !mb-0.5">Durum</label><select class="inp !py-1.5 !w-auto" onchange="oaSetStatus(this.value)">${Object.entries(OA_STATUS).map(([k,s])=>`<option value="${k}" ${a.status===k?'selected':''}>${s.label}</option>`).join('')}</select></div>
    <div><label class="lbl !mb-0.5">Sorumlu</label><select class="inp !py-1.5 !w-auto max-w-[170px]" onchange="oaSetAssignee(this.value)">${a.assignee&&!S.staff[a.assignee]?`<option value="${esc(a.assignee)}" selected>${esc(a.assigneeName||a.assignee)}</option>`:''}${staffOpts}</select></div>
    <div><label class="lbl !mb-0.5">Hedef tarih</label><input type="date" class="inp !py-1.5 !w-auto" value="${esc(a.due||'')}" onchange="oaSetDue(this.value)"></div>
    <div class="w-32"><div class="flex justify-between text-[11px] text-slate-500 mb-0.5"><span>Kontrol listesi</span><span>%${pr}</span></div><div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${pr>=100?'bg-emerald-500':'bg-violet-500'} rounded-full" style="width:${pr}%"></div></div></div>
    <span id="oa-dirty" class="${OA.dirty?'':'hidden'}"><span class="chip bg-amber-100 text-amber-800">Kaydedilmedi</span></span>
    <button onclick="oaClose()" class="w-9 h-9 rounded-lg text-slate-400 hover:bg-slate-100"><i class="fas fa-xmark"></i></button>
  </div>`;
  if (nav) nav.innerHTML = OA_TABS.map(([k,i,l])=>{ const b=oaTabBadge(k,f,a); return `<button onclick="oaTab('${k}')" class="w-full text-left px-3 py-2 rounded-lg text-sm flex items-center gap-2 ${OA.tab===k?'bg-white shadow-sm font-semibold text-violet-700':'text-slate-600 hover:bg-white'}"><i class="fas ${i} w-4 text-center"></i><span class="flex-1">${l}</span>${b!==''&&b>0?`<span class="text-[10px] font-bold bg-slate-200 text-slate-600 px-1.5 rounded-full">${b}</span>`:''}</button>`; }).join('')
    + `<div class="pt-4 text-[11px] text-slate-400 leading-snug px-1"><i class="fas fa-lock mr-1"></i>Ön araştırma kayıtlarını yalnızca TTO personeli görür; buluşçular göremez.</div>`;
}
function oaRenderPane(){ const p=$('oa-pane'); if (!p || !OA.fid) return; const sc=p.scrollTop; p.innerHTML = OA_PANES[OA.tab](); p.scrollTop=sc; }
function oaTab(t){
  if (OA.dirty && ['strateji','degerlendirme'].includes(OA.tab) && t!==OA.tab) { if (!confirm('Kaydedilmemiş değişiklikler var. Kaydetmeden geçilsin mi? (Değişiklikler bu pencere açık kaldıkça korunur.)')) return; }
  OA.tab=t; oaRenderHead(); const p=$('oa-pane'); if (p) { p.scrollTop=0; } oaRenderPane();
}
function oaMarkDirty(){ OA.dirty=true; const el=$('oa-dirty'); if (el) el.classList.remove('hidden'); const s=$('oa-save-hint'); if (s) s.classList.remove('hidden'); }
function oaSet(path, val){ const ps=path.split('.'); let o=OA.draft; for (let i=0;i<ps.length-1;i++){ o[ps[i]]=o[ps[i]]||{}; o=o[ps[i]]; } o[ps[ps.length-1]]=val; oaMarkDirty(); }
async function oaSaveDraft(silent){
  if (!OA.fid) return; const fid=OA.fid;
  try {
    const before = oaRec(fid)||{}; const msgs=[];
    if (JSON.stringify(before.strategy||{})!==JSON.stringify(OA.draft.strategy)) msgs.push('Arama stratejisi güncellendi');
    if (JSON.stringify(before.eval||{})!==JSON.stringify(OA.draft.eval)) msgs.push('Değerlendirme güncellendi');
    await oaUpdate(fid, {strategy:OA.draft.strategy, eval:OA.draft.eval}, msgs.join(' · ')||null);
    OA.dirty=false; const el=$('oa-dirty'); if (el) el.classList.add('hidden');
    if (!silent) toast('Kaydedildi.','success');
  } catch(e){ toast('Kaydedilemedi: '+errMsg(e),'error'); }
}
async function oaSetStatus(st){
  const fid=OA.fid, f=S.files[fid], a=oaRec(fid); if (!a || a.status===st) return;
  if (OA.dirty) await oaSaveDraft(true);
  if (st==='rapor') { const miss = oaChecklist(f, oaRec(fid)).filter(x=>!x[1]); if (miss.length && !confirm('Kontrol listesinde tamamlanmamış adımlar var:\n\n• '+miss.map(x=>x[0]).join('\n• ')+'\n\nYine de "Rapor hazır" olarak işaretlensin mi?')) { oaRenderHead(); return; } }
  try { await oaUpdate(fid, {status:st, ...(st==='rapor'?{reportAt:Date.now(), reportByName:oaMe()}:{})}, 'Durum: '+OA_STATUS[a.status||'acik'].label+' → '+OA_STATUS[st].label); toast('Durum güncellendi.','success'); } catch(e){ toast(errMsg(e),'error'); }
}
async function oaSetAssignee(k){ const fid=OA.fid, s=S.staff[k]; if (!s) return; try { await oaUpdate(fid, {assignee:k, assigneeName:s.name}, 'Sorumlu: '+s.name); } catch(e){ toast(errMsg(e),'error'); } }
async function oaSetDue(d){ const fid=OA.fid; try { await oaUpdate(fid, {due:d||null}, d?'Hedef tarih: '+fmtD(d):'Hedef tarih kaldırıldı'); } catch(e){ toast(errMsg(e),'error'); } }

const OA_PANES = {};
function oaCard(title, icon, body, right){ return `<div class="card p-5 mb-5"><div class="flex items-center justify-between gap-3 mb-3"><h4 class="font-bold text-sm"><i class="fas ${icon} mr-2 text-violet-600"></i>${title}</h4>${right||''}</div>${body}</div>`; }
function oaSaveBar(){ return `<div class="sticky bottom-0 -mx-6 -mb-6 px-6 py-3 bg-white/95 border-t border-slate-100 flex items-center gap-3 backdrop-blur"><button onclick="oaSaveDraft()" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-floppy-disk"></i> Kaydet</button><span id="oa-save-hint" class="${OA.dirty?'':'hidden'} text-xs text-amber-700"><i class="fas fa-circle-exclamation mr-1"></i>Kaydedilmemiş değişiklikler var</span></div>`; }

// ---------- 1. GENEL BAKIŞ ----------
OA_PANES.ozet = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid), ck=oaChecklist(f,a), hits=oaList(a.hits), runs=oaList(a.runs), ev=a.eval||{};
  const steps = Object.keys(OA_STATUS); const cur = steps.indexOf(a.status||'acik');
  const last = oaList(a.scans).sort((x,y)=>(y.at||0)-(x.at||0))[0];
  const cats = Object.keys(oaCatsFor(f));
  return `
  <div class="flex items-center gap-0 mb-6">${steps.map((k,i)=>{ const s=OA_STATUS[k]; const done=i<cur, on=i===cur; return `<div class="flex-1 flex items-center"><div class="flex flex-col items-center text-center min-w-[80px]"><span class="w-9 h-9 rounded-full flex items-center justify-center text-sm ${on?'bg-violet-600 text-white step-cur':done?'bg-violet-100 text-violet-700':'bg-slate-100 text-slate-400'}"><i class="fas ${done?'fa-check':s.icon}"></i></span><span class="text-[11px] mt-1 ${on?'font-bold text-violet-700':'text-slate-500'}">${s.label}</span></div>${i<steps.length-1?`<div class="flex-1 h-0.5 ${i<cur?'bg-violet-300':'bg-slate-200'} -mt-4"></div>`:''}</div>`; }).join('')}</div>
  <div class="grid md:grid-cols-4 gap-3 mb-5">
    ${stat('Tarama kaydı', runs.length, 'fa-list-check', 'bg-blue-100 text-blue-700', "oaTab('gunluk')")}
    ${stat('İncelenen belge', hits.length, 'fa-file-lines', 'bg-violet-100 text-violet-700', "oaTab('belgeler')")}
    ${stat(oaKind(f)==='marka'?'Yüksek benzerlik':'X kategorisi', hits.filter(h=>h.category===cats[0]).length, 'fa-triangle-exclamation', 'bg-red-100 text-red-700', "oaTab('belgeler')")}
    ${stat('Otomatik tarama', oaList(a.scans).length, 'fa-robot', 'bg-slate-100 text-slate-600', "oaTab('otomatik')")}
  </div>
  <div class="grid lg:grid-cols-2 gap-5">
    ${oaCard('Kalite kontrol listesi','fa-clipboard-check', `<div class="space-y-1.5">${ck.map(([t,ok])=>`<div class="flex items-start gap-2 text-sm"><i class="fas ${ok?'fa-circle-check text-emerald-500':'fa-circle text-slate-200'} mt-0.5"></i><span class="${ok?'text-slate-700':'text-slate-500'}">${esc(t)}</span></div>`).join('')}</div>`)}
    <div>
      ${oaCard('Sonuç','fa-scale-balanced', ev.overall ? `<span class="chip ${oaOverallCls(ev.overall)} !whitespace-normal !rounded-md !text-left mb-2">${esc(oaOverallOpts(f)[ev.overall]||'')}</span><div class="flex flex-wrap gap-1.5 mt-2">${oaCriteria(f).map(([k,l])=>{ const v=(ev.c||{})[k]||{}; const V=OA_VERDICT[v.v]; return `<span class="chip ${V?V.cls:'bg-slate-100 text-slate-500'}">${esc(l)}: ${V?V.label:'—'}</span>`; }).join('')}</div>` : `<p class="text-sm text-slate-400">Değerlendirme henüz yapılmadı.</p><button onclick="oaTab('degerlendirme')" class="text-xs text-violet-700 hover:underline mt-1">Değerlendirmeye git →</button>`)}
      ${oaCard('Bilgi','fa-circle-info', `<div class="grid grid-cols-2 gap-3">${kv('Başlatan', esc(a.startedByName||'')+(a.startedAt?'<div class="text-[11px] text-slate-400">'+fmtTs(a.startedAt)+'</div>':''))}${kv('Son güncelleme', esc(a.updatedByName||'')+(a.updatedAt?'<div class="text-[11px] text-slate-400">'+fmtTs(a.updatedAt)+'</div>':''))}${kv('Dosya aşaması', esc(stageOf(f).label))}${kv('Son otomatik tarama', last?fmtTs(last.at)+' · '+oaArr(last.documents).length+' belge':'')}</div>`)}
    </div>
  </div>
  <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed"><i class="fas fa-shield-halved mr-1"></i><b>Gizlilik:</b> Dış portallara ve otomatik taramaya gönderilen terimler kurum dışına çıkar. Başvurusu yapılmamış buluşlarda ayırt edici ayrıntıları (özgün çözümün kendisini) sorguya yazmayın; genel teknik terimlerle arayın. Sonuçsuz bir tarama yayımlanmamış başvuruları dışlayamaz ve patentlenebilirlik veya faaliyet serbestisi kararı yerine geçmez.</div>`;
};

// ---------- 2. ARAMA STRATEJİSİ ----------
OA_PANES.strateji = () => {
  const f=S.files[OA.fid], k=oaKind(f), st=OA.draft.strategy;
  const fld = ([key,label,hint,rows]) => `<div><label class="lbl">${esc(label)}</label>${rows>1?`<textarea rows="${rows}" class="inp leading-relaxed" oninput="oaSet('strategy.${key}', this.value);${key==='classes'||key==='en'?'oaStratHints()':''}">${esc(st[key]||'')}</textarea>`:`<input class="inp" value="${esc(st[key]||'')}" oninput="oaSet('strategy.${key}', this.value);${key==='classes'||key==='en'?'oaStratHints()':''}">`}${hint?`<p class="text-[11px] text-slate-400 mt-1">${esc(hint)}</p>`:''}${key==='classes'||key==='en'?`<div id="oa-hint-${key}" class="mt-1.5">${oaStratHint(key)}</div>`:''}</div>`;
  const form = OA.form;
  const inv = form ? [
    form.keywords?['Anahtar kelimeler (soru 1)', form.keywords]:null,
    (form.q6&&form.q6.text)?['Buluşçunun yaptığı araştırma (soru 6)', form.q6.text]:null,
    form.q7?['Haberdar olunan yayınlar (soru 7)', form.q7]:null
  ].filter(Boolean) : [];
  return `
  <div class="flex items-start justify-between gap-4 mb-4"><p class="text-sm text-slate-500 max-w-2xl">${k==='marka'?'Marka adı dosya başlığından alınır. Benzer yazımları ve Nice sınıflarını girin.':'Dosyadaki terimlerden her arama motorunun kendi sözdizimine uygun sorgular üretilir. Türkçe ve özellikle İngilizce eş anlamlı terimleri virgülle girin.'}</p>
    <button onclick="oaReseed()" class="btn btn-s text-xs flex-shrink-0"><i class="fas fa-wand-magic-sparkles text-violet-600"></i> Buluş Bildirim Formundan doldur</button></div>
  ${OA_FIELDS[k].map(([g,fs])=>oaCard(g, g==='Arama terimleri'?'fa-key':(g==='Kişiler'?'fa-users':'fa-microchip'), `<div class="grid md:grid-cols-2 gap-4">${fs.map(x=>`<div class="${(x[3]||1)>2||x[0]==='en'?'md:col-span-2':''}">${fld(x)}</div>`).join('')}</div>`,
     g==='Arama terimleri'&&k==='patent'?`<span class="text-[11px]"><a href="https://ipcpub.wipo.int/" target="_blank" rel="noopener" class="text-blue-600 hover:underline">IPC sınıf bul ↗</a> · <a href="https://worldwide.espacenet.com/patent/cpc-browser" target="_blank" rel="noopener" class="text-blue-600 hover:underline">CPC tarayıcı ↗</a></span>`:(g==='Arama terimleri'&&k==='tasarim'?`<a href="https://www.wipo.int/classifications/locarno/en/" target="_blank" rel="noopener" class="text-[11px] text-blue-600 hover:underline">Locarno sınıflandırması ↗</a>`:(k==='marka'?`<a href="https://www.wipo.int/classifications/nice/nclpub/en/fr/" target="_blank" rel="noopener" class="text-[11px] text-blue-600 hover:underline">Nice sınıflandırması ↗</a>`:'')))).join('')}
  ${inv.length?oaCard('Buluşçunun formda bildirdikleri','fa-user-pen', `<div class="space-y-3">${inv.map(([l,t])=>`<div><div class="text-[11px] font-semibold text-slate-500 uppercase">${esc(l)}</div><div class="text-sm text-slate-700 whitespace-pre-line">${esc(t)}</div></div>`).join('')}</div>`):''}
  ${oaSaveBar()}`;
};
function oaStratHint(key){
  const st=OA.draft.strategy, f=S.files[OA.fid];
  if (key==='en') { const n=oaWords(st.en).length; return n ? `<span class="text-[11px] ${n>=3?'text-emerald-600':'text-amber-700'}">${n} terim${n<3?' · en az 3 terim önerilir':''}${n>10?' · sorgularda ilk 10 terim kullanılır':''}</span>` : ''; }
  if (key==='classes' && oaKind(f)==='patent') return `<div class="flex flex-wrap gap-1">${oaWords(st.classes).map(c=>{ const ok=OA_IPC.test(oaClass(c)); return `<span class="chip ${ok?'bg-emerald-50 text-emerald-700':'bg-red-50 text-red-700'}" title="${ok?'Geçerli IPC/CPC biçimi':'Geçersiz biçim; sorgularda kullanılmaz'}"><i class="fas ${ok?'fa-check':'fa-xmark'}"></i>${esc(oaClass(c))}</span>`; }).join('')}</div>`;
  return '';
}
function oaStratHints(){ ['en','classes'].forEach(k=>{ const el=$('oa-hint-'+k); if (el) el.innerHTML=oaStratHint(k); }); }
async function oaReseed(){
  const seed = await oaSeedStrategy(OA.fid); const st = OA.draft.strategy; let n=0;
  Object.entries(seed).forEach(([k,v]) => { if (v && !String(st[k]||'').trim()) { st[k]=v; n++; } });
  if (!n) return toast('Doldurulacak boş alan bulunamadı (dolu alanların üzerine yazılmaz).','info');
  oaMarkDirty(); oaRenderPane(); toast(n+' alan dolduruldu. Kontrol edip kaydedin.','success');
}

// ---------- 3. ARAMA MOTORLARI ----------
OA_PANES.motorlar = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid);
  const st = OA.draft.strategy; OA.engines = oaEngines(f, st);
  const runs = oaList(a.runs); const done = s => runs.filter(r=>r.source===s).length;
  return `
  ${OA.dirty?'<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2 mb-4"><i class="fas fa-circle-exclamation mr-1"></i>Sorgular kaydedilmemiş strateji değişikliklerinizle üretildi. Kalıcı olması için stratejiyi kaydedin.</div>':''}
  <p class="text-sm text-slate-500 mb-4">“Aç” sonucu doğrudan açar. Doğrudan bağlantı kabul etmeyen portallarda sorguyu <b>Kopyala</b> ile alıp portale yapıştırın. <b>Günlüğe aktar</b> sorguyu ve kaynağı tarama günlüğü formuna yazar; geriye yalnız sonucu yazmak kalır.</p>
  <div class="grid xl:grid-cols-2 gap-4">${OA.engines.map((e,i)=>`<div class="card p-4 flex flex-col">
    <div class="flex items-start justify-between gap-2 mb-1"><div><h4 class="font-bold">${esc(e.name)}</h4><div class="text-[11px] text-slate-400">${esc(e.org)}</div></div>
      <div class="flex flex-col items-end gap-1">${e.direct?'<span class="chip bg-emerald-50 text-emerald-700">Doğrudan bağlantı</span>':'<span class="chip bg-amber-50 text-amber-800">Kopyala-yapıştır</span>'}${done(e.name)?`<span class="chip bg-blue-50 text-blue-700"><i class="fas fa-check"></i>${done(e.name)} kayıt</span>`:''}</div></div>
    <p class="text-[11px] text-slate-500 mb-3 leading-snug">${esc(e.note)}</p>
    <div class="space-y-2 flex-1">${e.queries.length?e.queries.map((q,j)=>`<div class="rounded-lg border border-slate-100 bg-slate-50/60 p-2"><div class="text-[11px] font-semibold text-slate-500 mb-1">${esc(q.label)}</div><code class="block text-[11.5px] text-slate-800 break-all font-mono leading-snug">${esc(q.text)}</code>
      <div class="flex flex-wrap gap-1.5 mt-1.5">${q.url?`<a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-p !py-1 !px-2 text-[11px]">Aç ↗</a>`:''}<button onclick="oaCopy(${i},${j})" class="btn btn-s !py-1 !px-2 text-[11px]"><i class="fas fa-copy"></i> Kopyala</button><button onclick="oaToLog(${i},${j})" class="btn btn-s !py-1 !px-2 text-[11px]"><i class="fas fa-arrow-right-to-bracket"></i> Günlüğe aktar</button></div></div>`).join('')
      : `<p class="text-xs text-slate-400">Sorgu üretmek için <a href="#" onclick="oaTab('strateji');return false" class="text-blue-600 underline">arama stratejisine</a> anahtar kelime ekleyin.</p>`}</div>
    <div class="mt-3 pt-2 border-t border-slate-100"><a href="${esc(e.home)}" target="_blank" rel="noopener noreferrer" class="text-xs text-blue-600 hover:underline">Portali aç ↗</a></div></div>`).join('')}</div>`;
};
async function oaCopyText(t){ try { await navigator.clipboard.writeText(t); toast('Sorgu kopyalandı.','success'); } catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Sorgu kopyalandı.','success'); } catch(_){ prompt('Kopyalayın:', t); } ta.remove(); } }
function oaCopy(i,j){ const q=OA.engines[i]&&OA.engines[i].queries[j]; if (q) oaCopyText(q.text); }
function oaToLog(i,j){ const e=OA.engines[i], q=e&&e.queries[j]; if (!q) return; OA.runDraft={source:e.name, query:q.text, count:'', outcome:''}; oaTab('gunluk'); setTimeout(()=>{ const el=$('oa-run-outcome'); if (el) el.focus(); }, 60); }

// ---------- 4. TARAMA GÜNLÜĞÜ ----------
OA_PANES.gunluk = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid), R=OA.runDraft;
  const runs = oaList(a.runs).sort((x,y)=>(y.at||0)-(x.at||0));
  const srcs = oaSources(f);
  return `
  ${oaCard('Yeni tarama kaydı','fa-plus', `<div class="grid md:grid-cols-4 gap-3">
      <div><label class="lbl">Kaynak</label><select class="inp" onchange="OA.runDraft.source=this.value">${srcs.map(s=>`<option ${R.source===s?'selected':''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="md:col-span-2"><label class="lbl">Kullanılan sorgu ve filtreler</label><input class="inp font-mono text-xs" value="${esc(R.query||'')}" oninput="OA.runDraft.query=this.value" placeholder="Örn. ta=&quot;crash box&quot; AND ta=auxetic · 2000-2026 · EP, WO"></div>
      <div><label class="lbl">Sonuç sayısı</label><input type="number" min="0" class="inp" value="${esc(R.count??'')}" oninput="OA.runDraft.count=this.value" placeholder="0"></div>
      <div class="md:col-span-4"><label class="lbl">Bulgu / sonuç ve tarama notu</label><textarea id="oa-run-outcome" rows="2" class="inp" oninput="OA.runDraft.outcome=this.value" placeholder="İlgili sonuç yoksa “İlgili belge bulunmadı” yazın. Sonuçsuz sorgular da kaydedilmelidir.">${esc(R.outcome||'')}</textarea></div>
    </div>
    <div class="flex flex-wrap items-center gap-2 mt-3"><button onclick="oaAddRun()" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-floppy-disk"></i> Taramayı kaydet</button><button onclick="OA.runDraft.outcome='İlgili belge bulunmadı.';OA.runDraft.count=OA.runDraft.count||'0';oaAddRun()" class="btn btn-s"><i class="fas fa-ban"></i> Sonuçsuz olarak kaydet</button></div>`)}
  ${oaCard('Tarama günlüğü <span class="text-xs font-normal text-slate-400">('+runs.length+')</span>','fa-list-check', runs.length?`<div class="overflow-x-auto"><table class="tbl w-full"><thead><tr><th>Tarih</th><th>Kaynak</th><th>Sorgu</th><th class="text-right">Sonuç</th><th>Not</th><th></th></tr></thead><tbody>${runs.map(r=>`<tr><td class="whitespace-nowrap text-xs">${fmtTs(r.at)}<div class="text-[11px] text-slate-400">${esc(r.byName||'')}</div></td><td class="text-xs font-semibold">${esc(r.source)}</td><td><code class="text-[11px] font-mono break-all">${esc(r.query)}</code></td><td class="text-right text-xs">${r.count===''||r.count==null?'—':esc(r.count)}</td><td class="text-xs text-slate-600 whitespace-pre-line">${esc(r.outcome||'')}</td><td class="whitespace-nowrap"><button onclick="oaRerun('${r.id}')" class="text-slate-400 hover:text-blue-600 text-xs" title="Bu sorguyu forma kopyala"><i class="fas fa-rotate"></i></button> <button onclick="oaDelRun('${r.id}')" class="text-slate-300 hover:text-red-500 text-xs ml-1" title="Sil"><i class="fas fa-trash"></i></button></td></tr>`).join('')}</tbody></table></div>`:'<p class="text-sm text-slate-400">Henüz tarama kaydı yok. “Arama motorları” sekmesindeki sorguları “Günlüğe aktar” ile buraya alabilirsiniz.</p>')}`;
};
async function oaAddRun(){
  const fid=OA.fid, R=OA.runDraft; const q=String(R.query||'').trim(), o=String(R.outcome||'').trim();
  if (!q || !o) return toast('Sorgu ve sonuç/not alanlarını doldurun.','error');
  const id = B.newKey('internal');
  try {
    await oaUpdate(fid, {['runs/'+id]:{source:R.source||'Diğer', query:q.slice(0,2000), outcome:o.slice(0,4000), count:R.count===''||R.count==null?'':String(parseInt(R.count,10)||0), at:Date.now(), byName:oaMe()}, ...(oaRec(fid).status==='acik'?{status:'inceleme'}:{})}, 'Tarama kaydı eklendi ('+(R.source||'Diğer')+')');
    OA.runDraft = {source:R.source}; toast('Tarama kaydedildi.','success'); oaRenderPane();
  } catch(e){ toast(errMsg(e),'error'); }
}
function oaRerun(id){ const r=(oaRec(OA.fid).runs||{})[id]; if (!r) return; OA.runDraft={source:r.source, query:r.query, count:'', outcome:''}; oaRenderPane(); $('oa-pane').scrollTop=0; }
async function oaDelRun(id){ const r=(oaRec(OA.fid).runs||{})[id]; if (!r || !confirm('Bu tarama kaydı silinsin mi?')) return; try { await oaUpdate(OA.fid, {['runs/'+id]:null}, 'Tarama kaydı silindi ('+r.source+')'); } catch(e){ toast(errMsg(e),'error'); } }

// ---------- 5. OTOMATİK TARAMA ----------
function oaScanTerms(st, f){
  let sel = [...oaWords(st.en), ...oaWords(st.tr)]; if (!sel.length) sel=[f.title||''];
  const terms = [...new Set(sel.map(t=>oaNormText(t).slice(0,100).trim()))].filter(t=>t.length>=3);
  return terms;
}
OA_PANES.otomatik = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid), k=oaKind(f);
  if (k!=='patent') return oaCard('Otomatik tarama','fa-robot', '<p class="text-sm text-slate-500">Otomatik tarama patent ve faydalı model dosyalarında kullanılabilir. Tasarım ve marka için “Arama motorları” sekmesindeki hazır sorguları kullanın.</p>');
  const terms = oaScanTerms(OA.draft.strategy, f); const url = (S.settings||{}).scanUrl;
  const demo = B.kind==='demo';
  const scans = oaList(a.scans).sort((x,y)=>(y.at||0)-(x.at||0));
  const saved = new Set(oaList(a.hits).map(h=>oaNorm(h.number)));
  const ready = demo || !!url;
  return `
  ${oaCard('Otomatik patent taraması','fa-robot', `
    <p class="text-sm text-slate-500 mb-3">Arama stratejisindeki Türkçe ve İngilizce terimler <b>EPO Open Patent Services (OPS)</b> üzerinden başlık ve özet alanlarında taranır; en yakın belgeler puanlanır ve aile tekrarları elenir. WIPO PATENTSCOPE web arayüzü otomatik sorguya kapalıdır; TÜRKPATENT ve USPTO için hazır sorguları kullanın.</p>
    ${!ready?`<div class="rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600 px-3 py-2.5 mb-3"><i class="fas fa-plug-circle-xmark mr-1 text-slate-400"></i>Otomatik tarama servisi tanımlı değil. ${isMgr()?'<a href="#" onclick="oaClose();goto(\'settings\');return false" class="text-blue-600 underline">Ayarlar</a> ekranından servis adresini girin.':'Koordinatör veya yardımcısı Ayarlar ekranından servis adresini girmelidir.'}</div>`:''}
    ${demo?'<div class="rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 px-3 py-2 mb-3"><i class="fas fa-flask mr-1"></i>Demo modunda gerçek tarama yapılmaz; tanıtım için örnek (kurgusal) sonuçlar üretilir.</div>':''}
    <div class="text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Dış kaynağa gönderilecek ifadeler (${terms.length})</div>
    <div class="flex flex-wrap gap-1.5 mb-3">${terms.length?terms.map(t=>`<span class="chip bg-slate-100 text-slate-700 !font-medium">${esc(t)}</span>`).join(''):'<span class="text-xs text-red-600">Arama stratejisine en az bir teknik anahtar kelime girin.</span>'}</div>
    ${terms.length>24?'<p class="text-xs text-red-600 mb-2">Otomatik tarama için en fazla 24 farklı ifade kullanılabilir. Terim sayısını azaltın.</p>':''}
    <label class="flex items-start gap-2 text-xs text-slate-600 mb-3"><input type="checkbox" ${OA.scanConfirm?'checked':''} onchange="OA.scanConfirm=this.checked" class="mt-0.5"> Bu ifadelerin buluşun ayırt edici ve henüz açıklanmamış ayrıntılarını içermediğini, genel teknik terimler olduğunu kontrol ettim.</label>
    <button onclick="oaRunScan()" ${(!ready||!terms.length||terms.length>24||OA.scanBusy)?'disabled':''} class="btn btn-p !bg-violet-600 hover:!bg-violet-700">${OA.scanBusy?'<i class="fas fa-spinner fa-spin"></i> Taranıyor… (en fazla 45 sn)':'<i class="fas fa-play"></i> Taramayı başlat'}</button>`)}
  ${scans.length?scans.map((s,idx)=>{ const docs=oaArr(s.documents); return `<details class="card mb-3" ${idx===0?'open':''}><summary class="px-5 py-3 cursor-pointer flex items-center gap-2 text-sm"><b>${fmtTs(s.at)}</b><span class="text-slate-400">· ${esc(s.byName||'')} · ${docs.length} belge</span>${s.demo?'<span class="chip bg-amber-100 text-amber-800 ml-1">Demo</span>':''}<button onclick="event.preventDefault();oaDelScan('${s.id}')" class="ml-auto text-slate-300 hover:text-red-500 text-xs" title="Tarama sonucunu sil"><i class="fas fa-trash"></i></button></summary>
    <div class="px-5 pb-4">
      <div class="flex flex-wrap gap-1.5 mb-3">${oaArr(s.sources).map(x=>{ const ok=/^Tarandı/.test(x.status), part=/^Kısmi/.test(x.status); return `<span class="chip ${ok?'bg-emerald-50 text-emerald-700':part?'bg-amber-50 text-amber-800':'bg-slate-100 text-slate-500'}" title="${esc(x.status)}"><b>${esc(x.source)}</b>&nbsp;${esc(x.status)}${x.count?' · '+x.count+' aday':''}</span>`; }).join('')}</div>
      ${docs.length?docs.map((d,j)=>{ const isSaved=saved.has(oaNorm(d.number)); return `<div class="rounded-xl border border-slate-100 p-3 mb-2">
        <div class="flex items-start gap-3"><div class="flex-1 min-w-0"><div class="flex flex-wrap items-center gap-1.5 mb-0.5"><span class="font-mono text-xs text-slate-500">${esc(d.number)}</span>${d.utility?'<span class="chip bg-cyan-50 text-cyan-700">Faydalı model adayı</span>':''}<span class="chip bg-slate-100 text-slate-500">puan ${esc(d.score||0)}</span></div>
          <div class="font-semibold text-sm leading-snug">${oaLink(d.url, esc(d.title))}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${esc(d.date||'')}${oaArr(d.applicants).length?' · '+esc(oaArr(d.applicants).slice(0,3).join(', ')):''}${oaArr(d.inventors).length?' · buluşçu: '+esc(oaArr(d.inventors).slice(0,3).join(', ')):''}</div>
          <div class="flex flex-wrap gap-1 mt-1.5">${oaArr(d.matches).map(m=>`<span class="chip bg-violet-50 text-violet-700 !font-medium">${esc(m)}</span>`).join('')}</div>
          ${d.abstract?`<details class="mt-1.5"><summary class="text-xs text-blue-600 cursor-pointer">Özet</summary><p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(d.abstract)}</p></details>`:''}</div>
          <div class="flex-shrink-0 text-right">${isSaved?'<span class="chip bg-emerald-50 text-emerald-700"><i class="fas fa-check"></i>İncelenenlerde</span>':`<div class="text-[10px] text-slate-400 mb-1">İncelenenlere ekle</div><div class="flex gap-1 justify-end">${['X','Y','A'].map(c=>`<button onclick="oaHitFromScan('${s.id}',${j},'${c}')" class="w-7 h-7 rounded-lg text-xs font-bold ${OA_CATS[c].cls}" title="${esc(OA_CATS[c].long)}">${c}</button>`).join('')}<button onclick="oaHitFromScan('${s.id}',${j},'')" class="w-7 h-7 rounded-lg text-xs bg-white ring-1 ring-slate-200 text-slate-500" title="Kategorisiz ekle, sonra düzenle"><i class="fas fa-pen"></i></button></div>`}</div></div></div>`; }).join('') : '<p class="text-sm text-slate-400">Bu taramada raporlanabilir eşleşme dönmedi.</p>'}
    </div></details>`; }).join('') : ''}`;
};
async function oaRunScan(){
  const fid=OA.fid, f=S.files[fid]; if (OA.scanBusy) return;
  if (!OA.scanConfirm) return toast('Önce gönderilecek ifadeleri kontrol ettiğinizi işaretleyin.','error');
  const terms = oaScanTerms(OA.draft.strategy, f);
  if (!terms.length || terms.length>24) return;
  OA.scanBusy=true; oaRenderPane();
  let rep;
  try {
    if (B.kind==='demo') { await new Promise(r=>setTimeout(r,900)); rep = oaDemoScan(terms, f); }
    else {
      const url = String((S.settings||{}).scanUrl||'').trim().replace(/\/+$/,''); if (!url) throw new Error('Tarama servisi tanımlı değil.');
      const token = await B.idToken(); if (!token) throw new Error('Oturum bulunamadı.');
      const ctl = new AbortController(); const tm = setTimeout(()=>ctl.abort(), 50000);
      let resp; try { resp = await fetch(url+'/tara', {method:'POST', signal:ctl.signal, headers:{'Content-Type':'application/json', 'Authorization':'Bearer '+token}, body:JSON.stringify({kind:f.type, terms})}); } finally { clearTimeout(tm); }
      const data = await resp.json().catch(()=>({}));
      if (!resp.ok) throw new Error(data.error || ('Servis hatası (HTTP '+resp.status+')'));
      rep = data;
    }
    const docs = oaArr(rep.documents).slice(0,10).map(d=>({number:String(d.number||''), title:String(d.title||'').slice(0,500), abstract:String(d.abstract||'').slice(0,1500),
      inventors:oaArr(d.inventors).slice(0,10), applicants:oaArr(d.applicants).slice(0,10), date:String(d.date||''), family:String(d.family||''), url:oaSafeUrl(d.url),
      matches:oaArr(d.matches).slice(0,24), score:d.score||0, utility:!!d.utility, sources:oaArr(d.sources)}));
    const id = B.newKey('internal');
    const upd = {['scans/'+id]:{at:Date.now(), byName:oaMe(), terms, sources:oaArr(rep.sources), documents:docs, demo:B.kind==='demo'||undefined}};
    const old = oaList(oaRec(fid).scans).sort((x,y)=>(y.at||0)-(x.at||0)).slice(OA_SCAN_KEEP-1); old.forEach(s=>upd['scans/'+s.id]=null);
    if (oaRec(fid).status==='acik') upd.status='inceleme';
    await oaUpdate(fid, upd, 'Otomatik tarama: '+docs.length+' belge');
    toast('Tarama tamamlandı: '+docs.length+' belge.','success');
  } catch(e){
    console.error(e);
    toast('Tarama yapılamadı: '+(e.name==='AbortError'?'Servis zamanında yanıt vermedi.':(e.message==='Failed to fetch'?'Servise ulaşılamadı (adres veya izinli kaynak ayarını kontrol edin).':errMsg(e))),'error');
  } finally { OA.scanBusy=false; if (OA.fid===fid) oaRenderPane(); }
}
async function oaDelScan(id){ if (!confirm('Bu otomatik tarama sonucu silinsin mi? (İncelenenlere eklenen belgeler kalır.)')) return; try { await oaUpdate(OA.fid, {['scans/'+id]:null}, 'Otomatik tarama sonucu silindi'); } catch(e){ toast(errMsg(e),'error'); } }
async function oaHitFromScan(scanId, j, cat){
  const fid=OA.fid, s=(oaRec(fid).scans||{})[scanId]; const d=s && oaArr(s.documents)[j]; if (!d) return;
  const hit = {source: oaArr(d.sources).some(x=>/EPO/.test(x)) ? 'Espacenet' : 'Google Patents', number:d.number, title:d.title.slice(0,300), date:d.date,
    inventor:oaArr(d.inventors).join(', ').slice(0,300), owner:oaArr(d.applicants).join(', ').slice(0,300), family:d.family, url:d.url||oaAutoUrl(d.number),
    notes:'Otomatik taramadan aktarıldı. Eşleşen terimler: '+oaArr(d.matches).join(', '), category:cat};
  if (!cat) return oaHitForm(null, hit);
  await oaSaveHit(null, hit);
}
function oaDemoScan(terms, f){
  const t = terms.slice(0,4); const yr = new Date().getFullYear();
  const mk = (n, title, abs, app, inv, y, m) => ({number:n, title, abstract:abs, applicants:[app], inventors:[inv], date:`${y}-0${m}-15`, family:'', url:'', matches:t.slice(0, Math.max(1, Math.min(t.length, 3-(+n.slice(-1))%3))), score:9-(+n.slice(-1)), utility:false, sources:['Demo']});
  return {terms, sources:[{source:'EPO Open Patent Services (DEMO)', status:'Tarandı (örnek veri)', count:3}, {source:'WIPO PATENTSCOPE', status:'Web arayüzü otomatik sorguya kapalı', count:0}, {source:'TÜRKPATENT', status:'Doğrudan bağlantı yok — hazır sorguları kullanın', count:0}],
    documents:[
      mk('DEMO0000001', '(Örnek) '+(t[0]||'device')+' assembly with improved durability', 'Kurgusal örnek özet: tanıtım amacıyla üretilmiştir, gerçek bir patent belgesi değildir.', 'Örnek Firma A.Ş.', 'Örnek Buluşçu 1', yr-3, 4),
      mk('DEMO0000002', '(Örnek) Method for '+(t[1]||t[0]||'measurement')+' in industrial systems', 'Kurgusal örnek özet: tanıtım amacıyla üretilmiştir.', 'Example GmbH', 'Örnek Buluşçu 2', yr-6, 2),
      mk('DEMO0000003', '(Örnek) '+(t[2]||t[0]||'system')+' and control unit', 'Kurgusal örnek özet: tanıtım amacıyla üretilmiştir.', 'Sample Corp.', 'Örnek Buluşçu 3', yr-9, 7)
    ]};
}

// ---------- 6. İNCELENEN BELGELER ----------
const OA_HIT_FIELDS = [['number','Yayın / başvuru / tescil numarası',true],['title','Belge başlığı / marka adı',true],['date','Yayın / öncelik tarihi'],['inventor','Buluşçular'],['owner','Başvuru sahibi / hak sahibi'],['classes','IPC / CPC veya Nice / Locarno sınıfları'],['family','Patent ailesi / öncelik numarası'],['status','Statü ve kontrol tarihi'],['url','Belge bağlantısı (https://…)']];
OA_PANES.belgeler = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid), cats=oaCatsFor(f);
  const hits = oaList(a.hits).sort((x,y)=>(OA_CAT_ORDER[x.category]??9)-(OA_CAT_ORDER[y.category]??9) || (y.at||0)-(x.at||0));
  return `
  <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
    <p class="text-xs text-slate-500 max-w-2xl">${oaKind(f)==='marka'?'Benzer markaları benzerlik derecesiyle kaydedin.':'Kategori: <b>X</b> tek başına yeniliği/buluş basamağını etkileyebilir · <b>Y</b> başka belgeyle birlikte buluş basamağını etkileyebilir · <b>A</b> genel teknik durum. Karşılaştırma notuna ilgili istem/paragraf numaralarını yazın.'}</p>
    <button onclick="oaHitForm()" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-plus"></i> Belge ekle</button></div>
  ${hits.length?`<div class="space-y-3">${hits.map(h=>`<div class="card p-4"><div class="flex items-start gap-3">
      <div class="flex flex-col items-center gap-1 pt-0.5">${oaCatChip(f,h.category)}<select class="text-[10px] border border-slate-200 rounded px-0.5" onchange="oaSetCat('${h.id}', this.value)" title="Kategori değiştir"><option value="">–</option>${Object.entries(cats).map(([k,c])=>`<option value="${k}" ${h.category===k?'selected':''}>${esc(c.label)}</option>`).join('')}</select></div>
      <div class="flex-1 min-w-0"><div class="flex flex-wrap items-center gap-2"><span class="font-mono text-xs text-slate-500">${esc(h.number)}</span><span class="text-[11px] text-slate-400">${esc(h.source||'')}</span></div>
        <div class="font-semibold text-sm leading-snug">${oaLink(h.url, esc(h.title))}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${[h.date, h.owner, h.inventor?'buluşçu: '+h.inventor:'', h.classes, h.family?'aile: '+h.family:'', h.status].filter(Boolean).map(esc).join(' · ')}</div>
        ${h.notes?`<div class="text-xs text-slate-700 mt-2 bg-slate-50 rounded-lg px-3 py-2 whitespace-pre-line">${esc(h.notes)}</div>`:''}
        <div class="text-[10px] text-slate-400 mt-1.5">${esc(h.byName||'')} · ${fmtTs(h.at)}</div></div>
      <div class="flex flex-col gap-1"><button onclick="oaHitForm('${h.id}')" class="text-slate-400 hover:text-blue-600 text-sm" title="Düzenle"><i class="fas fa-pen"></i></button><button onclick="oaDelHit('${h.id}')" class="text-slate-300 hover:text-red-500 text-sm" title="Sil"><i class="fas fa-trash"></i></button></div>
    </div></div>`).join('')}</div>` : emptyState('fa-file-lines','Henüz belge kaydı yok','Arama motorlarında veya otomatik taramada bulduğunuz en yakın belgeleri buraya kaydedin.', `<button onclick="oaHitForm()" class="btn btn-p !bg-violet-600"><i class="fas fa-plus"></i> Belge ekle</button>`)}`;
};
function oaHitForm(hitId, prefill){
  const f=S.files[OA.fid], a=oaRec(OA.fid), h = hitId ? {...(a.hits||{})[hitId]} : {...(prefill||{}), source:(prefill&&prefill.source)||oaSources(f)[0]};
  const cats = oaCatsFor(f);
  openModal(`${modalHead(hitId?'Belgeyi düzenle':'İncelenen belge ekle', esc(f.title), 'fa-file-lines')}
    <div class="p-6 space-y-3">
      <div class="grid grid-cols-2 gap-3"><div><label class="lbl">Kaynak</label><select id="oh-source" class="inp">${oaSources(f).map(s=>`<option ${h.source===s?'selected':''}>${esc(s)}</option>`).join('')}</select></div>
        <div><label class="lbl">Kategori</label><select id="oh-category" class="inp"><option value="">Değerlendirilmedi</option>${Object.entries(cats).map(([k,c])=>`<option value="${k}" ${h.category===k?'selected':''}>${esc(c.label)} · ${esc(c.long)}</option>`).join('')}</select></div></div>
      <div class="grid grid-cols-2 gap-3">${OA_HIT_FIELDS.map(([k,l,req])=>`<div class="${k==='title'||k==='url'?'col-span-2':''}"><label class="lbl">${esc(l)}${req?' *':''}</label><input id="oh-${k}" class="inp ${k==='number'?'font-mono':''}" maxlength="300" value="${esc(h[k]||'')}" ${k==='number'?`onblur="if(!$('oh-url').value) $('oh-url').value=oaAutoUrl(this.value)"`:''}></div>`).join('')}</div>
      <div><label class="lbl">Benzer özellikler, farklar ve ilgili istem / paragraf numaraları</label><textarea id="oh-notes" rows="4" class="inp" maxlength="4000">${esc(h.notes||'')}</textarea></div>
      <div class="flex justify-end gap-2 pt-1"><button onclick="closeModal()" class="btn btn-s">Vazgeç</button><button onclick="oaSubmitHit(${hitId?`'${hitId}'`:'null'})" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-floppy-disk"></i> Kaydet</button></div>
    </div>`, {mid:true});
}
async function oaSubmitHit(hitId){
  const h = {source:$('oh-source').value, category:$('oh-category').value, notes:$('oh-notes').value.trim().slice(0,4000)};
  OA_HIT_FIELDS.forEach(([k]) => h[k] = $('oh-'+k).value.trim().slice(0,300));
  if (!h.number || !h.title) return toast('Belge numarası ve başlık zorunludur.','error');
  if (h.url && !oaSafeUrl(h.url)) return toast('Belge bağlantısı https:// ile başlamalıdır.','error');
  if (await oaSaveHit(hitId, h)) closeModal();
}
async function oaSaveHit(hitId, h){
  const fid=OA.fid, a=oaRec(fid);
  if (!hitId) { const dup = oaList(a.hits).find(x=>oaNorm(x.number)===oaNorm(h.number)); if (dup && !confirm(h.number+' numaralı belge zaten kayıtlı. Yine de eklensin mi?')) return false; }
  const id = hitId || B.newKey('internal'); const old = hitId ? (a.hits||{})[hitId] : null;
  const rec = {...h, at: old ? old.at : Date.now(), byName: old ? old.byName : oaMe(), ...(old?{editedAt:Date.now(), editedByName:oaMe()}:{})};
  try { await oaUpdate(fid, {['hits/'+id]:rec, ...(a.status==='acik'?{status:'inceleme'}:{})}, (hitId?'Belge güncellendi: ':'Belge eklendi: ')+h.number+(h.category?' ('+h.category+')':'')); toast(hitId?'Belge güncellendi.':'Belge kaydedildi.','success'); return true; }
  catch(e){ toast(errMsg(e),'error'); return false; }
}
async function oaSetCat(id, c){ const h=(oaRec(OA.fid).hits||{})[id]; if (!h) return; try { await oaUpdate(OA.fid, {['hits/'+id+'/category']:c}, 'Kategori: '+h.number+' → '+(c||'–')); } catch(e){ toast(errMsg(e),'error'); } }
async function oaDelHit(id){ const h=(oaRec(OA.fid).hits||{})[id]; if (!h || !confirm(h.number+' belge kaydı silinsin mi?')) return; try { await oaUpdate(OA.fid, {['hits/'+id]:null}, 'Belge silindi: '+h.number); } catch(e){ toast(errMsg(e),'error'); } }

// ---------- 7. DEĞERLENDİRME ----------
OA_PANES.degerlendirme = () => {
  const f=S.files[OA.fid], ev=OA.draft.eval; const opts=oaOverallOpts(f);
  const disc = OA.form && OA.form.q8 ? OA.form.q8 : '';
  return `
  ${disc?`<div class="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 mb-5 text-sm text-blue-900"><div class="text-[11px] font-bold uppercase mb-1"><i class="fas fa-bullhorn mr-1"></i>Buluşçunun ifşa beyanı (form, soru 8)</div><div class="whitespace-pre-line">${esc(disc)}</div><div class="text-[11px] text-blue-700 mt-1.5">Buluşçunun kendi açıklaması başvuru tarihinden önceki 12 ay içindeyse SMK m.84 kapsamında yeniliği etkilemeyebilir; tarihleri kontrol edin.</div></div>`:''}
  ${oaCard('Ölçüt bazında değerlendirme','fa-list-ol', `<div class="space-y-4">${oaCriteria(f).map(([k,l])=>{ const v=(ev.c||{})[k]||{}; return `<div class="grid md:grid-cols-3 gap-3 items-start"><div><div class="font-semibold text-sm">${esc(l)}</div>${k==='inventive'?'<div class="text-[11px] text-slate-400">X/Y belgeleri birlikte değerlendirin</div>':''}${k==='novelty'&&f.type==='faydali'?'<div class="text-[11px] text-slate-400">Faydalı modelde buluş basamağı aranmaz</div>':''}</div>
      <div class="flex flex-wrap gap-1.5">${Object.entries(OA_VERDICT).map(([vk,V])=>`<button onclick="oaSetVerdict('${k}','${vk}')" id="oa-v-${k}-${vk}" class="chip ${v.v===vk?V.cls+' ring-2 ring-offset-1 ring-violet-300':'bg-white text-slate-500 ring-1 ring-slate-200'} !py-1 cursor-pointer">${V.label}</button>`).join('')}</div>
      <textarea rows="2" class="inp text-sm" placeholder="Gerekçe (ilgili belge numaraları)" oninput="oaSet('eval.c.${k}.note', this.value)">${esc(v.note||'')}</textarea></div>`; }).join('')}</div>`)}
  ${oaCard('Genel sonuç ve öneri','fa-flag-checkered', `<div class="space-y-1.5 mb-4">${Object.entries(opts).map(([k,l])=>`<label class="flex items-center gap-2 text-sm p-2 rounded-lg border ${ev.overall===k?'border-violet-300 bg-violet-50':'border-slate-100 hover:bg-slate-50'} cursor-pointer"><input type="radio" name="oa-overall" ${ev.overall===k?'checked':''} onchange="oaSet('eval.overall','${k}');oaRenderPane()"> ${esc(l)}</label>`).join('')}</div>
    <label class="lbl">Değerlendirme ve sonuç (rapora girer)</label><textarea rows="7" class="inp leading-relaxed" oninput="oaSet('eval.text', this.value)" placeholder="Bulunan en yakın belgeleri ve buluşla farklarını özetleyin. Hangi özelliklerin tekniğin bilinen durumunda bulunmadığını belirtin.">${esc(ev.text||'')}</textarea>
    <div class="mt-3"><label class="lbl">İstem / kapsam önerisi (isteğe bağlı)</label><textarea rows="3" class="inp" oninput="oaSet('eval.claims', this.value)" placeholder="Bağımsız istemde öne çıkarılması önerilen özellikler…">${esc(ev.claims||'')}</textarea></div>`)}
  ${oaSaveBar()}`;
};
function oaSetVerdict(k, v){ const cur=((OA.draft.eval.c||{})[k]||{}).v; oaSet('eval.c.'+k+'.v', cur===v?'':v); Object.keys(OA_VERDICT).forEach(vk=>{ const el=$('oa-v-'+k+'-'+vk); if (el) el.className = 'chip '+((OA.draft.eval.c[k].v===vk)?OA_VERDICT[vk].cls+' ring-2 ring-offset-1 ring-violet-300':'bg-white text-slate-500 ring-1 ring-slate-200')+' !py-1 cursor-pointer'; }); }

// ---------- 8. RAPOR ----------
OA_PANES.rapor = () => {
  const f=S.files[OA.fid], a=oaRec(OA.fid);
  const miss = oaChecklist(f,a).filter(x=>!x[1]);
  return `
  <div class="flex flex-wrap items-center gap-2 mb-4">
    <button onclick="oaPrint()" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-print"></i> Yazdır / PDF</button>
    <button onclick="oaWord()" class="btn btn-s"><i class="fas fa-file-word text-blue-600"></i> Word indir</button>
    <button onclick="oaWord(true)" class="btn btn-s" title="Word raporu dosyanın belgelerine 'yalnız TTO' olarak eklenir"><i class="fas fa-paperclip"></i> Dosya belgelerine kaydet</button>
    ${a.status!=='rapor'&&a.status!=='kapali'?`<button onclick="oaSetStatus('rapor')" class="btn btn-s ml-auto"><i class="fas fa-file-circle-check text-emerald-600"></i> “Rapor hazır” olarak işaretle</button>`:''}
  </div>
  ${OA.dirty?'<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2 mb-3"><i class="fas fa-circle-exclamation mr-1"></i>Rapor kaydedilmiş verilerle hazırlanır. Kaydedilmemiş değişiklikleriniz var.</div>':''}
  ${miss.length?`<div class="rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 px-3 py-2 mb-3"><b>Kontrol listesinde eksik adımlar:</b> ${miss.map(x=>esc(x[0])).join(' · ')}</div>`:''}
  <div class="bg-slate-100 rounded-xl p-6"><div class="bg-white shadow-sm mx-auto max-w-[800px] px-10 py-8 oa-paper">${oaReportHtml(OA.fid)}</div></div>`;
};
function oaReportData(fid){
  const f=S.files[fid], a=oaRec(fid)||{}, k=oaKind(f), st=a.strategy||{}, ev=a.eval||{};
  const runs = oaList(a.runs).sort((x,y)=>(x.at||0)-(y.at||0));
  const hits = oaList(a.hits).sort((x,y)=>(OA_CAT_ORDER[x.category]??9)-(OA_CAT_ORDER[y.category]??9));
  const last = oaList(a.scans).sort((x,y)=>(y.at||0)-(x.at||0))[0];
  const title = k==='marka' ? 'MARKA ÖN ARAŞTIRMA RAPORU' : (k==='tasarim' ? 'ENDÜSTRİYEL TASARIM ÖN ARAŞTIRMA RAPORU' : (f.type==='faydali' ? 'FAYDALI MODEL ÖN ARAŞTIRMA RAPORU' : 'PATENT ÖN ARAŞTIRMA RAPORU'));
  const info = [['TTO dosya no', f.ttoNo||'—'], ['Araştırma türü', typeOf(f).label], [k==='marka'?'Marka':'Başlık', f.title],
    [k==='marka'?'Başvuru sahibi':'Buluşçu(lar)', k==='marka'?(st.owner||f.owner||''):inventorsOf(f).map(p=>p.name).join(', ')],
    ...(k==='marka'?[['Nice sınıfları', st.classes||'']]:[['Başvuru sahibi / birim', st.owner||f.owner||'']]),
    ['Araştırmayı yapan', a.assigneeName||''], ['Araştırma durumu', (OA_STATUS[a.status]||OA_STATUS.acik).label], ['Rapor tarihi', fmtD(today())]];
  const summary = k==='patent' ? [['problem','Çözülmek istenen problem'],['principle','Çalışma prensibi'],['purpose','Amaç ve hedef'],['area','Uygulama alanları']].filter(([x])=>String(st[x]||'').trim()).map(([x,l])=>[l, st[x]])
    : k==='tasarim' ? [['area','Ürün ve kullanım alanı']].filter(([x])=>String(st[x]||'').trim()).map(([x,l])=>[l, st[x]]) : [];
  const features = oaLines(st.features);
  const strategy = k==='marka' ? [['Benzer yazımlar', st.variants], ['Nice sınıfları', st.classes], ['Mal ve hizmetler', st.area]]
    : [['Türkçe anahtar kelimeler', st.tr], ['İngilizce anahtar kelimeler', st.en], [k==='tasarim'?'Locarno sınıfları':'IPC / CPC sınıfları', st.classes]];
  const coverage = oaSources(f).filter(s=>s!=='Diğer').map(s=>[s, runs.filter(r=>r.source===s).length]);
  const crit = oaCriteria(f).map(([ck,l])=>{ const v=(ev.c||{})[ck]||{}; return [l, (OA_VERDICT[v.v]||{}).label||'Değerlendirilmedi', v.note||'']; });
  return {f, a, k, st, ev, runs, hits, last, title, info, summary, features, strategy:strategy.filter(x=>String(x[1]||'').trim()), coverage, crit, overall: ev.overall ? oaOverallOpts(f)[ev.overall] : '', org: setting().orgName};
}
const OA_DISCLAIMER = 'Bu rapor, yayımlanmış ve erişilebilen kaynaklarda yapılan ön araştırmanın kaydıdır. Yayımlanmamış başvuruları kapsamaz; patentlenebilirlik, tescil edilebilirlik veya faaliyet serbestisi (FTO) görüşü yerine geçmez. Rapor gizlidir; yalnızca TTO iç değerlendirmesi ve ilgili kurul için hazırlanmıştır.';
function oaReportHtml(fid){
  const D = oaReportData(fid); const cats=oaCatsFor(D.f); let n=0; const H = t => `<h2>${++n}. ${t}</h2>`;
  let h = `<div class="rp-head"><div class="rp-org">T.C. ${esc(trUpper(TENANT?TENANT.name:''))}<br>TEKNOLOJİ TRANSFER OFİSİ</div><h1>${esc(D.title)}</h1><div class="rp-conf">GİZLİ · TTO İÇ KULLANIM</div></div>
    <table class="rp-kv">${D.info.map(([l,v])=>`<tr><th>${esc(l)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  if (D.summary.length || D.features.length) { h += H(D.k==='tasarim'?'Tasarımın özeti':'Buluşun özeti') + D.summary.map(([l,v])=>`<p><b>${esc(l)}:</b> ${esc(v).replace(/\n/g,'<br>')}</p>`).join('') + (D.features.length?`<p><b>${D.k==='tasarim'?'Ayırt edici görsel özellikler':'Yenilikçi olduğu düşünülen özellikler'}</b></p><ol>${D.features.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''); }
  h += H('Arama stratejisi ve kapsam') + (D.strategy.length?D.strategy.map(([l,v])=>`<p><b>${esc(l)}:</b> ${esc(v)}</p>`).join(''):'<p class="rp-muted">Strateji girilmemiş.</p>')
    + `<p><b>Taranan kaynaklar:</b> ${D.coverage.map(([s,c])=>`${esc(s)} ${c?'✔ ('+c+')':'✘'}`).join(' · ')}</p>`;
  h += H('Tarama günlüğü') + (D.runs.length ? `<table class="rp-grid"><thead><tr><th>Tarih</th><th>Kaynak</th><th>Sorgu</th><th>Sonuç</th><th>Not</th></tr></thead><tbody>${D.runs.map(r=>`<tr><td class="nw">${fmtD(dStr(new Date(r.at)))}</td><td>${esc(r.source)}</td><td><code>${esc(r.query)}</code></td><td class="c">${r.count===''||r.count==null?'—':esc(r.count)}</td><td>${esc(r.outcome)}</td></tr>`).join('')}</tbody></table>` : '<p class="rp-muted">Tarama günlüğüne kayıt girilmemiş.</p>')
    + (D.last ? `<p><b>Son otomatik tarama</b> (${fmtTs(D.last.at)}${D.last.demo?', demo':''}): ${oaArr(D.last.sources).map(s=>esc(s.source)+' – '+esc(s.status)).join('; ')}. Önerilen ${oaArr(D.last.documents).length} belge incelenmiştir.</p>` : '');
  h += H('İncelenen belgeler') + (D.hits.length ? `<table class="rp-grid"><thead><tr><th>Kat.</th><th>Belge no</th><th>Başlık</th><th>Hak sahibi</th><th>Tarih</th><th>Karşılaştırma notu</th></tr></thead><tbody>${D.hits.map(x=>`<tr><td class="c"><b>${esc((cats[x.category]||{}).label||'–')}</b></td><td class="mono">${esc(x.number)}</td><td>${esc(x.title)}</td><td>${esc(x.owner||'')}</td><td class="nw">${esc(x.date||'')}</td><td>${esc(x.notes||'')}</td></tr>`).join('')}</tbody></table>`
      + (D.k!=='marka'?'<p class="rp-small">X: Tek başına yeniliği veya buluş basamağını etkileyebilecek belge. Y: Başka bir belgeyle birlikte buluş basamağını etkileyebilecek belge. A: Genel teknik durumu gösteren belge.</p>':'') : '<p class="rp-muted">İncelenen belge kaydı yok.</p>');
  h += H('Değerlendirme') + `<table class="rp-grid"><thead><tr><th>Ölçüt</th><th>Görüş</th><th>Gerekçe</th></tr></thead><tbody>${D.crit.map(([l,v,nt])=>`<tr><td>${esc(l)}</td><td class="nw"><b>${esc(v)}</b></td><td>${esc(nt)}</td></tr>`).join('')}</tbody></table>`
    + `<p class="rp-pre">${esc(D.ev.text||'') || '<i class="rp-muted">Değerlendirme metni girilmemiş.</i>'}</p>`
    + (D.ev.claims?`<p><b>İstem / kapsam önerisi:</b><br>${esc(D.ev.claims).replace(/\n/g,'<br>')}</p>`:'')
    + `<div class="rp-result"><b>Sonuç ve öneri:</b> ${esc(D.overall||'—')}</div>`;
  h += `<p class="rp-disc">${esc(OA_DISCLAIMER)}</p><table class="rp-sign"><tr><td>Hazırlayan<br><br>${esc(D.a.assigneeName||'')}<br>Tarih / İmza</td><td>Kontrol eden<br><br><br>Ad Soyad / Tarih / İmza</td><td>TTO Koordinatörü<br><br><br>Ad Soyad / Tarih / İmza</td></tr></table>`;
  return h;
}
const OA_REPORT_CSS = `.oa-paper,.rp-body{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:13px;color:#111;line-height:1.45}
.rp-head{text-align:center;margin-bottom:14px}.rp-org{font-weight:700;font-size:12px;letter-spacing:.03em}.rp-head h1{font-size:17px;font-weight:800;margin:8px 0 4px}.rp-conf{display:inline-block;font-size:10px;font-weight:700;color:#b91c1c;border:1px solid #b91c1c;padding:1px 8px;border-radius:3px;letter-spacing:.06em}
.oa-paper h2,.rp-body h2{font-size:14px;font-weight:800;margin:18px 0 6px;border-bottom:1.5px solid #111;padding-bottom:2px}
.oa-paper p,.rp-body p{margin:4px 0}.oa-paper ol,.rp-body ol{margin:4px 0 4px 22px;list-style:decimal}
table.rp-kv,table.rp-grid,table.rp-sign{width:100%;border-collapse:collapse;margin:6px 0}
table.rp-kv th{width:34%;text-align:left;background:#f1f5f9;font-weight:600}table.rp-kv th,table.rp-kv td,table.rp-grid th,table.rp-grid td{border:1px solid #94a3b8;padding:3px 6px;vertical-align:top;font-size:12px}
table.rp-grid th{background:#e2e8f0;text-align:left}td.nw{white-space:nowrap}td.c{text-align:center}td.mono,code{font-family:Consolas,monospace;font-size:11px;word-break:break-all}
.rp-muted{color:#64748b}.rp-small{font-size:11px;color:#475569}.rp-pre{white-space:pre-line}.rp-result{border:1.5px solid #111;padding:6px 10px;margin:10px 0;background:#f8fafc}
.rp-disc{font-size:10.5px;color:#475569;border-top:1px solid #cbd5e1;padding-top:6px;margin-top:14px}table.rp-sign td{width:33%;border:1px solid #94a3b8;padding:8px;height:80px;vertical-align:top;font-size:12px;text-align:center}`;
(function(){ const s=document.createElement('style'); s.textContent=OA_REPORT_CSS; document.head.appendChild(s); })();
function oaPrint(){
  const f=S.files[OA.fid]; const w = window.open('', '_blank'); if (!w) return toast('Açılır pencere engellendi. Tarayıcıda bu site için açılır pencerelere izin verin.','error');
  w.document.write(`<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc((f.ttoNo?f.ttoNo+' ':'')+'Ön Araştırma Raporu')}</title><style>${OA_REPORT_CSS} body{margin:0} .rp-body{max-width:800px;margin:0 auto;padding:28px} .np{text-align:right;margin-bottom:10px} .np button{font:inherit;padding:6px 14px;cursor:pointer} @media print{.np{display:none}.rp-body{padding:0} @page{size:A4;margin:16mm 15mm} tr{page-break-inside:avoid}}</style></head><body><div class="rp-body"><div class="np"><button onclick="print()">Yazdır / PDF olarak kaydet</button></div>${oaReportHtml(OA.fid)}</div></body></html>`);
  w.document.close(); setTimeout(()=>{ try { w.focus(); w.print(); } catch(e){} }, 400);
  oaUpdate(OA.fid, {}, 'Rapor yazdırıldı / PDF').catch(()=>{});
}

// ---------- Word (.docx) rapor ----------
function oaDocx(fid){
  const D = oaReportData(fid); const cats=oaCatsFor(D.f); let n=0; const Hd = t => P(R(`${++n}. ${t}`,{b:true, sz:24}),{before:220, after:80, keepNext:true});
  const out = [];
  const kvRows = D.info.map(([l,v])=>TR([TC(P(R(l,{b:true, sz:19})),{w:3200, shade:'F1F5F9'}), TC(P(R(v,{sz:19})),{w:CW-3200})]));
  out.push(TBL([3200, CW-3200], kvRows));
  if (D.summary.length || D.features.length) {
    out.push(Hd(D.k==='tasarim'?'Tasarımın özeti':'Buluşun özeti'));
    D.summary.forEach(([l,v])=>out.push(P([R(l+': ',{b:true}), R(v)].join(''),{align:'both'})));
    if (D.features.length) { out.push(P(R(D.k==='tasarim'?'Ayırt edici görsel özellikler':'Yenilikçi olduğu düşünülen özellikler',{b:true}),{before:60})); D.features.forEach((x,i)=>out.push(P(R((i+1)+'. '+x),{ind:360}))); }
  }
  out.push(Hd('Arama stratejisi ve kapsam'));
  D.strategy.forEach(([l,v])=>out.push(P([R(l+': ',{b:true}), R(v)].join(''))));
  out.push(P([R('Taranan kaynaklar: ',{b:true}), R(D.coverage.map(([s,c])=>s+(c?' ✔ ('+c+')':' ✘')).join(' · '))].join('')));
  out.push(Hd('Tarama günlüğü'));
  if (D.runs.length) { const W=[1150,1700,3300,700,CW-6850]; out.push(TBL(W, [TR(['Tarih','Kaynak','Sorgu','Sonuç','Not'].map((t,i)=>TC(P(R(t,{b:true,sz:17})),{w:W[i], shade:'E2E8F0'}))), ...D.runs.map(r=>TR([fmtD(dStr(new Date(r.at))), r.source, r.query, (r.count===''||r.count==null)?'—':String(r.count), r.outcome||''].map((t,i)=>TC(P(R(t,{sz:17})),{w:W[i], v:'top'}))))])); }
  else out.push(P(R('Tarama günlüğüne kayıt girilmemiş.',{i:true, color:'64748B'})));
  if (D.last) out.push(P([R('Son otomatik tarama ',{b:true}), R('('+fmtTs(D.last.at)+(D.last.demo?', demo':'')+'): '+oaArr(D.last.sources).map(s=>s.source+' – '+s.status).join('; ')+'. Önerilen '+oaArr(D.last.documents).length+' belge incelenmiştir.',{sz:19})].join('')));
  out.push(Hd('İncelenen belgeler'));
  if (D.hits.length) { const W=[550,1650,2700,1500,1050,CW-7450]; out.push(TBL(W, [TR(['Kat.','Belge no','Başlık','Hak sahibi','Tarih','Karşılaştırma notu'].map((t,i)=>TC(P(R(t,{b:true,sz:17})),{w:W[i], shade:'E2E8F0'}))), ...D.hits.map(x=>TR([(cats[x.category]||{}).label||'–', x.number, x.title, x.owner||'', x.date||'', x.notes||''].map((t,i)=>TC(P(R(t,{sz:17, b:i===0}),{align:i===0?'center':undefined}),{w:W[i], v:'top'}))))]));
    if (D.k!=='marka') out.push(P(R('X: Tek başına yeniliği veya buluş basamağını etkileyebilecek belge. Y: Başka bir belgeyle birlikte buluş basamağını etkileyebilecek belge. A: Genel teknik durumu gösteren belge.',{sz:16, color:'475569'}))); }
  else out.push(P(R('İncelenen belge kaydı yok.',{i:true, color:'64748B'})));
  out.push(Hd('Değerlendirme'));
  const WC=[2600,1900,CW-4500]; out.push(TBL(WC, [TR(['Ölçüt','Görüş','Gerekçe'].map((t,i)=>TC(P(R(t,{b:true,sz:18})),{w:WC[i], shade:'E2E8F0'}))), ...D.crit.map(r=>TR(r.map((t,i)=>TC(P(R(t,{sz:18, b:i===1})),{w:WC[i], v:'top'}))))]));
  out.push(...textParas(D.ev.text, {empty:'Değerlendirme metni girilmemiş.'}));
  if (D.ev.claims) { out.push(P(R('İstem / kapsam önerisi:',{b:true}),{before:80})); out.push(...textParas(D.ev.claims)); }
  out.push(TBL([CW], [TR([TC(P([R('Sonuç ve öneri: ',{b:true}), R(D.overall||'—')].join('')),{w:CW, shade:'F8FAFC'})])]));
  out.push(P(R(OA_DISCLAIMER,{sz:16, color:'475569'}),{before:120, align:'both'}));
  const WS=[Math.floor(CW/3), Math.floor(CW/3), CW-2*Math.floor(CW/3)];
  out.push(TBL(WS, [TR([['Hazırlayan', D.a.assigneeName||''], ['Kontrol eden',''], ['TTO Koordinatörü','']].map(([l,nm],i)=>TC([P(R(l,{b:true}),{align:'center'}), P(R(nm||' '),{align:'center', before:200}), P(R('Ad Soyad / Tarih / İmza',{sz:16, color:'404040'}),{align:'center', before:360})],{w:WS[i], v:'top'})), {h:1500})]));
  return oaPackDocx(D, out.join(''));
}
function oaPackDocx(D, body){
  const f=D.f, files={};
  const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr1"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="${PAGE_W}" w:h="16838"/><w:pgMar w:top="1900" w:right="${MARG}" w:bottom="1100" w:left="${MARG}" w:header="500" w:footer="450" w:gutter="0"/></w:sectPr>`;
  files['word/document.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}${sect}</w:body></w:document>`;
  files['word/header1.xml'] = headerXml(D.title);
  const tab = `<w:tabs><w:tab w:val="right" w:pos="${CW}"/></w:tabs>`;
  const fld = n => `<w:fldSimple w:instr=" ${n} "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`;
  files['word/footer1.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="999999"/></w:pBdr>${tab}<w:spacing w:after="0"/></w:pPr>${R('GİZLİ · TTO iç kullanım',{sz:16, color:'B91C1C', b:true})}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:tab/><w:t xml:space="preserve">${xe((f.ttoNo?f.ttoNo+'  ·  ':'')+'Ön Araştırma Raporu  ·  Sayfa ')}</w:t></w:r>${fld('PAGE')}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> / </w:t></w:r>${fld('NUMPAGES')}</w:p></w:ftr>`;
  files['word/styles.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
  files['word/_rels/document.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdHdr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`;
  files['_rels/.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['docProps/core.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe('Ön Araştırma Raporu - '+f.title)}</dc:title><dc:creator>TTO Takip</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0,19)}Z</dcterms:created></cp:coreProperties>`;
  files['[Content_Types].xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const order = ['[Content_Types].xml','_rels/.rels', ...Object.keys(files).filter(x=>!['[Content_Types].xml','_rels/.rels'].includes(x))];
  return zipStore(order.map(name => ({name, data:new TextEncoder().encode(files[name])})));
}
async function oaWord(attach){
  const fid=OA.fid, f=S.files[fid];
  try {
    const bytes = oaDocx(fid);
    const name = asciiName((f.ttoNo?f.ttoNo+'_':'')+'On_Arastirma_Raporu_'+f.title.slice(0,40))+'.docx';
    const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (attach) {
      const file = new File([bytes], name.replace(/\.docx$/, '_'+today()+'.docx'), {type});
      const err = validateFile(file); if (err) return toast(err,'error');
      toast('Rapor dosya belgelerine kaydediliyor…','info');
      await uploadDoc(fid, file, false);
      await oaUpdate(fid, {lastReportDocAt:Date.now()}, 'Word raporu dosya belgelerine kaydedildi (yalnız TTO)');
      toast('Rapor dosyanın belgelerine "yalnız TTO" olarak eklendi.','success');
    } else {
      const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([bytes],{type})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 60000);
      oaUpdate(fid, {}, 'Word raporu indirildi').catch(()=>{});
    }
  } catch(e){ console.error(e); toast('Word raporu oluşturulamadı: '+errMsg(e),'error'); }
}

// ---------- 9. ETKİNLİK ----------
OA_PANES.etkinlik = () => {
  const a=oaRec(OA.fid); const ev=oaList(a.events).sort((x,y)=>(y.at||0)-(x.at||0));
  return oaCard('Etkinlik kaydı','fa-clock-rotate-left', ev.length?`<div class="relative pl-6"><div class="absolute left-2 top-1 bottom-1 w-px bg-slate-200"></div>${ev.map(e=>`<div class="relative mb-3"><span class="absolute -left-[21px] top-1 w-3 h-3 rounded-full bg-violet-400 ring-4 ring-white"></span><div class="text-sm">${esc(e.action)}</div><div class="text-[11px] text-slate-400">${fmtTs(e.at)} · ${esc(e.byName||'')}</div></div>`).join('')}</div>`:'<p class="text-sm text-slate-400">Kayıt yok.</p>');
};

// ============================================================
// MENÜ EKRANI: ÖN ARAŞTIRMALAR
// ============================================================
function oaRows(){
  const F = S.oaF = Object.assign({q:'', st:'', resp:'', type:''}, S.oaF||{}); const q=F.q.trim().toLocaleLowerCase('tr');
  return list(S.files).map(f=>({f, a:oaRec(f.id)})).filter(({f,a}) => {
    const st = F.st;
    if (st==='yok') { if (a || !['basvuru','on_inceleme','eksik','kurul'].includes(f.stage)) return false; }
    else if (st==='tum') { if (!a) return false; }
    else if (st==='gec') { if (!(a && ['acik','inceleme'].includes(a.status) && a.due && daysBetween(today(), a.due)<0)) return false; }
    else if (st) { if (!a || a.status!==st) return false; }
    else if (a ? !['acik','inceleme'].includes(a.status) : !['basvuru','on_inceleme'].includes(f.stage)) return false;
    if (F.resp && (!a || a.assignee!==F.resp)) return false;
    if (F.type && f.type!==F.type) return false;
    if (q) { const hay=[f.title, f.ttoNo, a&&a.assigneeName, ...(a?oaList(a.hits).map(h=>h.number+' '+h.title):[]), ...inventorsOf(f).map(p=>p.name)].join(' ').toLocaleLowerCase('tr'); if (!hay.includes(q)) return false; }
    return true;
  }).sort((x,y)=>{ const r = v => v.a ? ({inceleme:0, acik:1, rapor:2, kapali:3}[v.a.status]??4) : -1; return r(x)-r(y) || ((x.a&&x.a.due)||'9').localeCompare((y.a&&y.a.due)||'9') || (y.f.updatedAt||0)-(x.f.updatedAt||0); });
}
VIEWS.arastirma = {
  mount(){
    setTop('Ön Araştırma', 'Patent, faydalı model, tasarım ve marka yenilik / benzerlik taramaları', `<button onclick="oaImportModal()" class="btn btn-s"><i class="fas fa-file-import"></i> Arama Arşivi'nden aktar</button><button onclick="oaExportXlsx()" class="btn btn-s"><i class="fas fa-file-excel"></i> Excel'e aktar</button>`);
    const F = S.oaF = Object.assign({q:'', st:'', resp:'', type:''}, S.oaF||{});
    $('view').innerHTML = `<div id="oa-stats" class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4"></div>
      <div class="card p-3 mb-4 flex flex-wrap items-center gap-2">
        <div class="relative flex-1 min-w-[220px]"><i class="fas fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i><input value="${esc(F.q)}" oninput="S.oaF.q=this.value;VIEWS.arastirma.update()" placeholder="Başlık, dosya no, buluşçu, belge numarası ara…" class="inp pl-9"></div>
        <select id="oa-f-st" class="inp !w-auto" onchange="S.oaF.st=this.value;VIEWS.arastirma.update()"><option value="">Açık işler + başlatılmayanlar</option><option value="yok" ${F.st==='yok'?'selected':''}>Başlatılmamış (TTO aşamasında)</option>${Object.entries(OA_STATUS).map(([k,s])=>`<option value="${k}" ${F.st===k?'selected':''}>${s.label}</option>`).join('')}<option value="gec" ${F.st==='gec'?'selected':''}>Hedef tarihi geçen</option><option value="tum" ${F.st==='tum'?'selected':''}>Tüm araştırmalar</option></select>
        <select class="inp !w-auto" onchange="S.oaF.type=this.value;VIEWS.arastirma.update()"><option value="">Tüm türler</option>${Object.entries(TYPES).map(([k,t])=>`<option value="${k}" ${F.type===k?'selected':''}>${t.label}</option>`).join('')}</select>
        <select class="inp !w-auto" onchange="S.oaF.resp=this.value;VIEWS.arastirma.update()"><option value="">Tüm sorumlular</option>${oaStaffList().map(s=>`<option value="${esc(ek(s.email))}" ${F.resp===ek(s.email)?'selected':''}>${esc(s.name)}</option>`).join('')}</select>
      </div><div id="oa-out"></div>`;
  },
  update(){
    const out=$('oa-out'); if (!out) return; if (!S.loaded.files || !S.loaded.internal) { out.innerHTML=loading(); return; }
    const all = list(S.files).map(f=>({f,a:oaRec(f.id)})); const withA = all.filter(x=>x.a);
    const open = withA.filter(x=>['acik','inceleme'].includes(x.a.status)); const late = open.filter(x=>x.a.due && daysBetween(today(),x.a.due)<0);
    const st = $('oa-stats'); const setF = v => `S.oaF.st='${v}';VIEWS.arastirma.mount();VIEWS.arastirma.update()`;
    if (st) st.innerHTML = stat('Açık araştırma', open.length, 'fa-magnifying-glass', 'bg-blue-100 text-blue-700', setF('inceleme'))
      + stat('Hedef tarihi geçen', late.length, 'fa-clock', late.length?'bg-red-100 text-red-700':'bg-slate-100 text-slate-500', setF('gec'))
      + stat('Bana atanan (açık)', open.filter(x=>x.a.assignee===S.user.ek).length, 'fa-user-check', 'bg-violet-100 text-violet-700', `S.oaF.resp='${S.user.ek}';S.oaF.st='';VIEWS.arastirma.mount();VIEWS.arastirma.update()`)
      + stat('Rapor hazır', withA.filter(x=>x.a.status==='rapor').length, 'fa-file-circle-check', 'bg-emerald-100 text-emerald-700', setF('rapor'))
      + stat('Başlatılmamış', all.filter(x=>!x.a && ['basvuru','on_inceleme','eksik','kurul'].includes(x.f.stage)).length, 'fa-circle-plus', 'bg-slate-100 text-slate-600', setF('yok'));
    const rows = oaRows();
    if (!rows.length) { out.innerHTML = emptyState('fa-magnifying-glass-chart','Kayıt yok','Bu filtreye uyan ön araştırma yok. Bir dosyanın ayrıntısından “Ön araştırmayı başlat” ile başlayabilirsiniz.'); return; }
    out.innerHTML = `<div class="card overflow-hidden"><div class="overflow-x-auto"><table class="tbl w-full min-w-[980px]"><thead><tr><th>Dosya</th><th>Tür</th><th>Dosya aşaması</th><th>Araştırma</th><th>Sorumlu</th><th>Hedef tarih</th><th class="text-center">Tarama</th><th>Belgeler</th><th>Öneri</th><th></th></tr></thead><tbody>
      ${rows.map(({f,a})=>{ const hits=a?oaList(a.hits):[]; const cats=Object.keys(oaCatsFor(f)); const pr=a?oaProgress(f,a):0;
        return `<tr class="row" onclick="${a?`oaOpen('${f.id}')`:`openDetail('${f.id}')`}">
        <td class="max-w-[280px]"><div class="font-semibold text-slate-800 leading-snug">${esc(f.title)}</div>${ttoNoHtml(f)}</td><td>${typeChip(f)}</td>
        <td class="text-xs text-slate-600">${esc(stageOf(f).label)}</td>
        <td>${a?`${oaStatusChip(a.status)}<div class="h-1 bg-slate-100 rounded-full mt-1.5 w-24"><div class="h-full rounded-full ${pr>=100?'bg-emerald-500':'bg-violet-500'}" style="width:${pr}%"></div></div>`:'<span class="chip bg-violet-50 text-violet-700">Başlatılmadı</span>'}</td>
        <td class="text-xs text-slate-600">${a?esc(a.assigneeName||''):'<span class="text-slate-300">—</span>'}</td>
        <td class="text-xs">${a&&a.due?`<div>${fmtD(a.due)}</div>${['acik','inceleme'].includes(a.status)?dueChip(a.due):''}`:'<span class="text-slate-300">—</span>'}</td>
        <td class="text-center text-xs">${a?oaList(a.runs).length:''}</td>
        <td class="text-xs">${a?(hits.length?cats.map(c=>{ const n=hits.filter(h=>h.category===c).length; return n?`${oaCatChip(f,c)}<span class="mr-1.5"> ${n}</span>`:''; }).join('')+`<span class="text-slate-400">${hits.length} belge</span>`:'<span class="text-slate-300">—</span>'):''}</td>
        <td class="text-xs max-w-[180px]">${a&&a.eval&&a.eval.overall?`<span class="chip ${oaOverallCls(a.eval.overall)} !whitespace-normal !rounded-md !text-left">${esc(oaOverallOpts(f)[a.eval.overall]||'')}</span>`:''}</td>
        <td onclick="event.stopPropagation()">${a?`<button onclick="oaOpen('${f.id}')" class="btn btn-s !py-1 text-xs">Aç</button>`:`<button onclick="oaStart('${f.id}')" class="btn btn-p !py-1 text-xs !bg-violet-600 hover:!bg-violet-700">Başlat</button>`}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }
};
function oaExportXlsx(){
  const rows = list(S.files).map(f=>({f,a:oaRec(f.id)})).filter(x=>x.a).map(({f,a})=>{ const hits=oaList(a.hits); const ev=a.eval||{};
    return [f.ttoNo||'', typeOf(f).label, f.title, stageOf(f).label, (OA_STATUS[a.status]||OA_STATUS.acik).label, a.assigneeName||'', a.startedAt?dStr(new Date(a.startedAt)):'', a.due||'', a.reportAt?dStr(new Date(a.reportAt)):'', oaList(a.runs).length,
      hits.filter(h=>h.category==='X'||h.category==='yuksek').length, hits.filter(h=>h.category==='Y'||h.category==='orta').length, hits.filter(h=>h.category==='A'||h.category==='dusuk').length, hits.length, ev.overall?oaOverallOpts(f)[ev.overall]:'', oaProgress(f,a)]; });
  const cols=[{h:'TTO No',w:15},{h:'Tür',w:16},{h:'Başlık',w:46},{h:'Dosya Aşaması',w:26},{h:'Araştırma Durumu',w:15},{h:'Sorumlu',w:20},{h:'Başlangıç',w:12,date:true},{h:'Hedef Tarih',w:12,date:true},{h:'Rapor Tarihi',w:12,date:true},{h:'Tarama Sayısı',w:9,num:true},{h:'X / Yüksek',w:9,num:true},{h:'Y / Orta',w:9,num:true},{h:'A / Düşük',w:9,num:true},{h:'Toplam Belge',w:9,num:true},{h:'Öneri',w:44},{h:'Kontrol Listesi %',w:10,num:true}];
  downloadXlsx([{name:'Ön Araştırma', title:setting().orgName+' — Ön Araştırma Listesi ('+fmtD(today())+')', cols, rows}], asciiName('TTO_on_arastirma_'+today())+'.xlsx');
}

// ============================================================
// AYARLAR: OTOMATİK TARAMA SERVİSİ
// ============================================================
function oaSettingsCard(ro){
  const c = S.settings||{};
  return `<div class="card p-5"><h3 class="font-bold mb-1"><i class="fas fa-magnifying-glass-chart mr-1 text-violet-600"></i>Ön araştırma</h3>
    <p class="text-xs text-slate-500 mb-4">Otomatik patent taraması EPO Open Patent Services (OPS) üzerinden, kurumun kendi ara servisiyle yapılır. EPO anahtarları tarayıcıya hiç gelmez; servis yalnızca giriş yapmış aktif TTO personelinin isteğini kabul eder. Kurulum: <b>tarama-servisi/KURULUM.md</b>.</p>
    <div class="grid md:grid-cols-3 gap-3 items-end">
      <div class="md:col-span-2"><label class="lbl">Otomatik tarama servisi adresi</label><input id="st-scanurl" class="inp font-mono text-xs" placeholder="https://tto-tarama.ornek.workers.dev" value="${esc(c.scanUrl||'')}" ${ro?'disabled':''}></div>
      <div><label class="lbl">Ön araştırma hedef süresi (gün)</label><input id="st-oadays" type="number" min="1" max="120" class="inp" value="${esc(oaTargetDays())}" ${ro?'disabled':''}></div>
    </div>
    ${ro?'':`<button onclick="oaTestService()" class="btn btn-s mt-3 text-xs"><i class="fas fa-plug"></i> Bağlantıyı test et</button><span id="oa-test-out" class="text-xs ml-2"></span>`}</div>`;
}
function oaSettingsValues(){ const u=($('st-scanurl')||{}).value; const d=parseInt(($('st-oadays')||{}).value,10); return {scanUrl:String(u||'').trim().replace(/\/+$/,''), oaDays: d>0?d:OA_DEFAULT_DAYS}; }
async function oaTestService(){
  const out=$('oa-test-out'); const url=oaSettingsValues().scanUrl;
  if (!url) { out.innerHTML='<span class="text-red-600">Adres girin.</span>'; return; }
  if (!/^https:\/\//.test(url)) { out.innerHTML='<span class="text-red-600">Adres https:// ile başlamalı.</span>'; return; }
  out.innerHTML='<i class="fas fa-spinner fa-spin"></i> Deneniyor…';
  try {
    const token = await B.idToken();
    const r = await fetch(url+'/durum', {headers: token?{'Authorization':'Bearer '+token}:{}}); const d = await r.json().catch(()=>({}));
    if (r.ok && d.ok) out.innerHTML = `<span class="text-emerald-600"><i class="fas fa-circle-check"></i> Servis çalışıyor${d.epo?' · EPO anahtarı tanımlı':' · <b class="text-amber-700">EPO anahtarı tanımlı değil</b>'}${d.user?' · yetki: '+esc(d.user):''}</span>`;
    else out.innerHTML = `<span class="text-red-600">${esc(d.error||('HTTP '+r.status))}</span>`;
  } catch(e){ out.innerHTML = '<span class="text-red-600">Servise ulaşılamadı. Adresi ve servisteki ALLOWED_ORIGINS ayarını kontrol edin.</span>'; }
}

// ============================================================
// ARAMA ARŞİVİ (Python/SQLite) KAYITLARINI İÇE AKTARMA
// ============================================================
let OA_IMP = null;
function oaImportModal(){
  OA_IMP = null;
  openModal(`${modalHead("TTO Arama Arşivi'nden aktar", 'Eski uygulamadaki dosyalar ön araştırma kaydı olarak TTO Takip dosyalarına bağlanır', 'fa-file-import')}
    <div class="p-6 space-y-4">
      <ol class="text-sm text-slate-600 list-decimal ml-5 space-y-1"><li>TTO Arama Arşivi klasöründe <code class="text-xs bg-slate-100 px-1 rounded">TTO_Takip_Aktar.bat</code> dosyasını çalıştırın (veya <code class="text-xs bg-slate-100 px-1 rounded">python takip_aktarim.py</code>).</li><li>Oluşan <code class="text-xs bg-slate-100 px-1 rounded">veri/takip_aktarim.json</code> dosyasını aşağıdan seçin.</li><li>Her kaydı ilgili TTO Takip dosyasıyla eşleştirip aktarın.</li></ol>
      <input type="file" accept=".json,application/json" onchange="oaImportRead(this)" class="text-sm">
      <div id="oa-imp-out"></div>
    </div>`, {wide:true, sticky:true});
}
async function oaImportRead(input){
  const file = input.files && input.files[0]; if (!file) return;
  try { const d = JSON.parse(await file.text()); if (!d || d.format!=='tto-arama-arsivi/1' || !Array.isArray(d.cases)) throw new Error('Dosya biçimi tanınmadı.'); OA_IMP = d; oaImportRender(); }
  catch(e){ $('oa-imp-out').innerHTML = `<p class="text-sm text-red-600">${esc(e.message)}</p>`; }
}
function oaImportGuess(c){
  const fs = list(S.files); const nt = s => oaNormText(s).replace(/\s+/g,' ').trim();
  if (c.ref) { const m = fs.find(f=>f.ttoNo && f.ttoNo.trim().toLowerCase()===String(c.ref).trim().toLowerCase()); if (m) return m.id; }
  const t = nt(c.title); const m = fs.find(f=>nt(f.title)===t) || fs.find(f=>t.length>12 && (nt(f.title).includes(t)||t.includes(nt(f.title)))); return m ? m.id : '';
}
function oaImportRender(){
  const out=$('oa-imp-out'); if (!out || !OA_IMP) return;
  const opts = list(S.files).sort((a,b)=>String(a.title).localeCompare(String(b.title),'tr')).map(f=>`<option value="${f.id}">${esc((f.ttoNo?f.ttoNo+' · ':'')+f.title.slice(0,90))}</option>`).join('');
  OA_IMP.cases.forEach(c => { if (c._target===undefined) c._target = oaImportGuess(c); });
  out.innerHTML = `<p class="text-xs text-slate-500 mb-2">${OA_IMP.cases.length} kayıt bulundu (dışa aktarım: ${esc(OA_IMP.exportedAt||'')}). Eşleşmeyen kayıtlar için hedef dosya seçin ya da “Aktarma” bırakın. Hedef dosyada ön araştırma zaten varsa tarama, belge ve otomatik tarama kayıtları eklenir; boş strateji alanları doldurulur.</p>
    <div class="overflow-x-auto"><table class="tbl w-full"><thead><tr><th>Arama Arşivi kaydı</th><th>İçerik</th><th>TTO Takip dosyası</th></tr></thead><tbody>${OA_IMP.cases.map((c,i)=>`<tr><td class="max-w-[280px]"><div class="font-semibold text-sm leading-snug">${esc(c.title)}</div><div class="text-[11px] text-slate-400">#${esc(c.id)} · ${esc(c.kind)} · ${esc(c.created||'').slice(0,10)}${c.ref?' · '+esc(c.ref):''}</div></td><td class="text-xs text-slate-500 whitespace-nowrap">${(c.runs||[]).length} tarama · ${(c.hits||[]).length} belge · ${(c.scans||[]).length} oto.</td><td><select class="inp !py-1.5 text-xs" onchange="OA_IMP.cases[${i}]._target=this.value"><option value="">— Aktarma —</option>${opts.replace(`value="${c._target}"`, `value="${c._target}" selected`)}</select></td></tr>`).join('')}</tbody></table></div>
    <div class="flex justify-end gap-2 mt-4"><button onclick="closeModal()" class="btn btn-s">Kapat</button><button onclick="oaImportRun()" class="btn btn-p !bg-violet-600 hover:!bg-violet-700"><i class="fas fa-file-import"></i> Seçilenleri aktar</button></div>`;
}
async function oaImportRun(){
  const sel = OA_IMP.cases.filter(c=>c._target); if (!sel.length) return toast('Aktarılacak kayıt seçilmedi.','error');
  const dupT = sel.map(c=>c._target).filter((t,i,a)=>a.indexOf(t)!==i); if (dupT.length && !confirm('Birden fazla kayıt aynı TTO dosyasına bağlanıyor; kayıtlar birleştirilecek. Devam edilsin mi?')) return;
  let ok=0;
  for (const c of sel) {
    const fid=c._target, f=S.files[fid]; if (!f) continue;
    const cur = oaRec(fid); const upd = {}; const K = () => B.newKey('internal');
    const st = {...((cur&&cur.strategy)||{})}; Object.entries(c.strategy||{}).forEach(([k,v])=>{ if (v && !String(st[k]||'').trim()) st[k]=String(v); });
    upd.strategy = st;
    (c.runs||[]).forEach(r => upd['runs/'+K()] = {source:r.source||'Diğer', query:String(r.query||''), outcome:String(r.outcome||''), count:'', at:r.at||Date.now(), byName:r.author||'Arama Arşivi'});
    (c.hits||[]).forEach(h => upd['hits/'+K()] = {source:h.source||'Diğer', category:h.category||'', number:String(h.number||''), title:String(h.title||''), date:h.date||'', inventor:h.inventor||'', owner:h.owner||'', classes:h.classes||'', family:h.family||'', status:h.status||'', url:oaSafeUrl(h.url), notes:h.notes||'', at:h.at||Date.now(), byName:h.author||'Arama Arşivi'});
    (c.scans||[]).slice(0,OA_SCAN_KEEP).forEach(s => upd['scans/'+K()] = {at:s.at||Date.now(), byName:s.author||'Arama Arşivi', terms:s.terms||[], sources:s.sources||[], documents:(s.documents||[]).slice(0,10).map(d=>({...d, abstract:String(d.abstract||'').slice(0,1500), url:oaSafeUrl(d.url)}))});
    (c.events||[]).forEach(e => upd['events/'+K()] = {at:e.at||Date.now(), byName:e.author||'Arama Arşivi', action:'[Arama Arşivi] '+e.action});
    if (c.conclusion && !(cur&&cur.eval&&cur.eval.text)) upd['eval/text'] = c.conclusion;
    if (!cur) Object.assign(upd, {status:c.status||'acik', assignee:'', assigneeName:c.assignee||'', due:c.due||oaAddDays(today(), oaTargetDays()), startedAt:c.createdAt||Date.now(), startedByName:c.author||'Arama Arşivi'});
    try { await oaUpdate(fid, upd, "TTO Arama Arşivi'nden aktarıldı (kayıt #"+c.id+')'); ok++; } catch(e){ toast(f.title.slice(0,40)+': '+errMsg(e),'error'); }
  }
  toast(ok+' kayıt aktarıldı.','success'); closeModal();
}

// ============================================================
// DEMO ÖRNEK VERİSİ (tanıtım/sunum için)
// ============================================================
if (typeof demoSeed==='function') {
  const _oaSeed = demoSeed;
  demoSeed = function(){
    const T = _oaSeed();
    try {
      const d = n => { const x=new Date(); x.setDate(x.getDate()-n); return x.getTime(); }, ds = n => dStr(new Date(d(n)));
      const by='Emre Çelik';
      T.internal = T.internal||{}; T.internal.demo005 = T.internal.demo005||{};
      T.internal.demo005.arastirma = {status:'inceleme', assignee:'uzman1@tto,demo', assigneeName:by, due:ds(-5), startedAt:d(78), startedByName:by, updatedAt:d(12), updatedByName:by,
        strategy:{tr:'hidrojen katkılı doğal gaz, diyaframlı gaz sayacı, diyafram ömrü, koruyucu katman', en:'hydrogen natural gas blend, diaphragm gas meter, diaphragm durability, hydrogen permeation barrier, flow conditioner',
          classes:'G01F 3/22, G01F 15/00', inventors:'Dr. Öğr. Üyesi Can Özkan, Prof. Dr. Ali Vural', owner:'Karabük Üniversitesi',
          problem:'Mevcut diyaframlı sayaçlar saf doğal gaz için tasarlanmıştır; hidrojen oranı arttıkça diyafram malzemesinde geçirgenlik ve yaşlanma artar.',
          principle:'Diyafram çevresine yerleştirilen koruyucu katman ve akış düzenleyici kanal ile hidrojen katkılı gazda ölçüm doğruluğu korunur.',
          features:'Koruyucu katmanlı diyafram — hidrojen geçirgenliğini azaltır\nAkış düzenleyici kanal — basınç dalgalanmasını sönümler', area:'Doğal gaz dağıtım şebekeleri, konut ve ticari ölçüm'},
        runs:{r1:{source:'Espacenet', query:'ta="diaphragm gas meter" AND ta=hydrogen', count:'14', outcome:'İki yakın belge bulundu (DEMO-EP1, DEMO-CN2); koruyucu katman + akış düzenleyici birleşimi yok.', at:d(70), byName:by},
          r2:{source:'TÜRKPATENT', query:'diyaframlı gaz sayacı', count:'6', outcome:'Patent ve faydalı modelde ilgili belge bulunmadı.', at:d(69), byName:by},
          r3:{source:'Patent dışı literatür', query:'"hydrogen" "diaphragm gas meter" durability', count:'22', outcome:'Hidrojen etkisini inceleyen 3 makale; çözüm önerisi içermiyor (A).', at:d(66), byName:by}},
        hits:{h1:{source:'Espacenet', category:'Y', number:'DEMO-EP1', title:'(Örnek) Gas meter diaphragm with coated layer', date:'2019-05-02', owner:'Örnek Sayaç GmbH', notes:'Kaplamalı diyafram var; hidrojen için değil, akış düzenleyici yok. İstem 1 ile kısmi örtüşme. (Kurgusal demo kaydı.)', at:d(68), byName:by},
          h2:{source:'Google Patents', category:'A', number:'DEMO-CN2', title:'(Örnek) Hydrogen-blended gas metering device', date:'2021-11-20', owner:'Example Energy Co.', notes:'Genel teknik durum; ultrasonik ölçüm. (Kurgusal demo kaydı.)', at:d(67), byName:by}},
        eval:{c:{novelty:{v:'uygun', note:'İncelenen belgelerde iki özelliğin birlikte kullanımı yok.'}, inventive:{v:'supheli', note:'DEMO-EP1 kaplamalı diyafram içeriyor; akış düzenleyicinin teknik etkisi vurgulanmalı.'}, industrial:{v:'uygun', note:'Mevcut üretim hatlarında üretilebilir.'}},
          overall:'daralt', text:'En yakın belge DEMO-EP1 (Y) kaplamalı diyafram içermekle birlikte hidrojen geçirgenliğine yönelik değildir ve akış düzenleyici kanal içermemektedir. İki özelliğin birlikte kullanımı incelenen belgelerde bulunmamıştır. (Kurgusal demo metni.)'},
        events:{e1:{at:d(78), byName:by, action:'Ön araştırma başlatıldı (strateji Buluş Bildirim Formundan dolduruldu)'}, e2:{at:d(70), byName:by, action:'Tarama kaydı eklendi (Espacenet)'}, e3:{at:d(12), byName:by, action:'Değerlendirme güncellendi'}}};
    } catch(e){ console.warn('demo ön araştırma', e); }
    return T;
  };
}
