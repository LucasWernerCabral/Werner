// Aba Mais: as demais ferramentas, em blocos grandes e com uma frase do que cada uma faz.
import { useApp } from '../contexto';
import type { IdModulo } from '../modulos';
import { Icone } from '../ui';

const GRUPOS: { titulo: string; itens: { id: IdModulo; nome: string; texto: string; icone: string }[] }[] = [
  {
    titulo: 'Ferramentas de busca',
    itens: [
      { id: 'comparador', nome: 'Comparar', texto: 'Ofertas lado a lado, sair por Recife, Aracaju ou Salvador e combinar companhias', icone: 'comparar' },
      { id: 'calendario', nome: 'Calendário de preços', texto: 'O preço de cada dia para uma rota', icone: 'calendario' },
      { id: 'mapa', nome: 'Mapa', texto: 'Os destinos da última busca no mapa', icone: 'mapa' },
      { id: 'pesquisa', nome: 'Busca avançada', texto: 'Vários destinos, vários aeroportos ou volta por outra cidade', icone: 'busca' },
      { id: 'explorador', nome: 'Explorador completo', texto: 'Rankings por continente, país, estado e orçamento', icone: 'globo' },
      { id: 'ia', nome: 'Pergunte em português', texto: 'Escreva o que quer e veja a análise das rotas', icone: 'brilho' },
    ],
  },
  {
    titulo: 'Acompanhar',
    itens: [
      { id: 'painel', nome: 'Painel completo', texto: 'Números, rankings, custos e fases do projeto', icone: 'painel' },
      { id: 'historico', nome: 'Histórico de preços', texto: 'Como o preço de cada rota mudou', icone: 'grafico' },
      { id: 'alertas', nome: 'Avisos e mensagens', texto: 'Tudo o que foi encontrado e enviado', icone: 'sino' },
      { id: 'relatorios', nome: 'Relatórios', texto: 'Planilha, PDF ou resumo para o WhatsApp', icone: 'documento' },
    ],
  },
  {
    titulo: 'Ajustes',
    itens: [
      { id: 'contatos', nome: 'Contatos', texto: 'Quem recebe os avisos, por e-mail e WhatsApp', icone: 'carta' },
      { id: 'configuracoes', nome: 'Minha conta e favoritos', texto: 'Aeroporto de saída, pessoas, viagens salvas e limites', icone: 'engrenagem' },
      { id: 'integracoes', nome: 'Fontes e custos', texto: 'O que está ligado e quanto foi usado no mês', icone: 'tomada' },
      { id: 'tarefas', nome: 'Vigilâncias (avançado)', texto: 'Todos os ajustes de cada vigilância', icone: 'relogio' },
    ],
  },
];

export function Mais() {
  const { ir } = useApp();
  return (
    <>
      <style>{CSS_MAIS}</style>
      <div className="cab"><div><h1>Mais</h1><p>As outras ferramentas da plataforma.</p></div></div>
      {GRUPOS.map((g) => (
        <section key={g.titulo} className="grupo-mais">
          <h2>{g.titulo}</h2>
          <div className="blocos">
            {g.itens.map((i) => (
              <button key={i.id} type="button" className="bloco" onClick={() => ir(i.id)}>
                <span className="ic"><Icone nome={i.icone} tam={22} /></span>
                <span><b>{i.nome}</b><small>{i.texto}</small></span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

const CSS_MAIS = `
.grupo-mais{margin-bottom:20px}
.grupo-mais h2{font-size:15px;color:var(--muted);font-family:var(--bf);font-weight:600;margin:0 0 10px}
.blocos{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.bloco{display:flex;gap:12px;align-items:center;text-align:left;background:var(--card);border:1.5px solid var(--line);border-radius:16px;padding:14px;cursor:pointer;min-height:72px}
.bloco:hover{border-color:var(--brand)}
.bloco .ic{flex:none;width:44px;height:44px;border-radius:12px;background:var(--tint);color:var(--brand-ink);display:grid;place-items:center}
.bloco b{display:block;font-size:15.5px}
.bloco small{display:block;color:var(--muted);font-size:13.5px;line-height:1.35}
`;
