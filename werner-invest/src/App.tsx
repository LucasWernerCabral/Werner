import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { NovaSenha } from './pages/NovaSenha'
import { Painel } from './pages/Painel'
import { Score } from './pages/Score'
import { Compatibilidade } from './pages/Compatibilidade'
import { AporteInteligente } from './pages/AporteInteligente'
import { Aposentadoria } from './pages/Aposentadoria'
import { Assistente } from './pages/Assistente'
import { Custos } from './pages/Custos'
import { Relatorios } from './pages/Relatorios'
import { Simulador } from './pages/Simulador'
import { Aportes } from './pages/Aportes'
import { Configuracoes } from './pages/Configuracoes'
import { Alertas } from './pages/Alertas'
import { Radar } from './pages/Radar'
import { Mercado } from './pages/Mercado'
import { DayTrade } from './pages/DayTrade'
import { Carteira } from './pages/carteira/Carteira'
import { EmBreve } from './pages/EmBreve'
import { MODULOS } from './lib/modulos'

const PRONTAS: Record<string, ReactNode> = { '/': <Painel />, '/score': <Score />, '/custos': <Custos />, '/carteira': <Carteira />, '/dividendos': <Carteira abaInicial="proventos" />, '/relatorios': <Relatorios />, '/simulador': <Simulador />, '/aportes': <Aportes />, '/configuracoes': <Configuracoes />, '/alertas': <Alertas />, '/radar': <Radar />, '/mercado': <Mercado />, '/compatibilidade': <Compatibilidade />, '/aporte-inteligente': <AporteInteligente />, '/assistente': <Assistente />, '/aposentadoria': <Aposentadoria />, '/day-trade': <DayTrade /> }

function Protegida({ children }: { children: ReactNode }) {
  const { session, carregando, recuperandoSenha } = useAuth()
  if (carregando) return <div className="carregando">Carregando…</div>
  if (session && recuperandoSenha) return <NovaSenha />
  return session ? children : <Navigate to="/entrar" replace />
}

export default function App() {
  return (
    <AuthProvider>
      {/* HashRouter: funciona no GitHub Pages sem configuração de servidor */}
      <HashRouter>
        <Routes>
          <Route path="/entrar" element={<Login />} />
          <Route element={<Protegida><Layout /></Protegida>}>
            {MODULOS.map((m) => (
              <Route key={m.rota} path={m.rota} element={PRONTAS[m.rota] ?? <EmBreve modulo={m} />} />
            ))}
            <Route path="/mercado/:codigo" element={<Mercado />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  )
}
