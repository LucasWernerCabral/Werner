/*
  EXCLUIR PROJETO (Meu Hub de Projetos)

  O que a exclusão faz, depois do "Sim":
    1. Entra com o GitHub (janela do GitHub, a cada exclusão). O acesso vale só para esta exclusão:
       a chave do GitHub fica na memória da página e some ao terminar. Nada é salvo no navegador nem no banco.
    2. No ramo do site (gh-pages): tira o projeto da lista projetos.js e apaga as pastas do site que só ele usa.
    3. No ramo do código (main): apaga as pastas de código ligadas ao projeto e a linha dele no README.
    4. No banco do painel (Firebase): apaga as permissões e o progresso do projeto e esconde o cartão na hora.
    5. Claude e ChatGPT não deixam outro site apagar os projetos deles: o painel mostra o botão que abre
       o projeto lá, para tocar em Excluir.

  Nunca apaga os arquivos do próprio painel (index.html, projetos.js, nuvem.js, sw.js, vendor/, robo/, icons/...)
  nem pastas usadas por outro projeto da lista.
*/
(function () {
  'use strict';

  const PROTEGIDAS_SITE = new Set(['', '.nojekyll', 'README.md', 'index.html', 'projetos.js', 'nuvem.js', 'excluir.js', 'sw.js',
    'firestore.rules', 'manifest.webmanifest', 'vendor', 'robo', 'icons', 'assets', '.github']);
  const PROTEGIDAS_CODIGO = new Set(['', '.github', 'README.md', 'LICENSE', '.gitignore', 'docs']);

  /* ---------- pastas de cada projeto ---------- */

  /** Primeira pasta de um caminho relativo ("passagens-aereas/app/" → "passagens-aereas"). */
  function pastaTopo(caminho) {
    const s = String(caminho || '').replace(/^\.\//, '').split(/[?#]/)[0];
    const p = s.split('/')[0];
    return /^[A-Za-z0-9._-]+$/.test(p) && p !== '.' && p !== '..' ? p : '';
  }

  /** Pastas que o projeto usa no site (gh-pages) e no código (main), lidas dos links dos itens. */
  function pastasDoProjeto(assunto, repo) {
    const site = new Set(), codigo = new Set();
    const [dono, nome] = String(repo || '').split('/');
    const siteBase = dono && nome ? ('https://' + dono.toLowerCase() + '.github.io/' + nome + '/').toLowerCase() : '';
    const ghBase = dono && nome ? ('https://github.com/' + dono + '/' + nome + '/').toLowerCase() : '';
    for (const it of (assunto && Array.isArray(assunto.itens) ? assunto.itens : [])) {
      const link = String(it.link || '').trim();
      if (!link) continue;
      if (!/^[a-z]+:/i.test(link)) { const p = pastaTopo(link); if (p) site.add(p); continue; }
      const l = link.toLowerCase();
      if (siteBase && l.startsWith(siteBase)) { const p = pastaTopo(link.slice(siteBase.length)); if (p) site.add(p); continue; }
      if (ghBase && l.startsWith(ghBase)) {
        const m = link.slice(ghBase.length).match(/^(?:tree|blob)\/main\/([^?#]+)/);
        if (m) { const p = pastaTopo(m[1]); if (p) codigo.add(p); }
      }
    }
    return { site, codigo };
  }

  /** Links do Claude e do ChatGPT do projeto (onde a exclusão precisa ser feita à mão). */
  function linksExternos(assunto) {
    const out = [];
    for (const it of (assunto && Array.isArray(assunto.itens) ? assunto.itens : [])) {
      const l = String(it.link || '');
      if (/^https:\/\/claude\.ai\/project\//i.test(l)) out.push({ onde: 'Claude', titulo: it.titulo || 'Projeto no Claude', link: l });
      else if (/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(l)) out.push({ onde: 'ChatGPT', titulo: it.titulo || 'Projeto no ChatGPT', link: l });
    }
    return out;
  }

  /** O que será apagado, já descontando o que outros projetos usam e as pastas protegidas. */
  function planejar(painel, id) {
    const todos = Array.isArray(painel && painel.assuntos) ? painel.assuntos : [];
    const alvo = todos.find(a => a.id === id);
    if (!alvo) throw new Error('Projeto não encontrado na lista.');
    const meu = pastasDoProjeto(alvo, painel.repositorio);
    const usadoSite = new Set(), usadoCodigo = new Set();
    for (const a of todos) if (a.id !== id) {
      const o = pastasDoProjeto(a, painel.repositorio);
      o.site.forEach(p => usadoSite.add(p)); o.codigo.forEach(p => usadoCodigo.add(p));
    }
    return {
      id, nome: String(alvo.nome || id),
      site: [...meu.site].filter(p => !usadoSite.has(p) && !PROTEGIDAS_SITE.has(p)).sort(),
      codigo: [...meu.codigo].filter(p => !usadoCodigo.has(p) && !PROTEGIDAS_CODIGO.has(p)).sort(),
      externos: linksExternos(alvo),
    };
  }

  /* ---------- edição dos arquivos de texto ---------- */

  /** Tira de projetos.js o bloco { ... } do assunto com esse id (respeitando textos e comentários). */
  function removerDoProjetosJs(texto, id) {
    const pilha = [];
    let i = 0, inicio = -1, fim = -1;
    const n = texto.length;
    const alvo = new RegExp('^id\\s*:\\s*([\'"])' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\1');
    while (i < n) {
      const c = texto[i], d = texto[i + 1];
      if (c === '/' && d === '/') { const k = texto.indexOf('\n', i); i = k < 0 ? n : k; continue; }
      if (c === '/' && d === '*') { const k = texto.indexOf('*/', i + 2); i = k < 0 ? n : k + 2; continue; }
      if (c === '\'' || c === '"' || c === '`') {
        let k = i + 1;
        while (k < n && texto[k] !== c) k += texto[k] === '\\' ? 2 : 1;
        i = k + 1; continue;
      }
      if (c === '{') { pilha.push(i); i++; continue; }
      if (c === '}') {
        const ab = pilha.pop();
        if (ab === inicio && inicio >= 0) { fim = i; break; }
        i++; continue;
      }
      if (inicio < 0 && /[A-Za-z_]/.test(c) && !/[A-Za-z0-9_$]/.test(texto[i - 1] || '') && alvo.test(texto.slice(i, i + id.length + 20))) {
        inicio = pilha[pilha.length - 1];
      }
      i++;
    }
    if (inicio < 0 || fim < 0) throw new Error('Não achei o projeto "' + id + '" em projetos.js.');
    let a = inicio, b = fim + 1;
    const depois = texto.slice(b).match(/^\s*,/);
    if (depois) b += depois[0].length;
    else { const antes = texto.slice(0, a).match(/,\s*$/); if (antes) a -= antes[0].length; }
    // tira também a quebra de linha e o recuo que sobrariam
    const linha = texto.slice(0, a).match(/\n[ \t]*$/);
    if (linha && /^\s*\n/.test(texto.slice(b))) a -= linha[0].length - 1;
    return texto.slice(0, a) + texto.slice(b).replace(/^[ \t]*\n/, linha ? '' : '\n');
  }

  /** Confere que o novo projetos.js roda e que só o projeto escolhido saiu. */
  function conferirProjetosJs(antigo, novo, id) {
    const ler = t => { const w = {}; new Function('window', t)(w); return w.PAINEL || {}; };
    const a = ler(antigo), b = ler(novo);
    const ids = p => (p.assuntos || []).map(x => x.id);
    const ia = ids(a), ib = ids(b);
    if (ib.includes(id)) throw new Error('O projeto continua na lista.');
    if (ia.filter(x => x !== id).join('|') !== ib.join('|')) throw new Error('A lista mudaria além do projeto escolhido.');
    if (JSON.stringify(a.agendas || null) !== JSON.stringify(b.agendas || null)) throw new Error('As agendas mudariam.');
    return true;
  }

  /** Tira do sw.js as páginas apagadas da lista de guardadas e troca a versão (o cache novo não as pede mais). */
  function ajustarSw(texto, pastas) {
    let t = texto;
    for (const p of pastas) {
      const e = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp('\\s*\'' + e + '/[^\']*\',?', 'g'), '');
    }
    t = t.replace(/const VERSAO = '[^']*';/, 'const VERSAO = \'painel-' + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '') + '\';');
    new Function(t); // só confere a sintaxe (não executa)
    return t;
  }

  /** Tira do README do código as linhas que apontam para as pastas apagadas. */
  function ajustarReadme(texto, pastas) {
    return pastas.reduce((t, p) => t.replace(new RegExp('^- \\[[^\\]]*\\]\\(' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/?\\)[^\\n]*\\n', 'gm'), ''), texto);
  }

  /* ---------- GitHub ---------- */

  function utf8DeBase64(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
  }

  function clienteGitHub(token, repo) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ''))) throw new Error('Repositório inválido em projetos.js.');
    return async function gh(metodo, caminho, corpo) {
      const r = await fetch('https://api.github.com/repos/' + repo + caminho, {
        method: metodo,
        headers: Object.assign({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
          corpo ? { 'Content-Type': 'application/json' } : {}),
        body: corpo ? JSON.stringify(corpo) : undefined,
        cache: 'no-store',
      });
      if (r.status === 404 && metodo === 'GET') return null;
      if (!r.ok) {
        let msg = ''; try { msg = (await r.json()).message || ''; } catch (_) { }
        if (r.status === 401) throw new Error('O GitHub recusou o login. Entre de novo.');
        if (r.status === 403 || r.status === 404) throw new Error('Sua conta do GitHub não tem permissão para mudar ' + repo + '.');
        if (r.status === 409 || r.status === 422) throw new Error('O GitHub mudou enquanto a exclusão rodava. Tente de novo.');
        throw new Error('GitHub: ' + r.status + (msg ? ' — ' + msg : ''));
      }
      return r.status === 204 ? null : r.json();
    };
  }

  /** Um commit no ramo: apaga as pastas e grava os arquivos editados. Devolve quantos arquivos saíram. */
  async function commitNoRamo(gh, ramo, { pastas, editar, mensagem }) {
    const ref = await gh('GET', '/git/ref/heads/' + encodeURIComponent(ramo));
    if (!ref) throw new Error('Ramo ' + ramo + ' não encontrado no GitHub.');
    const commit = await gh('GET', '/git/commits/' + ref.object.sha);
    const arvore = await gh('GET', '/git/trees/' + commit.tree.sha + '?recursive=1');
    if (arvore.truncated) throw new Error('O ramo ' + ramo + ' tem arquivos demais para excluir por aqui.');
    const entradas = [];
    let apagados = 0;
    for (const e of arvore.tree) {
      if (e.type !== 'blob' && e.type !== 'commit') continue;
      if (pastas.some(p => e.path === p || e.path.startsWith(p + '/'))) { entradas.push({ path: e.path, mode: e.mode, type: e.type, sha: null }); apagados++; }
    }
    for (const caminho in (editar || {})) {
      const atual = await gh('GET', '/contents/' + caminho.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ramo));
      if (!atual || atual.type !== 'file') continue;
      const antigo = utf8DeBase64(atual.content);
      const novo = editar[caminho](antigo);
      if (novo !== antigo) entradas.push({ path: caminho, mode: '100644', type: 'blob', content: novo });
    }
    if (!entradas.length) return 0;
    const novaArvore = await gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entradas });
    const novo = await gh('POST', '/git/commits', { message: mensagem, tree: novaArvore.sha, parents: [ref.object.sha] });
    await gh('PATCH', '/git/refs/heads/' + encodeURIComponent(ramo), { sha: novo.sha, force: false });
    return apagados;
  }

  /** Exclui do GitHub: site (gh-pages) e código (main). */
  async function excluirNoGitHub(token, painel, plano, avisar) {
    const gh = clienteGitHub(token, painel.repositorio);
    const ramoSite = painel.ramo || 'gh-pages';
    const msg = 'Hub: exclui o projeto ' + plano.nome + ' (pelo botão Excluir do painel)';
    avisar('Tirando do site e da lista do painel…');
    const site = await commitNoRamo(gh, ramoSite, {
      pastas: plano.site, mensagem: msg,
      editar: {
        'projetos.js': t => { const n = removerDoProjetosJs(t, plano.id); conferirProjetosJs(t, n, plano.id); return n; },
        ...(plano.site.length ? { 'sw.js': t => ajustarSw(t, plano.site) } : {}),
      },
    });
    let codigo = 0;
    if (plano.codigo.length) {
      avisar('Apagando o código do projeto…');
      codigo = await commitNoRamo(gh, 'main', { pastas: plano.codigo, mensagem: msg, editar: { 'README.md': t => ajustarReadme(t, plano.codigo) } });
    }
    return { site, codigo };
  }

  window.HubExcluir = { pastasDoProjeto, linksExternos, planejar, removerDoProjetosJs, conferirProjetosJs, ajustarSw, ajustarReadme, excluirNoGitHub };
})();
