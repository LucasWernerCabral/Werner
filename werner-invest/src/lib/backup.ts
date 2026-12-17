/**
 * Cópia de segurança protegida por senha (revisão do ChatGPT, v0.8.1).
 * AES-256-GCM com chave derivada por PBKDF2-SHA-256 (600 mil iterações), salt de 16 bytes e IV de 12 bytes
 * aleatórios por arquivo, tudo pela Web Crypto API no próprio aparelho. A senha nunca é guardada nem enviada.
 * O GCM autentica o conteúdo: senha errada ou arquivo alterado são recusados na leitura.
 */
export const FORMATO = 'werner-invest-backup'
export const VERSAO_FORMATO = 1
export const ITERACOES = 600_000

export type ArquivoProtegido = {
  formato: typeof FORMATO; versao: number; protegido: true
  kdf: { nome: 'PBKDF2'; hash: 'SHA-256'; iteracoes: number; salt: string }
  cifra: { nome: 'AES-GCM'; bits: 256; iv: string }
  gerado_em: string; dados: string
}
export type ArquivoSimples = { formato: typeof FORMATO; versao: number; protegido: false; gerado_em: string; conteudo: unknown }

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const b64Grande = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }

/** Campos que nunca entram numa cópia (credenciais). */
const PROIBIDOS = /^(access_token|refresh_token|senha|password|api_key|apikey|token|service_role)$/i
export function semCredenciais<T>(v: T): T {
  return JSON.parse(JSON.stringify(v, (k, x) => (PROIBIDOS.test(k) ? undefined : x)))
}

export function avaliarSenha(s: string): string | null {
  if (s.length < 12) return 'Use pelo menos 12 caracteres.'
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return 'Misture letras e números.'
  return null
}

async function chave(senha: string, salt: Uint8Array, iteracoes: number, usos: KeyUsage[]) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iteracoes }, base, { name: 'AES-GCM', length: 256 }, false, usos)
}

export async function protegerBackup(conteudo: unknown, senha: string, iteracoes = ITERACOES): Promise<ArquivoProtegido> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const k = await chave(senha, salt, iteracoes, ['encrypt'])
  const gerado_em = new Date().toISOString()
  const texto = new TextEncoder().encode(JSON.stringify(semCredenciais(conteudo)))
  // Cabeçalho autenticado junto (AAD): mudar a versão ou a data invalida o arquivo.
  const aad = new TextEncoder().encode(`${FORMATO}:${VERSAO_FORMATO}:${gerado_em}`)
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, k, texto))
  return { formato: FORMATO, versao: VERSAO_FORMATO, protegido: true, kdf: { nome: 'PBKDF2', hash: 'SHA-256', iteracoes, salt: b64(salt) },
    cifra: { nome: 'AES-GCM', bits: 256, iv: b64(iv) }, gerado_em, dados: b64Grande(cifrado) }
}

export function backupSimples(conteudo: unknown): ArquivoSimples {
  return { formato: FORMATO, versao: VERSAO_FORMATO, protegido: false, gerado_em: new Date().toISOString(), conteudo: semCredenciais(conteudo) }
}

/** Lê e valida uma cópia (formato, versão e integridade). Lança erro com mensagem em português. */
export async function lerBackup(texto: string, senha?: string): Promise<{ conteudo: unknown; protegido: boolean; gerado_em: string }> {
  type Lido = { formato?: string; versao?: number; protegido?: boolean; gerado_em?: string; conteudo?: unknown; kdf?: ArquivoProtegido['kdf']; cifra?: ArquivoProtegido['cifra']; dados?: string }
  let a: Lido
  try { a = JSON.parse(texto) } catch { throw new Error('O arquivo não é uma cópia do Werner Invest (JSON inválido).') }
  if (a.formato !== FORMATO) throw new Error('O arquivo não é uma cópia do Werner Invest.')
  if (typeof a.versao !== 'number' || a.versao > VERSAO_FORMATO) throw new Error(`Versão da cópia (${a.versao}) mais nova que este app (${VERSAO_FORMATO}). Atualize o app.`)
  if (!a.protegido) return { conteudo: a.conteudo, protegido: false, gerado_em: a.gerado_em ?? '' }
  if (!senha) throw new Error('Esta cópia é protegida: informe a senha.')
  if (!a.kdf || !a.cifra || !a.dados || a.kdf.nome !== 'PBKDF2' || a.cifra.nome !== 'AES-GCM') throw new Error('Cópia protegida incompleta ou corrompida.')
  const k = await chave(senha, deB64(a.kdf.salt), a.kdf.iteracoes, ['decrypt'])
  const aad = new TextEncoder().encode(`${FORMATO}:${a.versao}:${a.gerado_em}`)
  try {
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(a.cifra.iv), additionalData: aad }, k, deB64(a.dados))
    return { conteudo: JSON.parse(new TextDecoder().decode(claro)), protegido: true, gerado_em: a.gerado_em ?? '' }
  } catch { throw new Error('Senha incorreta ou arquivo alterado: a cópia não passou na verificação de integridade.') }
}
