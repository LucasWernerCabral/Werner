// Modo demonstração: tudo fica no navegador, com preços SIMULADOS (nunca apresentados como reais)
// e as mesmas regras do servidor (motor de pesquisa, alertas sem repetição, agenda, mensagens).
import { avaliarAlertas, pontosParaHistorico, proximaExecucao, textoDoAlerta } from '../../../supabase/functions/_shared/alertas.ts';
import { hojeMaceio, somarDias } from '../../../supabase/functions/_shared/datas.ts';
import { executarPesquisa } from '../../../supabase/functions/_shared/motor.ts';
import { simulado } from '../../../supabase/functions/_shared/provedores.ts';
import { CONTATOS_PUBLICOS, contatosIniciaisDoAmbiente, fontesIniciais } from './sementes';
import { validarE164 } from './telefone';
import {
  ErroApp,
  type Alerta, type Atividade, type Configuracoes, type Contato, type Execucao, type Favorito, type Fonte, type Mensagem, type ParametrosPesquisa,
  type PesquisaResumo, type Perfil, type PontoHistorico, type Preferencias, type Repositorio, type ResultadoPesquisa, type Tarefa, type UsoIntegracao,
} from './tipos';

export interface EstadoDemo {
  versao: 2;
  logado: boolean;
  semeado: boolean;
  perfil: Perfil;
  contatos: Contato[];
  fontes: Fonte[];
  prefs: Preferencias;
  config: Configuracoes;
  atividades: Atividade[];
  proxId: number;
  pesquisas: (PesquisaResumo & { resultado: ResultadoPesquisa })[];
  tarefas: Tarefa[];
  execucoes: Execucao[];
  alertas: Alerta[];
  mensagens: Mensagem[];
  historico: PontoHistorico[];
  uso: UsoIntegracao[];
  favoritos: Favorito[];
}

export interface Armazenamento { ler(): string | null; gravar(v: string): void; apagar(): void }

function novoId(): string {
  try { return crypto.randomUUID(); } catch { return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36); }
}

export function armazenamentoNavegador(chave: string): Armazenamento {
  let memoria: string | null = null;
  return {
    ler() { try { return localStorage.getItem(chave) ?? memoria; } catch { return memoria; } },
    gravar(v) { memoria = v; try { localStorage.setItem(chave, v); } catch { /* sem localStorage: fica na memória desta aba */ } },
    apagar() { memoria = null; try { localStorage.removeItem(chave); } catch { /* idem */ } },
  };
}

export function armazenamentoMemoria(): Armazenamento {
  let v: string | null = null;
  return { ler: () => v, gravar: (x) => { v = x; }, apagar: () => { v = null; } };
}

export function estadoInicial(agora = new Date()): EstadoDemo {
  const t = agora.toISOString();
  const privados = contatosIniciaisDoAmbiente();
  const base = privados
    ? privados.map((c) => ({ nome: c.nome, telefone: c.telefone, email: c.email ?? '', oculto: undefined as string | undefined, emailOculto: undefined as string | undefined }))
    : CONTATOS_PUBLICOS.map((c) => ({ nome: c.nome, telefone: '', email: '', oculto: `+55 (82) 9••••-${c.final}`, emailOculto: c.email }));
  return {
    versao: 2, logado: false, semeado: false,
    perfil: { id: 'demo', nome: 'Lucas e Amanda', email: 'demonstracao@passagens.local' },
    contatos: base.map((c, i) => ({
      id: `demo-contato-${i + 1}`, nome: c.nome, telefone: c.telefone, email: c.email, ...(c.oculto ? { telefone_oculto: c.oculto } : {}), ...(c.emailOculto ? { email_oculto: c.emailOculto } : {}),
      ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: t, consentimento_obs: 'Demonstração', criado_em: t, atualizado_em: t,
    })),
    fontes: fontesIniciais(t),
    prefs: { moeda: 'BRL', origem_padrao: 'MCZ', aeroportos_proximos: ['REC', 'AJU'], adultos_padrao: 2 },
    config: { limite_tempo_real_mes: 250, limite_mensagens_mes: 300, horario_relatorio: '08:00', canal_whatsapp: false, canal_email: true },
    atividades: [], proxId: 1, pesquisas: [], tarefas: [], execucoes: [], alertas: [], mensagens: [], historico: [], uso: [], favoritos: [],
  };
}

