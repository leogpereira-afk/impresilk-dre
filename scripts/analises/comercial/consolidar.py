"""Concilia OS do Mubisys, itens do Painel Comercial e orçamentos.

Executar em um diretório de trabalho privado e efêmero. Entradas:
- os.ndjson e orc.ndjson, exportações de fontes.sql.
- mubi.ndjson, retorno de /ordem-servico por APROVACAO (TODOS), um objeto por linha.
- corte.txt, data local de Brasília, no formato AAAA-MM-DD.

Saídas para a montagem da área privada: dados.json e adicional.json.
"""
import datetime as dt
import json
import os
import tempfile
from decimal import Decimal as D, ROUND_HALF_UP
from collections import defaultdict, Counter
from pathlib import Path
from zoneinfo import ZoneInfo

INICIO = "2026-01-01"


class Divergencia(ValueError):
    """Mensagem fixa que pode ser exibida nos logs da coleta."""


def verificar(condicao, mensagem):
    if not condicao:
        raise Divergencia(mensagem)


def ler(nome, campo_data, corte):
    with Path(f"{nome}.ndjson").open(encoding="utf-8") as f:
        linhas = [json.loads(line, parse_float=D) for line in f if line.strip()]
    ids = set()
    registros = []
    for r in linhas:
        if INICIO <= dia(r[campo_data]) <= corte:
            verificar(bool(r.get("id")) and str(r["id"]) not in ids, "Identificador ausente ou repetido")
            ids.add(str(r["id"]))
            registros.append(r)
    verificar(bool(registros), "Fonte comercial sem dados para o intervalo")
    return registros


def salvar(nome, obj):
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=".", delete=False) as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    Path(f.name).replace(nome)


def cents(v):
    return int((D(str(v))*100).to_integral_value(rounding=ROUND_HALF_UP))

def money(v):
    return cents(v)/100 if v is not None else None

def dia(v):
    return dt.date.fromisoformat(str(v)[:10]).isoformat() if v else None

def ratear(total,pesos):
    """Método das maiores sobras, com desempate pela ordem original do documento."""
    if any(p<0 for p in pesos): raise ValueError('Peso negativo no rateio')
    if total < 0: return [-x for x in ratear(-total,pesos)]
    if total == 0: return [0]*len(pesos)
    soma=sum(pesos)
    if soma<=0: raise ValueError('Rateio sem base')
    quotas=[D(p)*total/D(soma) for p in pesos]
    partes=[int(q) for q in quotas]
    faltam=total-sum(partes)
    for idx in sorted(range(len(pesos)),key=lambda i:(partes[i]-quotas[i],i))[:faltam]:
        partes[idx]+=1
    verificar(sum(partes)==total, "Rateio divergente")
    return partes

def chave_orc(d):
    return (d['empresa'],d['cid'],d['numero'])

def chave_os(r):
    return (r['empresa'],str(r['cliente_id']),str(r.get('sequencial_orcamento') or ''))

def montar_orcamentos(base,ativas):
    por_os={chave_os(r):r for r in ativas if r.get('sequencial_orcamento')}
    por_chave=defaultdict(list)
    for v in base: por_chave[chave_orc(v)].append(v)
    propostas=[]
    for k,grupo in por_chave.items():
        r=por_os.get(k)
        if len(grupo)>1:
            # Uma proposta pode aparecer tanto na OS normal como em suas parciais.
            # A proposta original é a única com bruto e desconto iguais aos da OS normal.
            candidatos=[g for g in grupo if r and cents(g['bruto'])==cents(r['valor_total']) and cents(g['desconto'])==cents(r['valor_desconto']) and g['situacao']=='ganho']
            if len(candidatos)!=1: raise ValueError('Versões de orçamento a conferir')
            g=candidatos[0]
        else: g=grupo[0]
        vendedor=g['vendedor']
        inicio,fim=dia(g['data']),dia(g['fim'])
        propostas.append(dict(
            id=str(g['id']), numero=str(g['numero']), data=inicio, fechamento=fim,
            situacao=g['situacao'],clienteId=g['cid'],vendedoraId=vendedor, vendedora=vendedor,
            bruto=money(g['bruto']),desconto=money(g['desconto']),liquido=money(g['valor']),
            custo=money(g['custo']) if g['custo'] and D(g['custo'])>0 else None,empresa=g['empresa'],
            pedido=str(r['sequencial_ordem']) if r else None,ordemId=str(r['id']) if r else None,
            revisar=bool((fim and fim<inicio) or cents(g['valor'])!=cents(g['bruto'])-cents(g['desconto'])),
            versoes=len(grupo)
        ))
    return sorted(propostas,key=lambda x:(x['data'],x['id']))

