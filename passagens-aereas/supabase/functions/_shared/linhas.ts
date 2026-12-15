// Conversão entre as linhas do banco (snake_case) e os tipos do app.
import type { Alerta, Execucao, FonteId, Mensagem, Oferta, PontoHistorico, Tarefa, UsoIntegracao } from './tipos.ts';

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

export function tarefaDaLinha(r: Linha): Tarefa {
  return {
    id: r.id, nome: r.nome, descricao: r.descricao ?? '', parametros: r.parametros, companhiasPreferidas: r.companhias_preferidas ?? [],
    fontes: r.fontes ?? [], frequencia: r.frequencia, horarios: r.horarios ?? [], diasSemana: r.dias_semana ?? [], inicio: r.inicio, fim: r.fim,
    criterios: r.criterios ?? {}, intervaloMinHoras: r.intervalo_min_horas, modoEnvio: r.modo_envio, destinatarios: r.destinatarios ?? [],
    status: r.status, proximaExecucao: r.proxima_execucao, ultimaExecucao: r.ultima_execucao, criadoEm: r.criado_em,
  };
}

export function linhaDaTarefa(t: Partial<Tarefa>): Linha {
  const l: Linha = {
    nome: t.nome, descricao: t.descricao, parametros: t.parametros, companhias_preferidas: t.companhiasPreferidas, fontes: t.fontes,
    frequencia: t.frequencia, horarios: t.horarios, dias_semana: t.diasSemana, inicio: t.inicio || null, fim: t.fim || null,
    criterios: t.criterios, intervalo_min_horas: t.intervaloMinHoras, modo_envio: t.modoEnvio, destinatarios: t.destinatarios,
    status: t.status, proxima_execucao: t.proximaExecucao,
  };
  Object.keys(l).forEach((k) => l[k] === undefined && delete l[k]);
  return l;
}

export function execucaoDaLinha(r: Linha): Execucao {
  return { id: r.id, tarefaId: r.tarefa_id, inicio: r.inicio, fim: r.fim, status: r.status, ofertas: r.ofertas, alertas: r.alertas, consultas: r.consultas ?? {}, erro: r.erro ?? '' };
}

export function alertaDaLinha(r: Linha): Alerta {
  return {
    id: r.id, tarefaId: r.tarefa_id, tarefaNome: r.tarefas?.nome ?? '', tipo: r.tipo, chave: r.chave, titulo: r.titulo, oferta: r.oferta as Oferta,
    precoAnterior: r.preco_anterior === null ? null : Number(r.preco_anterior), economiaPorPessoa: r.economia_por_pessoa === null ? null : Number(r.economia_por_pessoa),
    percentual: r.percentual === null ? null : Number(r.percentual), criadoEm: r.criado_em, enviado: r.enviado,
  };
}

export function mensagemDaLinha(r: Linha): Mensagem {
  return {
    id: r.id, alertaId: r.alerta_id, tarefaId: r.tarefa_id, contatoId: r.contato_id, contatoNome: r.contato_nome, telefone: r.telefone ?? '', canal: r.canal ?? 'whatsapp', email: r.email ?? '',
    conteudo: r.conteudo, status: r.status, erro: r.erro ?? '', tentativas: r.tentativas, custoEstimado: Number(r.custo_estimado ?? 0), criadoEm: r.criado_em,
  };
}

export function pontoDaLinha(r: Linha): PontoHistorico {
  return {
    chaveRota: r.chave_rota, origem: r.origem, destino: r.destino, ida: r.ida, volta: r.volta ?? undefined, fonte: r.fonte as FonteId,
    precoPorPessoa: Number(r.preco_por_pessoa), companhia: r.companhia ?? '', registradoEm: r.registrado_em, tarefaId: r.tarefa_id,
  };
}

export function linhaDoPonto(p: PontoHistorico): Linha {
  return {
    chave_rota: p.chaveRota, origem: p.origem, destino: p.destino, ida: p.ida, volta: p.volta ?? null, fonte: p.fonte,
    preco_por_pessoa: p.precoPorPessoa, companhia: p.companhia, tarefa_id: p.tarefaId ?? null, registrado_em: p.registradoEm,
  };
}

export function usoDaLinha(r: Linha): UsoIntegracao {
  return {
    fonte: r.fonte, mes: r.mes, consultas: r.consultas, erros: r.erros,
    tempoMedioMs: r.consultas ? Math.round(Number(r.tempo_total_ms) / r.consultas) : 0, custoEstimado: Number(r.custo_estimado ?? 0), ultimaConsulta: r.ultima_consulta,
  };
}
