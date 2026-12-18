import { beforeEach, describe, expect, it } from 'vitest';
import { armazenamentoMemoria, criarRepositorioDemo } from '../src/dados/demo';
import type { Repositorio } from '../src/dados/tipos';

const AGORA = new Date('2026-12-13T18:00:00Z');
let repo: Repositorio;
let arm: ReturnType<typeof armazenamentoMemoria>;

beforeEach(() => {
  arm = armazenamentoMemoria();
  repo = criarRepositorioDemo(arm, () => AGORA);
});

describe('demonstração com acesso único', () => {
  it('começa fora e, ao entrar, traz os dois contatos ocultos, as fontes e uma tarefa de exemplo com histórico', async () => {
    expect(await repo.sessao()).toBeNull();
    await expect(repo.contatos()).rejects.toThrow('Entre');
    await repo.entrarDemo!();
    const s = (await repo.sessao())!;
    expect(s.autorizado).toBe(true);
    const contatos = await repo.contatos();
    expect(contatos.map((c) => c.nome)).toEqual(['Amanda Fontan', 'Lucas Werner']);
    expect(contatos.every((c) => c.telefone === '' && c.telefone_oculto?.includes('••••'))).toBe(true);
    expect((await repo.fontes()).length).toBeGreaterThan(40);
    const tarefas = await repo.tarefas();
    expect(tarefas).toHaveLength(1);
    expect(tarefas[0].nome).toBe('Férias de janeiro de 2027');
    expect((await repo.rotasMonitoradas()).length).toBeGreaterThan(5);
    expect((await repo.execucoes(null, 50)).length).toBeGreaterThanOrEqual(10);
  });

  it('explora destinos e separa Brasil e exterior, um resultado por destino', async () => {
    await repo.entrarDemo!();
    const r = await repo.pesquisar({ modalidade: 'exploratoria', origens: ['MCZ'], destinos: [], adultos: 2, periodoInicio: '2027-01-01', periodoFim: '2027-01-31', duracaoMin: 7, duracaoMax: 10, escopo: 'ambos' });
    expect(r.ofertas.some((o) => o.nacional)).toBe(true);
    expect(r.ofertas.some((o) => !o.nacional)).toBe(true);
    const chaves = r.ofertas.map((o) => `${o.origem}-${o.destino}`);
    expect(new Set(chaves).size).toBe(chaves.length);
    expect(r.ofertas.every((o) => o.precoTotal === o.precoPorPessoa * 2)).toBe(true);
    const lista = await repo.pesquisasRecentes(5);
    expect(lista[0].id).toBe(r.pesquisaId);
    expect((await repo.resultadoDaPesquisa(r.pesquisaId))!.ofertas.length).toBe(r.ofertas.length);
  });

  it('pesquisa com datas exatas devolve só aquelas datas', async () => {
    await repo.entrarDemo!();
    const r = await repo.pesquisar({ modalidade: 'tradicional', origens: ['MCZ'], destinos: ['GRU'], adultos: 1, ida: '2027-02-10', volta: '2027-02-17' });
    expect(r.ofertas.length).toBeGreaterThan(0);
    expect(r.ofertas.every((o) => o.ida === '2027-02-10' && o.volta === '2027-02-17')).toBe(true);
  });

  it('cria, executa, pausa e exclui tarefas; alertas viram mensagens simuladas', async () => {
    await repo.entrarDemo!();
    const contatos = await repo.contatos();
    const t = await repo.salvarTarefa({
      nome: 'Lisboa em maio', descricao: '', parametros: { modalidade: 'flexivel', origens: ['MCZ'], destinos: ['LIS'], adultos: 2, periodoInicio: '2027-05-01', periodoFim: '2027-05-31', duracaoMin: 7, duracaoMax: 10 },
      companhiasPreferidas: [], fontes: [], frequencia: 'diaria', horarios: ['08:00'], diasSemana: [], inicio: null, fim: null,
      criterios: { menorPreco: true, precoMax: 99999 }, intervaloMinHoras: 12, modoEnvio: 'imediato', destinatarios: contatos.map((c) => c.id), status: 'ativa',
    });
    expect(t.proximaExecucao).toBe('2026-12-14T11:00:00.000Z');
    const r = await repo.executarTarefa(t.id);
    expect(r.status).toBe('ok');
    expect(r.alertas).toBeGreaterThan(0);
    const msgs = (await repo.mensagens(50)).filter((m) => m.tarefaId === t.id);
    expect(msgs.length).toBe(r.alertas * 2);
    expect(msgs.every((m) => m.status === 'simulada')).toBe(true);
    await repo.salvarTarefa({ ...t, status: 'pausada' });
    expect((await repo.tarefas()).find((x) => x.id === t.id)!.proximaExecucao).toBeNull();
    await repo.excluirTarefa(t.id);
    expect((await repo.tarefas()).some((x) => x.id === t.id)).toBe(false);
  });

  it('não envia para contato sem consentimento', async () => {
    await repo.entrarDemo!();
    await repo.salvarContato({ nome: 'Teste', telefone: '+5582900000001', ativo: true, envio_inicio: '00:00', envio_fim: '23:59', consentimento_em: null, consentimento_obs: '' });
    const novo = (await repo.contatos()).find((c) => c.nome === 'Teste')!;
    const t = await repo.salvarTarefa({
      nome: 'Só teste', descricao: '', parametros: { modalidade: 'tradicional', origens: ['MCZ'], destinos: ['GRU'], adultos: 1, ida: '2027-02-10', volta: '2027-02-17' },
      companhiasPreferidas: [], fontes: [], frequencia: 'manual', horarios: [], diasSemana: [], inicio: null, fim: null,
      criterios: { precoMax: 99999 }, intervaloMinHoras: 0, modoEnvio: 'imediato', destinatarios: [novo.id], status: 'ativa',
    });
    await repo.executarTarefa(t.id);
    expect((await repo.mensagens(100)).some((m) => m.contatoId === novo.id)).toBe(false);
  });

  it('valida contatos e registra atividades', async () => {
    await repo.entrarDemo!();
    await expect(repo.salvarContato({ nome: 'X', telefone: '82999', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' })).rejects.toThrow('formato internacional');
    await repo.salvarContato({ nome: 'Maria', telefone: '+5582900000002', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: AGORA.toISOString(), consentimento_obs: 'aceitou' });
    await expect(repo.salvarContato({ nome: 'Outra', telefone: '+5582900000002', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' })).rejects.toThrow('Já existe');
    expect((await repo.atividades(5))[0].detalhe).toContain('Maria');
  });

  it('guarda favoritos, preferências e limites; exporta e importa', async () => {
    await repo.entrarDemo!();
    await repo.salvarFavorito({ tipo: 'viagem', titulo: 'Europa em julho', dados: { periodo: 'julho de 2027' }, comprado: false });
    expect((await repo.favoritos())[0].titulo).toBe('Europa em julho');
    await repo.salvarPreferencias({ moeda: 'BRL', origem_padrao: 'REC', aeroportos_proximos: ['MCZ'], adultos_padrao: 1 });
    expect((await repo.preferencias()).origem_padrao).toBe('REC');
    await repo.salvarConfiguracoes({ limite_tempo_real_mes: 100, limite_mensagens_mes: 50, horario_relatorio: '09:00', canal_whatsapp: false, canal_email: true });
    expect((await repo.configuracoes()).limite_tempo_real_mes).toBe(100);
    const copia = repo.exportar!();
    const outro = criarRepositorioDemo(armazenamentoMemoria(), () => AGORA);
    await outro.entrarDemo!();
    outro.importar!(copia);
    expect((await outro.favoritos())[0].titulo).toBe('Europa em julho');
    expect(() => outro.importar!('{"x":1}')).toThrow('não é uma cópia');
  });

  it('mantém os dados ao reabrir e sai', async () => {
    await repo.entrarDemo!();
    await repo.atualizarNome('Lucas Werner');
    const reaberto = criarRepositorioDemo(arm, () => AGORA);
    expect((await reaberto.sessao())!.usuario.nome).toBe('Lucas Werner');
    await reaberto.sair();
    expect(await reaberto.sessao()).toBeNull();
  });
});
