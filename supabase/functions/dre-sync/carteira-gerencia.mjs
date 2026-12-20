// Projeção autorizada para a gerência. Não encaminhar linhas brutas do cache,
// identificadores fiscais ou contas bancárias para a página ou suas exportações.
import {diaSP, diasEntre} from './recebiveis.mjs';

const txt = v => String(v ?? '').trim();
const numero = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Math.round(Number(v)*100)/100 : null;
const legivel = v => txt(v).replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '•••').slice(0,180);
const tipo = r => r.tipo === 'provisao' ? 'provisao' : 'titulo';
const empresa = r => {
  const v = txt(r.empresaId || r.empresa_id || r.empresa);
  return /^(null|undefined|none|n[aã]o informad[ao]|impresilk\s*\+\s*universo)$/i.test(v) ? '' : v;
};
const chave = (r, id) => JSON.stringify([empresa(r), id, txt(r.parcela)]);
// Conservar títulos homônimos de empresas distintas. Repetição comprovada da mesma
// linha não entra duas vezes nem nos resumos nem no transporte para o planejamento.
export function prepararCarteira(lista, papel) {
  if (!Array.isArray(lista)) return {lista:null};
  const ids = new Set(), vistos = new Map(), unicos = [];
  let repetidos = 0, convertidas = 0, colisoes = 0;
  if (papel === 'pagar') for (const r of lista) {
    if (r && tipo(r) === 'titulo' && txt(r.id)) ids.add(chave(r,txt(r.id)));
  }
  for (const r of lista) {
    if (!r || typeof r !== 'object') { unicos.push(r); continue; }
    if (papel === 'pagar' && tipo(r) === 'provisao' && txt(r.tituloGeradoId) && ids.has(chave(r, txt(r.tituloGeradoId)))) {
      convertidas++; continue;
    }
    const id = txt(r.id) ? chave(r,txt(r.id)) : '';
    const k = tipo(r) + id;
    let interno = id;
    if (id) {
      // Na posição consolidada o identificador pode se repetir entre empresas.
      // Sem empresa só uma cópia idêntica da linha tem evidência para exclusão.
      // A assinatura fica restrita ao processo e nunca aparece no identificador.
      const assinatura = empresa(r) ? '' : JSON.stringify(Object.entries(r).sort(([a],[b])=>a.localeCompare(b)));
      const anteriores = vistos.get(k) || new Set();
      if (anteriores.has(assinatura)) { repetidos++; continue; }
      if (anteriores.size) { colisoes++; interno += '#'+anteriores.size; }
      anteriores.add(assinatura);
      vistos.set(k,anteriores);
    }
    unicos.push({...r, id:interno, idOriginal:txt(r.id)});
  }
  return {lista:unicos, repetidos, convertidas, colisoes};
}

// O documento só serve para identificar contrapartes dentro desta posição e
// deste papel, sem unir por nome. Não enviar documento nem hash reversível.
function cnpjValido(v) {
  const n = txt(v).replace(/[.\s/-]/g,'');
  if (!/^\d{14}$/.test(n) || /^(\d)\1+$/.test(n)) return '';
  for (const inicio of [12,13]) {
    let soma = 0;
    for (let i=0;i<inicio;i++) soma += Number(n[i])*((inicio-i-1)%8+2);
    const resto = soma%11;
    if (Number(n[inicio]) !== (resto<2 ? 0 : 11-resto)) return '';
  }
  return n;
}
export function detalharCarteira(preparada, papel, resumo) {
  if (!resumo?.disponivel || !preparada.lista) return resumo;
  const grupos = new Map(), detalhes = [], pagar = papel === 'pagar';
  for (const r of preparada.lista) {
    const valor = numero(r?.valor);
    if (!(valor>0)) continue;
    const vencimento = diaSP(r.vencimento), provisao = pagar && tipo(r)==='provisao';
    const status = provisao ? 'provisao' : !vencimento ? 'semData' : vencimento < resumo.corte.data ? 'antiga' : 'aberto';
    const doc = cnpjValido(r.cnpj), parceiro = txt(pagar ? r.fornecedorId : r.clienteId);
    const chaveGrupo = doc ? 'doc:'+doc : empresa(r) && parceiro ? JSON.stringify([empresa(r),parceiro])
      : !pagar && txt(r.grupoPosicao) ? 'grupo:'+txt(r.grupoPosicao) : null;
    if (chaveGrupo && !grupos.has(chaveGrupo)) grupos.set(chaveGrupo,papel[0].toUpperCase()+(grupos.size+1));
    detalhes.push({
      id:legivel(r.idOriginal), empresa:legivel(r.empresa || empresa(r)), parcela:legivel(r.parcela),
      nome:legivel(pagar ? r.fornecedor : r.cliente), contraparteId:grupos.get(chaveGrupo) || null,
      emissao:diaSP(r.emissao), vencimento, dias:vencimento ? diasEntre(vencimento, resumo.posicao.base) : null,
      status, valor, valorTitulo:numero(r.valorTitulo), pago:numero(r.pago),
      categoria:legivel(r.categoria), nf:legivel(r.nf), os:legivel(r.os), situacao:legivel(r.situacao)
    });
  }
  const avisos = [...resumo.avisos];
  if (preparada.colisoes) avisos.push(preparada.colisoes+' ocorrência(s) do mesmo ID sem empresa e com dados distintos. Mantidas para conferência.');
  return {...resumo, detalhes, repetidos:preparada.repetidos, convertidas:preparada.convertidas,
    colisoes:preparada.colisoes, qualidade:preparada.colisoes ? 'Parcial' : resumo.qualidade, avisos};
}

export async function lerBancosGerencia(sb) {
  try {
    const {data,error} = await sb.from('painel_cache').select('valor,atualizado_em').eq('chave','bancos').maybeSingle();
    if (error || !Array.isArray(data?.valor) || !data.valor.length || !diaSP(data.atualizado_em)) return null;
    const itens = data.valor.map((x,i)=>{
      const conta = txt(x?.conta).replace(/\D/g,'');
      return {id:'B'+(i+1), banco:legivel(x?.banco), conta:conta.length>2 ? '••••'+conta.slice(-2) : '••••', saldo:numero(x?.saldo)};
    });
    return {em:data.atualizado_em, itens};
  } catch { return null; } // Sem saldos, a carteira continua utilizável.
}
