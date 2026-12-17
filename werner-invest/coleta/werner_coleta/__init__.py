"""Coleta de dados públicos de mercado do Werner Invest (Fase 03, v0.9.0).

Implementação: Claude · Especificação/revisão conceitual: ChatGPT.
Regras: nada inventado (ausência ≠ zero); toda linha com fonte, datas, hash e situação de qualidade;
idempotente; nunca apaga dados (falha preserva a última atualização válida); credenciais só por variável
de ambiente (GitHub Secrets), nunca em log. Nenhum dado pessoal ou da carteira passa por aqui.
"""
__version__ = "0.9.0"
