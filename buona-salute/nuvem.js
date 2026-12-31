/* Buona Salute: login e banco de dados (Supabase).
   Oferece ao app a mesma interface que ele usa dentro do Claude: db, user, downloads e assets (originais dos exames).
   E mais uma, só do site: ligacao, o código que deixa o programa da balança mandar o peso sozinho. */
(() => {
  /* não abre dentro de outra página, para ninguém pôr uma camada por cima do login */
  if (window.top !== window.self) { document.documentElement.hidden = true; return; }
  const CFG = window.BUONA_CONFIG || {};
  /* chegada pelo link do e-mail: lê antes de o Supabase limpar o endereço */
  const VEIO = new URLSearchParams(location.hash.slice(1)), TROCAR = VEIO.get('type') === 'recovery', LINK_RUIM = VEIO.get('error_code') || VEIO.get('error');
  if (LINK_RUIM) history.replaceState(null, '', location.pathname);
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const ready = CFG.supabaseUrl && CFG.supabaseKey;
  /* ---------- onde o login fica ----------
     No PC: só nesta aba. Fechou a aba, digita a senha de novo.
     No celular com Face ID: só na memória. No aparelho fica uma cópia cifrada, e a chave que a decifra
     vem do Face ID (WebAuthn, extensão PRF): quem ler o que está gravado não consegue usar. */
  const SESSAO = 'buona-salute-sessao', ROSTO = 'buona-salute-rosto', NAO = 'buona-salute-rosto-nao', AVISO = 'buona-salute-aviso';
  const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64url = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const txt = (t) => new TextEncoder().encode(t), acaso = (n) => crypto.getRandomValues(new Uint8Array(n));
  const guardado = { /* localStorage que não quebra a página quando é negado */
    le: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    poe: (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } },
    tira: (k) => { try { localStorage.removeItem(k); } catch { /* sem armazenamento */ } }
  };
  let chave = null, memoria = null;
  const cofre = {
    getItem: (k) => { if (k === SESSAO && memoria) return memoria; try { return sessionStorage.getItem(k); } catch { return null; } },
    async setItem(k, v) {
      if (k !== SESSAO || !chave) { try { sessionStorage.setItem(k, v); } catch { memoria = k === SESSAO ? v : memoria; } return; }
      memoria = v;
      const iv = acaso(12), c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, txt(JSON.parse(v).refresh_token));
      guardado.poe(ROSTO, JSON.stringify({ ...rosto(), iv: b64url(iv), c: b64url(c) }));
      try { sessionStorage.removeItem(k); } catch { /* idem */ }
    },
    removeItem: (k) => { if (k === SESSAO) memoria = null; try { sessionStorage.removeItem(k); } catch { /* idem */ } }
  };
  const rosto = () => { try { return JSON.parse(guardado.le(ROSTO)); } catch { return null; } };
  const sb = ready ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { storage: cofre, storageKey: SESSAO, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
  let entrou; const sessao = new Promise((r) => { entrou = r; });
  let user = null, docs = new Map(), ouvintes = [];

  /* ---------- Face ID ---------- */
  const UA = navigator.userAgent, celular = /iPhone|iPad|iPod|Android/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  const BIO = /Android/i.test(UA) ? 'a biometria' : 'o Face ID';
  const temRosto = async () => { try { return celular && !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
  const deriva = async (bits) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: txt('buona-salute login') }, await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  async function pedeRosto(id, sal) {
    const a = await navigator.credentials.get({ publicKey: { rpId: location.hostname, challenge: acaso(32), allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: sal } } } } });
    const r = a.getClientExtensionResults().prf?.results?.first;
    if (!r) throw { semPrf: true };
    return r;
  }
  let meio = null; /* chave-senha criada, faltando a primeira confirmação */
  async function ligaRosto() {
    if (!meio) {
      const sal = acaso(32), c = await navigator.credentials.create({ publicKey: {
        rp: { id: location.hostname, name: 'Buona Salute' }, user: { id: txt('buona:' + user.id), name: user.email, displayName: 'Buona Salute' }, challenge: acaso(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], attestation: 'none', timeout: 60000,
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' }, extensions: { prf: { eval: { first: sal } } } } });
      const x = c.getClientExtensionResults().prf;
      if (!x?.enabled && !x?.results?.first) throw { semPrf: true };
      meio = { id: new Uint8Array(c.rawId), sal, bits: x.results?.first };
    }
    const bits = meio.bits ?? await pedeRosto(meio.id, meio.sal).catch((x) => { throw x?.name === 'NotAllowedError' ? { confirma: true } : x; });
    const k = await deriva(bits), agora = await cofre.getItem(SESSAO);
    guardado.poe(ROSTO, JSON.stringify({ id: b64url(meio.id), sal: b64url(meio.sal) })); chave = k; meio = null; guardado.tira(NAO);
    await cofre.setItem(SESSAO, agora);
    if (!rosto()?.c) throw { semLugar: true };
  }
  function desligaRosto() { const v = memoria; chave = null; memoria = null; guardado.tira(ROSTO); if (v) cofre.setItem(SESSAO, v); }
  /* devolve a sessão; lança o erro do Face ID, do servidor ou da rede */
  async function destrava() {
    const g = rosto(), k = await deriva(await pedeRosto(deB64url(g.id), deB64url(g.sal)));
    const r = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64url(g.iv) }, k, deB64url(g.c)));
    if (memoria) return JSON.parse(memoria);
    chave = k;
    const { data, error } = await sb.auth.refreshSession({ refresh_token: r });
    if (!error) return data.session;
    chave = null;
    if (error.status >= 400 && error.status < 500 && error.status !== 429) { guardado.tira(ROSTO); throw { venceu: true }; }
    throw error;
  }

  const T = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme o seu e-mail antes de entrar.',
    'User already registered': 'Esta conta já existe. Use Entrar.',
    'Signups not allowed for this instance': 'O cadastro está desligado neste projeto. Entre com a conta que você já tem, ou toque em Esqueci a senha.'
  };
  const msg = (e) => T[e?.message] || (/rate limit/i.test(e?.message) ? 'Muitas tentativas. Espere alguns minutos.' : /fetch|network/i.test(e?.message) ? 'Sem conexão com o servidor. Tente de novo.' : /password/i.test(e?.message) ? 'Use uma senha com pelo menos 12 caracteres.' : 'Não foi possível concluir. Tente de novo.');

  /* ---------- banco ---------- */
  const foto = () => ({ docs: [...docs].map(([id, d]) => ({ id, exists: true, data: () => d })), empty: !docs.size, metadata: { fromCache: false } });
  const avisa = () => { guardaSos(); ouvintes.forEach((f) => f.ok(foto())); };
  /* ---------- contatos de emergência na tela de entrada ----------
     A tela de entrada não tem login, então só pode mostrar o que ficou gravado no próprio aparelho: o nome da pessoa e
     os contatos que têm telefone, nada mais. No celular aparece; no computador, só se a pessoa ligar. Sair apaga. */
  const SOS = 'buona-salute-emergencia', SOSQ = 'buona-salute-emergencia-mostra';
  const sosQuer = () => { const v = guardado.le(SOSQ); return v ? v === 'sim' : celular; };
  function sosLista() {
    const p = docs.get('perfil')?.people?.[0], l = (Array.isArray(p?.emerg) ? p.emerg : []).filter((c) => c?.n && c.t).slice(0, 2).map((c) => ({ n: String(c.n), r: String(c.r || ''), t: String(c.t) }));
    const nome = String(p?.nome || '').trim().split(/\s+/); /* primeiro e último, como no resto do app */
    return l.length ? { p: nome[0] === 'Eu' ? '' : [...new Set([nome[0], nome.at(-1)])].join(' '), l } : null;
  }
  function guardaSos() { if (!user) return; const x = sosQuer() && sosLista(); if (x) guardado.poe(SOS, JSON.stringify(x)); else guardado.tira(SOS); }
  function sosTela() {
    let x = null; try { x = JSON.parse(guardado.le(SOS)); } catch { /* gravação estragada: não mostra */ }
    if (!sosQuer() || !Array.isArray(x?.l) || !x.l.length) return null;
    const c = el('<section class="nvs" aria-label="Contatos de emergência"><h2>Contatos de emergência</h2><p class="mut"></p></section>'), p = c.querySelector('p');
    if (x.p) p.textContent = 'De ' + x.p; else p.remove();
    for (const k of x.l) {
      const t = String(k.t), n = (/^\(\d\d\) /.test(t) ? '+55' : '') + t.replace(/[^\d+]/g, ''), d = el('<div class="row sp"><span><b></b><br><span></span></span><a>Ligar</a></div>');
      d.querySelector('b').textContent = k.n; d.querySelector('span span').textContent = [k.r, t].filter(Boolean).join(', ');
      const a = d.querySelector('a'); a.href = 'tel:' + n; a.setAttribute('aria-label', 'Ligar para ' + k.n); c.append(d);
    }
    return c;
  }
  async function carrega() {
    const m = new Map();
    for (let i = 0; ; i += 500) {
      const { data, error } = await sb.from('buona_registros').select('id,data').order('id').range(i, i + 499);
      if (error) throw error;
      data.forEach((x) => m.set(x.id, x.data));
      if (data.length < 500) break;
    }
    docs = m;
  }
  const col = {
    doc(id) {
      id ??= crypto.randomUUID();
      return {
        id,
        async set(d) { const { error } = await sb.from('buona_registros').upsert({ user_id: user.id, id, data: d }); if (error) throw error; docs.set(id, d); avisa(); },
        async delete() { const { error } = await sb.from('buona_registros').delete().eq('user_id', user.id).eq('id', id); if (error) throw error; docs.delete(id); avisa(); }
      };
    },
    onSnapshot(ok, erro) {
      ouvintes.push({ ok, erro });
      carrega().then(avisa).catch((e) => erro?.(e));
    }
  };
  /* volta ao app depois de um tempo: traz o que foi lançado em outro aparelho */
  let ult = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !user || Date.now() - ult < 30000) return;
    ult = Date.now(); const antes = JSON.stringify([...docs]);
    carrega().then(() => { if (JSON.stringify([...docs]) !== antes) avisa(); }).catch(() => {});
  });

  /* ---------- originais dos exames (Supabase Storage, cesto privado, uma pasta por conta) ---------- */
  const cesto = () => sb.storage.from('buona-originais'), onde = (id) => user.id + '/' + id;
  const originais = {
    async upload(b, o = {}) {
      const id = crypto.randomUUID().replace(/-/g, ''), contentType = o.type || b.type;
      const { error } = await cesto().upload(onde(id), b, { contentType });
      if (error) throw { code: /size|large/i.test(error.message) ? 'too_large' : /mime/i.test(error.message) ? 'unsupported_type' : 'upstream_error' };
      return { id, url: '', sizeBytes: b.size, contentType };
    },
    async blob(id) {
      const { data, error } = await cesto().download(onde(id));
      if (error) throw { pt: 'Não consegui buscar o original. Confira a conexão e tente de novo.' };
      return data;
    },
    async delete(id) { const { error } = await cesto().remove([onde(id)]); if (error) throw error; return { deleted: true }; }
  };

  /* ---------- ligação da balança: o banco guarda só o resumo da chave; o código completo aparece uma vez ---------- */
  const local = (t) => t && new Date(t).toLocaleString('sv').slice(0, 16).replace(' ', 'T');
  const ligacao = {
    async lista() {
      const { data, error } = await sb.from('buona_chaves').select('id,criada,usada').order('criada');
      if (error) throw error;
      return data.map((k) => ({ id: k.id, criada: local(k.criada), usada: local(k.usada) }));
    },
    async cria(pessoa) {
      const c = b64url(acaso(32));
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', txt(c)))].map((x) => x.toString(16).padStart(2, '0')).join('');
      const { error } = await sb.from('buona_chaves').insert({ hash, pessoa });
      if (error) throw error;
      return 'bs1:' + b64url(txt(JSON.stringify({ u: CFG.supabaseUrl, k: CFG.supabaseKey, c })));
    },
    async apaga(id) { const { error } = await sb.from('buona_chaves').delete().eq('id', id); if (error) throw error; }
  };

  const baixa = async ({ filename, data }) => {
    const u = URL.createObjectURL(data), a = document.createElement('a');
    a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  window.claude = { use: async (n) => {
    if (n === 'sample') return null;
    await sessao;
    return { db: { collection: () => col }, user: { id: async () => user.id }, downloads: { save: baixa }, assets: originais, ligacao }[n] || null;
  } };

  /* ---------- cópia de segurança ---------- */
  const b64 = (b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = no; f.readAsDataURL(b); });
  const deB64 = (t) => new Blob([Uint8Array.from(atob(t), (c) => c.charCodeAt(0))], { type: 'application/pdf' });
  const ligados = () => [...new Set([...docs.values()].flatMap((d) => (Array.isArray(d.arq) ? d.arq : []).map((a) => a.id)))].filter((i) => /^[\w-]{8,64}$/.test(i));
  async function copia(comOriginais, diz) {
    const partes = [JSON.stringify({ app: 'buona-salute', versao: 1, em: new Date().toISOString(), registros: [...docs].map(([id, data]) => ({ id, data })) }).slice(0, -1)];
    if (comOriginais) {
      const l = ligados(); let n = 0;
      partes.push(',"originais":[');
      try { for (const id of l) { diz(`Juntando os originais, ${n + 1} de ${l.length}…`); partes.push((n++ ? ',' : '') + JSON.stringify({ id, b64: await b64(await originais.blob(id)) })); } } catch { return diz('Não consegui juntar todos os originais. Confira a conexão e tente de novo.'); }
      partes.push(']'); diz('Cópia com os originais pronta.');
    }
    partes.push('}');
    return baixa({ filename: 'buona-salute-copia-' + new Date().toLocaleDateString('sv') + (comOriginais ? '-com-originais' : '') + '.json', data: new Blob(partes, { type: 'application/json' }) });
  }
  async function restaura(f, diz) {
    let j; try { j = JSON.parse(await f.text()); } catch { return diz('Esse arquivo não é uma cópia do Buona Salute.'); }
    const l = j?.app === 'buona-salute' && Array.isArray(j.registros) ? j.registros.filter((r) => typeof r?.id === 'string' && r.data && typeof r.data === 'object') : [];
    if (!l.length) return diz('Esse arquivo não é uma cópia do Buona Salute.');
    const orig = Array.isArray(j.originais) ? j.originais.filter((o) => /^[\w-]{8,64}$/.test(o?.id || '') && typeof o.b64 === 'string') : [];
    /* completa: só preenche o que está vazio aqui. O que a pessoa já escreveu fica como está */
    const soma = j.modo === 'completa', cheio = (v) => v !== '' && v != null && !(Array.isArray(v) && !v.length);
    /* era: o texto antigo que o arquivo corrige. Só troca se ainda estiver igual, isto é, se a pessoa não mexeu */
    if (soma) for (const r of l) if (docs.has(r.id)) { const o = docs.get(r.id), m = r.data.m; r.data = { ...o, ...Object.fromEntries(Object.entries(r.data).filter(([k, v]) => cheio(v) && (!cheio(o[k]) || (r.era && [].concat(r.era[k] ?? []).includes(o[k]))))) };
      if (o.k === 'tr' && m) r.data.m = { ...o.m, ...m }; /* tradução: junta, e a do arquivo vale */
      /* listas que o arquivo aumenta: entra só o que ainda não está, reconhecido pela chave (mais: no fim da lista; antes: no começo) */
      for (const [onde, primeiro] of [[r.mais, false], [r.antes, true]]) for (const [k, ch] of Object.entries(onde || {})) { const tem = Array.isArray(o[k]) ? o[k] : [], nov = (r.novos?.[k] || []).filter((n) => !tem.some((t) => t[ch] === n[ch])); r.data[k] = primeiro ? [...nov, ...tem] : [...tem, ...nov]; } }
    /* exame guardado só com o original: quando os valores chegam no arquivo, os dois viram um registro só */
    const juntos = [], exs = l.filter((r) => r.data.k === 'ex');
    if (soma) for (const r of exs) {
      const g = docs.has(r.id) || exs.filter((x) => x.data.date === r.data.date).length > 1 ? [] : [...docs].filter(([, d]) => d.k === 'ex' && d.src === 'Original guardado sem leitura' && d.date === r.data.date && d.p === r.data.p && !d.items?.length);
      if (g.length === 1) { const [id, o] = g[0]; r.data = { ...r.data, arq: o.arq?.length ? o.arq : r.data.arq, med: r.data.med || o.med }; juntos.push(id); }
    }
    const iguais = soma ? 0 : l.filter((r) => docs.has(r.id)).length;
    if (iguais && !await pergunta(`Restaurar ${l.length} registros? ${iguais > 1 ? `${iguais} já existem aqui e serão trocados pelos da cópia.` : '1 já existe aqui e será trocado pelo da cópia.'} Nada mais é apagado.`)) return;
    try {
      for (const [i, o] of orig.entries()) {
        diz(`Gravando os originais, ${i + 1} de ${orig.length}…`);
        const { error } = await cesto().upload(onde(o.id), deB64(o.b64), { contentType: 'application/pdf', upsert: true });
        if (error) throw error;
      }
      for (let i = 0; i < l.length; i += 50) {
        diz(`Gravando ${i} de ${l.length}…`);
        const { error } = await sb.from('buona_registros').upsert(l.slice(i, i + 50).map((r) => ({ user_id: user.id, id: r.id, data: r.data })));
        if (error) throw error;
      }
      for (const id of juntos) await col.doc(id).delete();
      await carrega(); avisa(); diz(soma ? `Pronto. ${l.length === 1 ? '1 registro completado' : l.length + ' registros completados'}, sem trocar o que você já tinha preenchido.` : `${l.length} registros${orig.length ? ` e ${orig.length} originais` : ''} restaurados.`);
    } catch (e) { diz('A restauração parou no meio. Pode repetir com o mesmo arquivo. ' + msg(e)); }
  }
  const pergunta = (t) => new Promise((r) => {
    const d = el('<dialog class="nv"><p></p><div class="row" style="margin-top:14px"><button class="p" value="1">Restaurar</button><button value="">Cancelar</button></div></dialog>');
    d.querySelector('p').textContent = t; d.onclick = (e) => { if (e.target.tagName === 'BUTTON') d.close(e.target.value); }; d.onclose = () => { r(!!d.returnValue); d.remove(); };
    document.body.append(d); d.showModal();
  });

  /* ---------- telas ---------- */
  document.head.append(el(`<style>
    .nvt{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;border-radius:0;background:var(--bg);color:var(--ink,inherit);padding:20px;overflow:auto}
    .nvt[open]{display:grid;place-items:center;align-content:safe center;gap:24px}.nvt::backdrop{background:var(--bg)}
    .nvt form{display:grid;gap:14px;width:min(380px,100%)}.nvt a{color:var(--acc);font-weight:600;min-height:44px;display:inline-flex;align-items:center}.nvt img{width:130px;height:130px;border-radius:18px;justify-self:center}
    .nvt h1{text-align:center;font-size:26px;color:inherit}.nvt label{display:grid;gap:6px}.nvt [role=alert]:empty{display:none}
    .nvs{width:min(380px,100%);border:1px solid var(--line);border-radius:12px;padding:14px 16px 6px}.nvs h2{font-size:18px}.nvs p{margin-top:2px}.nvs .row{flex-wrap:nowrap;border-top:1px solid var(--line);margin-top:10px;padding-block:10px 4px}.nvs span{min-width:0;overflow-wrap:anywhere}.nvs a{flex:none;border:1px solid var(--line);border-radius:8px;padding:0 16px;text-decoration:none}
    .nvc{display:grid;gap:22px;margin:0 0 26px}.nvc h3{margin-bottom:6px}.nvc .mut{margin-bottom:10px;max-width:68ch}.nvc [role=status]{margin:0;font-weight:600;max-width:68ch}.nvc [role=status]:empty{display:none}
  </style>`));
  let tela = null;
  /* tela cheia por cima de tudo, inclusive de janelas abertas; só sai quando o login termina */
  function mostra(rotulo, miolo, sos) {
    esconde();
    const t = tela = el('<dialog class="nvt"><form novalidate><img src="img/icone-512.png" alt="Buona Salute"></form></dialog>');
    t.setAttribute('aria-label', rotulo); t.querySelector('form').append(...el(`<div>${miolo}</div>`).childNodes);
    const em = sos && sosTela(); if (em) t.append(em);
    t.oncancel = (e) => e.preventDefault(); t.onclose = () => { if (tela === t) t.showModal(); };
    document.body.append(t); t.showModal(); return t;
  }
  function esconde() { const t = tela; tela = null; t?.close(); t?.remove(); }
  const REF = ready ? new URL(CFG.supabaseUrl).hostname.split('.')[0] : '';
  function login(modo = 'entrar', aviso = '', instalar = false) {
    const antes = { email: tela?.querySelector('[name=email]')?.value || '', senha: instalar ? tela?.querySelector('[name=senha]')?.value || '' : '' };
    const N = { entrar: ['Entrar', 'Entrar'], criar: ['Criar a sua conta', 'Criar conta'], esqueci: ['Recuperar a senha', 'Mandar e-mail'], nova: ['Escolha a nova senha', 'Salvar senha'] }[modo];
    const t = mostra('Entrar no Buona Salute', `<h1>${N[0]}</h1>
      ${modo !== 'nova' ? '<label>E-mail<input name="email" type="email" required autocomplete="username"></label>' : ''}
      ${modo !== 'esqueci' ? `<label>Senha<input name="senha" type="password" required ${modo === 'entrar' ? 'autocomplete="current-password"' : 'minlength="12" autocomplete="new-password" placeholder="12 caracteres ou mais"'}></label>` : ''}
      ${CFG.contaNome && (modo === 'entrar' || modo === 'criar') ? `<p class="mut">${modo === 'entrar' ? `É a mesma conta do ${CFG.contaNome} e do Caderno do mesário.${CFG.cadastro === false ? '' : ' Se você nunca criou uma, toque em Primeiro acesso.'}` : `Só se você ainda não tem conta no ${CFG.contaNome} nem no Caderno do mesário.`}</p>` : ''}
      <p role="alert"></p>${instalar ? `<div class="row"><button type="button" data-sql>Copiar o comando</button><a href="https://supabase.com/dashboard/project/${REF}/sql/new" target="_blank" rel="noopener">Abrir o Supabase</a></div>` : ''}<button class="p">${N[1]}</button>
      ${modo === 'entrar' ? `<div class="row sp"><button type="button" class="l" data-m="esqueci">Esqueci a senha</button>${CFG.cadastro === false ? '' : '<button type="button" class="l" data-m="criar">Primeiro acesso</button>'}</div>${rosto()?.c ? `<button type="button" class="l" data-rosto>Usar ${BIO}</button>` : ''}` : modo !== 'nova' ? '<button type="button" class="l" data-m="entrar">Voltar</button>' : ''}`, modo === 'entrar');
    const f = t.querySelector('form'), al = f.querySelector('[role=alert]'), bt = f.querySelector('button.p');
    al.textContent = aviso; if (f.email) f.email.value = antes.email; if (f.senha) f.senha.value = antes.senha;
    let sql = null; if (instalar) fetch('supabase.sql').then((x) => x.ok ? x.text() : null).then((x) => { sql = x; }).catch(() => {});
    f.onclick = (e) => {
      const d = e.target.dataset;
      if (d.m) login(d.m); else if ('rosto' in d) telaRosto();
      else if ('sql' in d) (sql ? navigator.clipboard.writeText(sql) : Promise.reject()).then(() => { e.target.textContent = 'Copiado'; }, () => { al.textContent = 'Não consegui copiar. Recarregue a página e tente de novo.'; });
    };
    /* no celular, o preenchimento automático da senha já pede o Face ID: entra sem outro toque */
    let espera = 0;
    if (celular && modo === 'entrar') f.oninput = () => { clearTimeout(espera); espera = setTimeout(() => { try { if (f.email.value && f.senha.matches(':autofill') && !bt.disabled) f.requestSubmit(); } catch { /* navegador sem :autofill */ } }, 300); };
    f.onsubmit = async (e) => {
      e.preventDefault(); if (!f.checkValidity()) return void f.reportValidity();
      bt.disabled = true; al.textContent = '';
      const email = f.email?.value.trim(), password = f.senha?.value, volta = location.origin + location.pathname;
      try {
        if (modo === 'entrar') { const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; await abre(data.session, { senha: true }); }
        else if (modo === 'criar') { const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: volta } }); if (error) throw error; if (data.session) await abre(data.session, { senha: true }); else login('entrar', data.user?.identities?.length === 0 ? 'Essa conta já existe. Toque em Entrar, ou em Esqueci a senha.' : `Mandamos um e-mail de confirmação. Abra o link, volte aqui e toque em Entrar.`); }
        else if (modo === 'esqueci') { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: volta }); if (error) throw error; login('entrar', 'Se o e-mail estiver cadastrado, o link chega em alguns minutos. Use só o e-mail mais recente e clique uma vez.'); }
        else { const { error } = await sb.auth.updateUser({ password }); if (error) throw error; const { data } = await sb.auth.getSession(); await abre(data.session, { senha: true }); }
      } catch (x) { al.textContent = msg(x); }
      bt.disabled = false;
    };
    (antes.email && f.senha ? f.senha : f.querySelector('input')).focus();
  }
  function telaRosto(sozinho = false) {
    const t = mostra('Destravar o Buona Salute', `<h1>Buona Salute</h1><p role="alert"></p><button type="button" class="p" data-r>Destravar com ${BIO}</button><button type="button" class="l" data-s>Entrar com a senha</button>`, true);
    const al = t.querySelector('[role=alert]'), bt = t.querySelector('[data-r]');
    const tenta = async (auto) => {
      bt.disabled = true; al.textContent = '';
      try { const s = await destrava(); if (user) { uso = Date.now(); esconde(); } else await abre(s, { lanca: true }); }
      catch (x) {
        if (tela !== t) return;
        if (x?.venceu) return login('entrar', 'O login deste aparelho venceu. Entre com a senha.');
        if (!auto) al.textContent = x?.name === 'NotAllowedError' ? 'Não foi confirmado. Tente de novo ou entre com a senha.' : x?.semPrf || x?.name === 'OperationError' ? 'Não consegui destravar. Entre com a senha.' : msg(x);
      }
      bt.disabled = false;
    };
    bt.onclick = () => tenta(false); t.querySelector('[data-s]').onclick = () => login();
    if (sozinho) tenta(true); else bt.focus();
  }
  const erroRosto = (x) => x?.confirma ? `Quase. Toque de novo para confirmar com ${BIO}.` : x?.semPrf || x?.name === 'NotSupportedError' ? 'Este aparelho ainda não aceita. No iPhone, precisa do iOS 18 ou mais novo.' : x?.semLugar ? 'O navegador não deixou guardar o login neste aparelho.' : 'Não foi ligado. O iPhone guarda essa chave nas Senhas do iCloud, que precisam estar ligadas nos Ajustes. Nenhum dado de saúde vai para lá.';
  /* depois de entrar com a senha no celular, oferece o Face ID uma vez */
  async function oferece() {
    if (rosto()?.c || guardado.le(NAO) || !await temRosto()) return;
    const d = el(`<dialog class="nv"><h2>Abrir com ${BIO}?</h2><p style="margin-top:8px">Da próxima vez, você destrava sem digitar a senha. Vale só para este aparelho.</p><p class="warn" role="alert" style="margin-top:8px"></p><div class="row" style="margin-top:14px"><button class="p" data-s>Usar ${BIO}</button><button data-n>Agora não</button></div></dialog>`);
    const [sim, nao] = d.querySelectorAll('button'), al = d.querySelector('[role=alert]');
    sim.onclick = async () => { sim.disabled = true; al.textContent = ''; try { await ligaRosto(); d.close(); botoes(); } catch (x) { if (!rosto()?.c) desligaRosto(); al.textContent = erroRosto(x); sim.disabled = false; } };
    nao.onclick = () => { guardado.poe(NAO, '1'); d.close(); }; d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
  }
  let botoes = () => {};
  async function abre(s, { senha = false, lanca = senha } = {}) {
    if (!s) return login();
    const { data: quem, error } = await sb.rpc('buona_entrar');
    if (error || quem !== 'dona') {
      const falta = error && /find the function|schema cache/i.test(error.message);
      if (error && !falta) { if (lanca) throw error; return login('entrar', msg(error)); }
      memoria = null; await sb.auth.signOut({ scope: 'local' });
      return falta ? login('entrar', 'Falta instalar o banco. Copie o comando, abra o Supabase, cole e toque em Run. Depois volte e toque em Entrar.', true)
        : quem === 'fechada' ? login('entrar', 'O prazo da primeira entrada acabou. Copie o comando, rode de novo no Supabase e entre em até 30 minutos.', true)
          : login('entrar', 'Este Buona Salute é de outra conta. Entre com a conta que abriu o app pela primeira vez.');
    }
    user = s.user; uso = Date.now(); esconde(); entrou();
    if (senha) oferece();
    if (document.querySelector('.nvc')) return botoes();
    const c = el(`<div class="nvc"><p role="status"></p>
      <div><h3>Arquivo do Claude ou cópia</h3><p class="mut">Quando o Claude mandar um arquivo com novidades, abra aqui. Serve também para trazer de volta uma cópia de segurança.</p><button class="p" data-a="rest">Abrir arquivo do Claude ou cópia</button><input type="file" accept=".json,application/json" hidden></div>
      <div><h3>Cópia de segurança</h3><p class="mut">A cópia tem todos os seus dados de saúde. Guarde num lugar seguro.</p><div class="row"><button data-a="copia">Baixar cópia dos dados</button><button data-a="copiao">Baixar cópia com os originais</button></div></div>
      <div><h3>Conta e aparelho</h3><p class="mut" data-conta></p><div class="row"><button data-a="rosto" hidden></button><button data-a="sos"></button><button data-a="sair">Sair</button></div></div></div>`);
    c.querySelector('[data-conta]').textContent = 'Conectado como ' + user.email;
    const inp = c.querySelector('input'), diz = (t) => { c.querySelector('[role=status]').textContent = t; };
    botoes = async () => { const b = c.querySelector('[data-a=rosto]'); b.textContent = rosto()?.c ? `Desligar ${BIO} neste aparelho` : `Ligar ${BIO} neste aparelho`; c.querySelector('[data-a=sos]').textContent = sosQuer() ? 'Tirar contatos da tela de entrada' : 'Mostrar contatos na tela de entrada'; b.hidden = !await temRosto(); };
    botoes();
    inp.onchange = () => { const f = inp.files[0]; inp.value = ''; if (f) restaura(f, diz); };
    c.onclick = async (e) => {
      const a = e.target.dataset.a;
      if (a === 'copia') copia(false, diz); else if (a === 'copiao') copia(true, diz); else if (a === 'rest') inp.click();
      else if (a === 'rosto') { e.target.disabled = true; try { if (rosto()?.c) { desligaRosto(); diz('Desligado. Neste aparelho, o app volta a pedir a senha.'); } else { await ligaRosto(); diz('Ligado. Da próxima vez, é só olhar para o celular.'); } } catch (x) { if (!rosto()?.c) desligaRosto(); diz(erroRosto(x)); } e.target.disabled = false; botoes(); }
      else if (a === 'sos') {
        const sim = !sosQuer(); guardado.poe(SOSQ, sim ? 'sim' : 'nao'); guardaSos(); botoes();
        diz(!sim ? 'Tirados. Neste aparelho, só aparecem depois de entrar.' : guardado.le(SOS) ? 'Pronto. Neste aparelho, aparecem na tela de entrada, sem senha.' : 'Ligado. Falta pôr o telefone em Contatos de emergência, no menu da sua foto.');
      }
      else if (a === 'sair') { guardado.tira(ROSTO); guardado.tira(SOS); chave = null; await sb.auth.signOut({ scope: 'local' }); location.reload(); }
    };
    /* fica na página Conta e cópia, logo abaixo do título */
    document.querySelector('#v-ct h2').after(c);
  }
  /* trava sozinho: no celular com Face ID, depois de 5 minutos fora do app ou 15 sem toque; com senha, depois de 30 sem uso */
  let uso = Date.now(), fora = 0;
  const MIN = 60000;
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { uso = Date.now(); }, { capture: true, passive: true });
  function confere() {
    if (!user || tela) return;
    if (chave) { if (Date.now() - uso > 15 * MIN || (fora && Date.now() - fora > 5 * MIN)) { fora = 0; telaRosto(!document.hidden); } return; }
    if (Date.now() - uso > 30 * MIN) { try { sessionStorage.setItem(AVISO, 'Por segurança, a página fechou depois de 30 minutos sem uso.'); } catch { /* idem */ } sb.auth.signOut({ scope: 'local' }); }
  }
  setInterval(confere, 20000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) fora = Date.now(); else { confere(); fora = 0; } });
  document.addEventListener('DOMContentLoaded', async () => {
    if (!sb) { document.body.append(el('<div class="nvt"><p>Falta preencher o arquivo config.js com o endereço e a chave pública do Supabase.</p></div>')); return; }
    let rec = TROCAR;
    sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { rec = true; login('nova'); } else if (ev === 'SIGNED_OUT' && user) location.reload(); });
    const { data } = await sb.auth.getSession();
    if (TROCAR && data.session) return login('nova', 'A senha nova vale também para os outros apps que usam esta conta.');
    if (rec && !TROCAR) return;
    if (data.session) return abre(data.session);
    let aviso = ''; try { aviso = sessionStorage.getItem(AVISO) || ''; sessionStorage.removeItem(AVISO); } catch { /* idem */ }
    if (LINK_RUIM || TROCAR) aviso = 'Esse link venceu ou já foi usado. Toque em Esqueci a senha para receber outro.';
    if (rosto()?.c && !aviso) telaRosto(true); else login('entrar', aviso);
  });
})();
