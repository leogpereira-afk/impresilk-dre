"""Gera o extrato privado em pasta temporária a partir do RH, do PCP e do ERP.

O arquivo input.json contém as quatro listas produzidas pelos SELECTs deste
diretório. O .sal corresponde ao valor aleatório da consulta de pessoas.
Documentos de identidade, resumos de comparação e textos livres do ERP nunca
são copiados para o painel, o repositório ou os registros da execução.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unicodedata
from zoneinfo import ZoneInfo

if __package__:
    from .validar import verificar
else:
    from validar import verificar

PRIMEIRO_DIA = '2026-01-01'
EMPRESAS = {'impresilk c. v. ltda': 'Impresilk', 'universo c. v ltda': 'Universo', 'universo c. v. ltda': 'Universo'}
PESSOA = ('id', 'nome', 'matricula', 'cargo', 'setor', 'gestor', 'situacao',
          'empresa', 'admissao', 'desligamento', 'atualizado')
ORDEM = ('id', 'numero', 'data', 'valor', 'retrabalho', 'entregaLancada',
         'pessoaIds', 'tamanhoEquipe')
RUBRICAS = {
    '2.1.4': 'Salário', '2.1.5': 'Adiantamento', '2.1.6': 'Férias', '2.1.7': '13º Salário',
    '2.1.8': 'Vale Transporte', '2.1.9': 'Rescisão', '2.1.14.1': 'Diária',
    '2.1.14.2': 'Freelancer (Empreita)', '2.1.14.3': 'Limpeza/Faxina',
    '2.1.14.4': 'Horas Extras', '2.1.14.5': 'Comissão', '2.1.14.6': 'Bônus',
    '2.1.14.7': 'Incentivo de Viagens', '2.1.23': 'Comissão',
    '2.8.9.1': 'Freelancer (Empreita)', '2.2.1.2.1': 'Limpeza/Faxina',
    '2.1.15.2': 'Refeição da equipe', '2.11.2.2': 'Transferência direta',
    '2.1.12.1': 'FGTS', '2.1.12.3': 'FGTS rescisório', '2.1.13': 'INSS',
    '2.1.16.2': 'Treinamentos', '2.11.1.1': 'Plano de Saúde', '2.11.2.4': 'Plano de Saúde',
}
FOLHA = {'Salário', 'Adiantamento', 'Férias', '13º Salário', 'Rescisão',
         'Horas Extras', 'Comissão', 'Bônus', 'Incentivo de Produtividade'}
TERCEIROS = {'Plano de Saúde', 'FGTS', 'FGTS rescisório', 'INSS', 'Treinamentos'}
EXTRAS = {'Arrendamento', 'Honorários adicionais'}
ROTULOS = set(RUBRICAS.values()) | FOLHA | TERCEIROS | EXTRAS | {'Outros', 'Alimentação'}
CHAVES = {'cpf', 'id', 'vinculo', 'titulo'}
ORIGENS = {'Colaborador', 'Usuario', 'Comissionado'}
CONTAS_FOLHA = {'2.1.4', '2.1.5', '2.1.6', '2.1.7', '2.1.9', '2.1.14.4', '2.1.14.5', '2.1.23'}


def texto_privado(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise ValueError('Entrada ausente ou sem proteção de acesso')
    return path.read_text(encoding='utf8')


def ler(path):
    return json.loads(texto_privado(path))


def gravar(path, obj):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', encoding='utf8',
                                     delete=False) as tmp:
        json.dump(obj, tmp, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    os.replace(tmp.name, path)


def centavos(v):
    return int((Decimal(str(v or 0)) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def data(v):
    try:
        return date.fromisoformat(str(v)[:10]).isoformat()
    except ValueError:
        return ''


def mes(v):
    v = str(v or '').replace('-', '')
    return v[:4] + '-' + v[4:] if re.fullmatch(r'20\d\d(0[1-9]|1[012])', v) else ''


def normal(v):
    ascii_text = unicodedata.normalize('NFKD', v or '').encode('ascii', 'ignore').decode()
    return ' '.join(ascii_text.upper().split())


def origem(t):
    # Não misturar IDs de tipos diferentes ou usar uma origem genérica como chave.
    if t.get('origem_tipo') not in ORIGENS:
        return None
    nome = re.sub('^COLAB *: *', '', normal(t.get('origem')))
    ident = str(t.get('origem_id') or '')
    if not ident.isdigit() or int(ident) <= 0 or not nome or re.fullmatch(
            r'COLABORADOR(ES)?|FUNCIONARIOS?|FOLHA( DE PAGAMENTO)?|PESSOAL|DIVERSOS|'
            r'EMPRESA|SALARIOS?|SEM CREDOR|SEM FORNECEDOR|NAO INFORMADO|N I', nome):
        return None
    return (t['origem_tipo'], ident)


def unicos(pessoas, campo):
    qtd = Counter(p.get(campo) for p in pessoas)
    return {p[campo]: p['id'] for p in pessoas if p.get(campo) and qtd[p[campo]] == 1}


def conta_e_rubrica(t, e):
    plano = (t.get('plano_contas') or '').split('-', 1)[0].strip()
    return plano, (e[6] if e else '') or RUBRICAS.get(plano, 'Outros')


def motivo_revisao(t, e, baixas):
    """A origem só pode confirmar outro título se passar pelas verificações do extrato."""
    plano, rubrica = conta_e_rubrica(t, e)
    if rubrica not in ROTULOS or (plano not in RUBRICAS and not (e and rubrica in EXTRAS)):
        return 'Natureza do repasse a validar'
    pago = normal(t['status']) == 'PAGO'
    trans = t.get('pagamentos') or []
    if ((pago and not trans)
            or any(not data(b.get('data_pagamento')) or not b.get('id')
                   or baixas[str(b['id'])] != 1 for b in trans)
            or (trans and sum(centavos(b['valor']) for b in trans) != centavos(t.get('valor_pagamento')))):
        return 'Baixa incompleta ou duplicada'
    if e and pago and (centavos(e[7]) != centavos(t.get('valor_pagamento'))
                       or e[5] and data(e[5]) != data(t.get('data_pagamento'))):
        return 'Data ou valor divergente do RH'
    return None


def vinculos(pessoas, erp, manual, titulos, sal, corte, baixas):
    """Conflitos geram revisão. Um nome nunca basta para aprovar um vínculo."""
    hashes = unicos(pessoas, 'chave')
    refs = unicos(pessoas, 'referencia')
    diretas = defaultdict(set)
    confirmado = defaultdict(set)
    declarado = defaultdict(set)
    rotulos = defaultdict(set)

    def chave(documento):
        return hashlib.sha256((sal + documento).encode()).hexdigest()

    for i, t in titulos.items():
        e = erp.get(i)
        if e and e[9] in CHAVES:
            diretas[i].add(e[1])
        if i in manual:
            diretas[i].add(manual[i])
        # O servidor já devolve o identificador protegido com o mesmo sal do
        # lote do RH. Só as capturas locais antigas precisam da transformação.
        if 'origem_chave' in t:
            documento = t['origem_chave']
            if documento:
                if not re.fullmatch(r'[a-fA-F0-9]{64}', documento):
                    raise ValueError('Identificador protegido inválido')
                documento = documento.lower()
        else:
            cpf = re.sub(r'\D', '', str(t.get('origem_cnpj') or ''))
            documento = chave(cpf) if len(cpf) == 11 else None
        if documento and documento in hashes:
            diretas[i].add(hashes[documento])
        if t.get('origem_tipo') == 'Colaborador':
            # Só aceitar o código de colaborador quando ele tem marcador explícito.
            txt = ' '.join(str(t.get(k) or '') for k in ('origem', 'descricao', 'despesa'))
            for a, b in re.findall(r'\b(?:ID|IDENT(?:IDADE)?)\s*[:#.-]?\s*(\d{6})\b|#(\d{6})\b', txt, re.I):
                ref = refs.get(chave(a or b))
                if ref:
                    diretas[i].add(ref)
        c = origem(t)
        if not c:
            continue
        # Para transferir o vínculo a outro título da mesma origem, o RH precisa
        # ter validado essa origem e só pode haver um titular em todo o período.
        if (e and e[9] in {'cpf', 'vinculo'} and e[8] == 'PAGO'
                and data(e[5]) and data(e[5]) <= corte and t['status'] == 'Pago'
                and not motivo_revisao(t, e, baixas)):
            confirmado[c].add(e[1])
        if e:
            declarado[c].add(e[1])
        declarado[c].update(diretas[i])
        rotulos[c].add(normal(t['origem']))
    validos = {c: next(iter(ids)) for c, ids in confirmado.items()
               if len(ids) == 1 and ids == declarado[c] and len(rotulos[c]) == 1}
    return diretas, validos


def financeiro(pasta, corte):
    titulos = {}
    for chave in ('pagar', 'pagar-baixas', 'pagar-vencido', 'pagar-emissao'):
        lote = ler(pasta / (chave + '.json'))
        linhas = lote['data']
        if (not isinstance(linhas, list) or int(lote['total']) != len(linhas)
                or int(lote.get('recebidos', lote['total'])) != len(linhas)
                or lote.get('corte', corte) != corte):
            raise ValueError('Contas a pagar incompletas')
        ids = set()
        for t in linhas:
            if t['empresa'].strip().lower() not in EMPRESAS:
                continue
            if EMPRESAS[t['empresa'].strip().lower()] == 'Universo':
                t = dict(t, empresa='Universo C. V. Ltda')
            tid = str(t['id'])
            if tid in ids or not tid.isdigit() or tid in titulos and titulos[tid] != t:
                raise ValueError('Divergência entre coletas financeiras')
            ids.add(tid)
            titulos[tid] = t
    if not titulos:
        raise ValueError('Nenhum título recebido')
    return titulos


def extrato(pessoas, eventos, manual, titulos, sal, corte):
    pes = {p['id']: p for p in pessoas}
    if not pes or len(pes) != len(pessoas) or not all(pes):
        raise ValueError('Fichas ausentes ou duplicadas')
    if any(p.get('empresa') and p['empresa'] not in EMPRESAS.values() for p in pessoas):
        raise ValueError('Vínculo fora da consolidação')
    erp = {e[2]: e for e in eventos if e[2]}
    if (not all(e[1] in pes for e in eventos) or not all(x in pes for x in manual.values())
            or len(erp) != sum(bool(e[2]) for e in eventos)
            or len({e[0] for e in eventos}) != len(eventos)):
        raise ValueError('Vínculo inconsistente ou evento repetido')

    baixas = Counter(str(b['id']) for t in titulos.values() for b in t['pagamentos'])
    diretas, validos = vinculos(pessoas, erp, manual, titulos, sal, corte, baixas)
    pagos, custos, fila = [], [], []
    fim_ano = corte[:4] + '-12-31'

    def revisar(i, dia, emp, motivo, valor, descricao):
        if PRIMEIRO_DIA <= dia <= fim_ano:
            fila.append(dict(id='rev-' + str(i), data=dia, empresa=emp, motivo=motivo,
                             valor=valor / 100, documento=str(i),
                             descricao=descricao if descricao in ROTULOS else 'Outros'))

    for i, t in titulos.items():
        e = erp.get(i)
        plano, rubrica = conta_e_rubrica(t, e)
        emp = EMPRESAS[t['empresa'].strip().lower()]
        ch = set(diretas[i])
        c = origem(t)
        if c in validos:
            ch.add(validos[c])
        if not (ch or e or plano in RUBRICAS and t.get('origem_tipo') in ORIGENS
                or plano in CONTAS_FOLHA):
            continue
        ident = next(iter(ch)) if len(ch) == 1 else None
        status = normal(t['status'])
        venc = data(t.get('data_vencimento'))
        dia = data(t.get('data_pagamento')) or venc
        total = centavos(t.get('valor_pagamento') if status == 'PAGO' else t.get('valor_titulo'))
        if status in ('CANCELADO', 'CANCELADA'):
            continue
        if not ident or ident not in pes or e and e[1] != ident:
            motivo = 'Vínculos divergentes' if ch else 'Sem identificador confirmado'
            revisar(i, dia, emp, motivo, total, rubrica)
            continue
        motivo = motivo_revisao(t, e, baixas)
        if motivo:
            revisar(i, dia, emp, motivo, total, rubrica)
            continue
        if status not in ('PAGO', 'PENDENTE', 'INADIMPLENTE', 'PARCIAL'):
            revisar(i, dia, emp, 'Situação a validar', total, rubrica)
            continue
        natureza = 'terceiro' if rubrica in TERCEIROS else 'folha' if rubrica in FOLHA else 'outros'
        if e and e[9] in CHAVES or i in manual:
            vinculo = 'Título validado pelo RH'
        elif diretas[i]:
            vinculo = 'Documento do favorecido'
        else:
            vinculo = 'ID de origem validado no RH'
        comp_rh = mes(e[3]) if e else ''
        comp_erp = mes(t.get('competencia'))
        meio = t.get('forma_pagamento') or 'Não informado'
        campos = dict(pessoaId=ident, competencia=comp_rh or comp_erp, competenciaErp=comp_erp,
                      fonteCompetencia='RH' if comp_rh else 'Mubisys' if comp_erp else '',
                      empresa=emp, descricao=rubrica, documento=i, meio='Pix' if normal(meio) == 'PIX' else meio,
                      vinculo=vinculo, conta=plano, origem='RH + Mubisys' if e else 'Mubisys · vínculo RH')
        for b in t.get('pagamentos') or []:
            dtb = data(b.get('data_pagamento'))
            valor = centavos(b['valor'])
            if not (PRIMEIRO_DIA <= dtb <= corte) or valor == 0:
                continue
            estorno = valor < 0 and normal(b.get('tipo')) in ('ESTORNO', 'ESTORNADO') and natureza != 'terceiro'
            if valor < 0 and not estorno:
                revisar(i, dtb, emp, 'Revisar sinal ou estorno', valor, rubrica)
                continue
            conciliado = normal(b.get('conciliado')) == 'SIM'
            pagos.append(dict(**campos, id='mubi-' + str(b['id']), data=dtb, tipo='estorno' if estorno else natureza,
                              valor=valor / 100, situacao='Conciliado no ERP' if conciliado else 'Baixa no ERP',
                              conciliado=conciliado))
        if status != 'PAGO' and PRIMEIRO_DIA <= venc <= fim_ano:
            saldo = centavos(t.get('valor_saldo'))
            if saldo > 0 and natureza != 'terceiro':
                pagos.append(dict(**campos, id='aberto-' + i, data=venc, tipo='pendente', valor=saldo / 100,
                                  situacao='Em atraso' if venc < corte else 'A vencer' if venc > corte else 'Vence hoje'))
        # Custos por competência do RH. O total do título entra uma única vez.
        if (PRIMEIRO_DIA[:7] <= comp_rh <= corte[:7] and e and plano.startswith('2.1.')
                and rubrica not in EXTRAS and status == 'PAGO' and dia <= corte):
            custos.append(dict(pessoaId=ident, empresa=emp, mes=comp_rh, valor=centavos(e[7]) / 100,
                               rubrica=rubrica, documento=i))
    for e in eventos:
        if not e[2] or e[2] not in titulos:
            revisar(e[2] or e[0], data(e[5]) or data(e[4]), 'Não confirmada',
                    'RH sem baixa correspondente no lote', centavos(e[7]), e[6])
    fichas = [{k: p.get(k) for k in PESSOA} for p in pessoas]
    for p in fichas:
        p['empresa'] = p['empresa'] or 'Não informada no RH'
        p['matricula'] = str(p['matricula'] or '')
    return dict(data=corte, fonte='RH Impresilk · Mubisys · Contas a pagar',
                pessoas=sorted(fichas, key=lambda p: normal(p['nome'])),
                pagamentos=sorted(pagos, key=lambda r: (r['data'], r['id'])), custos=custos,
                aConferir=sorted(fila, key=lambda r: (r['data'], r['id'])),
                notas=['Valores por data da baixa no Mubisys. A conciliação indicada é a do ERP, sem extrato bancário independente.',
                       'Custo parcial por competência do RH. Inclui rubricas conciliadas, sem estimar provisões ou encargos ausentes.',
                       'Equipe, cargo e gestor refletem o cadastro atual. A empresa pagadora vem do título.',
                       'Pagamentos sem vínculo confirmado ficam em A conferir. Ausência de baixa identificada não comprova falta de pagamento.'])


def gerar(pasta, contabilidade, corte=None):
    if any(p.is_symlink() or p.stat().st_mode & 0o077 for p in (pasta, contabilidade)):
        raise ValueError('Use pastas privadas para o RH e o financeiro')
    fin = ler(contabilidade / 'dados.json')
    corte = corte or fin['data']
    hoje = datetime.now(ZoneInfo('America/Sao_Paulo')).date().isoformat()
    if data(corte) != corte or not PRIMEIRO_DIA <= corte <= hoje or corte != fin['data']:
        raise ValueError('Corte inválido ou financeiro divergente')
    f = ler(pasta / 'input.json' if (pasta / 'input.json').is_file() else pasta / '.fontes.json')
    sal = texto_privado(pasta / '.sal').strip()
    if not re.fullmatch('[a-f0-9]{40,}', sal):
        raise ValueError('Parâmetro de conferência inválido')
    if any(not isinstance(f[k], list) for k in ('pessoas', 'vinculos', 'eventos', 'entregas')):
        raise ValueError('Fontes do RH inválidas')
    eventos = [r['e'] for r in f['eventos']]
    if not eventos or any(len(e) != 11 for e in eventos):
        raise ValueError('Lote de pagamentos inválido')
    manual = {r['titulo']: r['pessoa'] for r in f['vinculos']}
    if len(manual) != len(f['vinculos']):
        raise ValueError('Vínculo de título repetido')
    d = extrato(f['pessoas'], eventos, manual, financeiro(contabilidade, corte), sal, corte)
    d['entregas'] = [dict({k: x[k] for k in ORDEM}, origem='PCP', criterio='Finalização no PCP')
                     for x in f['entregas'] if PRIMEIRO_DIA <= x['data'] <= corte]
    d['notas'].append('Participação em OS finalizadas no PCP por vínculo de equipe com o RH. Valor integral da OS, sem rateio individual.')
    resumo = verificar(d, fin)
    gravar(pasta / 'resumo.json', resumo)
    gravar(pasta / 'dados.json', d)


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('--corte', default=os.environ.get('DRE_CORTE'))
    parser.add_argument('--financeiro', type=Path, default=Path.cwd().parent / 'financeiro')
    args = parser.parse_args()
    try:
        gerar(Path.cwd(), args.financeiro, args.corte)
    except Exception:
        # Exceções de JSON, conversão e indexação podem incluir campos pessoais.
        sys.exit('Falha na conferência das fontes privadas do RH. Lote descartado.')
    print('RH e PCP conferidos com as baixas financeiras.')
