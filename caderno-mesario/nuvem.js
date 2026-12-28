/* Caderno do mesário: armazenamento do site.
   Tudo é gravado primeiro no aparelho (IndexedDB) e depois enviado à nuvem (Supabase, mesma conta do Matarello).
   window.Loja oferece ao index.html as mesmas funções que ele usa dentro do Claude: db, assets e downloads. */
(() => {
if (window.claude) return;
const SB = { url: 'https://btclszxukkyzdkphqaia.supabase.co', key: 'sb_publishable_t-NkDcwHNwhFcQSo7C9vWg_C3JnCDff', tb: 'mesario_items', bk: 'mesario' };
const MATARELLO = encodeURIComponent(location.origin + '/matarello/');

/* ---- aparelho ---- */
const abre = new Promise((ok, no) => { const r = indexedDB.open('caderno-mesario', 1);
  r.onupgradeneeded = () => { for (const n of ['docs', 'fotos', 'meta']) r.result.createObjectStore(n); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (n, modo, f) => { const d = await abre; return new Promise((ok, no) => { const t = d.transaction(n, modo), r = f(t.objectStore(n)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); };
const le = (n, k) => tx(n, 'readonly', s => s.get(k)), poe = (n, k, v) => tx(n, 'readwrite', s => s.put(v, k)), tira = (n, k) => tx(n, 'readwrite', s => s.delete(k));
const todos = async n => { const d = await abre; return new Promise((ok, no) => { const m = new Map, r = d.transaction(n).objectStore(n).openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return ok(m); m.set(c.key, c.value); c.continue(); }; r.onerror = () => no(r.error); }); };
let fila = Promise.resolve();
const emFila = f => { const p = fila.then(f); fila = p.catch(() => {}); return p; };

/* ---- juntar edições de dois aparelhos: b = última versão comum, l = deste aparelho, r = da nuvem ---- */
const est = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
const obj = v => v && typeof v === 'object' && !Array.isArray(v), comId = a => Array.isArray(a) && a.every(x => obj(x) && x.id);
const junta = (b, l, r) => {
  if (est(l) === est(r) || est(r) === est(b)) return l;
  if (est(l) === est(b)) return r;
  if (obj(l) && obj(r)) { const o = {}, a = obj(b) ? b : {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
      if (!(k in l)) { if (!(k in a) || est(a[k]) !== est(r[k])) o[k] = r[k]; }
      else if (!(k in r)) { if (!(k in a) || est(a[k]) !== est(l[k])) o[k] = l[k]; }
      else o[k] = junta(a[k], l[k], r[k]); }
    return o; }
  if (comId(l) && comId(r)) { const m = a => new Map((comId(a) ? a : []).map(x => [x.id, x])), B = m(b), L = m(l), R = m(r), o = [];
    for (const x of l) if (R.has(x.id)) o.push(junta(B.get(x.id), x, R.get(x.id))); else if (!B.has(x.id) || est(B.get(x.id)) !== est(x)) o.push(x);
    for (const x of r) if (!L.has(x.id) && (!B.has(x.id) || est(B.get(x.id)) !== est(x))) o.push(x);
    return o; }
  return l; };

/* ---- registros: docs[k] = {data, base, sujo, apagado, v} ---- */
const ouvintes = [], vista = new Map, canal = 'BroadcastChannel' in self ? new BroadcastChannel('caderno-mesario') : null;
const ocupado = k => { try { return !!window.cadernoOcupado?.(k); } catch { return false; } };
let depois = 0;
const mostra = async col => { const d = await todos('docs'); let espera = false;
  for (const o of ouvintes) { if (col && o.c !== col) continue; const l = [];
    for (const [k, x] of d) { if (!k.startsWith(o.c + '/')) continue; let v = x.apagado ? null : x.data;
      if (vista.has(k) && est(vista.get(k)) !== est(v) && ocupado(k)) { espera = true; v = vista.get(k); } else vista.set(k, v);
      if (v) l.push({ id: k.slice(o.c.length + 1), data: () => v }); }
    o.f({ docs: l, metadata: { fromCache: false } }); }
  if (espera) { clearTimeout(depois); depois = setTimeout(() => mostra().catch(console.error), 1500); } };
const grava = (k, novo) => emFila(async () => { const a = await le('docs', k) || { base: null, v: 0 }, atual = a.apagado ? null : a.data ?? null, visto = vista.get(k) ?? null; let v = novo, mudou = false;
  if (novo && atual && est(atual) !== est(visto)) { v = junta(visto, novo, atual); mudou = est(v) !== est(novo); }
  vista.set(k, novo); await poe('docs', k, { data: v || a.data || {}, base: a.base, apagado: !novo, sujo: true, v: a.v + 1 });
  canal?.postMessage(1); if (mudou) setTimeout(() => mostra(), 50); agenda(); });
const db = { doc: k => ({ set: d => grava(k, JSON.parse(JSON.stringify(d))), delete: () => grava(k, null) }),
  collection: c => ({ onSnapshot(f, erro) { ouvintes.push({ c, f }); mostra(c).catch(e => erro?.(e)); } }) };
if (canal) canal.onmessage = () => mostra().catch(console.error);

/* ---- fotos: fotos[id] = {buf, tipo, enviar, apagar} ---- */
const urls = new Map;
const bruta = async id => { let f = await le('fotos', id); if (f?.buf) return f; if (!ses) throw new Error('sem conta');
  const r = await http('/storage/v1/object/authenticated/' + SB.bk + '/' + ses.uid + '/' + id + '.jpg'); f = { buf: await r.arrayBuffer(), tipo: 'image/jpeg' }; await poe('fotos', id, f); return f; };
const foto = async id => { if (!urls.has(id)) { const f = await bruta(id); if (!urls.has(id)) urls.set(id, URL.createObjectURL(new Blob([f.buf], { type: f.tipo }))); } return urls.get(id); };
const assets = { async upload(b) { const id = crypto.randomUUID().replace(/-/g, ''); await poe('fotos', id, { buf: await b.arrayBuffer(), tipo: b.type || 'image/jpeg', enviar: true }); agenda(); return { id }; },
  async delete(id) { if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } await poe('fotos', id, { apagar: true }); agenda(); } };
const baixa = (nome, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const downloads = { save: async ({ filename, data }) => baixa(filename, data instanceof Blob ? data : new Blob([data])) };
window.Loja = { use: async n => { await abre; return { db, assets, downloads }[n] || null; }, foto };

/* ---- conta ---- */
let ses = null, estado = 'local', pend = 0;
try { ses = JSON.parse(localStorage.getItem('mesario-sessao')); } catch {}
const poeSes = j => { ses = j && { at: j.access_token, rt: j.refresh_token, exp: Date.now() + ((+j.expires_in || 3600) - 90) * 1000, uid: j.user.id, email: j.user.email }; try { ses ? localStorage.setItem('mesario-sessao', JSON.stringify(ses)) : localStorage.removeItem('mesario-sessao'); } catch {} };
const pede = async (cam, op = {}, tk) => { let r; try { r = await fetch(SB.url + cam, { ...op, headers: { apikey: SB.key, ...(tk ? { authorization: 'Bearer ' + tk } : {}), ...op.headers } }); } catch { throw { rede: true }; }
  if (!r.ok) { let j = {}; try { j = await r.json(); } catch {} throw { status: r.status, cod: String(j.error_code || j.code || j.error || ''), msg: j.msg || j.message || j.error_description || '' }; } return r; };
const auth = async (cam, corpo) => (await pede('/auth/v1/' + cam, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })).json();
let renova = null;
const token = async () => { if (Date.now() < ses.exp) return ses.at;
  renova ??= auth('token?grant_type=refresh_token', { refresh_token: ses.rt }).then(poeSes).finally(() => renova = null);
  try { await renova; } catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) { ses.venceu = true; throw { venceu: true }; } throw e; } return ses.at; };
const http = async (cam, op) => pede(cam, op, await token());

/* ---- sincronizar ---- */
let relogio = 0, indo = false, outra = false;
const agenda = () => { conta().then(faixa); clearTimeout(relogio); if (ses) relogio = setTimeout(sincroniza, 1500); };
const conta = async () => { let n = 0; for (const x of (await todos('docs')).values()) if (x.sujo) n++; for (const x of (await todos('fotos')).values()) if (x.enviar || x.apagar) n++; return pend = n; };
const sincroniza = async () => { if (!ses || ses.venceu) return faixa(); if (indo) { outra = true; return; } indo = true; estado = 'indo'; faixa();
  try { let mud = false, seq = await le('meta', 'seq') || 0;
    for (;;) { const l = await (await http(`/rest/v1/${SB.tb}?select=kind,id,data,deleted,seq&seq=gt.${seq}&order=seq.asc&limit=300`)).json();
      for (const x of l) await emFila(async () => { const k = x.kind + '/' + x.id, a = await le('docs', k); let n;
        if (!a || !a.sujo) { if (a && est(a.data) === est(x.data) && !!a.apagado === x.deleted) return; n = { data: x.data, base: x.data, apagado: x.deleted, sujo: false, v: (a?.v || 0) + 1 }; }
        else if (a.apagado) n = x.deleted ? { ...a, sujo: false } : { ...a, base: x.data };
        else if (x.deleted) n = { ...a, base: null };
        else { const d = junta(a.base, a.data, x.data); n = { data: d, base: x.data, apagado: false, sujo: est(d) !== est(x.data), v: a.v + 1 }; }
        await poe('docs', k, n); mud = true; });
      if (l.length) { seq = l[l.length - 1].seq; await poe('meta', 'seq', seq); } if (l.length < 300) break; }
    if (mud) { await mostra(); canal?.postMessage(1); }
    const cam = id => '/storage/v1/object/' + SB.bk + '/' + ses.uid + '/' + id + '.jpg';
    for (const [id, f] of await todos('fotos')) if (f.enviar) { await http(cam(id), { method: 'POST', headers: { 'content-type': f.tipo, 'x-upsert': 'true' }, body: f.buf }); const a = await le('fotos', id); if (a && !a.apagar) await poe('fotos', id, { ...a, enviar: false }); }
    for (const [k, a] of await todos('docs')) if (a.sujo) { const i = k.indexOf('/');
      await http(`/rest/v1/${SB.tb}?on_conflict=user_id,kind,id`, { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ user_id: ses.uid, kind: k.slice(0, i), id: k.slice(i + 1), data: a.apagado ? {} : a.data, deleted: !!a.apagado }]) });
      await emFila(async () => { const h = await le('docs', k); if (h) await poe('docs', k, { ...h, base: a.apagado ? null : a.data, sujo: h.v !== a.v }); }); }
    for (const [id, f] of await todos('fotos')) if (f.apagar) { try { await http(cam(id), { method: 'DELETE' }); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; } await tira('fotos', id); }
    estado = 'ok';
  } catch (e) { console.error(e); estado = e.rede ? 'rede' : e.venceu ? 'venceu' : e.status === 404 || /PGRST205|42P01|bucket/i.test(e.cod + e.msg) ? 'preparar' : 'erro'; }
  indo = false; await conta(); faixa(); if (outra) { outra = false; agenda(); } };