def dados_os(r):
    bruto=cents(r['valor_total'])
    desconto=cents(r['valor_desconto'])
    custo=cents(r['valor_custo']) if r.get('valor_custo') is not None else None
    comissao=cents(r['valor_comissao_interna'])+cents(r['valor_comissao_externa'])
    fixo=cents(r['valor_fixo_rateado'])
    tributos=cents(r['valor_tributos'])
    mp=cents(r['valor_materia_prima'])
    terceiros=cents(r['valor_terceiros'])
    custo_validado=custo is not None and custo>0 and abs(custo-fixo-comissao-tributos-mp-terceiros)<=2 and bruto>=desconto
    return dict(
        ordemId=str(r['id']),pedido=str(r['sequencial_ordem']),
        data=dia(r['data_aprovacao']),entrega=dia(r['data_entregue']),faturamento=dia(r['data_faturamento']),
        clienteId=str(r['cliente_id']),cliente=r['cliente'].strip(),
        vendedoraId=r['vendedor'].strip(),vendedora=r['vendedor'].strip(),
        empresa=r['empresa'],situacao=r['status'],orcamento=str(r.get('sequencial_orcamento') or '') or None,
        brutoOS=bruto/100,descontoOS=desconto/100,valorOS=(bruto-desconto)/100,
        custoOS=custo/100 if custo_validado else None,
        comissaoOS=comissao/100,fixoOS=fixo/100,tributosOS=tributos/100,materiaPrimaOS=mp/100,terceirosOS=terceiros/100,
        revisar=not custo_validado
    )

def resumo(c,quantidade):
    return dict(c,id=c['ordemId'],bruto=c['brutoOS'],desconto=c['descontoOS'],liquido=c['valorOS'],
                custo=c['custoOS'],comissao=c['comissaoOS'],variaveis=None,quantidadeItens=quantidade)

def itens(r,o,c):
    verificar(c["clienteId"]==str(o["cid"]) and c["empresa"]==o["empresa"] and c["pedido"]==str(o["numero"]), "Divergência no vínculo da OS")
    verificar(c["vendedora"]==o["vendedor"] and c["data"]==dia(o["aprovacao"]), "Divergência na aprovação ou vendedora")
    verificar(cents(c['brutoOS'])==cents(o['bruto']) and cents(c['descontoOS'])==cents(o['desconto'])
              and cents(c['valorOS'])==cents(o['valor']), "Divergência nos valores da OS")
    # O Painel já abriu os kits e distribuiu seu preço pelos componentes. Não acumular o pai.
    origem=[i for it in r['itens'] for i in ([it] if it.get('item') else it.get('itens_agrupados') or [])]
    itens=o['itens']
    verificar(len(origem)==len(itens), "Quantidade de itens divergente")
    pesos=[D(str(i['valorTotal'])) for i in itens]
    detalhe=cents(sum(pesos))
    bruto=ratear(detalhe,pesos)
    residual=cents(o['bruto'])-detalhe
    if residual<0: raise ValueError('Valor dos componentes supera a OS')
    if residual: bruto.append(residual)
    descontos=ratear(cents(o['desconto']),bruto)
    for idx,(b,d) in enumerate(zip(bruto,descontos)):
        ajuste=idx==len(itens)
        if ajuste:
            produto='Valor sem item vinculado'
            familia='A conciliar'
            modelo=''
            produto_id='sem-vinculo'
            item_id=modelo_id=quantidade=preco=None
        else:
            i=itens[idx]
            original=origem[idx]
            produto=i['produto']
            familia=i['categoria']
            modelo=i.get('modelo') or ''
            verificar(original['item'].strip()==produto.strip() and
                      (original.get('modelo') or '').strip()==modelo.strip(), "Ordem ou modelo dos itens divergente")
            produto_id=str(original.get('produto_id') or ('nome:'+produto))
            modelo_id=str(original.get('modelo_id') or '') or None
            item_id=str(original['id'])
            quantidade=float(i['quantidade'])
            preco=money(i.get('valorUnit'))
        yield dict(c,id=c['ordemId']+'-'+str(idx+1),itemId=item_id,produtoId=produto_id,produto=produto,
                modelo=modelo,modeloId=modelo_id,familia=familia,unidade=None,quantidade=quantidade,
                precoUnitario=preco,bruto=b/100,desconto=d/100,liquido=(b-d)/100,
                custo=c['custoOS'] if len(bruto)==1 and not ajuste else None,
                comissao=c['comissaoOS'] if len(bruto)==1 and not ajuste else None,variaveis=None,ajuste=ajuste)


