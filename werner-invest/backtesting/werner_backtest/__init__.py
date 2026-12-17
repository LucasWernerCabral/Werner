"""Werner Invest — motor de backtesting (v0.16.0).

Implementação: Claude · Especificação: ChatGPT (validação da v0.15.0) · Decisão final: Lucas.

Reconstrói em datas passadas, só com a informação disponível em cada data (point-in-time), as decisões das
estratégias do Werner Invest e mede o resultado. Não usa dados pessoais. Não executa nada. A automação fica
desligada até a homologação; a execução com dados reais é a v0.16.1 (depende da base histórica no Supabase).
Resultados históricos não garantem desempenho futuro.
"""
VERSAO_MOTOR = "bt-v1"
