/**
 * Servidor do Estakalc para hospedar o programa no seu computador e guardar os projetos (.json) numa pasta,
 * de modo que possam ser abertos de qualquer lugar (por exemplo, pelo Funnel do Tailscale).
 *
 * - serve o programa (app/dist/index.html ou, na falta, Estakalc.html);
 * - API de projetos: GET /api/projetos, GET/PUT/DELETE /api/projetos/<nome>;
 * - acesso protegido por usuário e senha (HTTP Basic): obrigatório, pois o Funnel deixa o endereço público;
 * - escuta só em 127.0.0.1 (o Funnel/Serve do Tailscale conecta por aí);
 * - cada gravação guarda a versão anterior em <dados>/historico/<nome>/ (últimas 20).
 * Sem dependências: só o Node.js (versão 18 ou superior).
 */
import http from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = resolve(AQUI, '..')
const MAX_BYTES = 25 * 1024 * 1024
const NOME_OK = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/
const HISTORICO_MAX = 20

const sha = (s) => createHash('sha256').update(String(s)).digest()
const igual = (a, b) => timingSafeEqual(sha(a), sha(b))

/** Cria o servidor (sem iniciar). `opcoes`: { senha, usuario, dados, html }. */
export function criarServidor(opcoes) {
  const senha = opcoes.senha
  const usuario = opcoes.usuario || 'estakalc'
  if (!senha || String(senha).length < 6) throw new Error('Defina uma senha de pelo menos 6 caracteres (ESTAKALC_SENHA).')
  const dados = resolve(opcoes.dados || join(RAIZ, 'dados'))
  const pastaProjetos = join(dados, 'projetos')
  const pastaHistorico = join(dados, 'historico')
  mkdirSync(pastaProjetos, { recursive: true })
  mkdirSync(pastaHistorico, { recursive: true })
  const candidatos = opcoes.html ? [opcoes.html] : [join(RAIZ, 'app', 'dist', 'index.html'), join(RAIZ, 'Estakalc.html')]

  // proteção simples contra tentativas de senha: 5 erros em 1 minuto => bloqueio de 1 minuto
  let falhas = []
  const bloqueado = () => { const t = Date.now(); falhas = falhas.filter((x) => t - x < 60000); return falhas.length >= 5 }

  const autorizado = (req) => {
    const h = req.headers.authorization || ''
    if (!h.startsWith('Basic ')) return false
    const [u, ...p] = Buffer.from(h.slice(6), 'base64').toString('utf8').split(':')
    return igual(u, usuario) && igual(p.join(':'), senha)
  }

  const cabecalhos = (extra = {}) => ({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'",
    ...extra,
  })
  const json = (res, codigo, obj) => { res.writeHead(codigo, cabecalhos({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })); res.end(JSON.stringify(obj)) }

  const lerCorpo = (req) => new Promise((ok, erro) => {
    const partes = []
    let n = 0
    req.on('data', (c) => { n += c.length; if (n > MAX_BYTES) { erro(Object.assign(new Error('arquivo grande demais'), { codigo: 413 })); req.destroy() } else partes.push(c) })
    req.on('end', () => ok(Buffer.concat(partes)))
    req.on('error', erro)
  })

  const arquivoDe = (nome) => join(pastaProjetos, `${nome}.json`)

  const guardarHistorico = (nome) => {
    const f = arquivoDe(nome)
    if (!existsSync(f)) return
    const d = join(pastaHistorico, nome)
    mkdirSync(d, { recursive: true })
    copyFileSync(f, join(d, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`))
    const todos = readdirSync(d).sort()
    for (const velho of todos.slice(0, Math.max(0, todos.length - HISTORICO_MAX))) unlinkSync(join(d, velho))
  }

  const servidor = http.createServer(async (req, res) => {
    try {
      if (bloqueado()) { res.writeHead(429, cabecalhos({ 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8' })); return res.end('Muitas tentativas. Aguarde 1 minuto.') }
      if (!autorizado(req)) {
        if (req.headers.authorization) falhas.push(Date.now())
        res.writeHead(401, cabecalhos({ 'WWW-Authenticate': 'Basic realm="Estakalc", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' }))
        return res.end('Acesso restrito.')
      }
      const url = new URL(req.url || '/', 'http://local')
      const caminho = decodeURIComponent(url.pathname)

      if (caminho === '/' || caminho === '/index.html') {
        // usa o mais recente entre app/dist/index.html (npm run build) e Estakalc.html
        const html = candidatos.filter((c) => existsSync(c)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
        if (!html) return json(res, 500, { erro: 'Programa não encontrado: rode "npm run build" em app/ ou use Estakalc.html.' })
        res.writeHead(200, cabecalhos({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }))
        return res.end(readFileSync(html))
      }
      if (caminho === '/api/ping') return json(res, 200, { ok: true, servidor: 'estakalc' })
      if (caminho === '/api/projetos' && req.method === 'GET') {
        const lista = readdirSync(pastaProjetos).filter((f) => f.endsWith('.json')).map((f) => {
          const s = statSync(join(pastaProjetos, f))
          return { nome: f.slice(0, -5), modificado: s.mtime.toISOString(), bytes: s.size }
        }).sort((a, b) => b.modificado.localeCompare(a.modificado))
        return json(res, 200, lista)
      }
      const m = caminho.match(/^\/api\/projetos\/([^/]+)$/)
      if (m) {
        const nome = m[1]
        if (!NOME_OK.test(nome) || nome.endsWith('.') || nome.endsWith(' ')) return json(res, 400, { erro: 'nome inválido (use letras, números, espaço, ponto, hífen e sublinhado; até 80 caracteres)' })
        const f = arquivoDe(nome)
        if (req.method === 'GET') {
          if (!existsSync(f)) return json(res, 404, { erro: 'projeto não encontrado' })
          res.writeHead(200, cabecalhos({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }))
          return res.end(readFileSync(f))
        }
        if (req.method === 'PUT') {
          const corpo = await lerCorpo(req)
          let d
          try { d = JSON.parse(corpo.toString('utf8')) } catch { return json(res, 400, { erro: 'JSON inválido' }) }
          if (!d || d.estakalc !== 1 || typeof d.project !== 'object' || d.project === null) return json(res, 400, { erro: 'não é um arquivo de projeto do Estakalc' })
          guardarHistorico(nome)
          const tmp = `${f}.${process.pid}.tmp`
          writeFileSync(tmp, corpo)
          renameSync(tmp, f)
          return json(res, 200, { ok: true, nome, bytes: corpo.length })
        }
        if (req.method === 'DELETE') {
          if (!existsSync(f)) return json(res, 404, { erro: 'projeto não encontrado' })
          guardarHistorico(nome)   // a última versão fica no histórico
          unlinkSync(f)
          return json(res, 200, { ok: true })
        }
        return json(res, 405, { erro: 'método não permitido' })
      }
      return json(res, 404, { erro: 'não encontrado' })
    } catch (e) {
      const codigo = e && e.codigo ? e.codigo : 500
      if (!res.headersSent) json(res, codigo, { erro: codigo === 413 ? 'arquivo grande demais (máx. 25 MB)' : 'erro no servidor' })
      else res.end()
    }
  })
  servidor.dados = dados
  return servidor
}

// ---------------------------------------------------------------- execução direta: node server/estakalc-server.mjs
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.ESTAKALC_PORTA || 8787)
  const host = process.env.ESTAKALC_HOST || '127.0.0.1'
  let senha = process.env.ESTAKALC_SENHA
  const arqSenha = join(RAIZ, 'dados', 'senha.txt')
  if (!senha && existsSync(arqSenha)) senha = readFileSync(arqSenha, 'utf8').trim()
  try {
    const s = criarServidor({ senha, usuario: process.env.ESTAKALC_USUARIO, dados: process.env.ESTAKALC_DADOS })
    s.listen(porta, host, () => {
      console.log(`Estakalc no ar em http://${host}:${porta}  (usuário: ${process.env.ESTAKALC_USUARIO || 'estakalc'})`)
      console.log(`Projetos salvos em: ${join(s.dados, 'projetos')}`)
    })
  } catch (e) {
    console.error(String(e.message || e))
    process.exit(1)
  }
}
