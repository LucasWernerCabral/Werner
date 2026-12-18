import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AlertasProvider, useAlertas } from '../lib/useAlertas'
import { repositorio } from '../lib/repositorioCarteira'
import { MODULOS } from '../lib/modulos'
import { useAuth } from '../auth/AuthProvider'
import { modoDemo } from '../lib/supabase'
import { Icon } from './Icon'
import { useTema } from '../lib/tema'
import { SeloAtualizacao } from './SeloAtualizacao'

export function Marca({ compacta = false }: { compacta?: boolean }) {
  return (
    <div className="marca">
      <img src="./favicon.svg" alt="" width={32} height={32} />
      {!compacta && (
        <div>
          <strong>Werner Invest</strong>
          <span>Hub Werner</span>
        </div>
      )}
    </div>
  )
}

export function Layout() {
  return repositorio ? <AlertasProvider><LayoutInterno /></AlertasProvider> : <LayoutInterno />
}

function Sino() {
  const { naoLidos, ativos } = useAlertas()
  const rotulo = naoLidos ? `${naoLidos} alerta(s) não lido(s)` : ativos ? `${ativos} alerta(s) aberto(s)` : 'Sem alertas abertos'
  return (
    <Link to="/alertas" className="sino" aria-label={`Alertas: ${rotulo}`} title={rotulo}>
      <Icon nome="alertas" />
      {naoLidos > 0 && <span className="sino-contador">{naoLidos > 99 ? '99+' : naoLidos}</span>}
    </Link>
  )
}

function BotaoTema() {
  const { pref, proximo } = useTema()
  const rotulo = pref === 'auto' ? 'Tema automático (segue o aparelho)' : pref === 'escuro' ? 'Tema escuro' : 'Tema claro'
  return (
    <button className="icone-btn" onClick={proximo} aria-label={`${rotulo}. Tocar para trocar`} title={rotulo}>
      <Icon nome={pref === 'auto' ? 'temaAuto' : pref === 'escuro' ? 'lua' : 'sol'} />
    </button>
  )
}

function LayoutInterno() {
  const { session, sair } = useAuth()
  const [aberto, setAberto] = useState(false)
  const { pathname } = useLocation()
  const atual = MODULOS.find((m) => m.rota === pathname) ?? MODULOS.find((m) => m.rota !== '/' && pathname.startsWith(m.rota + '/'))

  const links = MODULOS.map((m) => (
    <NavLink key={m.rota} to={m.rota} end={m.rota === '/'} onClick={() => setAberto(false)}
      className={({ isActive }) => 'nav-item' + (isActive ? ' ativo' : '')} title={m.titulo}>
      <Icon nome={m.icone} />
      <span>{m.titulo}</span>
    </NavLink>
  ))

  return (
    <div className="app">
      <aside className={'lateral' + (aberto ? ' aberta' : '')}>
        <div className="lateral-topo">
          <Marca />
          <button className="icone-btn so-celular" onClick={() => setAberto(false)} aria-label="Fechar menu">
            <Icon nome="fechar" />
          </button>
        </div>
        <nav>{links}</nav>
        <div className="lateral-rodape">
          <small title={session?.user.email}>{session?.user.email}</small>
          <button className="nav-item" onClick={sair}><Icon nome="sair" /><span>Sair</span></button>
        </div>
      </aside>
      {aberto && <div className="veu" onClick={() => setAberto(false)} />}

      <div className="principal">
        <header className="topo">
          <button className="icone-btn so-celular" onClick={() => setAberto(true)} aria-label="Abrir menu">
            <Icon nome="menu" />
          </button>
          <div className="topo-titulo">
            <h1>{atual?.titulo ?? 'Werner Invest'}</h1>
            {(pathname === '/' || pathname.startsWith('/mercado')) && <SeloAtualizacao />}
          </div>
          <span className="selo-consultivo" title="A plataforma nunca executa ordens">Somente consulta</span>
          <BotaoTema />
          {repositorio && <Sino />}
        </header>
        {modoDemo && (
          <div className="aviso-demo" role="note">
            <strong>Demonstração com dados fictícios.</strong> Nada é salvo e nenhum dado real é usado. A plataforma com login está em implantação.
          </div>
        )}
        <main className="conteudo"><Outlet /></main>
      </div>

      <nav className="barra-inferior">
        {MODULOS.filter((m) => m.principal).map((m) => (
          <NavLink key={m.rota} to={m.rota} end={m.rota === '/'} className={({ isActive }) => (isActive ? 'ativo' : '')}>
            <Icon nome={m.icone} /><span>{m.titulo.split(' ')[0]}</span>
          </NavLink>
        ))}
        <button onClick={() => setAberto(true)}><Icon nome="menu" /><span>Mais</span></button>
      </nav>
    </div>
  )
}
