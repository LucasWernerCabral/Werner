-- =====================================================================================
-- 0017 — Compatibilidade com a carteira (v0.13.0) + ajustes da validação da v0.12.0
-- Implementação: Claude · Metodologia e revisão conceitual: ChatGPT (validação da v0.12.0) · Decisão final: Lucas
--
-- A compatibilidade cruza dados PESSOAIS (posições, saldos) com a base pública: por isso é calculada no app,
-- com o login do titular (RLS); a coleta pública nunca vê a carteira. Aqui ficam só os parâmetros do titular,
-- o grupo econômico do emissor, os prazos regulatórios especiais e uma função de leitura de séries de preço.
-- Consultivo: nunca sugere venda, nunca executa nada.
-- =====================================================================================

-- ---------- Parâmetros score-v2.1 (Dividend Score com saúde financeira essencial; rótulo do definitivo) ----------
update public.score_parametros set vigente = false where vigente;
insert into public.score_parametros (versao, parametros, descricao, aprovado_por, vigente) values ('score-v2.1', '{
  "pesos": {
    "estabilidade": 25,
    "dividendos": 20,
    "saude_financeira": 15,
    "lucros": 15,
    "caixa": 10,
    "valuation": 5,
    "governanca": 5,
    "setor": 5
  },
  "essenciais": [
    "estabilidade",
    "dividendos",
    "saude_financeira",
    "lucros"
  ],
  "cobertura_definitivo_pct": 80,
  "cobertura_minima_calculo_pct": 50,
  "defasagem_max_pregoes": 3,
  "fundamentos_max_meses": 18,
  "classificacao": [
    [
      90,
      "excelente"
    ],
    [
      80,
      "alta"
    ],
    [
      70,
      "moderada"
    ],
    [
      60,
      "atencao"
    ],
    [
      40,
      "baixa"
    ],
    [
      0,
      "incompativel"
    ]
  ],
  "indicadores": {
    "vol_1a_pct": {
      "sentido": "menor",
      "faixas": [
        [
          15,
          100
        ],
        [
          20,
          85
        ],
        [
          25,
          70
        ],
        [
          30,
          50
        ],
        [
          40,
          25
        ]
      ],
      "resto": 0
    },
    "vol_3a_pct": {
      "sentido": "menor",
      "faixas": [
        [
          15,
          100
        ],
        [
          20,
          85
        ],
        [
          25,
          70
        ],
        [
          30,
          50
        ],
        [
          40,
          25
        ]
      ],
      "resto": 0
    },
    "drawdown_3a_pct": {
      "sentido": "menor",
      "faixas": [
        [
          20,
          100
        ],
        [
          30,
          80
        ],
        [
          35,
          65
        ],
        [
          45,
          40
        ],
        [
          60,
          15
        ]
      ],
      "resto": 0
    },
    "beta": {
      "sentido": "menor",
      "faixas": [
        [
          0.6,
          100
        ],
        [
          0.8,
          85
        ],
        [
          1.0,
          65
        ],
        [
          1.2,
          40
        ]
      ],
      "resto": 15
    },
    "anos_com_proventos_5a": {
      "sentido": "maior",
      "faixas": [
        [
          5,
          100
        ],
        [
          4,
          80
        ],
        [
          3,
          50
        ],
        [
          2,
          25
        ]
      ],
      "resto": 0
    },
    "dy_recorrente_12m_pct": {
      "intervalos": [
        [
          null,
          2,
          10
        ],
        [
          2,
          3,
          50
        ],
        [
          3,
          4,
          80
        ],
        [
          4,
          12,
          100
        ],
        [
          12,
          null,
          70
        ]
      ]
    },
    "regularidade_proventos_cv": {
      "sentido": "menor",
      "faixas": [
        [
          0.15,
          100
        ],
        [
          0.3,
          80
        ],
        [
          0.5,
          55
        ],
        [
          0.8,
          30
        ]
      ],
      "resto": 10
    },
    "divida_liquida_ebitda": {
      "sentido": "menor",
      "faixas": [
        [
          0,
          100
        ],
        [
          1,
          90
        ],
        [
          2,
          70
        ],
        [
          3,
          45
        ],
        [
          4,
          20
        ]
      ],
      "resto": 0
    },
    "cobertura_juros": {
      "sentido": "maior",
      "faixas": [
        [
          8,
          100
        ],
        [
          4,
          80
        ],
        [
          2,
          50
        ],
        [
          1,
          20
        ]
      ],
      "resto": 0
    },
    "basileia_pct": {
      "sentido": "maior",
      "faixas": [
        [
          16,
          100
        ],
        [
          14,
          80
        ],
        [
          12,
          60
        ],
        [
          10.5,
          30
        ]
      ],
      "resto": 0
    },
    "inadimplencia_90d_pct": {
      "sentido": "menor",
      "faixas": [
        [
          2,
          100
        ],
        [
          3,
          75
        ],
        [
          4,
          50
        ],
        [
          5,
          25
        ]
      ],
      "resto": 0
    },
    "solvencia_indice": {
      "sentido": "maior",
      "faixas": [
        [
          2,
          100
        ],
        [
          1.5,
          80
        ],
        [
          1.2,
          55
        ],
        [
          1,
          30
        ]
      ],
      "resto": 0
    },
    "exercicios_lucro_positivo_5a": {
      "sentido": "maior",
      "faixas": [
        [
          5,
          100
        ],
        [
          4,
          70
        ],
        [
          3,
          40
        ]
      ],
      "resto": 0
    },
    "variabilidade_lucro_cv": {
      "sentido": "menor",
      "faixas": [
        [
          0.15,
          100
        ],
        [
          0.3,
          75
        ],
        [
          0.5,
          50
        ],
        [
          1.0,
          25
        ]
      ],
      "resto": 0
    },
    "roic_pct": {
      "sentido": "maior",
      "faixas": [
        [
          20,
          100
        ],
        [
          15,
          85
        ],
        [
          10,
          65
        ],
        [
          5,
          35
        ]
      ],
      "resto": 10
    },
    "roe_pct": {
      "sentido": "maior",
      "faixas": [
        [
          20,
          100
        ],
        [
          15,
          85
        ],
        [
          10,
          65
        ],
        [
          5,
          35
        ]
      ],
      "resto": 10
    },
    "anos_fco_positivo_5a": {
      "sentido": "maior",
      "faixas": [
        [
          5,
          100
        ],
        [
          4,
          70
        ],
        [
          3,
          40
        ]
      ],
      "resto": 0
    },
    "margem_fcl_pct": {
      "sentido": "maior",
      "faixas": [
        [
          10,
          100
        ],
        [
          5,
          75
        ],
        [
          0,
          45
        ]
      ],
      "resto": 10
    },
    "crescimento_pl_5a_pct": {
      "sentido": "maior",
      "faixas": [
        [
          10,
          100
        ],
        [
          6,
          75
        ],
        [
          3,
          50
        ],
        [
          0,
          25
        ]
      ],
      "resto": 0
    },
    "preco_lucro": {
      "sentido": "menor",
      "faixas": [
        [
          8,
          100
        ],
        [
          12,
          80
        ],
        [
          16,
          55
        ],
        [
          22,
          30
        ]
      ],
      "resto": 10,
      "negativo": 0
    },
    "ev_ebitda": {
      "sentido": "menor",
      "faixas": [
        [
          4,
          100
        ],
        [
          6,
          80
        ],
        [
          8,
          55
        ],
        [
          11,
          30
        ]
      ],
      "resto": 10,
      "negativo": 0
    },
    "preco_valor_patrimonial": {
      "sentido": "menor",
      "faixas": [
        [
          1,
          100
        ],
        [
          1.5,
          80
        ],
        [
          2,
          55
        ],
        [
          3,
          30
        ]
      ],
      "resto": 10,
      "negativo": 0
    },
    "segmento_governanca": {
      "tabela": {
        "novo_mercado": 100,
        "nivel_2": 85,
        "nivel_1": 70,
        "tradicional": 50
      }
    },
    "free_float_pct": {
      "sentido": "maior",
      "faixas": [
        [
          50,
          100
        ],
        [
          35,
          85
        ],
        [
          25,
          70
        ],
        [
          20,
          55
        ],
        [
          15,
          40
        ]
      ],
      "resto": 20
    },
    "setor_vol_mediana_pct": {
      "sentido": "menor",
      "faixas": [
        [
          20,
          100
        ],
        [
          25,
          80
        ],
        [
          30,
          60
        ],
        [
          40,
          35
        ]
      ],
      "resto": 10
    },
    "setor_variabilidade_lucro_cv": {
      "sentido": "menor",
      "faixas": [
        [
          0.2,
          100
        ],
        [
          0.35,
          75
        ],
        [
          0.6,
          50
        ],
        [
          1.0,
          25
        ]
      ],
      "resto": 10
    }
  },
  "composicao": {
    "estabilidade": {
      "todas": {
        "vol_1a_pct": 35,
        "vol_3a_pct": 15,
        "drawdown_3a_pct": 35,
        "beta": 15
      }
    },
    "dividendos": {
      "todas": {
        "anos_com_proventos_5a": 40,
        "dy_recorrente_12m_pct": 30,
        "regularidade_proventos_cv": 30
      }
    },
    "saude_financeira": {
      "nao_financeira": {
        "divida_liquida_ebitda": 60,
        "cobertura_juros": 40
      },
      "banco": {
        "basileia_pct": 60,
        "inadimplencia_90d_pct": 40
      },
      "seguradora": {
        "solvencia_indice": 100
      }
    },
    "lucros": {
      "nao_financeira": {
        "exercicios_lucro_positivo_5a": 40,
        "variabilidade_lucro_cv": 30,
        "roic_pct": 30
      },
      "banco": {
        "exercicios_lucro_positivo_5a": 40,
        "variabilidade_lucro_cv": 30,
        "roe_pct": 30
      },
      "seguradora": {
        "exercicios_lucro_positivo_5a": 40,
        "variabilidade_lucro_cv": 30,
        "roe_pct": 30
      }
    },
    "caixa": {
      "nao_financeira": {
        "anos_fco_positivo_5a": 50,
        "margem_fcl_pct": 50
      },
      "banco": {
        "crescimento_pl_5a_pct": 100
      },
      "seguradora": {
        "crescimento_pl_5a_pct": 100
      }
    },
    "valuation": {
      "nao_financeira": {
        "preco_lucro": 50,
        "ev_ebitda": 50
      },
      "banco": {
        "preco_lucro": 50,
        "preco_valor_patrimonial": 50
      },
      "seguradora": {
        "preco_lucro": 50,
        "preco_valor_patrimonial": 50
      }
    },
    "governanca": {
      "todas": {
        "segmento_governanca": 60,
        "free_float_pct": 40
      }
    },
    "setor": {
      "todas": {
        "setor_vol_mediana_pct": 50,
        "setor_variabilidade_lucro_cv": 50
      }
    }
  },
  "setor_minimo_empresas": 3,
  "cobertura_minima_essencial_pct": 70,
  "setor_representativo_empresas": 5,
  "prazos_publicacao": {
    "itr_dias": 45,
    "dfp_meses": 3
  },
  "impedimentos": {
    "pl_negativo": {
      "teto": "atencao",
      "rotulo": "Patrimônio líquido negativo."
    },
    "recuperacao_judicial": {
      "teto": "incompativel",
      "rotulo": "Emissor em recuperação judicial ou equivalente."
    },
    "insolvencia_liquidacao": {
      "teto": "incompativel",
      "rotulo": "Emissor em insolvência, falência ou liquidação."
    },
    "negociacao_suspensa": {
      "teto": "inelegivel",
      "rotulo": "Negociação suspensa."
    }
  },
  "subscores": {
    "dividend": {
      "rotulo": "Dividend Score",
      "componentes": {
        "dividendos": 50,
        "lucros": 20,
        "caixa": 15,
        "saude_financeira": 15
      },
      "essenciais": [
        "dividendos",
        "lucros",
        "saude_financeira"
      ]
    },
    "stability": {
      "rotulo": "Stability Score",
      "componentes": {
        "vol_1a_pct": 30,
        "vol_3a_pct": 20,
        "drawdown_3a_pct": 30,
        "beta": 10,
        "setor": 10
      },
      "essenciais": [
        "vol_1a_pct",
        "drawdown_3a_pct"
      ],
      "requisitos": {
        "liquidez_3m_min_rs": 5000000,
        "frequencia_min_pct": 95
      }
    },
    "safety": {
      "rotulo": "Safety Score",
      "componentes": {
        "saude_financeira": 40,
        "lucros": 25,
        "caixa": 20,
        "governanca": 10,
        "setor": 5
      },
      "essenciais": [
        "saude_financeira",
        "lucros"
      ]
    }
  },
  "rotulo_definitivo": "Definitivo dentro da metodologia — ainda não validado empiricamente (sem backtesting)"
}', 'score-v2 + ajustes da validação ChatGPT da v0.12.0. Definitivo dentro da metodologia, sem backtesting.', 'ChatGPT (revisão) · Lucas (decisão final pendente)', true)
on conflict (versao) do nothing;

