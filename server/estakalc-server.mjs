/**
 * Servidor do Estakalc para hospedar o programa no seu computador e guardar os projetos (.json) numa pasta,
 * de modo que possam ser abertos de qualquer lugar (por exemplo, pelo Funnel do Tailscale).
 *
 * - página de login (usuário e senha) com sessão por cookie assinado; quem não está logado é levado ao /login;
 * - serve o programa (app/dist/index.html ou Estakalc.html, o mais recente);
 * - API de projetos: GET /api/projetos, GET/PUT/DELETE /api/projetos/<nome> (pasta <dados>/projetos);
 * - funciona na raiz ou sob um caminho (ex.: https://computador.tailnet.ts.net/estakalc/), com ou sem o prefixo
 *   ser removido pelo proxy: todas as rotas e redirecionamentos usam endereços relativos;
 * - usuários em <dados>/usuarios.json (senhas com scrypt) ou, na falta, o usuário único da variável ESTAKALC_SENHA;
 * - escuta só em 127.0.0.1 (o Funnel/Serve do Tailscale conecta por aí); histórico das 20 últimas versões de cada projeto.
 * Sem dependências: só o Node.js (versão 18 ou superior).
 *
 * Uso:  node server/estakalc-server.mjs                       inicia o servidor
 *       node server/estakalc-server.mjs usuario adicionar <nome>   (pede a senha; ou ESTAKALC_NOVA_SENHA)
 *       node server/estakalc-server.mjs usuario remover <nome> | usuario listar
 */
import http from 'node:http'
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = resolve(AQUI, '..')
const MAX_BYTES = 25 * 1024 * 1024
const NOME_OK = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/
const USUARIO_OK = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/
const HISTORICO_MAX = 20
const SESSAO_DIAS = 30

const sha = (s) => createHash('sha256').update(String(s)).digest()
const igual = (a, b) => timingSafeEqual(sha(a), sha(b))
const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// ---------------------------------------------------------------- usuários
function arquivoUsuarios(dados) { return join(dados, 'usuarios.json') }
function lerUsuarios(dados) {
  try { return JSON.parse(readFileSync(arquivoUsuarios(dados), 'utf8')) } catch { return {} }
}
export function definirUsuario(dados, nome, senha) {
  if (!USUARIO_OK.test(nome)) throw new Error('nome de usuário inválido (letras, números, ponto, hífen e sublinhado; até 40)')
  if (!senha || String(senha).length < 8) throw new Error('a senha deve ter pelo menos 8 caracteres')
  mkdirSync(dados, { recursive: true })
  const u = lerUsuarios(dados)
  const salt = randomBytes(16).toString('hex')
  u[nome] = { salt, hash: scryptSync(String(senha), salt, 64).toString('hex') }
  writeFileSync(arquivoUsuarios(dados), JSON.stringify(u, null, 1), { mode: 0o600 })
}
export function removerUsuario(dados, nome) {
  const u = lerUsuarios(dados)
  if (!(nome in u)) return false
  delete u[nome]
  writeFileSync(arquivoUsuarios(dados), JSON.stringify(u, null, 1), { mode: 0o600 })
  return true
}
export function listarUsuarios(dados) { return Object.keys(lerUsuarios(dados)) }

