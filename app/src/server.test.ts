import { mkdtempSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { criarServidor, definirUsuario, listarUsuarios, removerUsuario } from '../../server/estakalc-server.mjs'

const dados = mkdtempSync(join(tmpdir(), 'estakalc-'))
const html = join(dados, 'index.html')
writeFileSync(html, '<!doctype html><title>x</title>')
const srv = criarServidor({ senha: 'segredo123', usuario: 'eu', dados: join(dados, 'd'), html, base: '/estakalc' })
let url = ''
const projeto = JSON.stringify({ estakalc: 1, project: { library: [], combos: [] } })
const H = { 'X-Requested-With': 'estakalc' }

async function login(u = 'eu', senha = 'segredo123', prefixo = '') {
  const r = await fetch(`${url}${prefixo}/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ usuario: u, senha }) })
  return { r, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }
}

beforeAll(async () => { await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}` })
afterAll(() => { srv.close(); rmSync(dados, { recursive: true, force: true }) })

describe('servidor do Estakalc', () => {
  it('sem sessão leva ao login (página) ou 401 (API)', async () => {
    const r = await fetch(url + '/', { redirect: 'manual' })
    expect(r.status).toBe(303)
    expect(r.headers.get('location')).toBe('login')
    expect((await fetch(url + '/api/projetos')).status).toBe(401)
    const p = await fetch(url + '/login')
    expect(p.status).toBe(200)
    expect(await p.text()).toContain('name="senha"')
  })
  it('login correto cria sessão; senha errada não', async () => {
    const ruim = await login('eu', 'errada')
    expect(ruim.r.status).toBe(401)
    expect(ruim.cookie).toBe('')
    const bom = await login()
    expect(bom.r.status).toBe(303)
    expect(bom.cookie).toMatch(/^estakalc_sessao=/)
    expect(bom.r.headers.get('set-cookie')).toMatch(/HttpOnly/)
    const home = await fetch(url + '/', { headers: { cookie: bom.cookie } })
    expect(home.status).toBe(200)
    expect(home.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await home.text()).toContain('<title>x</title>')
    // cookie adulterado é recusado
    expect((await fetch(url + '/api/ping', { headers: { cookie: bom.cookie + 'x' } })).status).toBe(401)
  })
  it('funciona com o prefixo do caminho (proxy que não o remove) e sem ele', async () => {
    const { cookie } = await login('eu', 'segredo123', '/estakalc')
    expect(cookie).toMatch(/^estakalc_sessao=/)
    expect((await fetch(url + '/estakalc/api/ping', { headers: { cookie } })).status).toBe(200)
    expect((await fetch(url + '/api/ping', { headers: { cookie } })).status).toBe(200)
    const sem = await fetch(url + '/estakalc', { redirect: 'manual' })
    expect(sem.headers.get('location')).toBe('/estakalc/')
  })
  it('exige senha forte e usuário existente', () => {
    expect(() => criarServidor({ senha: '123', dados: join(dados, 'x') })).toThrow(/senha/i)
    expect(() => criarServidor({ dados: join(dados, 'y') })).toThrow(/usuário/i)
  })
  it('salva, lista, abre, guarda histórico e exclui', async () => {
    const { cookie } = await login()
    const h = { cookie, ...H, 'Content-Type': 'application/json' }
    const put = (corpo: string, cab: Record<string, string> = h) => fetch(url + '/api/projetos/Meu%20projeto', { method: 'PUT', headers: cab, body: corpo })
    expect((await put(projeto)).status).toBe(200)
    expect((await put(projeto)).status).toBe(200)   // 2ª gravação: a anterior vai para o histórico
    const lista = (await (await fetch(url + '/api/projetos', { headers: { cookie } })).json()) as { nome: string }[]
    expect(lista.map((x) => x.nome)).toEqual(['Meu projeto'])
    expect(await (await fetch(url + '/api/projetos/Meu%20projeto', { headers: { cookie } })).text()).toBe(projeto)
    expect(readdirSync(join(dados, 'd', 'historico', 'Meu projeto')).length).toBe(1)
    expect((await fetch(url + '/api/projetos/Meu%20projeto', { method: 'DELETE', headers: { cookie } })).status).toBe(403)   // sem o cabeçalho do programa
    expect((await fetch(url + '/api/projetos/Meu%20projeto', { method: 'DELETE', headers: { cookie, ...H } })).status).toBe(200)
    expect((await fetch(url + '/api/projetos/Meu%20projeto', { headers: { cookie } })).status).toBe(404)
  })
  it('valida o conteúdo e o nome (sem sair da pasta)', async () => {
    const { cookie } = await login()
    const put = (nome: string, corpo: string) => fetch(url + '/api/projetos/' + nome, { method: 'PUT', headers: { cookie, ...H }, body: corpo })
    expect((await put('a', 'nao e json')).status).toBe(400)
    expect((await put('a', '{"foo":1}')).status).toBe(400)
    expect([400, 404]).toContain((await put('..%2F..%2Fx', projeto)).status)
    expect((await put('.oculto', projeto)).status).toBe(400)
    expect(existsSync(join(dados, 'x.json'))).toBe(false)
  })
  it('bloqueia depois de 5 senhas erradas seguidas', async () => {
    for (let i = 0; i < 5; i++) await login('eu', 'errada' + i)
    expect((await login('eu', 'segredo123')).r.status).toBe(429)
  })
  it('usuários com senha (scrypt): adicionar, entrar, remover', async () => {
    const d = join(dados, 'u')
    definirUsuario(d, 'maria', 'senhaforte1')
    expect(listarUsuarios(d)).toEqual(['maria'])
    expect(() => definirUsuario(d, 'joao', 'curta')).toThrow(/8/)
    const s2 = criarServidor({ dados: d, html })
    await new Promise<void>((ok) => s2.listen(0, '127.0.0.1', ok))
    const u2 = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`
    const post = (usuario: string, senha: string) => fetch(u2 + '/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ usuario, senha }) })
    expect((await post('maria', 'senhaforte1')).status).toBe(303)
    expect((await post('maria', 'outra')).status).toBe(401)
    s2.close()
    expect(removerUsuario(d, 'maria')).toBe(true)
  })
})