-- ---------- Calendário regulatório: prorrogações e dispensas ----------
-- Sem linha aqui, vale o prazo padrão (ITR 45 dias; DFP 3 meses). cnpj nulo = vale para todos os emissores
-- (ex.: prorrogação geral da CVM). prazo nulo + dispensado = período não exigido daquele emissor.
create table if not exists public.mercado_prazos_regulatorios (
  id           bigint generated always as identity primary key,
  cnpj         text references public.mercado_emissores(cnpj),
  periodo_fim  date not null,
  prazo        date,
  dispensado   boolean not null default false,
  motivo       text not null check (char_length(motivo) between 3 and 300),
  fonte_url    text check (fonte_url ~ '^https://'),
  criado_em    timestamptz not null default now(),
  constraint prazo_ou_dispensa check ((prazo is null) = dispensado),
  constraint prazo_depois_do_periodo check (prazo is null or prazo > periodo_fim)
);
create unique index if not exists prazos_regulatorios_unico on public.mercado_prazos_regulatorios (coalesce(cnpj, '*'), periodo_fim);

-- ---------- Grupo econômico (limite de 25% da renda variável) ----------
alter table public.mercado_emissores add column if not exists grupo_economico text check (char_length(grupo_economico) <= 120);

-- ---------- Parâmetros da compatibilidade (por titular) ----------
alter table public.perfis add column if not exists parametros_compatibilidade jsonb not null default
  '{"limite_ativo_pct": 15, "limite_emissor_pct": 20, "limite_setor_pct": 30, "limite_grupo_pct": 25,
    "minimo_werner": 80, "minimo_safety": 80, "minimo_stability": 70, "minimo_dividend": 70,
    "correlacao_janela": 252, "correlacao_complementar": 756, "correlacao_minimo_obs": 126,
    "correlacao_baixa": 0.30, "correlacao_alta": 0.70, "base_minima_concentracao": 10000}'::jsonb;