/** Cria o servidor (sem iniciar). `opcoes`: { senha, usuario, dados, html, base }. */
export function criarServidor(opcoes) {
  const dados = resolve(opcoes.dados || join(RAIZ, 'dados'))
  const usuarioUnico = opcoes.usuario || 'estakalc'
  const senhaUnica = opcoes.senha
  if (senhaUnica !== undefined && String(senhaUnica).length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.')
  mkdirSync(dados, { recursive: true })
  if (!senhaUnica && listarUsuarios(dados).length === 0) throw new Error('Nenhum usuário. Defina ESTAKALC_SENHA ou rode: node server/estakalc-server.mjs usuario adicionar <nome>')
  const pastaProjetos = join(dados, 'projetos')
  const pastaHistorico = join(dados, 'historico')
  mkdirSync(pastaProjetos, { recursive: true })
  mkdirSync(pastaHistorico, { recursive: true })
  const candidatos = opcoes.html ? [opcoes.html] : [join(RAIZ, 'app', 'dist', 'index.html'), join(RAIZ, 'Estakalc.html')]
  const base = (opcoes.base || '').replace(/\/+$/, '')   // ex.: "/estakalc" ("" = raiz)
  const forcarSeguro = opcoes.cookieSeguro === true

  // segredo das sessões (persistente: as sessões sobrevivem a reinícios)
  const arqSegredo = join(dados, 'segredo.key')
  if (!existsSync(arqSegredo)) writeFileSync(arqSegredo, randomBytes(32).toString('hex'), { mode: 0o600 })
  const segredo = readFileSync(arqSegredo, 'utf8').trim()
  const assinar = (txt) => createHmac('sha256', segredo).update(txt).digest('base64url')
  const criarSessao = (usuario) => {
    const corpo = Buffer.from(JSON.stringify({ u: usuario, e: Date.now() + SESSAO_DIAS * 86400000 })).toString('base64url')
    return `${corpo}.${assinar(corpo)}`
  }
  const lerSessao = (req) => {
    const c = /(?:^|;\s*)estakalc_sessao=([^;]+)/.exec(req.headers.cookie || '')
    if (!c) return null
    const [corpo, sig] = c[1].split('.')
    if (!corpo || !sig || !igual(sig, assinar(corpo))) return null
    try {
      const d = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'))
      return d.e > Date.now() ? d.u : null
    } catch { return null }
  }
  const conferir = (usuario, senha) => {
    if (typeof usuario !== 'string' || typeof senha !== 'string') return false
    const us = lerUsuarios(dados)
    const u = us[usuario]
    if (u) return timingSafeEqual(scryptSync(senha, u.salt, 64), Buffer.from(u.hash, 'hex'))
    if (senhaUnica && Object.keys(us).length === 0) return igual(usuario, usuarioUnico) & igual(senha, senhaUnica) ? true : false
    scryptSync(senha, 'x'.repeat(32), 64)   // tempo parecido quando o usuário não existe
    return false
  }

  // tentativas de login: 5 erros em 1 minuto por origem => bloqueio de 1 minuto
  const falhas = new Map()
  const origem = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
  const bloqueado = (o) => { const t = Date.now(); const l = (falhas.get(o) || []).filter((x) => t - x < 60000); falhas.set(o, l); return l.length >= 5 }

  const cabecalhos = (extra = {}) => ({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'",
    ...extra,
  })
  const json = (res, codigo, obj, extra = {}) => { res.writeHead(codigo, cabecalhos({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra })); res.end(JSON.stringify(obj)) }
  const redirecionar = (res, destino, extra = {}) => { res.writeHead(303, cabecalhos({ Location: destino, 'Cache-Control': 'no-store', ...extra })); res.end() }
  const texto = (res, codigo, corpo, extra = {}) => { res.writeHead(codigo, cabecalhos({ 'Content-Type': 'text/plain; charset=utf-8', ...extra })); res.end(corpo) }

  const paginaLogin = (erro) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Estakalc - Entrar</title>
<style>:root{color-scheme:light dark}body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f5f8;color:#1c2430}
@media(prefers-color-scheme:dark){body{background:#12171f;color:#e6ebf2}form{background:#1b2330!important;border-color:#2c3646!important}input{background:#12171f!important;color:inherit!important;border-color:#2c3646!important}}
form{background:#fff;border:1px solid #d9dfe8;border-radius:12px;padding:28px;width:min(360px,92vw);display:flex;flex-direction:column;gap:12px;box-shadow:0 6px 24px rgba(0,0,0,.08)}
h1{margin:0 0 4px;font-size:22px}p{margin:0;color:#6b7686;font-size:14px}label{display:flex;flex-direction:column;gap:4px;font-size:14px}
input{font:inherit;padding:9px 10px;border:1px solid #c4ccd8;border-radius:8px}button{font:inherit;padding:10px;border:0;border-radius:8px;background:#2f6fed;color:#fff;cursor:pointer}
.erro{color:#d33;font-size:14px}</style></head><body>
<form method="post" action="login"><h1>Estakalc</h1><p>Fundações em estacas e blocos de coroamento</p>
${erro ? `<div class="erro" role="alert">${escapar(erro)}</div>` : ''}
<label>Usuário<input name="usuario" autocomplete="username" autofocus required></label>
<label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
<button type="submit">Entrar</button></form></body></html>`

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
  const cookieSessao = (req, valor, maxAge) => {
    const seguro = forcarSeguro || String(req.headers['x-forwarded-proto'] || '') === 'https'
    return `estakalc_sessao=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${seguro ? '; Secure' : ''}`
  }

  const servidor = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://local')
      let caminho = url.pathname
      // com o prefixo (o proxy não o removeu): "/estakalc" -> "/estakalc/" e depois tira o prefixo
      if (base && caminho === base) return redirecionar(res, `${base}/`)
      if (base && caminho.startsWith(`${base}/`)) caminho = caminho.slice(base.length)
      try { caminho = decodeURIComponent(caminho) } catch { return texto(res, 400, 'Endereço inválido.') }

      // ---- login / logout
      if (caminho === '/login') {
        if (req.method === 'POST') {
          const o = origem(req)
          if (bloqueado(o)) return texto(res, 429, 'Muitas tentativas. Aguarde 1 minuto.', { 'Retry-After': '60' })
          const corpo = new URLSearchParams((await lerCorpo(req)).toString('utf8'))
          const u = corpo.get('usuario') || ''
          if (conferir(u, corpo.get('senha') || '')) return redirecionar(res, './', { 'Set-Cookie': cookieSessao(req, criarSessao(u), SESSAO_DIAS * 86400) })
          falhas.set(o, [...(falhas.get(o) || []), Date.now()])
          res.writeHead(401, cabecalhos({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }))
          return res.end(paginaLogin('Usuário ou senha incorretos.'))
        }
        if (lerSessao(req)) return redirecionar(res, './')
        res.writeHead(200, cabecalhos({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }))
        return res.end(paginaLogin(''))
      }
      if (caminho === '/logout' && req.method === 'POST') return redirecionar(res, 'login', { 'Set-Cookie': cookieSessao(req, '', 0) })

      // ---- tudo o mais exige sessão
      const usuario = lerSessao(req)
      if (!usuario) {
        if (caminho.startsWith('/api/')) return json(res, 401, { erro: 'não autenticado' })
        return redirecionar(res, 'login')
      }

      if (caminho === '/' || caminho === '/index.html') {
        // usa o mais recente entre app/dist/index.html (npm run build) e Estakalc.html
        const html = candidatos.filter((c) => existsSync(c)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
        if (!html) return json(res, 500, { erro: 'Programa não encontrado: rode "npm run build" em app/ ou use Estakalc.html.' })
        res.writeHead(200, cabecalhos({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }))
        return res.end(readFileSync(html))
      }
      if (caminho === '/api/ping') return json(res, 200, { ok: true, servidor: 'estakalc', usuario })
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
        // gravações só com o cabeçalho do programa (defesa extra contra requisições de outros sites)
        if ((req.method === 'PUT' || req.method === 'DELETE') && req.headers['x-requested-with'] !== 'estakalc') return json(res, 403, { erro: 'requisição não permitida' })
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

// ---------------------------------------------------------------- execução direta
function perguntarSenha() {
  if (process.env.ESTAKALC_NOVA_SENHA) return Promise.resolve(process.env.ESTAKALC_NOVA_SENHA)
  return new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.includes('Senha')) rl.output.write(s) }
    rl.question('Senha (mínimo 8 caracteres): ', (r) => { rl.close(); process.stdout.write('\n'); ok(r) })
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dados = resolve(process.env.ESTAKALC_DADOS || join(RAIZ, 'dados'))
  const [cmd, sub, nome] = process.argv.slice(2)
  if (cmd === 'usuario') {
    try {
      if (sub === 'adicionar' && nome) { definirUsuario(dados, nome, await perguntarSenha()); console.log(`Usuário "${nome}" salvo.`) }
      else if (sub === 'remover' && nome) console.log(removerUsuario(dados, nome) ? `Usuário "${nome}" removido.` : 'Usuário não encontrado.')
      else if (sub === 'listar') console.log(listarUsuarios(dados).join('\n') || '(nenhum usuário)')
      else console.log('Uso: usuario adicionar <nome> | usuario remover <nome> | usuario listar')
    } catch (e) { console.error(String(e.message || e)); process.exit(1) }
  } else {
    const porta = Number(process.env.ESTAKALC_PORTA || 8787)
    const host = process.env.ESTAKALC_HOST || '127.0.0.1'
    let senha = process.env.ESTAKALC_SENHA
    const arqSenha = join(dados, 'senha.txt')
    if (!senha && existsSync(arqSenha)) senha = readFileSync(arqSenha, 'utf8').trim()
    try {
      const s = criarServidor({ senha, usuario: process.env.ESTAKALC_USUARIO, dados, base: process.env.ESTAKALC_CAMINHO, cookieSeguro: process.env.ESTAKALC_SEGURO === '1' })
      s.listen(porta, host, () => {
        console.log(`Estakalc no ar em http://${host}:${porta}${process.env.ESTAKALC_CAMINHO || ''}/`)
        console.log(`Projetos salvos em: ${join(s.dados, 'projetos')}`)
      })
    } catch (e) { console.error(String(e.message || e)); process.exit(1) }
  }
}
