-- =====================================================================================
-- 0016 — Sub-scores (Dividend, Stability, Safety) e ajustes da validação da v0.11.0 (v0.12.0)
-- Implementação: Claude · Metodologia e revisão conceitual: ChatGPT (validação da v0.11.0) · Decisão final: Lucas
--
-- Mesmos indicadores e faixas do Werner Score, com pesos próprios por sub-score (sem motores independentes).
-- Pesos do Werner Score geral inalterados. Nova versão de parâmetros `score-v2` (a `score-v1` fica no histórico).
-- Impedimentos graves viram TETO de classificação (pontuação matemática preservada, classificação efetiva à parte)
-- e tiram o ativo dos rankings.
-- =====================================================================================

-- Tesouraria por espécie (valor de mercado = ações em circulação de cada classe × sua cotação).
alter table public.mercado_composicao_capital add column if not exists tesouraria_ordinarias numeric(20,0) check (tesouraria_ordinarias >= 0);
alter table public.mercado_composicao_capital add column if not exists tesouraria_preferenciais numeric(20,0) check (tesouraria_preferenciais >= 0);

-- Classificação matemática preservada; a efetiva aplica os tetos dos impedimentos ('inelegivel' para negociação suspensa).
alter table public.mercado_scores drop constraint if exists mercado_scores_classificacao_check;
alter table public.mercado_scores add constraint mercado_scores_classificacao_check
  check (classificacao in ('excelente', 'alta', 'moderada', 'atencao', 'baixa', 'incompativel', 'inelegivel'));
alter table public.mercado_scores add column if not exists classificacao_matematica text
  check (classificacao_matematica in ('excelente', 'alta', 'moderada', 'atencao', 'baixa', 'incompativel'));
alter table public.mercado_scores add column if not exists elegivel_ranking boolean not null default false;
do $$ begin
  alter table public.mercado_scores add constraint score_ranking_so_definitivo_sem_impedimento
    check (not elegivel_ranking or (situacao = 'definitivo' and cardinality(impedimentos) = 0));
exception when duplicate_object then null; end $$;

create table if not exists public.mercado_subscores (
  ticker                    text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data_referencia           date not null,
  versao_metodologia        text not null references public.score_parametros(versao),
  tipo                      text not null check (tipo in ('dividend', 'stability', 'safety')),
  execucao_id               bigint references public.score_execucoes(id) on delete cascade,
  score                     numeric(5,2) check (score between 0 and 100),
  cobertura                 numeric(5,2) not null check (cobertura between 0 and 100),
  pontuacao_maxima_possivel numeric(5,2) check (pontuacao_maxima_possivel between 0 and 100),
  situacao                  text not null check (situacao in ('definitivo', 'provisorio', 'em_conferencia', 'nao_calculado')),
  classificacao_matematica  text check (classificacao_matematica in ('excelente', 'alta', 'moderada', 'atencao', 'baixa', 'incompativel')),
  classificacao             text check (classificacao in ('excelente', 'alta', 'moderada', 'atencao', 'baixa', 'incompativel', 'inelegivel')),
  elegivel_ranking          boolean not null default false,
  componentes               jsonb not null default '[]'::jsonb,
  impedimentos              text[] not null default '{}',
  motivos                   text[] not null default '{}',
  calculado_em              timestamptz not null default now(),
  primary key (ticker, data_referencia, versao_metodologia, tipo),
  constraint subscore_ranking check (not elegivel_ranking or (situacao = 'definitivo' and cardinality(impedimentos) = 0)),
  constraint subscore_intervalo check ((situacao = 'nao_calculado' and score is null and classificacao is null)
                                    or (situacao <> 'nao_calculado' and score is not null and pontuacao_maxima_possivel >= score))
);

-- ---------- Parâmetros score-v2 ----------
update public.score_parametros set vigente = false where versao = 'score-v1';
insert into public.score_parametros (versao, parametros, descricao, aprovado_por, vigente) values ('score-v2', '{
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
        "lucros"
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
  }
}', 'score-v1 + ajustes e sub-scores da validação ChatGPT da v0.11.0. Não validados por backtesting.', 'ChatGPT (revisão) · Lucas (decisão final pendente)', true)
on conflict (versao) do nothing;

-- ---------- Segurança ----------
alter table public.mercado_subscores enable row level security;
drop policy if exists mercado_subscores_leitura on public.mercado_subscores;
create policy mercado_subscores_leitura on public.mercado_subscores for select to authenticated using (true);
drop policy if exists mercado_subscores_coletor on public.mercado_subscores;
create policy mercado_subscores_coletor on public.mercado_subscores for all to coletor_mercado using (true) with check (true);
grant select on public.mercado_subscores to authenticated;
grant select, insert, update on public.mercado_subscores to coletor_mercado;
