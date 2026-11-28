import type { Server } from 'node:http'
export function criarServidor(opcoes: { senha?: string; usuario?: string; dados?: string; html?: string }): Server & { dados: string }
