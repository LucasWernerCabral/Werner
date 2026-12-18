/** Mapa único de módulos: alimenta menu, rotas e páginas "em construção". */
export type Modulo = {
  rota: string
  titulo: string
  icone: string
  fase: string
  secaoPdf: string
  resumo: string
  principal?: boolean // aparece na barra inferior do celular
}

export const MODULOS: Modulo[] = [
  { rota: '/', titulo: 'Painel', icone: 'painel', fase: 'Fase 02', secaoPdf: '5', principal: true,
    resumo: 'Visão consolidada: patrimônio, rentabilidade, dividendos, distribuição, risco e comparativo com CDI, IPCA e Ibovespa.' },
  { rota: '/mercado', titulo: 'Mercado', icone: 'mercado', fase: 'v0.17 (gráficos prontos; cotações reais com a coleta ligada)', secaoPdf: '5 e 6', principal: true,
    resumo: 'Ibovespa, IFIX e ações acompanhadas com gráficos de evolução (1 semana a 5 anos), comparação com o Ibovespa e indicadores.' },
  { rota: '/radar', titulo: 'Radar de ações', icone: 'radar', fase: 'Fase 03 (Radar pronto; aguarda a coleta ser ligada)', secaoPdf: '6 e 9', principal: true,
    resumo: 'Monitoramento diário da B3 em três grupos: pagadoras de dividendos, baixa volatilidade e as que atendem aos dois critérios.' },
  { rota: '/score', titulo: 'Werner Score', icone: 'score', fase: 'Fase 04 (Score pronto; aguarda a coleta ser ligada)', secaoPdf: '7',
    resumo: 'Pontuação própria de 0 a 100 com pesos configuráveis e testados em histórico antes do uso.' },
  { rota: '/compatibilidade', titulo: 'Compatibilidade', icone: 'compatibilidade', fase: 'Fase 04 (pronta; aguarda a coleta ser ligada)', secaoPdf: '10',
    resumo: 'Impacto de cada candidato na sua carteira: concentração, alocação 80/10/5/5, correlação e simulação do aporte. Consultivo.' },
  { rota: '/aporte-inteligente', titulo: 'Aporte Inteligente', icone: 'aporteInteligente', fase: 'Fase 06 (Aporte do dia pronto; simulação pelo Score aguarda a CVM)', secaoPdf: '10',
    resumo: 'Informe quanto vai investir hoje e veja o que comprar: Tesouro Selic, ações e FIIs estáveis que pagam dividendos, em cotas inteiras e pelas suas metas 80/10/5/5. Nada é executado.' },
  { rota: '/day-trade', titulo: 'Day Trade', icone: 'dayTrade', fase: 'v0.20 (experimental, alto risco)', secaoPdf: 'fora do PDF (pedido do Lucas)',
    resumo: 'Quais das ações mais negociadas dá para operar hoje e a hora de comprar e de vender, analisadas de hora em hora no pregão, com alerta por e-mail. Nada é executado.' },
  { rota: '/aposentadoria', titulo: 'Aposentadoria', icone: 'aposentadoria', fase: 'v0.19 (simulação INSS e previdência privada)', secaoPdf: '12',
    resumo: 'Importe o extrato do INSS, diga com quanto quer se aposentar e veja a regra e a forma de contribuir mais vantajosas, com o complemento da previdência privada.' },
  { rota: '/dividendos', titulo: 'Dividendos', icone: 'dividendos', fase: 'Fase 05 (manual) · 03 (automático)', secaoPdf: '8',
    resumo: 'Calendário, histórico, anunciados x projetados, JCP, yield sobre custo e evolução da renda passiva.' },
  { rota: '/carteira', titulo: 'Carteira', icone: 'carteira', fase: 'Fase 05', secaoPdf: '4',
    resumo: 'Cadastro manual de operações de várias instituições, preço médio e posições. Integração apenas consultiva.', principal: true },
  { rota: '/aportes', titulo: 'Aporte do mês', icone: 'aportes', fase: 'Fase 06 (pronto, preços manuais)', secaoPdf: '10',
    resumo: 'Sugestão fundamentada para o aporte mensal (R$ 500 inicial), podendo indicar renda fixa ou não comprar.' },
  { rota: '/simulador', titulo: 'Simulador', icone: 'simulador', fase: 'Fase 06 (pronto)', secaoPdf: '12',
    resumo: 'Projeção patrimonial em quatro cenários, valores nominais e reais, e metas de renda passiva de R$ 100 a R$ 10.000.' },
  { rota: '/custos', titulo: 'Custos e impostos', icone: 'custos', fase: 'Fase 05', secaoPdf: '11',
    resumo: 'Taxas B3, liquidação, corretagem, custódia, IR e custo médio de aquisição.' },
  { rota: '/alertas', titulo: 'Alertas', icone: 'alertas', fase: 'Central interna pronta · e-mail/WhatsApp na Fase 07', secaoPdf: '15',
    resumo: 'Alertas informativos, de atenção e críticos no painel, e-mail e WhatsApp.' },
  { rota: '/relatorios', titulo: 'Relatórios', icone: 'relatorios', fase: 'Fase 08 (auxiliar de IR pronto)', secaoPdf: '17',
    resumo: 'Relatórios diário, semanal, mensal, anual, dividendos, riscos, custos e auxiliar de IR em PDF e Excel.' },
  { rota: '/assistente', titulo: 'Assistente', icone: 'assistente', fase: 'Modo local pronto (IA generativa não conectada)', secaoPdf: '13',
    resumo: 'Perguntas sobre a carteira com justificativa, fonte, data e riscos. Somente leitura; nunca inventa dados.' },
  { rota: '/configuracoes', titulo: 'Configurações', icone: 'config', fase: 'Fase 01 (perfil e backup prontos)', secaoPdf: '18',
    resumo: 'Perfil do investidor, permissões, carteiras, histórico de atividades e backup.' },
]
