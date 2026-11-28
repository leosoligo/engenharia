import type { Server } from 'node:http'
export function criarServidor(opcoes: { senha?: string; usuario?: string; dados?: string; html?: string; base?: string; cookieSeguro?: boolean }): Server & { dados: string }
export function definirUsuario(dados: string, nome: string, senha: string): void
export function removerUsuario(dados: string, nome: string): boolean
export function listarUsuarios(dados: string): string[]
