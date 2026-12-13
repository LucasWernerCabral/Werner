import { beforeEach, describe, expect, it } from 'vitest';
import { armazenamentoMemoria, criarRepositorioDemo } from '../src/dados/demo';
import { PROJETO_PRINCIPAL } from '../src/dados/sementes';
import type { Repositorio } from '../src/dados/tipos';

const P = PROJETO_PRINCIPAL.id;
let repo: Repositorio;

beforeEach(() => {
  repo = criarRepositorioDemo(armazenamentoMemoria(), () => new Date('2026-12-13T18:00:00Z'));
});

const entrar = (id: string) => repo.entrarComo!(id);

describe('demonstração', () => {
  it('começa com o administrador, um leitor, os dois contatos sem número (prévia pública) e 42 fontes', async () => {
    expect(await repo.sessao()).toBeNull();
    await entrar('demo-lucas');
    expect((await repo.sessao())!.usuario.papel).toBe('admin');
    const contatos = await repo.contatos(P);
    expect(contatos.map((c) => c.nome)).toEqual(['Amanda Fontan', 'Lucas Werner']);
    expect(contatos.every((c) => c.telefone === '' && c.telefone_oculto?.includes('••••'))).toBe(true);
    expect(contatos.every((c) => c.consentimento_em === null)).toBe(true);
    expect((await repo.fontes()).length).toBe(42);
    expect((await repo.projetos())[0].meuPapel).toBe('admin');
  });

  it('leitor vê, mas não altera contatos, fontes nem permissões', async () => {
    await entrar('demo-visitante');
    expect((await repo.projetos())[0].meuPapel).toBe('leitor');
    expect((await repo.contatos(P)).length).toBe(2);
    await expect(repo.salvarContato({ projeto_id: P, nome: 'X', telefone: '+5582900000001', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' }))
      .rejects.toThrow('permissão');
    await expect(repo.salvarFonte({ id: 'x', nome: 'X', categoria: 'comparador', habilitada: false, situacao: 'nao_configurada', observacao: '' }, true)).rejects.toThrow('permissão');
    await expect(repo.definirAcesso(P, 'demo-visitante', 'dono')).rejects.toThrow('permissão');
    await repo.atualizarPerfil('demo-visitante', { papel: 'admin', nome: 'Visita' });
    const eu = (await repo.sessao())!.usuario;
    expect(eu.papel).toBe('usuario');
    expect(eu.nome).toBe('Visita');
    await expect(repo.atualizarPerfil('demo-lucas', { nome: 'Outro' })).rejects.toThrow('permissão');
  });

  it('administrador inclui contato com consentimento e tudo fica registrado', async () => {
    await entrar('demo-lucas');
    await repo.salvarContato({ projeto_id: P, nome: 'Teste', telefone: '+5582900000001', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' });
    await expect(repo.salvarContato({ projeto_id: P, nome: 'Repetido', telefone: '+5582900000001', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' }))
      .rejects.toThrow('Já existe');
    await expect(repo.salvarContato({ projeto_id: P, nome: 'Sem formato', telefone: '82900000001', ativo: true, envio_inicio: '08:00', envio_fim: '22:00', consentimento_em: null, consentimento_obs: '' }))
      .rejects.toThrow('formato internacional');
    const c = (await repo.contatos(P)).find((x) => x.nome === 'Teste')!;
    await repo.salvarContato({ ...c, consentimento_em: '2026-12-13T12:00:00Z', consentimento_obs: 'respondeu SIM' });
    await repo.salvarContato({ ...c, consentimento_em: '2026-12-13T12:00:00Z', ativo: false });
    await repo.excluirContato(c.id);
    const log = (await repo.atividades(10)).map((a) => a.detalhe);
    expect(log.slice(0, 4)).toEqual([
      'Contato do WhatsApp excluído: Teste',
      'Contato do WhatsApp desativado: Teste',
      'Consentimento registrado: Teste',
      'Contato do WhatsApp incluído: Teste',
    ]);
  });

  it('informar o número de um contato da prévia pública tira o número oculto', async () => {
    await entrar('demo-lucas');
    const c = (await repo.contatos(P))[0];
    await repo.salvarContato({ ...c, telefone: '+5582900000009' });
    const depois = (await repo.contatos(P))[0];
    expect(depois.telefone).toBe('+5582900000009');
    expect(depois.telefone_oculto).toBeUndefined();
  });

  it('mantém sempre um administrador ativo', async () => {
    await entrar('demo-lucas');
    await expect(repo.atualizarPerfil('demo-lucas', { papel: 'usuario' })).rejects.toThrow('pelo menos um administrador');
    await expect(repo.atualizarPerfil('demo-lucas', { ativo: false })).rejects.toThrow('pelo menos um administrador');
    await repo.atualizarPerfil('demo-visitante', { papel: 'admin' });
    await repo.atualizarPerfil('demo-lucas', { papel: 'usuario' });
    expect((await repo.sessao())!.usuario.papel).toBe('usuario');
  });

  it('convite: aplicado ao criar a conta e na hora para quem já tem conta', async () => {
    await entrar('demo-lucas');
    await repo.convidar({ email: 'Nova@Teste.dev', papel_global: 'usuario', projeto_id: P, papel_projeto: 'editor' });
    await expect(repo.convidar({ email: 'nova@teste.dev', papel_global: 'usuario', projeto_id: P, papel_projeto: 'leitor' })).rejects.toThrow('pendente');
    await repo.convidar({ email: 'visitante@demonstracao.local', papel_global: 'usuario', projeto_id: P, papel_projeto: 'editor' });
    const membros = await repo.membros(P);
    expect(membros.find((m) => m.usuario_id === 'demo-visitante')!.papel).toBe('editor');
    await repo.sair();
    await repo.criarConta('Nova Pessoa', 'nova@teste.dev', '');
    const s = (await repo.sessao())!;
    expect(s.usuario.email).toBe('nova@teste.dev');
    expect((await repo.projetos())[0].meuPapel).toBe('editor');
    await repo.sair();
    await repo.criarConta('Sem convite', 'sem@teste.dev', '');
    expect(await repo.projetos()).toEqual([]);
    expect((await repo.perfis()).length).toBe(1);
  });

  it('conta desativada perde acesso a tudo', async () => {
    await entrar('demo-lucas');
    await repo.atualizarPerfil('demo-visitante', { ativo: false });
    await entrar('demo-visitante');
    expect(await repo.projetos()).toEqual([]);
    expect(await repo.fontes()).toEqual([]);
    await expect(repo.contatos(P)).rejects.toThrow('permissão');
  });

  it('administrador inclui, habilita e exclui fontes', async () => {
    await entrar('demo-lucas');
    await repo.salvarFonte({ id: 'nova', nome: 'Nova', categoria: 'agencia', habilitada: false, situacao: 'em_avaliacao', observacao: '' }, true);
    const f = (await repo.fontes()).find((x) => x.id === 'nova')!;
    expect(f.categoria).toBe('agencia');
    await repo.salvarFonte({ ...f, habilitada: true }, false);
    await repo.excluirFonte('nova');
    expect((await repo.atividades(3)).map((a) => a.detalhe)).toEqual(['Fonte excluída: Nova', 'Fonte habilitada: Nova', 'Fonte incluída: Nova']);
  });

  it('cópia de segurança volta igual e recusa texto inválido', async () => {
    await entrar('demo-lucas');
    await repo.salvarPreferencias({ moeda: 'EUR', origem_padrao: 'REC', aeroportos_proximos: ['MCZ'] });
    const copia = repo.exportar!();
    repo.reiniciar!();
    expect(await repo.sessao()).toBeNull();
    await entrar('demo-lucas');
    expect((await repo.preferencias()).moeda).toBe('BRL');
    repo.importar!(copia);
    expect((await repo.preferencias()).origem_padrao).toBe('REC');
    expect(() => repo.importar!('{"x":1}')).toThrow('cópia');
  });

  it('guarda os dados entre aberturas', async () => {
    const arm = armazenamentoMemoria();
    const r1 = criarRepositorioDemo(arm);
    await r1.entrarComo!('demo-lucas');
    await r1.atualizarPerfil('demo-lucas', { nome: 'Lucas W.' });
    const r2 = criarRepositorioDemo(arm);
    expect((await r2.sessao())!.usuario.nome).toBe('Lucas W.');
  });
});
