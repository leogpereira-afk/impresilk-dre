// Lê apenas arquivos locais do lote temporário. Nenhum payload aparece nos logs.
import fs from 'node:fs'
import vm from 'node:vm'

process.umask(0o077)
class Inconsistencia extends Error {}
export function conferir(ok, motivo) {
  if (!ok) throw new Inconsistencia(motivo)
}
export function executar(rotina) {
  try {
    const pasta = fs.statSync('.')
    conferir(!(pasta.mode & 0o077), 'A pasta de processamento deve ter permissão 0700.')
    rotina()
  } catch (erro) {
    // JSON.parse e erros do Node podem trazer trechos do documento de origem.
    const motivo = erro instanceof Inconsistencia ? erro.message : 'Falha ao ler ou processar os arquivos privados.'
    console.error('Financeiro · ' + motivo)
    process.exitCode = 1
  }
}

export const inicio = '2026-01-01'
export function diaValido(dia) {
  return /^20\d{2}-\d\d-\d\d$/.test(dia) && Number.isFinite(Date.parse(dia))
    && new Date(dia).toISOString().slice(0, 10) === dia
}
export function corte() {
  const dia = process.env.DRE_CORTE
  conferir(diaValido(dia) && dia >= inicio, 'DRE_CORTE ausente ou inválido.')
  return dia
}
function ler(nome) {
  const arquivo = fs.lstatSync(nome)
  conferir(arquivo.isFile() && !(arquivo.mode & 0o077), 'Entrada inválida ou sem proteção de acesso.')
  return fs.readFileSync(nome, 'utf8')
}
export const json = nome => JSON.parse(ler(nome))
export function ordens() {
  return ler('../comercial/os.ndjson').split('\n').filter(s => s.trim()).map(s => JSON.parse(s))
}

export function carregarModelo(nome) {
  const contexto = vm.createContext(Object.create(null))
  vm.runInContext(fs.readFileSync(new URL('../../../' + nome, import.meta.url),'utf8'), contexto, {timeout:3000})
  return contexto
}

const empresas = new Set(['impresilk c. v. ltda', 'universo c. v ltda', 'universo c. v. ltda'])
export const operacional = t => t.tipo === 'Receita operacional' && t.compoe_dre === 'Sim'
export const cancelado = t => /cancelad/i.test(t.status)
export const id = v => /^\d+$/.test(String(v)) ? String(v).replace(/^0+(?=\d)/, '') : ''
export function lerConsulta(nome, dia) {
  const lote = json(nome)
  const linhas = lote.data
  conferir(Array.isArray(linhas) && lote.total != null && Number(lote.total) === linhas.length
    && Number(lote.recebidos ?? lote.total) === linhas.length, 'Paginação incompleta em ' + nome)
  conferir(!lote.corte || lote.corte === dia, 'Data de corte conflitante em ' + nome)
  const ids = new Set()
  return linhas.filter(t => {
    const empresa = String(t.empresa ?? '').trim().toLowerCase()
    conferir(empresa, 'Título sem empresa em ' + nome)
    if (!empresas.has(empresa)) return false
    const k = id(t.id)
    conferir(k && !ids.has(k), 'Título sem ID único na consulta ' + nome)
    conferir(t.status && Array.isArray(t.pagamentos), 'Título incompleto na consulta ' + nome)
    ids.add(k)
    if (empresa==='universo c. v. ltda'||empresa==='universo c. v ltda')t.empresa='Universo C. V. Ltda'
    return true
  })
}