SEM_FAMILIA = {'', 'a conciliar', 'sem categoria', 'fora do catalogo', 'fora do catálogo'}

def cobertura_por_dimensao(dados):
    """Sem rateio de custo. Só uma OS inteira pode informar o custo da dimensão."""
    por_id = {o['ordemId']: o for o in dados['ordens']}
    if len(por_id) != len(dados['ordens']):
        raise ValueError('OS em duplicidade')
    grupos = defaultdict(list)
    for item in dados['itens']:
        grupos[item['ordemId']].append(item)
    if set(grupos) != set(por_id):
        raise ValueError('Conferir a lista de pedidos e seus itens')
    total = sum(max(D(0), o['liquido']) for o in por_id.values())
    mapa = {}
    coberturas = {nome: [] for nome in ('produto', 'familia', 'produtoComRotulos', 'familiaComRotulos', 'item', 'ordem')}
    for identificador, linhas in grupos.items():
        ordem = por_id[identificador]
        if len(linhas) != ordem['quantidadeItens'] + int(ordem['possuiAjuste']):
            raise ValueError('Quantidade de linhas divergente')
        if sum(i['liquido'] for i in linhas) != ordem['liquido'] or len({i['id'] for i in linhas}) != len(linhas):
            raise ValueError('Conferir valores ou duplicidade de linhas')
        if any(i['custoOS'] != ordem['custoOS'] or i['pedido'] != ordem['pedido'] for i in linhas):
            raise ValueError('Vínculo de pedido ou custo inconsistente')
        custo_ok = ordem['custoOS'] is not None and ordem['custoOS'] > 0 and not ordem['revisar']
        integra = custo_ok and not ordem['possuiAjuste'] and not any(i['ajuste'] for i in linhas)
        produtos = {i['produtoId'] for i in linhas}
        familias = {i['familia'] for i in linhas}
        produto_unico = integra and len(produtos) == 1 and all(produtos)
        familia_unica = integra and len(familias) == 1 and all(familias)
        produto = produto_unico and all(p.isdigit() and int(p)>0 for p in produtos)
        familia = familia_unica and all(f.strip().casefold() not in SEM_FAMILIA for f in familias)
        mapa[identificador] = {'produto':produto,'familia':familia,'quantidade':len(linhas)}
        for nome, ok in [('produto',produto), ('familia',familia), ('produtoComRotulos',produto_unico),
                         ('familiaComRotulos',familia_unica), ('item', integra and len(linhas)==1),
                         ('ordem',custo_ok)]:
            if ok:
                coberturas[nome].append(identificador)
    resumo = {'ordens':len(por_id), 'linhas':len(dados['itens']),
              'ordensPositivas':sum(o['liquido']>0 for o in por_id.values()), 'basePositiva':float(total)}
    for nome, ids in coberturas.items():
        vendas = sum(max(D(0),por_id[k]['liquido']) for k in ids)
        resumo[nome] = {'ordens': len(ids), 'ordensPositivas':sum(por_id[k]['liquido']>0 for k in ids),
                        'linhas':sum(len(grupos[k]) for k in ids), 'receitaPositiva':float(vendas),
                        'coberturaPct':float((100*vendas/total).quantize(D('0.01'),rounding=ROUND_HALF_UP)) if total else None}
    return {'mapa':mapa,'resumo':resumo}