addEventListener('online', sincroniza); document.addEventListener('visibilitychange', () => document.hidden || sincroniza()); setInterval(() => document.hidden || sincroniza(), 60000);

/* ---- tela ---- */
const h = (t, p, ...k) => { const e = document.createElement(t); for (const a in p || {}) { const v = p[a]; if (v == null || v === false) continue; if (a.startsWith('on')) e.addEventListener(a.slice(2), v); else e.setAttribute(a, v === true ? '' : v); } e.append(...k.flat().filter(x => x != null && x !== false)); return e; };
const cx = h('dialog', { id: 'conta' });
const janela = (...k) => { cx.replaceChildren(...k.flat().filter(Boolean)); if (!cx.open) cx.showModal(); };
const botao = (t, f, c) => h('button', { type: 'button', class: c, onclick: f }, t);
const faixa = () => { const el = document.getElementById('nuvem'); if (!el) return; const n = pend === 1 ? '1 alteração' : pend + ' alterações', v = ses?.venceu;
  const [cls, txt, b, f] = !ses ? ['warn', 'Guardado só neste aparelho.', 'Entrar para guardar na nuvem', entrar]
    : v || estado === 'venceu' ? ['warn', 'Seu acesso venceu. Entre de novo para continuar enviando à nuvem.', 'Entrar', entrar]
    : estado === 'preparar' ? ['warn', 'Guardado neste aparelho. A nuvem ainda não foi preparada no Supabase.', 'Conta', minhaConta]
    : estado === 'rede' || !navigator.onLine ? ['mut', pend ? 'Sem internet: ' + n + ' no aparelho, à espera de envio.' : 'Sem internet. Tudo já está na nuvem.', 'Conta', minhaConta]
    : estado === 'erro' ? ['warn', 'Não consegui enviar à nuvem. Está guardado no aparelho e vou tentar de novo.', 'Conta', minhaConta]
    : pend || estado !== 'ok' ? ['mut', 'Enviando à nuvem…', 'Conta', minhaConta] : ['mut', 'Tudo salvo na nuvem.', 'Conta', minhaConta];
  el.replaceChildren(h('span', { class: cls, role: 'status' }, txt), botao(b, f, 'lk'), ses ? '' : botao('Cópia', minhaConta, 'lk')); };
