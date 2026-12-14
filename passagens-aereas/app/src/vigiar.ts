// "Me avise se baixar": cria uma vigilância (tarefa) com padrões simples a partir de uma busca.
import { br, NOME_MES } from '../../supabase/functions/_shared/datas.ts';
import { rotuloLocal } from './componentes';
import type { ParametrosPesquisa, Tarefa } from './dados/motor';
import type { Repositorio } from './dados/tipos';

function mesAno(d: string): string {
  return `${NOME_MES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;
}

/** Nome curto e claro para a vigilância. */
export function nomeDaBusca(p: ParametrosPesquisa): string {
  const de = rotuloLocal(p.origens[0]).replace(/ \(.*\)$/, '');
  const quando = p.ida ? `${br(p.ida).slice(0, 5)}${p.volta ? ' a ' + br(p.volta).slice(0, 5) : ''}`
    : p.periodoInicio ? (p.periodoInicio.slice(0, 7) === (p.periodoFim ?? '').slice(0, 7) ? mesAno(p.periodoInicio) : `${br(p.periodoInicio).slice(0, 5)} a ${br(p.periodoFim ?? '').slice(0, 5)}`) : '';
  if (p.modalidade === 'exploratoria') {
    const para = p.escopo === 'nacional' ? 'qualquer lugar do Brasil' : p.escopo === 'internacional' ? 'qualquer lugar do exterior' : 'qualquer lugar';
    return `${de} → ${para} · ${quando}`;
  }
  return `${de} → ${p.destinos.map((d) => rotuloLocal(d).replace(/ \(.*\)$/, '')).join(', ')} · ${quando}`;
}

export async function vigiarBusca(repo: Repositorio, p: ParametrosPesquisa): Promise<Tarefa> {
  const contatos = (await repo.contatos()).filter((c) => c.ativo && c.consentimento_em);
  const explorar = p.modalidade === 'exploratoria';
  return repo.salvarTarefa({
    nome: nomeDaBusca(p), descricao: 'Criada pelo botão "Me avise se baixar"', parametros: { ...p, conferir: undefined },
    companhiasPreferidas: [], fontes: [], frequencia: 'diaria', horarios: ['08:00'], diasSemana: [], inicio: null, fim: p.volta ?? p.periodoFim ?? null,
    criterios: explorar ? { menorPreco: true, quedaPct: 10 } : { menorPreco: true, quedaPct: 5 },
    intervaloMinHoras: 12, modoEnvio: 'imediato', destinatarios: contatos.map((c) => c.id), status: 'ativa',
  });
}
