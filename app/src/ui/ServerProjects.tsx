/** Projetos guardados no servidor do Estakalc (computador hospedeiro): listar, salvar, abrir e excluir. */
import { useCallback, useEffect, useState } from 'react'

interface Item { nome: string; modificado: string; bytes: number }

// endereços relativos: funcionam na raiz do servidor ou sob um caminho (ex.: /estakalc/)
const base = 'api/projetos'
const CAB = { 'X-Requested-With': 'estakalc' }
const fmtData = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

/** Verdadeiro se a página foi servida pelo servidor do Estakalc (API disponível). */
export async function servidorDisponivel(): Promise<boolean> {
  try {
    const r = await fetch('api/ping', { cache: 'no-store' })
    return r.ok && ((await r.json()) as { servidor?: string }).servidor === 'estakalc'
  } catch {
    return false
  }
}

interface Props {
  /** Nome sugerido (nome do projeto atual, já sem caracteres inválidos). */
  nomeAtual: string
  /** Conteúdo do projeto atual, como texto JSON do arquivo de projeto. */
  conteudo: () => string
  /** Chamado ao abrir um projeto: recebe o texto JSON. */
  onAbrir: (texto: string, nome: string) => void
  onFechar: () => void
}

export default function ServerProjects({ nomeAtual, conteudo, onAbrir, onFechar }: Props) {
  const [lista, setLista] = useState<Item[]>([])
  const [nome, setNome] = useState(nomeAtual)
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: 'no-store' })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      setLista((await r.json()) as Item[])
    } catch (e) {
      setMsg(`Não foi possível listar os projetos do servidor: ${(e as Error).message}`)
    }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const salvar = async () => {
    const n = nome.trim()
    if (!n) return setMsg('Informe um nome para o projeto.')
    if (lista.some((x) => x.nome === n) && !confirm(`Já existe "${n}" no servidor. Substituir? (a versão anterior fica no histórico do servidor)`)) return
    setOcupado(true)
    try {
      const r = await fetch(`${base}/${encodeURIComponent(n)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...CAB }, body: conteudo() })
      const d = (await r.json()) as { erro?: string }
      if (!r.ok) throw new Error(d.erro ?? `HTTP ${r.status}`)
      setMsg(`✔ "${n}" salvo no servidor.`)
      await carregar()
    } catch (e) {
      setMsg(`Não foi possível salvar: ${(e as Error).message}`)
    } finally {
      setOcupado(false)
    }
  }
  const abrir = async (n: string) => {
    setOcupado(true)
    try {
      const r = await fetch(`${base}/${encodeURIComponent(n)}`, { cache: 'no-store' })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      onAbrir(await r.text(), n)
      onFechar()
    } catch (e) {
      setMsg(`Não foi possível abrir: ${(e as Error).message}`)
    } finally {
      setOcupado(false)
    }
  }
  const excluir = async (n: string) => {
    if (!confirm(`Excluir "${n}" do servidor? (a última versão fica no histórico do servidor)`)) return
    const r = await fetch(`${base}/${encodeURIComponent(n)}`, { method: 'DELETE', headers: CAB })
    setMsg(r.ok ? `"${n}" excluído.` : 'Não foi possível excluir.')
    await carregar()
  }

  return (
    <div className="modal-fundo" role="dialog" aria-modal="true" aria-label="Projetos no servidor" onClick={onFechar}>
      <div className="card modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, width: '92vw' }}>
        <h2>Projetos no servidor</h2>
        <div className="row">
          <label className="fld"><span>Nome</span><input value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="nome do projeto" /></label>
          <button className="primary" disabled={ocupado} onClick={() => void salvar()}>☁ Salvar no servidor</button>
        </div>
        {msg && <p className="hint">{msg}</p>}
        <div className="tbl-scroll" style={{ maxHeight: 320, overflow: 'auto' }}>
          <table>
            <thead><tr><th>Projeto</th><th>Salvo em</th><th>Tamanho</th><th /></tr></thead>
            <tbody>
              {lista.length === 0 && <tr><td colSpan={4} className="hint">Nenhum projeto no servidor ainda.</td></tr>}
              {lista.map((x) => (
                <tr key={x.nome}>
                  <td>{x.nome}</td><td>{fmtData(x.modificado)}</td><td>{(x.bytes / 1024).toFixed(0)} kB</td>
                  <td><button className="small" disabled={ocupado} onClick={() => void abrir(x.nome)}>Abrir</button> <button className="small ghost" onClick={() => void excluir(x.nome)} aria-label={`Excluir ${x.nome}`}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row"><button onClick={onFechar}>Fechar</button></div>
      </div>
    </div>
  )
}