const erroEntrar = e => e.rede ? 'Sem internet agora. Seus registros continuam no aparelho.' : /invalid_credentials|invalid_grant/.test(e.cod) ? 'E-mail ou senha não conferem.' : /email_not_confirmed/.test(e.cod) ? 'Falta confirmar o e-mail: abra o link que você recebeu.' : /user_already|email_exists/.test(e.cod) ? 'Este e-mail já tem conta. Use Entrar.' : /weak_password/.test(e.cod) ? 'Senha fraca: use pelo menos 8 caracteres.' : e.status === 429 ? 'Muitas tentativas. Espere um pouco.' : 'Não deu certo. Tente de novo.';
const entrar = () => { const em = h('input', { id: 'conta-email', type: 'email', autocomplete: 'username', required: true }), se = h('input', { id: 'conta-senha', type: 'password', autocomplete: 'current-password', required: true }), st = h('p', { role: 'status', class: 'warn' }); em.value = ses?.email || '';
  const faz = async (f, precisa = true) => { if (!em.value.trim() || precisa && !se.value) { st.textContent = precisa ? 'Preencha o e-mail e a senha.' : 'Escreva o seu e-mail.'; return; } st.textContent = 'Um momento…'; try { await f(em.value.trim(), se.value); } catch (e) { console.error(e); st.textContent = erroEntrar(e); } };
  const dentro = async j => { const dono = await le('meta', 'dono'); if (dono && dono !== j.user.id) { st.textContent = 'Este aparelho tem registros de outra conta. Abra a Conta e saia dela antes.'; return; }
    if (!dono) await poe('meta', 'dono', j.user.id); poeSes(j); se.value = ''; cx.close(); navigator.storage?.persist?.().catch(() => {}); sincroniza(); };
  janela(h('h3', null, 'Entrar'), h('p', null, 'Use o mesmo e-mail e senha do Matarello.'), h('form', { style: 'display:grid;gap:14px', onsubmit: e => { e.preventDefault(); faz(async (email, password) => dentro(await auth('token?grant_type=password', { email, password }))); } }, h('label', { class: 'f' }, 'E-mail', em), h('label', { class: 'f' }, 'Senha', se), st,
    h('div', { class: 'row' }, h('button', { class: 'go', type: 'submit' }, 'Entrar'), botao('Agora não', () => cx.close()))),
    h('div', { class: 'row' }, botao('Criar conta', () => faz(async (email, password) => { const j = await auth('signup?redirect_to=' + MATARELLO, { email, password }); if (j.access_token) return dentro(j); st.textContent = 'Enviamos um e-mail de confirmação. Confirme e volte aqui para entrar.'; }), 'lk'), botao('Esqueci a senha', () => faz(async email => { await auth('recover?redirect_to=' + MATARELLO, { email }); st.textContent = 'Enviamos um link. Ele abre no Matarello, que usa a mesma conta: troque a senha lá e volte.'; }, false), 'lk'))); };
