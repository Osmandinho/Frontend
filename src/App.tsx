import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom'
import './App.css'

type Tokens = {
  accessToken: string
  refreshToken: string
}

type UserInfo = {
  id: number
  email: string
}

type AuthResponse = {
  user: UserInfo
  tokens: Tokens
}

type AuthContextValue = {
  tokens: Tokens | null
  currentUser: UserInfo | null
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string) => Promise<void>
  refreshTokens: () => Promise<void>
  logout: () => Promise<void>
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  readError: (response: Response) => Promise<string>
}

type CompanyContextValue = {
  companies: Array<{ id: number; name: string }>
  selectedCompanyId: number | null
  setSelectedCompanyId: (id: number | null) => void
  reloadCompanies: () => Promise<void>
}

const apiBase = import.meta.env.VITE_API_BASE ?? 'http://localhost:3000'
const categoryTypeLabel = (value: string) =>
  value === 'INCOME' ? 'Prijem' : value === 'EXPENSE' ? 'Vydaj' : value
const roleLabel = (value: string) =>
  value === 'ADMIN'
    ? 'Administrator'
    : value === 'ACCOUNTANT'
      ? 'Ucetni'
      : value === 'EMPLOYEE'
        ? 'Zamestnanec'
        : value
const invoiceStatusLabel = (value: string) =>
  value === 'OPEN' ? 'Otevrena' : value === 'PAID' ? 'Zaplacena' : value === 'CANCELLED' ? 'Stornovana' : value

const AuthContext = createContext<AuthContextValue | null>(null)
const CompanyContext = createContext<CompanyContextValue | null>(null)

const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('AuthContext missing')
  }
  return context
}

const useCompany = () => {
  const context = useContext(CompanyContext)
  if (!context) {
    throw new Error('CompanyContext missing')
  }
  return context
}

