import { describe, expect, it } from 'vitest'
import { avaliarSenha, backupSimples, lerBackup, protegerBackup } from './backup'

const dados = { perfil: { nome: 'Teste' }, sessao: { access_token: 'segredo', refresh_token: 'x' }, ops: [{ ticker: 'BBAS3', quantidade: '10' }] }

describe('cópia de segurança', () => {
  it('protegida: abre com a senha certa, recusa senha errada e adulteração, sem credenciais', async () => {
    const arq = await protegerBackup(dados, 'senha-forte-123', 1000)
    expect(arq.dados).not.toContain('BBAS3')
    const lido = await lerBackup(JSON.stringify(arq), 'senha-forte-123')
    expect(lido.conteudo).toEqual({ perfil: { nome: 'Teste' }, sessao: {}, ops: [{ ticker: 'BBAS3', quantidade: '10' }] })
    await expect(lerBackup(JSON.stringify(arq), 'outra-senha-123')).rejects.toThrow(/Senha incorreta/)
    await expect(lerBackup(JSON.stringify({ ...arq, gerado_em: '2020-01-01' }), 'senha-forte-123')).rejects.toThrow(/integridade/)
    await expect(lerBackup(JSON.stringify(arq))).rejects.toThrow(/informe a senha/)
    const outro = await protegerBackup(dados, 'senha-forte-123', 1000)
    expect(outro.kdf.salt).not.toBe(arq.kdf.salt); expect(outro.cifra.iv).not.toBe(arq.cifra.iv)
  })
  it('simples e validações de formato', async () => {
    const s = backupSimples(dados)
    expect(JSON.stringify(s)).not.toContain('segredo')
    expect((await lerBackup(JSON.stringify(s))).protegido).toBe(false)
    await expect(lerBackup('{"formato":"outro"}')).rejects.toThrow(/não é uma cópia/)
    await expect(lerBackup(JSON.stringify({ ...s, versao: 99 }))).rejects.toThrow(/mais nova/)
    expect(avaliarSenha('curta1')).toMatch(/12/)
    expect(avaliarSenha('senha-forte-123')).toBeNull()
  })
})