def consolidar():
    corte = dia(Path("corte.txt").read_text(encoding="utf-8").strip())
    hoje = dt.datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat()
    verificar(INICIO <= corte <= hoje, "Corte comercial fora do intervalo")
    cache = ler("os", "aprovacao", corte)
    propostas = ler("orc", "data", corte)
    erp = ler("mubi", "data_aprovacao", corte)
    por_id = {str(x['id']):x for x in cache}
    normais=[r for r in erp if r['tipo']=='Normal']
    ativas=[r for r in normais if r['status']!='Cancelada']
    canceladas=[r for r in normais if r['status']=='Cancelada']
    verificar(bool(ativas) and {str(r['id']) for r in ativas} == {str(r['id']) for r in cache if r['tipo']=='Normal'},
              "OS vigentes diferentes entre o ERP e o Painel. Aguardar sincronização")
    verificar(len({str(r['sequencial_ordem']) for r in ativas}) == len(ativas), "Número de OS duplicado")
    parciais=[r for r in erp if r['tipo']=='Parcial']
    for key in {chave_os(r) for r in parciais}:
        pais=[r for r in ativas if chave_os(r)==key]
        partes=[r for r in parciais if chave_os(r)==key]
        verificar(len(pais)==1 and sum(cents(r['valor_total']) for r in partes)==cents(pais[0]['valor_total'])
                  and all(r['sequencial_ordem']==pais[0]['sequencial_ordem'] for r in partes),
                  "OS parcial sem correspondência integral")
    linhas,ordens,excluidas=[],[],[]
    for r in sorted(ativas,key=lambda r:(r['data_aprovacao'],r['id'])):
        o=por_id[str(r['id'])]
        c=dados_os(r)
        detalhe=list(itens(r,o,c))
        ordens.append(dict(resumo(c,len(o['itens'])),possuiAjuste=any(i['ajuste']for i in detalhe)))
        linhas.extend(detalhe)
    for r in canceladas:
        c=dados_os(r)
        excluidas.append(dict(resumo(c,len(r['itens'])),cancelamento=dia(r['data_cancelamento'])))
    orcamentos=montar_orcamentos(propostas,ativas)
    n_ajustes=sum(i['ajuste'] for i in linhas)
    dados=dict(
        data=corte,fonte='Mubisys · OS por aprovação e Painel Comercial · produtos e propostas',
        notas=[
            'Pedidos normais por aprovação. Sem canceladas, amostras, retrabalhos ou parciais já incluídas na OS principal.',
            'O desconto global é proporcional ao bruto de cada item, com acerto dos centavos pela maior sobra.',
            f'{n_ajustes} ordens têm valor sem produto vinculado. As quantidades não têm unidade confirmada.',
            'Custo da OS inclui matéria-prima, terceiros, tributos, comissão e fixos rateados. Estimativa comercial. Por item, apenas OS de item único conciliado.',
            'Datas de entrega e faturamento vêm da OS. O valor da OS não comprova o valor de uma nota fiscal.',
            'A identificação da vendedora usa o rótulo original do ERP, sem vínculo presumido com o RH.',
            'Orçamentos por cadastro, uma proposta por empresa, cliente e número. O custo da proposta não entra na venda.'
        ],itens=linhas,ordens=ordens,canceladas=excluidas,orcamentos=orcamentos,
        cobertura=dict(ate=corte,inicio=INICIO,ultimaAprovacao=max(x['data'] for x in ordens),
            porTipo=dict(Counter(x['tipo'] for x in erp)),itensSemVinculo=n_ajustes,
            custoPorItem=sum(x['custo'] is not None for x in linhas),
            custoPorOS=sum(x['custo'] is not None for x in ordens),
            propostasConsolidadas=len(propostas)-len(orcamentos)))
    # Releitura decimal para conferir os valores de cada ordem sem somas em ponto flutuante.
    decimal = json.loads(json.dumps(dados, allow_nan=False), parse_float=D)
    adicional = cobertura_por_dimensao(decimal)
    salvar("dados.json", dados)
    salvar("adicional.json", adicional)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        consolidar()
    except Divergencia as erro:
        raise SystemExit(str(erro)) from None
    except Exception:
        # Os retornos do ERP contêm dados privados. Nunca exibir linhas ou valores no CI.
        raise SystemExit("Falha ao validar as fontes comerciais. Conferir a coleta privada.") from None
