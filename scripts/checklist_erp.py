#!/usr/bin/env python3
"""Checklist geral pós-renumeração: entra nas entranhas e confere item a item.

Roda contra os dados CRUS do ERP (receber/pagar) e contra o mês gravado no
servidor. Cada bloco responde uma pergunta que já custou dinheiro errado.

Uso com receber_AAAA-MM.json, pagar_AAAA-MM.json e servidor.json privados:
    python3 scripts/checklist_erp.py 2026-07 --pasta /caminho/privado

Rodar SEMPRE que o plano de contas do Mubisys mudar — foi uma renumeração
silenciosa que pôs R$ 193.799,79 de dívida dentro de "Custos da Operação".
"""
import argparse, calendar, collections, importlib.util, json, re
from pathlib import Path

spec = importlib.util.spec_from_file_location("em", Path(__file__).resolve().parent / "erp_mes.py")
em = importlib.util.module_from_spec(spec); spec.loader.exec_module(em)

# Mês a conferir. Aceita "2026-07" na linha de comando.
#     python3 scripts/checklist_erp.py 2026-07
cli = argparse.ArgumentParser(description="Conferir a DRE contra o movimento de caixa do Mubisys.")
cli.add_argument("mes", nargs="?", default="2026-07", metavar="AAAA-MM")
cli.add_argument("--pasta", type=Path, default=Path(__file__).resolve().parent.parent)
args = cli.parse_args()
OUT, MES = args.pasta, args.mes
if not re.fullmatch(r'[0-9]{4}-(0[1-9]|1[0-2])', MES):
    cli.error("Use o mês no formato AAAA-MM.")
_ano, _m = map(int, MES.split('-'))
INI, FIM = f'{MES}-01', f'{MES}-{calendar.monthrange(_ano, _m)[1]:02d}'
def val(t):
    pgs = t.get('pagamentos') or []
    if pgs:
        return sum(float(p.get('valor') or 0) for p in pgs
                   if INI <= str(p.get('data_pagamento') or p.get('data_credito') or '')[:10] <= FIM)
    dia = str(t.get('data_pagamento') or t.get('data_credito') or '')[:10]
    if dia and not INI <= dia <= FIM:
        return 0.0
    return float(t.get('valor_pagamento') if t.get('valor_pagamento') not in (None, '') else t.get('valor_titulo') or 0)