alter table public.perfis drop constraint if exists perfis_parametros_compatibilidade;
alter table public.perfis add constraint perfis_parametros_compatibilidade check (jsonb_typeof(parametros_compatibilidade) = 'object');

-- ---------- Séries de preço para correlação/volatilidade (uma linha por código, com arrays) ----------
-- Últimos p_pregoes pregões de cada código, preço ajustado por eventos quando existir. Dados públicos.
create or replace function public.serie_precos(p_tickers text[], p_pregoes integer default 756)
returns table (ticker text, datas date[], precos numeric[], ultima_data date, ultimo_fechamento numeric)
language sql stable security invoker set search_path = '' as $$
  with ult as (
    select c.ticker, c.data, coalesce(c.fechamento_ajustado, c.fechamento) as preco, c.fechamento,
           row_number() over (partition by c.ticker order by c.data desc) as n
    from public.mercado_cotacoes c
    where c.ticker = any(p_tickers) and c.status_qualidade <> 'divergente'
  )
  select u.ticker, array_agg(u.data order by u.data), array_agg(u.preco order by u.data),
         max(u.data), (array_agg(u.fechamento order by u.data desc))[1]
  from ult u where u.n <= least(greatest(p_pregoes, 1), 1600)
  group by u.ticker
$$;
grant execute on function public.serie_precos(text[], integer) to authenticated;

-- ---------- Segurança ----------
alter table public.mercado_prazos_regulatorios enable row level security;
drop policy if exists mercado_prazos_regulatorios_leitura on public.mercado_prazos_regulatorios;
create policy mercado_prazos_regulatorios_leitura on public.mercado_prazos_regulatorios for select to authenticated using (true);
drop policy if exists mercado_prazos_regulatorios_coletor on public.mercado_prazos_regulatorios;
create policy mercado_prazos_regulatorios_coletor on public.mercado_prazos_regulatorios for select to coletor_mercado using (true);
grant select on public.mercado_prazos_regulatorios to authenticated, coletor_mercado;
