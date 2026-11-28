import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { criarServidor } from '../../server/estakalc-server.mjs'

const dados = mkdtempSync(join(tmpdir(), 'estakalc-'))
const html = join(dados, 'index.html')
import { writeFileSync } from 'node:fs'
writeFileSync(html, '<!doctype html><title>x</title>')
const srv = criarServidor({ senha: 'segredo123', usuario: 'eu', dados: join(dados, 'd'), html })
let url = ''
const auth = { Authorization: 'Basic ' + Buffer.from('eu:segredo123').toString('base64') }
const projeto = JSON.stringify({ estakalc: 1, project: { library: [], combos: [] } })

beforeAll(async () => { await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}` })
afterAll(() => { srv.close(); rmSync(dados, { recursive: true, force: true }) })

describe('servidor do Estakalc', () => {
  it('exige senha e recusa senha errada', async () => {
    expect((await fetch(url + '/')).status).toBe(401)
    expect((await fetch(url + '/api/ping', { headers: { Authorization: 'Basic ' + Buffer.from('eu:errada').toString('base64') } })).status).toBe(401)
    expect((await fetch(url + '/api/ping', { headers: auth })).status).toBe(200)
  })
  it('recusa iniciar sem senha forte', () => {
    expect(() => criarServidor({ senha: '123', dados: join(dados, 'x') })).toThrow(/senha/)
  })
  it('serve o programa e cabeçalhos de segurança', async () => {
    const r = await fetch(url + '/', { headers: auth })
    expect(r.status).toBe(200)
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await r.text()).toContain('<title>x</title>')
  })
  it('salva, lista, abre, guarda histórico e exclui', async () => {
    const put = (corpo: string) => fetch(url + '/api/projetos/Meu%20projeto', { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: corpo })
    expect((await put(projeto)).status).toBe(200)
    expect((await put(projeto)).status).toBe(200)   // 2ª gravação: a anterior vai para o histórico
    const lista = (await (await fetch(url + '/api/projetos', { headers: auth })).json()) as { nome: string }[]
    expect(lista.map((x) => x.nome)).toEqual(['Meu projeto'])
    expect(await (await fetch(url + '/api/projetos/Meu%20projeto', { headers: auth })).text()).toBe(projeto)
    expect(readdirSync(join(dados, 'd', 'historico', 'Meu projeto')).length).toBe(1)
    expect((await fetch(url + '/api/projetos/Meu%20projeto', { method: 'DELETE', headers: auth })).status).toBe(200)
    expect((await fetch(url + '/api/projetos/Meu%20projeto', { headers: auth })).status).toBe(404)
  })
  it('valida o conteúdo e o nome (sem sair da pasta)', async () => {
    const put = (nome: string, corpo: string) => fetch(url + '/api/projetos/' + nome, { method: 'PUT', headers: auth, body: corpo })
    expect((await put('a', 'nao e json')).status).toBe(400)
    expect((await put('a', '{"foo":1}')).status).toBe(400)
    expect([400, 404]).toContain((await put('..%2F..%2Fx', projeto)).status)
    expect((await put('.oculto', projeto)).status).toBe(400)
    expect(existsSync(join(dados, 'x.json'))).toBe(false)
  })
})