def ler(nome):
    try:
        return json.loads((OUT / nome).read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        cli.error(f"Arquivo ausente ou inválido: {nome}.")

def titulos(lado):
    dados = ler(f"{lado}_{MES}.json")
    if isinstance(dados, dict):
        dados = dados.get("data", dados.get("itens"))
    if not isinstance(dados, list):
        cli.error(f"Lista de títulos inválida em {lado}.")
    return [t for t in dados if str(t.get('compoe_dre','')).strip().lower() == 'sim']

def conta(t):
    codigo, _, nome = str(t.get("plano_contas") or "").partition("-")
    return codigo.strip().rstrip("."), nome.strip()

def despesa(t):
    c, nome = conta(t)
    if not c or c == "2" or em.normalizar_nome(c) == "contanaoencontrada":
        return "2.99", "2.99"
    # A regra contextual também traduz. Ambas recebem o código original.
    gerencial = em.traduzir_plano(c, nome)
    ajustada, _, _ = em.ajustar_conta(c, nome, t.get("descricao"), nomes_dre)
    return gerencial, ajustada

srv = ler("servidor.json")
PT=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"]
def ordk(l):
    s=l.lower()
    for i,m in enumerate(PT):
        if s.startswith(m): return int(s.split('/')[1])*12+i
    return -1
regs = sorted(srv['itens'], key=lambda r: ordk(r['label']))
# O mês conferido é o do argumento, NÃO o último do servidor. Enquanto era
# regs[-1] o checklist passou a apontar para Ago/2026 (3 dias de lançamento)
# assim que o robô criou o mês novo, e acusava "todo centro zerou na virada".
_alvo = ordk(f"{PT[_m-1]}/{_ano}")
indices = [k for k, r in enumerate(regs) if ordk(r['label']) == _alvo]
if len(indices) != 1:
    cli.error(f"Mês {MES} ausente ou duplicado em servidor.json.")
_i = indices[0]
P, R = titulos("pagar"), titulos("receber")
nomes_dre = {c['code']: c.get('name', '') for r in regs for c in r['cells']}
contas = [(t, *despesa(t)) for t in P]
jul = {c['code']: c for c in regs[_i]['cells']}
print(f"conferindo {regs[_i]['label']} (origem {regs[_i].get('origem','?')}) "
      f"contra {regs[_i-1]['label'] if _i else '—'}\n")
v = lambda k: jul.get(k, {}).get('value', 0.0)

falhas, avisos = [], []
def ck(nome, ok, det=""):
    print(f"  {'✅' if ok else '❌'} {nome}" + (f"\n       {det}" if det else ""))
    if not ok: falhas.append(nome)
def av(nome, det=""):
    print(f"  ⚠️  {nome}" + (f"\n       {det}" if det else ""))
    avisos.append(nome)

print("═══ 1. TRADUÇÃO DO PLANO — nenhum código escapando ═══")
# todo código de despesa que o ERP usa tem que cair num galho canônico conhecido
CANON = {'2.1','2.2','2.3','2.4','2.5','2.6','2.7','2.8','2.9','2.10','2.11',
         '2.12','2.13','2.14','2.15','2.16','2.17','2.18','2.99'}
orfaos = collections.defaultdict(float)
for t, trad, _ in contas:
    pc = str(t.get('plano_contas') or '')
    galho = '.'.join(trad.split('.')[:2])
    if galho not in CANON:
        orfaos[f"{pc[:34]} → {trad}"] += val(t)
ck("todo código de despesa cai num galho canônico", not orfaos,
   "; ".join(f"{k} (R$ {x:,.2f})" for k, x in list(orfaos.items())[:4]))

print("\n═══ 2. RECEITA — o plano de receita mudou junto? ═══")
rec_codes = collections.defaultdict(float)
for t in R:
    c, _ = conta(t)
    if not c or em.normalizar_nome(c) == 'contanaoencontrada':
        c = '1.1' if t.get('tipo') == 'Receita operacional' else '1.7'
    rec_codes['.'.join(c.split('.')[:2])] += val(t)
print("     galhos de receita usados pelos títulos:")
for g, x in sorted(rec_codes.items()):
    print(f"       {g:<8} R$ {x:>11,.2f}")
inesperados = sorted(set(rec_codes) - {'1', *(f'1.{i}' for i in range(1, 8))})
ck("receita usa a raiz 1 ou os galhos conhecidos (1.1–1.7)", not inesperados, f"inesperados: {inesperados}")

print("\n═══ 3. BLOCOS DE CAIXA — conferência por natureza ═══")
# Mesmos blocos de financeiro.js:resumo. Só esperar valor onde houver baixa.
painel = {
    "dívidas": v('2.13.6') + v('2.14.3') - v('2.14.3.4') + v('2.13.7.1.3') + v('2.17'),
    "sócios": v('2.14') - v('2.14.3'),
    "parcelas de ativos": v('2.13.7.1.1') + v('2.13.7.1.2') + v('2.14.3.4'),
    "investimentos": v('2.16'),
    "transferências": v('2.18'),
    "pendentes de detalhamento": v('2.99'),
}
painel["pagamentos operacionais"] = v('2') - sum(painel.values())
erp = collections.defaultdict(int)
for t, _, ajustada in contas:
    erp[em.natureza(ajustada)] += round(val(t) * 100)
ck("receita confere com as baixas", sum(round(val(t) * 100) for t in R) == round(v('1') * 100))
ck("despesa confere com as baixas", sum(erp.values()) == round(v('2') * 100))
for grupo, total in painel.items():
    ck(grupo, round(total * 100) == erp[grupo], f"ERP {erp[grupo]/100:,.2f} · DRE {total:,.2f}")

print("\n═══ 4. O QUE EU PEDI PARA VOCÊ ARRUMAR ═══")
# 1.7 Entradas a Identificar
pix_prod = [t for t in R if str(t.get('plano_contas','')).startswith('1.1')
            and 'IDENTIFICA' in (str(t.get('descricao') or '')+str(t.get('despesa') or '')).upper()]
# o Leonardo decidiu em 01/08 manter os que já estavam lançados; a conta 1.7
# vale para os PRÓXIMOS. Aqui é informativo, não é falha.
if pix_prod:
    print(f"     (decisão do Leonardo) {len(pix_prod)} Pix antigos seguem em conta de produto: R$ {sum(map(val,pix_prod)):,.2f}")
usa17 = sum(val(t) for t in R if str(t.get('plano_contas','')).startswith('1.7'))
print(f"     1.7 Entradas a Identificar em uso: R$ {usa17:,.2f}")

# AMIL Pedro Henrique
# só o PLANO DE SAÚDE dele — salário e adiantamento do Pedro Henrique
# funcionário estão certos em Funcionários e não entram nesta regra
for t, _, canon in contas:
    if 'AMIL PEDRO HENRIQUE' not in str(t.get('descricao') or '').upper():
        continue
    pc = str(t.get('plano_contas'))
    correto = canon == '2.14.1' or canon.startswith('2.14.1.')
    ck("AMIL Pedro Henrique no grupo do Sr. Pedro (quem paga)", correto,
       f"está em {pc} → canônico {canon} "
       + ("(Arrendamento — certo)" if correto else "(conferir a classificação)"))

# Nordeste com descrição
nord = [(t, trad, ajustada) for t, trad, ajustada in contas
        if trad == '2.13.7.1' or trad.startswith('2.13.7.1.')]
sem_desc = [t for t, trad, _ in nord if trad == '2.13.7.1' and not str(t.get('descricao') or '').strip()]
ck("parcelas sem finalidade no código têm descrição para separação", not sem_desc,
   f"{len(sem_desc)} sem descrição")
split = collections.defaultdict(float)
for t, _, c in nord:
    split[c] += val(t)
print("     split do Nordeste:", " · ".join(f"{k}={x:,.2f}" for k, x in sorted(split.items())))

# Cemig por medidor
cemig = collections.defaultdict(float)
fora = {}
for t, trad, _ in contas:
    if 'CEMIG' in str(t.get('origem') or '').upper():
        k = str(t.get('plano_contas'))
        cemig[k] += val(t)
        if trad != '2.5.3' and not trad.startswith('2.5.3.'):
            fora[k] = cemig[k]
ck("toda conta da Cemig cai no galho de energia", not fora,
   "; ".join(f"{k} R$ {x:,.2f}" for k, x in fora.items()))
print(f"     Cemig total R$ {sum(cemig.values()):,.2f} em {len(cemig)} medidores · painel lê 2.5.3 = R$ {v('2.5.3'):,.2f}")

print("\n═══ 5. SÉRIE HISTÓRICA — continuidade por centro ═══")
jun = {c['code']: c for c in regs[_i - 1]['cells']} if _i and ordk(regs[_i - 1]['label']) == _alvo - 1 else {}
quebras = []
for code in ['2.1','2.2','2.4','2.5','2.6','2.7','2.8','2.11','2.12','2.13','2.14']:
    a = jun.get(code, {}).get('value', 0); b = jul.get(code, {}).get('value', 0)
    if a > 1000 and b == 0:
        quebras.append(f"{code} {jun.get(code,{}).get('name','')}: {a:,.2f} → 0")
if quebras:
    av("centros sem movimento após mês relevante", "; ".join(quebras))

print("\n═══ 6. FATURA DE CARTÃO / SEM QUEBRA ═══")
sem_quebra = v('2.99')
percentual = sem_quebra/v('2')*100 if v('2') else 0
print(f"     fatura de cartão sem detalhamento: R$ {sem_quebra:,.2f} "
      f"({percentual:.1f}% da despesa)")
if sem_quebra > v('2') * 0.02:
    av("fatura de cartão acima de 2% da despesa")

print("\n" + "═"*60)
print(f"RESULTADO: {len(falhas)} falha(s), {len(avisos)} aviso(s)")
for f in falhas: print("   ❌", f)
for a in avisos: print("   ⚠️ ", a)
if falhas:
    raise SystemExit(1)
