/**
 * Função no servidor (Supabase Edge Function): parecer da IA (Google Gemini, plano grátis) sobre ações da B3.
 * - A chave fica só no segredo GEMINI_API_KEY do Supabase; nunca no app nem no GitHub.
 * - Exige login: o token é conferido aqui no Auth (publicada com verify_jwt desligado, porque a conferência é feita abaixo).
 * - O parecer não é gravado: os termos do Google limitam guardar resultados com pesquisa.
 */
import { lerGemini, lerParecer, lerPedido, montarPergunta, type Linha } from './nucleo.ts'

const ORIGENS = ['https://lucaswernercabral.github.io', 'http://localhost:5173']
// O primeiro pesquisa notícias no plano grátis; o segundo é a reserva, sem pesquisa.
const TENTATIVAS = [{ modelo: 'gemini-2.5-flash', busca: true }, { modelo: 'gemini-3.5-flash', busca: false }]

Deno.serve(async (req: Request) => {
  const origem = req.headers.get('origin') ?? ''
  const cab: Record<string, string> = {
    'Access-Control-Allow-Origin': ORIGENS.includes(origem) ? origem : ORIGENS[0], Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  }
  const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: cab })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cab })
  if (req.method !== 'POST') return responder({ ok: false, codigo: 'metodo' }, 405)

  const base = Deno.env.get('SUPABASE_URL')!
  const auth = req.headers.get('authorization') ?? ''
  const apikey = Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? ''
  const banco = { Authorization: auth, apikey }
  if (!/^Bearer .+/i.test(auth) || !(await fetch(`${base}/auth/v1/user`, { headers: banco })).ok) return responder({ ok: false, codigo: 'login' }, 401)

  const pedido = lerPedido(await req.json().catch(() => null))
  if (!pedido) return responder({ ok: false, codigo: 'pedido' }, 400)
  const chave = Deno.env.get('GEMINI_API_KEY')
  if (!chave) return responder({ ok: false, codigo: 'sem_chave' })

  // Os números vêm do banco, com o login de quem pediu; o app só manda os códigos.
  const filtro = `ticker=in.(${pedido.tickers.join(',')})`
  const [ri, rv] = await Promise.all([
    fetch(`${base}/rest/v1/mercado_indicadores_aporte?tipo_ativo=eq.acao&${filtro}&select=ticker,nome,data,preco,dy_12m_pct,anos_com_proventos_5a,volatilidade_1a_pct,maior_queda_3a_pct,liquidez_media_3m`, { headers: banco }),
    fetch(`${base}/rest/v1/mercado_retornos?${filtro}&select=ticker,var_12m_pct`, { headers: banco }),
  ])
  if (!ri.ok || !rv.ok) return responder({ ok: false, codigo: 'dados' })
  const ind = await ri.json() as Omit<Linha, 'var_12m_pct'>[]
  const ret = await rv.json() as { ticker: string; var_12m_pct: number | null }[]
  if (ind.length !== pedido.tickers.length) return responder({ ok: false, codigo: 'dados' })
  const linhas: Linha[] = ind.map((i) => ({ ...i, var_12m_pct: ret.find((r) => r.ticker === i.ticker)?.var_12m_pct ?? null }))
  const hoje = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())

  let codigo = 'ia'
  for (const { modelo, busca } of TENTATIVAS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: montarPergunta(pedido.perfil, linhas, busca, hoje) }] }],
          generationConfig: { maxOutputTokens: 12000, ...(busca ? {} : { responseMimeType: 'application/json' }) },
          ...(busca ? { tools: [{ google_search: {} }] } : {}),
        }),
      })
      if (!r.ok) {
        const erro = (await r.text()).slice(0, 300)
        console.error(modelo, r.status, erro)
        codigo = r.status === 429 ? 'limite' : r.status === 401 || r.status === 403 || /API key/i.test(erro) ? 'chave_invalida' : 'ia'
        if (codigo === 'chave_invalida') break
        continue
      }
      const g = lerGemini(await r.json())
      const parecer = g && lerParecer(g.texto, pedido.tickers)
      if (!parecer) { console.error(modelo, 'resposta fora do formato'); codigo = 'ia'; continue }
      return responder({ ok: true, parecer, fontes: g.fontes, sugestoes: g.sugestoes, pesquisou: g.fontes.length > 0, modelo, em: new Date().toISOString() })
    } catch (e) { console.error(modelo, (e as Error).name); codigo = 'ia' }
  }
  return responder({ ok: false, codigo })
})