const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [tokens, setTokens] = useState<Tokens | null>(null)
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null)

  useEffect(() => {
    const stored = localStorage.getItem('authTokens')
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Tokens
        if (parsed.accessToken && parsed.refreshToken) {
          setTokens(parsed)
        }
      } catch {
        localStorage.removeItem('authTokens')
      }
    }
  }, [])

  const saveTokens = (next: Tokens | null) => {
    setTokens(next)
    if (next) {
      localStorage.setItem('authTokens', JSON.stringify(next))
    } else {
      localStorage.removeItem('authTokens')
    }
  }

  const readError = async (response: Response) => {
    try {
      const data = await response.json()
      if (typeof data?.message === 'string') {
        return data.message
      }
      if (Array.isArray(data?.message)) {
        return data.message.join(', ')
      }
    } catch {
      // ignore
    }
    return response.statusText || 'Pozadavek selhal.'
  }

  const login = async (email: string, password: string) => {
    const response = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!response.ok) {
      throw new Error(await readError(response))
    }
    const data = (await response.json()) as AuthResponse
    saveTokens(data.tokens)
    setCurrentUser(data.user)
  }

  const register = async (email: string, password: string) => {
    const response = await fetch(`${apiBase}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!response.ok) {
      throw new Error(await readError(response))
    }
    const data = (await response.json()) as AuthResponse
    saveTokens(data.tokens)
    setCurrentUser(data.user)
  }

  const refreshTokens = async () => {
    if (!tokens?.refreshToken) {
      throw new Error('Chybi refresh token.')
    }
    const response = await fetch(`${apiBase}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    })
    if (!response.ok) {
      throw new Error(await readError(response))
    }
    const data = (await response.json()) as AuthResponse
    saveTokens(data.tokens)
    setCurrentUser(data.user)
  }

  const logout = async () => {
    if (tokens?.refreshToken) {
      await fetch(`${apiBase}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      })
    }
    saveTokens(null)
    setCurrentUser(null)
  }

  const authFetch = async (path: string, init?: RequestInit) => {
    if (!tokens?.accessToken) {
      throw new Error('Chybi access token.')
    }
    const headers = new Headers(init?.headers ?? {})
    headers.set('Authorization', `Bearer ${tokens.accessToken}`)
    if (!headers.has('Content-Type') && init?.body) {
      headers.set('Content-Type', 'application/json')
    }
    return fetch(`${apiBase}${path}`, { ...init, headers })
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      tokens,
      currentUser,
      login,
      register,
      refreshTokens,
      logout,
      authFetch,
      readError,
    }),
    [tokens, currentUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

const CompanyProvider = ({ children }: { children: ReactNode }) => {
  const { authFetch, readError, tokens } = useAuth()
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>(
    [],
  )
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null)

  const reloadCompanies = async () => {
    if (!tokens?.accessToken) {
      return
    }
    const response = await authFetch('/companies')
    if (!response.ok) {
      throw new Error(await readError(response))
    }
    const data = (await response.json()) as Array<{ id: number; name: string }>
    setCompanies(data)
    if (!selectedCompanyId && data.length > 0) {
      setSelectedCompanyId(data[0].id)
    }
  }

  useEffect(() => {
    if (tokens?.accessToken) {
      void reloadCompanies()
    } else {
      setCompanies([])
      setSelectedCompanyId(null)
    }
  }, [tokens?.accessToken])

  const value = useMemo<CompanyContextValue>(
    () => ({
      companies,
      selectedCompanyId,
      setSelectedCompanyId,
      reloadCompanies,
    }),
    [companies, selectedCompanyId],
  )

  return (
    <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>
  )
}

const RequireAuth = ({ children }: { children: ReactNode }) => {
  const { tokens } = useAuth()
  if (!tokens?.accessToken) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

const RootRedirect = () => {
  const { tokens } = useAuth()
  return tokens?.accessToken ? (
    <Navigate to="/dashboard" replace />
  ) : (
    <Navigate to="/login" replace />
  )
}

const AppLayout = () => {
  const { currentUser, logout } = useAuth()
  const { companies, selectedCompanyId, setSelectedCompanyId } = useCompany()
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span>Sprava prijmu</span>
          <small>Financni konzole</small>
        </div>
        <nav className="nav">
          <Link to="/dashboard">Prehled</Link>
          <Link to="/companies">Firmy</Link>
          <Link to="/categories">Kategorie</Link>
          <Link to="/incomes">Prijmy</Link>
          <Link to="/expenses">Vydaje</Link>
          <Link to="/invoices">Faktury</Link>
          <Link to="/analytics">Analytika</Link>
          <Link to="/members">Clenove</Link>
        </nav>
        <div className="sidebar-footer">
          <p>{currentUser?.email ?? 'Neprihlasen'}</p>
          <button type="button" className="ghost" onClick={() => void logout()}>
            Odhlasit
          </button>
        </div>
      </aside>
      <main className="content">
        <div className="topbar">
          <div>
            <h1>Sprava prijmu a vydaju</h1>
            <p>Backend: {apiBase}</p>
          </div>
          <div className="company-select">
            <label>
              Firma
              <select
                value={selectedCompanyId ?? ''}
                onChange={(event) => {
                  const value = event.target.value
                  setSelectedCompanyId(
                    value ? Number.parseInt(value, 10) : null,
                  )
                }}
              >
                <option value="">-- vyber firmu --</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    #{company.id} {company.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  )
}

const LoginPage = () => {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    try {
      await login(email.trim().toLowerCase(), password)
      navigate('/dashboard')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Prihlaseni selhalo.')
    }
  }

  return (
    <div className="auth-page">
      <form className="panel auth-card" onSubmit={handleSubmit}>
        <h2>Prihlaseni</h2>
        <label className="field">
          <span>Email</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>
        <label className="field">
          <span>Heslo</span>
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            required
          />
        </label>
        <button type="submit">Prihlasit</button>
        {status && <p className="status">Chyba: {status}</p>}
        <p className="helper">
          Nemate ucet? <Link to="/register">Registrace</Link>
        </p>
      </form>
    </div>
  )
}

const RegisterPage = () => {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
 
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    try {
      await register(email.trim().toLowerCase(), password)
      navigate('/dashboard')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Registrace selhala.')
    }
  }

  return (
    <div className="auth-page">
      <form className="panel auth-card" onSubmit={handleSubmit}>
        <h2>Registrace</h2>
        <label className="field">
          <span>Email</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>
        <label className="field">
          <span>Heslo</span>
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            minLength={6}
            required
          />
        </label>
        <button type="submit">Vytvorit ucet</button>
        {status && <p className="status">Chyba: {status}</p>}
        <p className="helper">
          Mate ucet? <Link to="/login">Prihlaseni</Link>
        </p>
      </form>
    </div>
  )
}

const DashboardPage = () => {
  const { currentUser, refreshTokens, authFetch, readError } = useAuth()
  const [status, setStatus] = useState<string | null>(null)
  const [profileStatus, setProfileStatus] = useState<string | null>(null)

  const handleRefresh = async () => {
    setStatus(null)
    try {
      await refreshTokens()
      setStatus('Tokeny obnoveny.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Obnova selhala.')
    }
  }

  const handleProfile = async () => {
    setProfileStatus(null)
    const response = await authFetch('/auth/me')
    if (!response.ok) {
      setProfileStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as UserInfo
    setProfileStatus(`Prihlasen: ${data.email}`)
  }

  return (
    <section className="panel">
      <h2>Prehled</h2>
      <p>Uzivatel: {currentUser?.email ?? 'neprihlasen'}</p>
      <div className="actions">
        <button type="button" onClick={() => void handleProfile()}>
          Nacist profil
        </button>
        <button type="button" onClick={() => void handleRefresh()}>
          Obnovit tokeny
        </button>
      </div>
      {status && <p className="status">{status}</p>}
      {profileStatus && <p className="status">{profileStatus}</p>}
    </section>
  )
}

const CompaniesPage = () => {
  const { authFetch, readError } = useAuth()
  const { companies, reloadCompanies } = useCompany()
  const [name, setName] = useState('')
  const [updateId, setUpdateId] = useState('')
  const [updateName, setUpdateName] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    const trimmed = name.trim()
    if (!trimmed) {
      setStatus('Zadej nazev firmy.')
      return
    }
    const response = await authFetch('/companies', {
      method: 'POST',
      body: JSON.stringify({ name: trimmed }),
    })
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setName('')
    await reloadCompanies()
    setStatus('Firma vytvorena.')
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    const id = Number.parseInt(updateId, 10)
    const trimmed = updateName.trim()
    if (!Number.isFinite(id) || !trimmed) {
      setStatus('Zadej ID a novy nazev.')
      return
    }
    const response = await authFetch(`/companies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: trimmed }),
    })
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    setUpdateName('')
    await reloadCompanies()
    setStatus('Firma upravena.')
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID firmy.')
      return
    }
    const response = await authFetch(`/companies/${id}`, { method: 'DELETE' })
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await reloadCompanies()
    setStatus('Firma smazana.')
  }

  return (
    <section className="panel">
      <h2>Firmy</h2>
      <form onSubmit={handleCreate} className="form inline">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova firma" />
        <button type="submit">Vytvorit</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID" />
        <input value={updateName} onChange={(e) => setUpdateName(e.target.value)} placeholder="Novy nazev" />
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {companies.map((company) => (
          <div key={company.id} className="list-row">
            <span>
              #{company.id} {company.name}
            </span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const CategoriesPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [categories, setCategories] = useState<
    Array<{ id: number; name: string; type: string }>
  >([])
  const [name, setName] = useState('')
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('INCOME')
  const [updateId, setUpdateId] = useState('')
  const [updateName, setUpdateName] = useState('')
  const [updateType, setUpdateType] = useState<'INCOME' | 'EXPENSE'>('INCOME')
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const load = async () => {
    if (!selectedCompanyId) {
      return
    }
    const response = await authFetch(`/companies/${selectedCompanyId}/categories`)
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      id: number
      name: string
      type: string
    }>
    setCategories(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setCategories([])
    }
  }, [selectedCompanyId])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const trimmed = name.trim()
    if (!trimmed) {
      setStatus('Zadej nazev kategorie.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/categories`,
      {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, type }),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setName('')
    await load()
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(updateId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID kategorie.')
      return
    }
    const payload: { name?: string; type?: string } = {}
    if (updateName.trim()) payload.name = updateName.trim()
    if (updateType) payload.type = updateType
    const response = await authFetch(
      `/companies/${selectedCompanyId}/categories/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    setUpdateName('')
    await load()
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID kategorie.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/categories/${id}`,
      {
        method: 'DELETE',
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await load()
  }

  return (
    <section className="panel">
      <h2>Kategorie</h2>
      <form onSubmit={handleCreate} className="form inline">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nazev" />
        <select value={type} onChange={(e) => setType(e.target.value as 'INCOME' | 'EXPENSE')}>
          <option value="INCOME">Prijem</option>
          <option value="EXPENSE">Vydaj</option>
        </select>
        <button type="submit">Vytvorit</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID" />
        <input value={updateName} onChange={(e) => setUpdateName(e.target.value)} placeholder="Novy nazev" />
        <select
          value={updateType}
          onChange={(e) => setUpdateType(e.target.value as 'INCOME' | 'EXPENSE')}
        >
          <option value="INCOME">Prijem</option>
          <option value="EXPENSE">Vydaj</option>
        </select>
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {categories.map((category) => (
          <div key={category.id} className="list-row">
            <span>
              #{category.id} {category.name}
            </span>
            <span className="tag">{categoryTypeLabel(category.type)}</span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const IncomesPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [items, setItems] = useState<Array<{
    id: number
    amount: string
    date: string
    description?: string | null
    createdBy?: { email: string } | null
  }>>([])
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [updateId, setUpdateId] = useState('')
  const [updateAmount, setUpdateAmount] = useState('')
  const [updateDate, setUpdateDate] = useState('')
  const [updateDescription, setUpdateDescription] = useState('')
  const [updateCategoryId, setUpdateCategoryId] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const load = async () => {
    if (!selectedCompanyId) return
    const response = await authFetch(`/companies/${selectedCompanyId}/incomes`)
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      id: number
      amount: string
      date: string
      description?: string | null
      createdBy?: { email: string } | null
    }>
    setItems(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setItems([])
    }
  }, [selectedCompanyId])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    if (!amount.trim() || !date.trim()) {
      setStatus('Zadej castku a datum.')
      return
    }
    const payload = {
      amount: amount.trim(),
      date: date.trim(),
      description: description.trim() || undefined,
      categoryId: categoryId ? Number.parseInt(categoryId, 10) : undefined,
    }
    const response = await authFetch(`/companies/${selectedCompanyId}/incomes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setAmount('')
    setDate('')
    setDescription('')
    setCategoryId('')
    await load()
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(updateId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID prijmu.')
      return
    }
    const payload: Record<string, string | number> = {}
    if (updateAmount.trim()) payload.amount = updateAmount.trim()
    if (updateDate.trim()) payload.date = updateDate.trim()
    if (updateDescription.trim()) payload.description = updateDescription.trim()
    if (updateCategoryId.trim()) {
      payload.categoryId = Number.parseInt(updateCategoryId, 10)
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/incomes/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    setUpdateAmount('')
    setUpdateDate('')
    setUpdateDescription('')
    setUpdateCategoryId('')
    await load()
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID prijmu.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/incomes/${id}`,
      {
        method: 'DELETE',
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await load()
  }

  const handleExport = async () => {
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    setExporting(true)
    setStatus(null)
    try {
      const response = await authFetch(`/companies/${selectedCompanyId}/incomes/export`)
      if (!response.ok) {
        setStatus(`Chyba: ${await readError(response)}`)
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `incomes-${selectedCompanyId}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="panel">
      <h2>Prijmy</h2>
      <button type="button" className="ghost" onClick={() => void handleExport()} disabled={exporting}>
        {exporting ? 'Exportuji...' : 'Export CSV'}
      </button>
      <form onSubmit={handleCreate} className="form inline">
        <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Castka" />
        <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="Datum" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Popis" />
        <input value={categoryId} onChange={(e) => setCategoryId(e.target.value)} placeholder="ID kategorie" />
        <button type="submit">Vytvorit</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID" />
        <input value={updateAmount} onChange={(e) => setUpdateAmount(e.target.value)} placeholder="Castka" />
        <input value={updateDate} onChange={(e) => setUpdateDate(e.target.value)} placeholder="Datum" />
        <input
          value={updateDescription}
          onChange={(e) => setUpdateDescription(e.target.value)}
          placeholder="Popis"
        />
        <input
          value={updateCategoryId}
          onChange={(e) => setUpdateCategoryId(e.target.value)}
          placeholder="ID kategorie"
        />
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {items.map((income) => (
          <div key={income.id} className="list-row">
            <span>
              #{income.id} {income.amount}
              {income.description ? ` | ${income.description}` : ''}
              {income.createdBy?.email ? ` | Zadal: ${income.createdBy.email}` : ''}
            </span>
            <span className="tag">
              {new Date(income.date).toLocaleDateString()}
            </span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const ExpensesPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [items, setItems] = useState<Array<{
    id: number
    amount: string
    date: string
    description?: string | null
    createdBy?: { email: string } | null
  }>>([])
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [updateId, setUpdateId] = useState('')
  const [updateAmount, setUpdateAmount] = useState('')
  const [updateDate, setUpdateDate] = useState('')
  const [updateDescription, setUpdateDescription] = useState('')
  const [updateCategoryId, setUpdateCategoryId] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const load = async () => {
    if (!selectedCompanyId) return
    const response = await authFetch(`/companies/${selectedCompanyId}/expenses`)
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      id: number
      amount: string
      date: string
      description?: string | null
      createdBy?: { email: string } | null
    }>
    setItems(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setItems([])
    }
  }, [selectedCompanyId])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    if (!amount.trim() || !date.trim()) {
      setStatus('Zadej castku a datum.')
      return
    }
    const payload = {
      amount: amount.trim(),
      date: date.trim(),
      description: description.trim() || undefined,
      categoryId: categoryId ? Number.parseInt(categoryId, 10) : undefined,
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setAmount('')
    setDate('')
    setDescription('')
    setCategoryId('')
    await load()
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(updateId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID vydaje.')
      return
    }
    const payload: Record<string, string | number> = {}
    if (updateAmount.trim()) payload.amount = updateAmount.trim()
    if (updateDate.trim()) payload.date = updateDate.trim()
    if (updateDescription.trim()) payload.description = updateDescription.trim()
    if (updateCategoryId.trim()) {
      payload.categoryId = Number.parseInt(updateCategoryId, 10)
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/expenses/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    setUpdateAmount('')
    setUpdateDate('')
    setUpdateDescription('')
    setUpdateCategoryId('')
    await load()
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID vydaje.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/expenses/${id}`,
      {
        method: 'DELETE',
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await load()
  }

  const handleExport = async () => {
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    setExporting(true)
    setStatus(null)
    try {
      const response = await authFetch(`/companies/${selectedCompanyId}/expenses/export`)
      if (!response.ok) {
        setStatus(`Chyba: ${await readError(response)}`)
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `expenses-${selectedCompanyId}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="panel">
      <h2>Vydaje</h2>
      <button type="button" className="ghost" onClick={() => void handleExport()} disabled={exporting}>
        {exporting ? 'Exportuji...' : 'Export CSV'}
      </button>
      <form onSubmit={handleCreate} className="form inline">
        <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Castka" />
        <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="Datum" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Popis" />
        <input value={categoryId} onChange={(e) => setCategoryId(e.target.value)} placeholder="ID kategorie" />
        <button type="submit">Vytvorit</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID" />
        <input value={updateAmount} onChange={(e) => setUpdateAmount(e.target.value)} placeholder="Castka" />
        <input value={updateDate} onChange={(e) => setUpdateDate(e.target.value)} placeholder="Datum" />
        <input
          value={updateDescription}
          onChange={(e) => setUpdateDescription(e.target.value)}
          placeholder="Popis"
        />
        <input
          value={updateCategoryId}
          onChange={(e) => setUpdateCategoryId(e.target.value)}
          placeholder="ID kategorie"
        />
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {items.map((expense) => (
          <div key={expense.id} className="list-row">
            <span>
              #{expense.id} {expense.amount}
              {expense.description ? ` | ${expense.description}` : ''}
              {expense.createdBy?.email ? ` | Zadal: ${expense.createdBy.email}` : ''}
            </span>
            <span className="tag">
              {new Date(expense.date).toLocaleDateString()}
            </span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const InvoicesPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [items, setItems] = useState<Array<{
    id: number
    number?: string | null
    title: string
    amount: string
    currency: string
    issuedAt: string
    dueDate: string
    createdAt: string
    status: string
    paidAt?: string | null
    paidNote?: string | null
    description?: string | null
    createdBy?: { email: string } | null
  }>>([])
  const [number, setNumber] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('CZK')
  const [issuedAt, setIssuedAt] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [description, setDescription] = useState('')
  const [fileUrl, setFileUrl] = useState('')
  const [updateId, setUpdateId] = useState('')
  const [updateTitle, setUpdateTitle] = useState('')
  const [updateAmount, setUpdateAmount] = useState('')
  const [updateCurrency, setUpdateCurrency] = useState('')
  const [updateIssuedAt, setUpdateIssuedAt] = useState('')
  const [updateDueDate, setUpdateDueDate] = useState('')
  const [updateStatus, setUpdateStatus] = useState<'OPEN' | 'PAID' | 'CANCELLED'>('OPEN')
  const [updateNumber, setUpdateNumber] = useState('')
  const [updateDescription, setUpdateDescription] = useState('')
  const [updatePaidNote, setUpdatePaidNote] = useState('')
  const [updateFileUrl, setUpdateFileUrl] = useState('')
  const [payId, setPayId] = useState('')
  const [payNote, setPayNote] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const load = async () => {
    if (!selectedCompanyId) return
    const response = await authFetch(`/companies/${selectedCompanyId}/invoices`)
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      id: number
      number?: string | null
      title: string
      amount: string
      currency: string
      issuedAt: string
      dueDate: string
      createdAt: string
      status: string
      paidAt?: string | null
      paidNote?: string | null
      description?: string | null
      createdBy?: { email: string } | null
    }>
    setItems(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setItems([])
    }
  }, [selectedCompanyId])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    if (!title.trim() || !amount.trim() || !issuedAt.trim() || !dueDate.trim()) {
      setStatus('Zadej nazev, castku, datum vystaveni a splatnosti.')
      return
    }
    const payload = {
      number: number.trim() || undefined,
      title: title.trim(),
      amount: amount.trim(),
      currency: currency.trim() || undefined,
      issuedAt: issuedAt.trim(),
      dueDate: dueDate.trim(),
      description: description.trim() || undefined,
      fileUrl: fileUrl.trim() || undefined,
    }
    const response = await authFetch(`/companies/${selectedCompanyId}/invoices`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setNumber('')
    setTitle('')
    setAmount('')
    setCurrency('CZK')
    setIssuedAt('')
    setDueDate('')
    setDescription('')
    setFileUrl('')
    await load()
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(updateId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID faktury.')
      return
    }
    const payload: Record<string, string> = {}
    if (updateNumber.trim()) payload.number = updateNumber.trim()
    if (updateTitle.trim()) payload.title = updateTitle.trim()
    if (updateAmount.trim()) payload.amount = updateAmount.trim()
    if (updateCurrency.trim()) payload.currency = updateCurrency.trim()
    if (updateIssuedAt.trim()) payload.issuedAt = updateIssuedAt.trim()
    if (updateDueDate.trim()) payload.dueDate = updateDueDate.trim()
    if (updateDescription.trim()) payload.description = updateDescription.trim()
    if (updatePaidNote.trim()) payload.paidNote = updatePaidNote.trim()
    if (updateFileUrl.trim()) payload.fileUrl = updateFileUrl.trim()
    if (updateStatus) payload.status = updateStatus

    if (Object.keys(payload).length === 0) {
      setStatus('Zadej alespon jednu zmenu.')
      return
    }

    const response = await authFetch(
      `/companies/${selectedCompanyId}/invoices/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    setUpdateTitle('')
    setUpdateAmount('')
    setUpdateCurrency('')
    setUpdateIssuedAt('')
    setUpdateDueDate('')
    setUpdateStatus('OPEN')
    setUpdateNumber('')
    setUpdateDescription('')
    setUpdatePaidNote('')
    setUpdateFileUrl('')
    await load()
  }

  const handlePay = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(payId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID faktury k zaplaceni.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/invoices/${id}/pay`,
      {
        method: 'POST',
        body: JSON.stringify({ note: payNote.trim() || undefined }),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setStatus('Faktura oznacena jako zaplacena.')
    setPayId('')
    setPayNote('')
    await load()
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID faktury.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/invoices/${id}`,
      {
        method: 'DELETE',
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await load()
  }

  const handleExport = async () => {
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    setExporting(true)
    setStatus(null)
    try {
      const response = await authFetch(`/companies/${selectedCompanyId}/invoices/export`)
      if (!response.ok) {
        setStatus(`Chyba: ${await readError(response)}`)
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `invoices-${selectedCompanyId}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="panel">
      <h2>Faktury</h2>
      <button type="button" className="ghost" onClick={() => void handleExport()} disabled={exporting}>
        {exporting ? 'Exportuji...' : 'Export CSV'}
      </button>
      <form onSubmit={handleCreate} className="form inline">
        <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Cislo" />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nazev" />
        <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Castka" />
        <input value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="Mena" />
        <input value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} placeholder="Vystaveno (YYYY-MM-DD)" />
        <input value={dueDate} onChange={(e) => setDueDate(e.target.value)} placeholder="Splatnost (YYYY-MM-DD)" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Popis" />
        <input value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="URL souboru" />
        <button type="submit">Vytvorit</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID" />
        <input value={updateNumber} onChange={(e) => setUpdateNumber(e.target.value)} placeholder="Cislo" />
        <input value={updateTitle} onChange={(e) => setUpdateTitle(e.target.value)} placeholder="Nazev" />
        <input value={updateAmount} onChange={(e) => setUpdateAmount(e.target.value)} placeholder="Castka" />
        <input value={updateCurrency} onChange={(e) => setUpdateCurrency(e.target.value)} placeholder="Mena" />
        <input value={updateIssuedAt} onChange={(e) => setUpdateIssuedAt(e.target.value)} placeholder="Vystaveno (YYYY-MM-DD)" />
        <input value={updateDueDate} onChange={(e) => setUpdateDueDate(e.target.value)} placeholder="Splatnost (YYYY-MM-DD)" />
        <input value={updateDescription} onChange={(e) => setUpdateDescription(e.target.value)} placeholder="Popis" />
        <input value={updatePaidNote} onChange={(e) => setUpdatePaidNote(e.target.value)} placeholder="Poznamka k platbe" />
        <input value={updateFileUrl} onChange={(e) => setUpdateFileUrl(e.target.value)} placeholder="URL souboru" />
        <select
          value={updateStatus}
          onChange={(e) => setUpdateStatus(e.target.value as 'OPEN' | 'PAID' | 'CANCELLED')}
        >
          <option value="OPEN">Otevrena</option>
          <option value="PAID">Zaplacena</option>
          <option value="CANCELLED">Stornovana</option>
        </select>
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handlePay} className="form inline">
        <input value={payId} onChange={(e) => setPayId(e.target.value)} placeholder="ID faktury" />
        <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Poznamka k platbe" />
        <button type="submit">Oznacit jako zaplaceno</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {items.map((invoice) => (
          <div key={invoice.id} className="list-row">
            <span>
              #{invoice.id} {invoice.number ? `${invoice.number} | ` : ''}{invoice.title} | {invoice.amount} {invoice.currency}
              {invoice.description ? ` | ${invoice.description}` : ''}
              {invoice.paidNote ? ` | Poznamka: ${invoice.paidNote}` : ''}
              {invoice.createdBy?.email ? ` | Zadal: ${invoice.createdBy.email}` : ''}
            </span>
            <span className="tag">
              {invoiceStatusLabel(invoice.status)} | vytvoreno {new Date(invoice.createdAt).toLocaleDateString()} | splatnost {new Date(invoice.dueDate).toLocaleDateString()}{invoice.paidAt ? ` | zaplaceno ${new Date(invoice.paidAt).toLocaleDateString()}` : ''}
            </span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const AnalyticsPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [rows, setRows] = useState<Array<{
    month: string
    income: string
    expense: string
    net: string
  }>>([])
  const [status, setStatus] = useState<string | null>(null)

  const load = async () => {
    if (!selectedCompanyId) return
    const response = await authFetch(
      `/companies/${selectedCompanyId}/analytics/cashflow`,
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      month: string
      income: string
      expense: string
      net: string
    }>
    setRows(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setRows([])
    }
  }, [selectedCompanyId])

  const totals = rows.reduce(
    (acc, row) => {
      acc.income += Number.parseFloat(row.income)
      acc.expense += Number.parseFloat(row.expense)
      acc.net += Number.parseFloat(row.net)
      return acc
    },
    { income: 0, expense: 0, net: 0 },
  )
  const maxValue = rows.reduce((max, row) => {
    const income = Math.abs(Number.parseFloat(row.income))
    const expense = Math.abs(Number.parseFloat(row.expense))
    const net = Math.abs(Number.parseFloat(row.net))
    return Math.max(max, income, expense, net)
  }, 0)

  return (
    <section className="panel">
      <h2>Analytika</h2>
      <div className="analytics-chart">
        {rows.map((row) => {
          const income = Number.parseFloat(row.income)
          const expense = Number.parseFloat(row.expense)
          const net = Number.parseFloat(row.net)
          const incomeWidth = maxValue ? (income / maxValue) * 100 : 0
          const expenseWidth = maxValue ? (expense / maxValue) * 100 : 0
          const netWidth = maxValue ? (Math.abs(net) / maxValue) * 100 : 0

          return (
            <div key={row.month} className="analytics-row">
              <div className="analytics-label">{row.month}</div>
              <div className="analytics-bars">
                <div className="bar income" style={{ width: `${incomeWidth}%` }}>
                  <span>{row.income}</span>
                </div>
                <div className="bar expense" style={{ width: `${expenseWidth}%` }}>
                  <span>{row.expense}</span>
                </div>
                <div className={`bar net ${net >= 0 ? 'positive' : 'negative'}`} style={{ width: `${netWidth}%` }}>
                  <span>{row.net}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="list">
        <div className="list-row">
          <strong>Mesic</strong>
          <strong>Prijmy</strong>
          <strong>Vydaje</strong>
          <strong>Saldo</strong>
        </div>
        {rows.map((row) => (
          <div key={row.month} className="list-row">
            <span>{row.month}</span>
            <span>{row.income}</span>
            <span>{row.expense}</span>
            <span>{row.net}</span>
          </div>
        ))}
      </div>
      <div className="list-row">
        <strong>Celkove</strong>
        <strong>{totals.income.toFixed(2)}</strong>
        <strong>{totals.expense.toFixed(2)}</strong>
        <strong>{totals.net.toFixed(2)}</strong>
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const MembersPage = () => {
  const { authFetch, readError } = useAuth()
  const { selectedCompanyId } = useCompany()
  const [members, setMembers] = useState<
    Array<{ id: number; role: string; user: { email: string } }>
  >([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'ADMIN' | 'ACCOUNTANT' | 'EMPLOYEE'>('ACCOUNTANT')
  const [updateId, setUpdateId] = useState('')
  const [updateRole, setUpdateRole] = useState<'ADMIN' | 'ACCOUNTANT' | 'EMPLOYEE'>(
    'ACCOUNTANT',
  )
  const [deleteId, setDeleteId] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const load = async () => {
    if (!selectedCompanyId) return
    const response = await authFetch(`/companies/${selectedCompanyId}/members`)
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    const data = (await response.json()) as Array<{
      id: number
      role: string
      user: { email: string }
    }>
    setMembers(data)
  }

  useEffect(() => {
    if (selectedCompanyId) {
      void load()
    } else {
      setMembers([])
    }
  }, [selectedCompanyId])

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const trimmed = email.trim().toLowerCase()
    if (!trimmed) {
      setStatus('Zadej email.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/members`,
      {
        method: 'POST',
        body: JSON.stringify({ email: trimmed, role }),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setEmail('')
    await load()
  }

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(updateId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID clena.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/members/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role: updateRole }),
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setUpdateId('')
    await load()
  }

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus(null)
    if (!selectedCompanyId) {
      setStatus('Vyber firmu.')
      return
    }
    const id = Number.parseInt(deleteId, 10)
    if (!Number.isFinite(id)) {
      setStatus('Zadej ID clena.')
      return
    }
    const response = await authFetch(
      `/companies/${selectedCompanyId}/members/${id}`,
      {
        method: 'DELETE',
      },
    )
    if (!response.ok) {
      setStatus(`Chyba: ${await readError(response)}`)
      return
    }
    setDeleteId('')
    await load()
  }

  return (
    <section className="panel">
      <h2>Clenove</h2>
      <form onSubmit={handleAdd} className="form inline">
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
        <select value={role} onChange={(e) => setRole(e.target.value as 'ADMIN' | 'ACCOUNTANT' | 'EMPLOYEE')}>
          <option value="ADMIN">Administrator</option>
          <option value="ACCOUNTANT">Ucetni</option>
          <option value="EMPLOYEE">Zamestnanec</option>
        </select>
        <button type="submit">Pridat</button>
      </form>
      <form onSubmit={handleUpdate} className="form inline">
        <input value={updateId} onChange={(e) => setUpdateId(e.target.value)} placeholder="ID clena" />
        <select
          value={updateRole}
          onChange={(e) => setUpdateRole(e.target.value as 'ADMIN' | 'ACCOUNTANT' | 'EMPLOYEE')}
        >
          <option value="ADMIN">Administrator</option>
          <option value="ACCOUNTANT">Ucetni</option>
          <option value="EMPLOYEE">Zamestnanec</option>
        </select>
        <button type="submit">Upravit</button>
      </form>
      <form onSubmit={handleDelete} className="form inline">
        <input value={deleteId} onChange={(e) => setDeleteId(e.target.value)} placeholder="ID clena" />
        <button type="submit" className="ghost">
          Smazat
        </button>
      </form>
      <div className="list">
        {members.map((member) => (
          <div key={member.id} className="list-row">
            <span>
              #{member.id} {member.user.email}
            </span>
            <span className="tag">{roleLabel(member.role)}</span>
          </div>
        ))}
      </div>
      {status && <p className="status">{status}</p>}
    </section>
  )
}

const AppRoutes = () => {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        element={
          <RequireAuth>
            <CompanyProvider>
              <AppLayout />
            </CompanyProvider>
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/companies" element={<CompaniesPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/incomes" element={<IncomesPage />} />
        <Route path="/expenses" element={<ExpensesPage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/members" element={<MembersPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}

export default App
