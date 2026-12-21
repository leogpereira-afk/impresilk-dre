"""Confere por baixa, mês e título antes de divulgar qualquer valor da folha."""

from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP

VALORES = (
    'pagamento', 'financeiro', 'folha', 'outros', 'estorno', 'pendente', 'terceiros',
    'pessoalFinanceiro', 'pessoalDireto', 'pessoalForaExtratoDireto', 'diretoOutrasLinhas',
)
QUANTIDADES = (
    'baixasRH', 'baixasFinanceiro', 'conciliadasNoErp', 'pendentes', 'baixasTerceiros',
    'aConferir', 'osFinalizadasPCP', 'baixasPessoal', 'baixasPessoalDiretas',
    'baixasPessoalForaExtratoDireto', 'baixasDiretasOutrasLinhas',
)
DIRETOS = {'folha', 'outros', 'estorno'}


def cents(v):
    return int((Decimal(str(v)) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def conferir(condicao):
    if not condicao:
        raise ValueError('Conciliação inconsistente entre RH, financeiro e PCP')


def quantificar(m):
    return {**{k: m[k] for k in QUANTIDADES}, **{k: m[k] / 100 for k in VALORES}}


def verificar(rh, fin):
    conferir(rh['data'] == fin['data'])
    pessoas = {p['id'] for p in rh['pessoas']}
    conferir(len(pessoas) == len(rh['pessoas']))
    conferir(all(not {'chave', 'referencia', 'cpf'}.intersection(p) for p in rh['pessoas']))
    titulos = {t['id']: t for t in fin['pagar']}
    conferir(len(titulos) == len(fin['pagar']))
    recorte = {t['id'] for t in rh['pagamentos'] if t['tipo'] in DIRETOS}
    baixas = {}
    for t in fin['pagar']:
        for b in t['pagamentos']:
            bid = 'mubi-' + str(b['id'])
            conferir(bid not in baixas)
            baixas[bid] = (t, b)

    meses = defaultdict(Counter)
    nomes = defaultdict(set)
    # Consolidar a base financeira independentemente das somas do extrato.
    for bid, (t, b) in baixas.items():
        if not '2026-01-01' <= b['data'] <= rh['data']:
            continue
        m = meses[b['data'][:7]]
        if t.get('linha') == 'pessoal':
            m['baixasPessoal'] += 1
            m['pessoalFinanceiro'] += cents(b['valor'])
            if bid in recorte:
                m['baixasPessoalDiretas'] += 1
                m['pessoalDireto'] += cents(b['valor'])
            else:
                m['baixasPessoalForaExtratoDireto'] += 1
                m['pessoalForaExtratoDireto'] += cents(b['valor'])
        elif bid in recorte:
            m['baixasDiretasOutrasLinhas'] += 1
            m['diretoOutrasLinhas'] += cents(b['valor'])
        if bid in recorte:
            m['baixasFinanceiro'] += 1
            m['financeiro'] += cents(b['valor'])

    vistos = set()
    for x in rh['pagamentos']:
        conferir(x['pessoaId'] in pessoas and x['id'] not in vistos)
        vistos.add(x['id'])
        m = meses[x['data'][:7]]
        if x['tipo'] == 'pendente':
            t = titulos[x['documento']]
            conferir(t['vencimento'] == x['data'] and cents(x['valor']) == cents(t['saldo']) > 0)
            m['pendentes'] += 1
            m['pendente'] += cents(x['valor'])
            continue
        t, b = baixas[x['id']]
        conferir(x['data'] == b['data'] and x['data'] <= rh['data'])
        conferir(x['documento'] == t['id'] and t['empresa'].strip().lower().startswith(x['empresa'].lower()))
        conferir(cents(x['valor']) == cents(b['valor']))
        if x['tipo'] == 'terceiro':
            m['baixasTerceiros'] += 1
            m['terceiros'] += cents(x['valor'])
            continue
        conferir(x['tipo'] in DIRETOS and (x['tipo'] == 'estorno') == (x['valor'] < 0))
        nomes[x['data'][:7]].add(x['pessoaId'])
        m['baixasRH'] += 1
        m['pagamento'] += cents(x['valor'])
        m[x['tipo']] += cents(x['valor'])
        if x.get('conciliado'):
            m['conciliadasNoErp'] += 1

    for x in rh['aConferir']:
        meses[x['data'][:7]]['aConferir'] += 1
    custos = set()
    for x in rh['custos']:
        conferir(x['pessoaId'] in pessoas and x['documento'] in titulos and x['documento'] not in custos)
        custos.add(x['documento'])
    osids = set()
    for x in rh['entregas']:
        conferir(x['id'] not in osids and x['pessoaIds'] and set(x['pessoaIds']) <= pessoas)
        conferir(len(x['pessoaIds']) == len(set(x['pessoaIds'])) <= x['tamanhoEquipe'])
        osids.add(x['id'])
        meses[x['data'][:7]]['osFinalizadasPCP'] += 1

    linhas, acumulado = [], Counter()
    for mes, m in sorted(meses.items()):
        conferir(m['pagamento'] == m['folha'] + m['outros'] + m['estorno'])
        conferir(m['baixasRH'] == m['baixasFinanceiro'])
        conferir(m['baixasPessoal'] == m['baixasPessoalDiretas'] + m['baixasPessoalForaExtratoDireto'])
        conferir(m['baixasRH'] == m['baixasPessoalDiretas'] + m['baixasDiretasOutrasLinhas'])
        conferir(m['pessoalFinanceiro'] == m['pessoalDireto'] + m['pessoalForaExtratoDireto'])
        conferir(m['pagamento'] == m['pessoalDireto'] + m['diretoOutrasLinhas'] == m['financeiro'])
        linhas.append(dict(mes=mes, pessoasComBaixa=len(nomes[mes]),
                           diferenca=(m['pagamento'] - m['financeiro']) / 100, **quantificar(m)))
        acumulado.update(m)
    totais = quantificar(acumulado)
    totais['diferenca'] = (acumulado['pagamento'] - acumulado['financeiro']) / 100
    return dict(data=rh['data'],
                criterio='Conferência das baixas diretas identificadas por ID de pagamento no financeiro e no RH. A diferença não mede a cobertura da folha nem comprova o extrato bancário.',
                ponte='A linha de pessoal inclui terceiros e lançamentos sem atribuição. Some os repasses diretos das outras linhas apenas ao total recebido. Não adicione a folha à DRE de novo.',
                meses=linhas, totais=totais)