export function emailValido(s: string): boolean {
  return s.length <= 200 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
}

function valido(x: unknown): x is EstadoDemo {
  const e = x as EstadoDemo;
  return !!e && e.versao === 2 && Array.isArray(e.contatos) && Array.isArray(e.tarefas) && Array.isArray(e.historico) && !!e.prefs;
}

/** Monitoramento de exemplo, com 10 dias de histórico simulado. */
export function tarefaExemplo(agora: Date, destinatarios: string[]): Tarefa {
  const hoje = hojeMaceio(agora);
  const ano = Number(hoje.slice(0, 4)) + (Number(hoje.slice(5, 7)) >= 1 ? 1 : 0);
  return {
    id: 'demo-tarefa-1', nome: `Férias de janeiro de ${ano}`, descricao: 'Destinos nacionais e internacionais saindo de Maceió, de 7 a 10 dias.',
    parametros: { modalidade: 'exploratoria', origens: ['MCZ'], destinos: [], adultos: 2, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-01-31`, duracaoMin: 7, duracaoMax: 10, escopo: 'ambos' },
    companhiasPreferidas: [], fontes: ['travelpayouts', 'google_flights'], frequencia: 'diaria', horarios: ['08:00'], diasSemana: [],
    inicio: null, fim: `${ano}-01-15`, criterios: { quedaPct: 8, menorPreco: true, novoDestino: true, precoMaxInternacional: 3000 },
    intervaloMinHoras: 24, modoEnvio: 'imediato', destinatarios, status: 'ativa', proximaExecucao: null, ultimaExecucao: null, criadoEm: somarDias(hoje, -10) + 'T12:00:00Z',
  };
}

export function criarRepositorioDemo(arm: Armazenamento, relogio: () => Date = () => new Date()): Repositorio {
  let e: EstadoDemo = (() => {
    const bruto = arm.ler();
    if (bruto) { try { const l = JSON.parse(bruto); if (valido(l)) return l; } catch { /* recomeça */ } }
    return estadoInicial(relogio());
  })();
  const ouvintes = new Set<() => void>();
  const salvar = () => arm.gravar(JSON.stringify(e));
  const avisar = () => ouvintes.forEach((cb) => cb());
  const exigir = () => { if (!e.logado) throw new ErroApp('Entre para continuar.'); };
  /** Canais em que o contato recebe, conforme Configurações (na demonstração: só e-mail, como no app). */
  const canaisDoContato = (c: Contato): Array<'whatsapp' | 'email'> => {
    const zap = e.config.canal_whatsapp ?? false, mail = e.config.canal_email ?? true;
    return [...(zap && (c.telefone || c.telefone_oculto) ? ['whatsapp' as const] : []), ...(mail && (c.email || c.email_oculto) ? ['email' as const] : [])];
  };
  const registrar = (acao: string, detalhe: string) => {
    e.atividades.push({ id: e.proxId++, usuario_id: 'demo', acao, detalhe, criado_em: relogio().toISOString() });
    if (e.atividades.length > 300) e.atividades = e.atividades.slice(-300);
  };
  const contarUso = (n: number, agora: Date) => {
    const mes = hojeMaceio(agora).slice(0, 7);
    let u = e.uso.find((x) => x.fonte === 'simulado' && x.mes === mes);
    if (!u) { u = { fonte: 'simulado', mes, consultas: 0, erros: 0, tempoMedioMs: 0, custoEstimado: 0, ultimaConsulta: null }; e.uso.push(u); }
    u.consultas += n; u.ultimaConsulta = agora.toISOString(); u.tempoMedioMs = 35;
  };
  const fontesSimuladas = (agora: Date) => {
    const sim = simulado({ agora: () => agora });
    const usados = e.uso.filter((u) => u.mes === hojeMaceio(agora).slice(0, 7)).reduce((s, u) => s + u.consultas, 0);
    return { periodo: sim, tempoReal: sim, saldoTempoReal: Math.max(0, e.config.limite_tempo_real_mes - usados) };
  };

  async function rodar(t: Tarefa, agora: Date): Promise<Execucao> {
    const exec: Execucao = { id: novoId(), tarefaId: t.id, inicio: agora.toISOString(), fim: null, status: 'ok', ofertas: 0, alertas: 0, consultas: {}, erro: '' };
    const r = await executarPesquisa(t.parametros, fontesSimuladas(agora), agora);
    contarUso(Object.values(r.consultas).reduce((s, n) => s + (n ?? 0), 0), agora);
    const novos = avaliarAlertas({ tarefa: t, ofertas: r.ofertas, historico: e.historico.filter((h) => h.tarefaId === t.id), recentes: e.alertas.filter((a) => a.tarefaId === t.id), agora });
    e.historico.push(...pontosParaHistorico(r.ofertas, t, agora));
    // guarda o último resultado de cada tarefa (a tela "Vigiando" mostra o melhor preço dele)
    e.pesquisas = [{ id: novoId(), parametros: t.parametros, total: r.ofertas.length, criadoEm: agora.toISOString(), tarefaId: t.id, resultado: { ...r, ofertas: r.ofertas.slice(0, 200) } },
      ...e.pesquisas.filter((x) => x.tarefaId !== t.id)];
    if (e.historico.length > 6000) e.historico = e.historico.slice(-6000);
    for (const a of novos) {
      const alerta: Alerta = { ...a, id: novoId(), enviado: false };
      e.alertas.push(alerta);
      if (t.modoEnvio !== 'relatorio_diario') {
        for (const c of e.contatos.filter((x) => t.destinatarios.includes(x.id) && x.ativo && x.consentimento_em)) {
          for (const canal of canaisDoContato(c)) {
            e.mensagens.push({
              id: novoId(), alertaId: alerta.id, tarefaId: t.id, contatoId: c.id, contatoNome: c.nome, canal,
              telefone: canal === 'whatsapp' ? c.telefone || c.telefone_oculto || '' : '', email: canal === 'email' ? c.email || c.email_oculto || '' : '',
              conteudo: textoDoAlerta(alerta, agora), status: 'simulada', erro: 'Demonstração: nada é enviado de verdade', tentativas: 0, custoEstimado: 0, criadoEm: agora.toISOString(),
            });
            alerta.enviado = true;
          }
        }
      }
    }
    e.alertas = e.alertas.slice(-400); e.mensagens = e.mensagens.slice(-400);
    Object.assign(exec, { fim: agora.toISOString(), ofertas: r.ofertas.length, alertas: novos.length, consultas: r.consultas, status: r.avisos.some((x) => /indisponível/.test(x)) ? 'parcial' : 'ok' });
    e.execucoes.push(exec);
    e.execucoes = e.execucoes.slice(-300);
    t.ultimaExecucao = agora.toISOString();
    t.proximaExecucao = proximaExecucao(t, agora);
    if (t.fim && !t.proximaExecucao && t.frequencia !== 'manual' && t.status === 'ativa') t.status = 'encerrada';
    return exec;
  }

  async function semear() {
    if (e.semeado) return;
    const agora = relogio();
    const t = tarefaExemplo(agora, e.contatos.map((c) => c.id));
    e.tarefas.push(t);
    for (let d = 10; d >= 1; d--) await rodar(t, new Date(agora.getTime() - d * 86400000));
    e.semeado = true;
    salvar();
  }

  /** Na demonstração as tarefas só rodam com o app aberto: as vencidas rodam ao abrir a lista. */
  async function emDia() {
    const agora = relogio();
    const vencidas = e.tarefas.filter((t) => t.status === 'ativa' && t.proximaExecucao && t.proximaExecucao <= agora.toISOString()).slice(0, 2);
    for (const t of vencidas) await rodar(t, agora);
    if (vencidas.length) salvar();
  }

  const repo: Repositorio = {
    modo: 'demo',
    async sessao() { return e.logado ? { usuario: { ...e.perfil }, autorizado: true } : null; },
    aoMudarSessao(cb) { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; },
    async entrar() { await repo.entrarDemo!(); },
    async criarConta() { await repo.entrarDemo!(); return { confirmarEmail: false }; },
    async recuperarSenha() { throw new ErroApp('Na demonstração não há senha.'); },
    async definirSenha() { /* sem senha */ },
    async sair() { e.logado = false; salvar(); avisar(); },
    async atualizarNome(nome) { exigir(); if (!nome.trim()) throw new ErroApp('Informe o nome.'); e.perfil.nome = nome.trim().slice(0, 80); salvar(); avisar(); },
    async entrarDemo() { await semear(); e.logado = true; salvar(); avisar(); },
    exportar() { return JSON.stringify({ ...e, logado: false }); },
    importar(json) {
      let l: unknown;
      try { l = JSON.parse(json); } catch { throw new ErroApp('O texto colado não é uma cópia válida.'); }
      if (!valido(l)) throw new ErroApp('O texto colado não é uma cópia desta demonstração.');
      e = { ...l, logado: e.logado }; salvar(); avisar();
    },
    reiniciar() { e = estadoInicial(relogio()); arm.apagar(); salvar(); avisar(); },

    async contatos() { exigir(); return e.contatos.map((c) => ({ ...c })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); },
    async salvarContato(entrada) {
      let c = entrada;
      exigir();
      const nome = c.nome.trim();
      if (!nome || nome.length > 80) throw new ErroApp('O nome precisa ter de 1 a 80 letras.');
      if (!validarE164(c.telefone).ok) throw new ErroApp('Informe o número no formato internacional, ex.: +55 82 99999-0000.');
      if (e.contatos.some((x) => x.telefone === c.telefone && x.id !== c.id)) throw new ErroApp('Já existe um contato com esse número.');
      c = { ...c, email: (c.email ?? '').trim().toLowerCase() };
      if (c.email && !emailValido(c.email)) throw new ErroApp('Confira o e-mail: ele precisa ter o formato nome@provedor.com.');
      const t = relogio().toISOString();
      if (c.id) {
        const a = e.contatos.find((x) => x.id === c.id);
        if (!a) throw new ErroApp('Contato não encontrado.');
        const det = a.ativo && !c.ativo ? 'desativado' : !a.ativo && c.ativo ? 'reativado' : !a.consentimento_em && c.consentimento_em ? 'consentimento registrado' : 'alterado';
        Object.assign(a, { ...c, nome, atualizado_em: t });
        if (c.telefone) delete a.telefone_oculto;
        if (c.email) delete a.email_oculto;
        registrar('contato', `Contato ${det}: ${nome}`);
      } else {
        e.contatos.push({ ...c, email: c.email ?? '', id: novoId(), nome, criado_em: t, atualizado_em: t });
        registrar('contato', 'Contato incluído: ' + nome);
      }
      salvar();
    },
    async excluirContato(id) {
      exigir();
      const c = e.contatos.find((x) => x.id === id);
      if (!c) return;
      e.contatos = e.contatos.filter((x) => x.id !== id);
      e.tarefas.forEach((t) => { t.destinatarios = t.destinatarios.filter((d) => d !== id); });
      registrar('contato', 'Contato do WhatsApp excluído: ' + c.nome);
      salvar();
    },
    async enviarTeste(id) {
      exigir();
      const c = e.contatos.find((x) => x.id === id);
      if (!c) throw new ErroApp('Contato não encontrado.');
      const canais = canaisDoContato(c);
      if (!canais.length) throw new ErroApp('Nenhum canal ligado para este contato. Confira o e-mail do contato e os canais em Configurações.');
      for (const canal of canais) e.mensagens.push({ id: novoId(), alertaId: null, tarefaId: null, contatoId: c.id, contatoNome: c.nome, canal, telefone: canal === 'whatsapp' ? c.telefone || c.telefone_oculto || '' : '', email: canal === 'email' ? c.email || c.email_oculto || '' : '', conteudo: 'Mensagem de teste', status: 'simulada', erro: 'Demonstração: nada é enviado de verdade', tentativas: 0, custoEstimado: 0, criadoEm: relogio().toISOString() });
      salvar();
      return 'Na demonstração nada é enviado: a mensagem aparece só na Central de alertas.';
    },

    async fontes() { exigir(); return e.fontes.map((f) => ({ ...f })).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR')); },
    async salvarFonte(f, nova) {
      exigir();
      const nome = f.nome.trim();
      if (!nome) throw new ErroApp('Informe o nome.');
      const a = e.fontes.find((x) => x.id === f.id);
      if (nova) {
        if (a) throw new ErroApp('Já existe uma fonte com esse nome.');
        e.fontes.push({ ...f, nome, ordem: Math.max(0, ...e.fontes.filter((x) => x.categoria === f.categoria).map((x) => x.ordem)) + 1, atualizado_em: relogio().toISOString() });
        registrar('fonte', 'Fonte incluída: ' + nome);
      } else if (a) {
        const det = a.habilitada !== f.habilitada ? (f.habilitada ? 'habilitada' : 'desabilitada') : 'alterada';
        Object.assign(a, { ...f, nome, atualizado_em: relogio().toISOString() });
        registrar('fonte', `Fonte ${det}: ${nome}`);
      }
      salvar();
    },
    async excluirFonte(id) {
      exigir();
      const f = e.fontes.find((x) => x.id === id);
      if (!f) return;
      e.fontes = e.fontes.filter((x) => x.id !== id);
      registrar('fonte', 'Fonte excluída: ' + f.nome);
      salvar();
    },
    async uso() { exigir(); return e.uso.map((u) => ({ ...u })); },
    async statusServidor() {
      const mes = hojeMaceio(relogio()).slice(0, 7);
      const usados = e.uso.filter((u) => u.mes === mes).reduce((s, u) => s + u.consultas, 0);
      return { travelpayouts: false, googleFlights: false, whatsapp: false, email: false, modelo: null, saldoTempoReal: Math.max(0, e.config.limite_tempo_real_mes - usados) };
    },

    async preferencias() { exigir(); return { ...e.prefs }; },
    async salvarPreferencias(p) {
      exigir();
      if (!/^[A-Z]{3}$/.test(p.origem_padrao)) throw new ErroApp('Use o código do aeroporto com 3 letras, ex.: MCZ.');
      e.prefs = { ...p, aeroportos_proximos: [...new Set(p.aeroportos_proximos)] };
      salvar();
    },
    async configuracoes() { exigir(); return { ...e.config, canal_whatsapp: e.config.canal_whatsapp ?? false, canal_email: e.config.canal_email ?? true }; },
    async salvarConfiguracoes(c) { exigir(); e.config = { ...c }; registrar('configuracao', 'Limites e horários alterados'); salvar(); },
    async atividades(limite) { exigir(); return e.atividades.slice(-limite).reverse().map((a) => ({ ...a })); },

    async pesquisar(p: ParametrosPesquisa) {
      exigir();
      const agora = relogio();
      const r = await executarPesquisa(p, fontesSimuladas(agora), agora);
      contarUso(Object.values(r.consultas).reduce((s, n) => s + (n ?? 0), 0), agora);
      const id = novoId();
      e.pesquisas.unshift({ id, parametros: p, total: r.ofertas.length, criadoEm: agora.toISOString(), tarefaId: null, resultado: { ...r, ofertas: r.ofertas.slice(0, 400) } });
      e.pesquisas = [...e.pesquisas.filter((x) => !x.tarefaId).slice(0, 8), ...e.pesquisas.filter((x) => x.tarefaId)];
      e.historico.push(...pontosParaHistorico(r.ofertas, { id: null, parametros: p }, agora));
      salvar();
      return { ...r, pesquisaId: id };
    },
    async pesquisasRecentes(limite) { exigir(); return e.pesquisas.slice(0, limite).map(({ resultado: _r, ...x }) => ({ ...x })); },
    async resultadoDaPesquisa(id) { exigir(); return e.pesquisas.find((x) => x.id === id)?.resultado ?? null; },

    async tarefas() { exigir(); await emDia(); return e.tarefas.map((t) => structuredClone(t)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)); },
    async salvarTarefa(entrada) {
      exigir();
      if (!entrada.nome.trim()) throw new ErroApp('Dê um nome para a tarefa.');
      if (!entrada.parametros.origens.length) throw new ErroApp('Informe a origem.');
      if (entrada.inicio && entrada.fim && entrada.fim < entrada.inicio) throw new ErroApp('O fim precisa ser depois do início.');
      const agora = relogio();
      const atual = entrada.id ? e.tarefas.find((x) => x.id === entrada.id) : undefined;
      const t: Tarefa = { ...(atual ?? { id: novoId(), criadoEm: agora.toISOString(), ultimaExecucao: null }), ...structuredClone(entrada), proximaExecucao: null } as Tarefa;
      t.proximaExecucao = proximaExecucao(t, agora);
      if (atual) {
        registrar('tarefa', atual.status !== t.status ? `Tarefa ${t.status === 'pausada' ? 'pausada' : t.status === 'ativa' ? 'reativada' : 'encerrada'}: ${t.nome}` : 'Tarefa alterada: ' + t.nome);
        Object.assign(atual, t);
      } else { e.tarefas.push(t); registrar('tarefa', 'Tarefa criada: ' + t.nome); }
      salvar();
      return structuredClone(t);
    },
    async excluirTarefa(id) {
      exigir();
      const t = e.tarefas.find((x) => x.id === id);
      if (!t) return;
      e.tarefas = e.tarefas.filter((x) => x.id !== id);
      e.execucoes = e.execucoes.filter((x) => x.tarefaId !== id);
      e.alertas = e.alertas.filter((x) => x.tarefaId !== id);
      e.historico.forEach((h) => { if (h.tarefaId === id) h.tarefaId = null; });
      registrar('tarefa', 'Tarefa excluída: ' + t.nome);
      salvar();
    },
    async executarTarefa(id) {
      exigir();
      const t = e.tarefas.find((x) => x.id === id);
      if (!t) throw new ErroApp('Tarefa não encontrada.');
      const x = await rodar(t, relogio());
      salvar();
      return { status: x.status === 'erro' ? 'erro' : x.status === 'parcial' ? 'parcial' : 'ok', erro: x.erro, ofertas: x.ofertas, alertas: x.alertas };
    },
    async execucoes(tarefaId, limite) { exigir(); return e.execucoes.filter((x) => !tarefaId || x.tarefaId === tarefaId).slice(-limite).reverse().map((x) => ({ ...x })); },
    async alertas(limite) {
      exigir();
      const nomes = new Map(e.tarefas.map((t) => [t.id, t.nome]));
      return e.alertas.slice(-limite).reverse().map((a) => ({ ...a, tarefaNome: nomes.get(a.tarefaId) ?? a.tarefaNome }));
    },
    async mensagens(limite) { exigir(); return e.mensagens.slice(-limite).reverse().map((m) => ({ ...m })); },

    async rotasMonitoradas() {
      exigir();
      const m = new Map<string, PontoHistorico[]>();
      for (const h of e.historico) m.set(h.chaveRota, [...(m.get(h.chaveRota) ?? []), h]);
      return [...m.entries()].map(([chaveRota, ps]) => {
        const u = ps[ps.length - 1];
        return { chaveRota, origem: u.origem, destino: u.destino, pontos: ps.length, ultimo: u.precoPorPessoa, ultimoEm: u.registradoEm };
      }).sort((a, b) => b.pontos - a.pontos || b.ultimoEm.localeCompare(a.ultimoEm));
    },
    async historico(chave) { exigir(); return e.historico.filter((h) => h.chaveRota === chave).map((h) => ({ ...h })); },

    async favoritos() { exigir(); return e.favoritos.map((f) => ({ ...f })).sort((a, b) => b.criado_em.localeCompare(a.criado_em)); },
    async salvarFavorito(f) {
      exigir();
      if (!f.titulo.trim()) throw new ErroApp('Dê um nome.');
      const a = f.id ? e.favoritos.find((x) => x.id === f.id) : undefined;
      if (a) Object.assign(a, f); else e.favoritos.push({ ...f, id: novoId(), criado_em: relogio().toISOString() });
      salvar();
    },
    async excluirFavorito(id) { exigir(); e.favoritos = e.favoritos.filter((x) => x.id !== id); salvar(); },
  };
  return repo;
}