const b64 = b => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
const minhaConta = () => { const st = h('p', { role: 'status' }), arq = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  arq.onchange = async () => { const f = arq.files[0]; if (!f) return; st.textContent = 'Lendo a cópia…'; try { const j = JSON.parse(await f.text()); if (j.app !== 'caderno-mesario' || !obj(j.docs)) throw new Error('formato');
      const tem = await todos('docs'), ft = await todos('fotos'); let n = 0, ja = 0;
      for (const [id, u] of Object.entries(j.fotos || {})) { if (!/^[\w-]{8,64}$/.test(id) || ft.get(id)?.buf) continue; const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(u); if (m) await poe('fotos', id, { buf: Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)).buffer, tipo: m[1], enviar: true }); }
      for (const [k, d] of Object.entries(j.docs)) { if (!/^(convocacoes|boletins|mapas)\/[\w-]{1,80}$/.test(k) || !obj(d)) continue; const a = tem.get(k); if (a && !a.apagado) { ja++; continue; } await grava(k, d); n++; }
      await mostra(); st.textContent = (n === 1 ? '1 registro trazido.' : n + ' registros trazidos.') + (ja ? ' ' + (ja === 1 ? '1 já existia e foi mantido como está.' : ja + ' já existiam e foram mantidos como estão.') : ''); agenda(); } catch (e) { console.error(e); st.textContent = 'Este arquivo não é uma cópia do Caderno do mesário, ou está incompleto.'; } arq.value = ''; };
  const copia = async () => { st.textContent = 'Montando a cópia…'; try { const docs = {}, fotos = {}; let ruins = 0; for (const [k, x] of await todos('docs')) if (!x.apagado) docs[k] = x.data;
      const ids = new Set; (function anda(v, ch) { if (Array.isArray(v)) v.forEach(x => anda(x, ch)); else if (obj(v)) { if (v.em && /fotos|declaracao/i.test(ch)) ids.add(v.id); for (const c in v) anda(v[c], c); } })(docs, '');
      for (const id of ids) try { const f = await bruta(id); fotos[id] = await b64(new Blob([f.buf], { type: f.tipo })); } catch (e) { console.error(e); ruins++; }
      const d = new Date, dia = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); baixa('caderno-mesario-' + dia + '.json', new Blob([JSON.stringify({ app: 'caderno-mesario', v: 1, docs, fotos })], { type: 'application/json' })); st.textContent = ruins ? 'Cópia baixada, mas faltaram ' + ruins + ' fotos que não abriram agora.' : 'Cópia baixada.'; } catch (e) { console.error(e); st.textContent = 'Não consegui montar a cópia.'; } };
  const sair = async () => { const n = await conta(); janela(h('h3', null, 'Sair da conta?'), h('p', { class: n ? 'warn' : null }, n ? 'Há ' + (n === 1 ? '1 alteração' : n + ' alterações') + ' que ainda não foram para a nuvem e serão perdidas. Baixe uma cópia antes.' : 'Os registros saem deste aparelho e continuam na nuvem.'), h('div', { class: 'row' }, botao(n ? 'Sair e perder' : 'Sair', async () => { const at = ses?.at; for (const s of ['docs', 'fotos', 'meta']) await tx(s, 'readwrite', x => x.clear()); poeSes(null); if (at) await pede('/auth/v1/logout?scope=local', { method: 'POST' }, at).catch(() => {}); location.reload(); }, 'bad'), botao('Cancelar', minhaConta))); };
  janela(h('h3', null, ses ? 'Conta' : 'Cópia de segurança'), ses && h('p', null, ses.email), h('p', { class: 'mut' }, 'A cópia é um arquivo com todos os registros e fotos. Guarde num lugar seguro.'), h('div', { class: 'row' }, botao('Baixar cópia', copia), botao('Trazer uma cópia', () => arq.click())), arq, st, h('div', { class: 'row' }, botao('Fechar', () => cx.close(), 'go'), ses && botao('Sair da conta', sair, 'bad'))); };
addEventListener('DOMContentLoaded', () => { document.body.append(cx); conta().then(faixa).catch(console.error); sincroniza(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
})();
