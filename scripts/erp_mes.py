
"""Módulo financeiro: processa dados recebidos da origem autenticada."""
import json
import unicodedata
import re

def nivel(code):
    return code.count(".") + 1

def pai(code):
    return code.rsplit(".", 1)[0] if "." in code else None

def _acumular(folhas, nomes):
    """_acumular: processa dados recebidos da origem autenticada."""
    tot = {}
    for code, v in folhas.items():
        partes = code.split(".")
        for i in range(1, len(partes) + 1):
            c = ".".join(partes[:i])
            tot[c] = round(tot.get(c, 0.0) + v, 2)
    return [{"code": c, "name": nomes.get(c, c), "level": nivel(c),
             "parent": pai(c), "value": v} for c, v in sorted(tot.items())]

NOMES_BASE = {
    "1": "Receitas", "1.1": "Comunicação Visual", "1.1.1": "Produtos",
    "1.1.2": "Serviços", "1.2": "Portas/Painéis", "1.3": "Rendimentos",
    "1.4": "Empréstimos", "1.5": "Material Político", "1.6": "PDV",
    "1.1.98":"Recebimentos sem O.S. completa", "1.1.99":"Produtos aguardando classificação", "1.7":"Entradas a identificar",
    "2": "Despesas",
}

# Blocos que a leitura de caixa separa por PREFIXO de código (financeiro.js,
# resumo()). O que não cai em nenhum vira "pagamento operacional" -- por isso
# conta renomeada no ERP não pode ser remanejada para fora do bloco dela.
# tests/test_financas.py confere esta lista contra o financeiro.js.
BLOCOS_CAIXA = {
    "2.13.7.1.1": "parcelas de ativos", "2.13.7.1.2": "parcelas de ativos", "2.14.3.4": "parcelas de ativos",
    "2.13.7.1.3": "dívidas", "2.13.6": "dívidas", "2.17": "dívidas", "2.14.3": "dívidas",
    "2.14": "sócios", "2.16": "investimentos", "2.18": "transferências", "2.99": "pendentes de detalhamento",
    "1.1": "entradas operacionais", "1.2": "entradas operacionais", "1.5": "entradas operacionais", "1.6": "entradas operacionais",
    "1.3": "rendimentos", "1.4": "empréstimos recebidos", "1.7": "entradas a identificar",
}

def bloco_de(code):
    """Bloco de caixa mais profundo que contém o código, ou None."""
    dono = [b for b in BLOCOS_CAIXA if code == b or code.startswith(b + ".")]
    return max(dono, key=len) if dono else None

def natureza(code):
    b = bloco_de(code)
    if b:
        return BLOCOS_CAIXA[b]
    return "pagamentos operacionais" if code.startswith("2") else "outras entradas"

GALHOS = {"1.1.2": "1.1.2", "1.2": "1.2", "1.5": "1.5", "1.6": "1.6"}
PRIMEIRO_CODIGO = 51

DE_PARA_PLANO_NOVO = [

    ("2.13.5", "2.13.6"),
    ("2.13.3", "2.14.3.5"),
    ("2.13.4", "2.16"),
    ("2.13.2", "2.13.7.1"),
    ("2.13.1", "2.13.7.1"),

    ("2.11", "2.14"),
    ("2.10", "2.13"),
    ("2.9",  "2.12"),

    ("2.8",  "2.11"),
    ("2.7",  "2.8"),
    ("2.6",  "2.7"),
    ("2.5",  "2.6"),
    ("2.4",  "2.5"),
    ("2.3",  "2.4"),

]

DE_PARA_SUBCONTA = [
    ("2.1.12.1.4", "2.1.15.4"),
    ("2.1.12.1.5", "2.1.15.5"),
    ("2.2.4.5.1", "2.2.5.5.1"),
    ("2.2.7.2.1", "2.3.2.1"),
    ("2.1.11.1", "2.1.12.1"),
    ("2.1.11.2", "2.1.12.2"),
    ("2.1.11.3", "2.1.11.1"),
    ("2.1.11.4", "2.1.16"),
    ("2.1.11.6", "2.1.11.4"),
    ("2.1.11.7", "2.1.19"),
    ("2.1.15.1", "2.1.18"),
    ("2.1.18.1", "2.9.1"),
    ("2.1.18.2", "2.9.2"),

    ("2.13.4.1", "2.16.3"),

    ("2.2.7.1", "2.3.1"),
    ("2.8.1.1", "2.10.1.1"),
    ("2.8.1.2", "2.10.1.2"),
    ("2.8.1.3", "2.10.1.3"),
    ("2.8.1.5", "2.10.1.5"),
    ("2.8.9.1", "2.11.1"),
    ("2.8.9.3", "2.11.3"),
    ("2.8.9.4", "2.11.4"),
    ("2.1.11", "2.1.13"),
    ("2.1.12", "2.1.14"),
    ("2.1.14", "2.2.2"),
    ("2.2.2", "2.2.3"),
    ("2.2.5", "2.2.6"),
    ("2.2.6", "2.2.7"),
    ("2.8.2", "2.10.2"),
    ("2.8.3", "2.10.3"),
    ("2.8.4", "2.10.4"),
    ("2.8.7", "2.10.7"),
]

DE_PARA_FIXAS = [("2.4.1", "2.5.1"), ("2.4.3", "2.5.3")]

# Códigos reutilizados pelo Mubisys exigem a combinação de código e nome.
# O destino permanece no grupo gerencial usado nas fórmulas e comparativos.
ROTAS_REV5 = {
    "2.1.11": ("Uniformes da equipe", "2.1.13"),
    "2.1.12.1": ("FGTS mensal", "2.1.14.1"),
    "2.1.12.2": ("Empréstimos de trabalhadores", "2.1.14.2"),
    "2.1.12.3": ("FGTS rescisório", "2.1.14.3"),
    "2.1.13": ("INSS da folha", "2.1.27"),
    "2.1.15.1": ("Padaria e lanches da equipe", "2.1.18"),
    "2.1.18": ("Divulgação de vagas", "2.1.28"),
    "2.1.23": ("Comissão comercial", "2.1.23"),
    "2.3.1.1": ("DAS parcelado · Impresilk", "2.4.1.1"),
    "2.3.1.2": ("DAS da Impresilk", "2.4.1.2"),
    "2.3.1.3": ("DAS da Universo", "2.4.1.3"),
    "2.3.3.1": ("DARF · Impresilk", "2.4.3.1"),
    "2.3.3.2": ("DARF da Universo", "2.4.3.2"),
    "2.3.7": ("ISSQN por competência", "2.4.8"),
    "2.6.2.11": ("Combustível da frota · a ratear", "2.7.2.11"),
    "2.8.1.4": ("Materiais de apoio à viagem", "2.10.1.4"),
    "2.9.6.3": ("Outros insumos de pintura", "2.12.6.3"),
    "2.9.6.5": ("Verniz", "2.12.6.6"),
    "2.1.14": ("Adicionais e serviços da equipe", "2.1.26"),
    "2.1.14.1": ("Diárias de trabalho", "2.1.26.1"),
    "2.1.14.2": ("Empreitas da equipe interna", "2.1.26.2"),
    "2.1.14.3": ("Limpeza pela equipe", "2.1.26.3"),
    "2.1.14.4": ("Horas extras", "2.1.26.4"),
    "2.1.14.5": ("Comissão interna", "2.1.26.5"),
    "2.1.14.6": ("Bônus", "2.1.26.6"),
    "2.1.14.7": ("Incentivo por viagem a serviço", "2.1.26.7"),
    "2.2.2": ("Material de escritório", "2.2.3"),
    "2.2.3": ("Serviços avulsos de associações comerciais", "2.2.9"),
    "2.2.5": ("Manutenção predial", "2.2.10"),
    "2.2.5.1": ("Manutenção de câmeras", "2.2.10.1"),
    "2.2.5.2": ("Manutenção da rede de telefonia", "2.2.10.2"),
    "2.2.5.3": ("Manutenção elétrica predial", "2.2.10.3"),
    "2.2.5.4": ("Manutenção hidráulica predial", "2.2.10.4"),
    "2.2.5.5": ("Manutenção de ar-condicionado", "2.2.10.5"),
    "2.2.5.6": ("Manutenção da estrutura predial", "2.2.10.6"),
    "2.2.5.7": ("Manutenção de extintores", "2.2.10.7"),
    "2.2.6": ("Devoluções e reembolsos a clientes", "2.2.6"),
    "2.2.7": ("Mensalidades de associações", "2.2.7"),
    "2.10.1": ("Tarifas de cobrança por boleto", "2.13.1"),
    "2.10.2": ("Outras tarifas bancárias", "2.13.2"),
    "2.10.3": ("Tarifas de manutenção de contas bancárias", "2.13.3"),
    "2.10.4": ("Juros de antecipação de recebíveis", "2.13.4"),
    "2.10.5": ("Juros de cartão de crédito", "2.13.5"),
    "2.10.6": ("IOF em extrato bancário", "2.13.9"),
    "2.10.7": ("Pagamento de fatura de cartão", "2.99.1"),
    "2.10.8": ("Juros de empréstimos e financiamentos", "2.13.10"),
    "2.13.1": ("Investimentos", "2.16"),
    "2.13.1.1": ("Investimentos", "2.16.1"),
    "2.13.2": ("Credinor", "2.17.1"),
    "2.13.2.1": ("Pronampe", "2.17.1.1"),
    "2.13.2.2": ("Veicular", "2.13.7.1.2.1"),
    "2.13.3": ("Banco do Nordeste", "2.17.4"),
    "2.13.3.1": ("Parcelas de financiamento de máquinas", "2.13.7.1.1"),
    "2.13.3.2": ("Financiamento de veículo", "2.13.7.1.2"),
    "2.13.3.3": ("Parcelas de crédito para capital de giro", "2.13.7.1.3"),
    "2.13.4": ("Empréstimos com terceiros", "2.17.2"),
}
PUBLICIDADE_REV5 = (
    "Publicidade, comunicação e eventos",
    "Produção de conteúdo para redes sociais",
    "Panfletos", "Publicidade em rádio", "Serviços de agência publicitária",
    "Produção de vídeo publicitário", "Fotografia publicitária", "Meta", "Google",
    "Desenvolvimento de peças publicitárias", "Eventos promocionais",
    "Patrocínios", "Veiculação em outdoor", "Doações",
)
ROTAS_REV5.update({
    "2.12" + (f".{i}" if i else ""): (nome, "2.15" + (f".{i}" if i else ""))
    for i, nome in enumerate(PUBLICIDADE_REV5)
})
NOMES_REV5 = {
    "1.2": "Portas e painéis",
    "1.3": "Aluguéis e juros recebidos",
    "1.4": "Empréstimos e antecipações recebidos",
    "1.5": "Materiais de campanha política",
    "1.6": "Produtos de ponto de venda (PDV)",
    "1.7": "Entradas pendentes de identificação",
    "2.1": "Despesas com pessoal",
    "2.1.2": "Saúde e segurança do trabalho",
    "2.1.14": "FGTS e repasses em guia",
    "2.1.15": "Alimentação e confraternizações",
    "2.1.16": "Treinamentos",
    "2.1.17": "Convênios da equipe",
    "2.1.26": "Adicionais e serviços da equipe",
    "2.2": "Despesas administrativas",
    "2.2.10": "Manutenção predial",
    "2.4": "Impostos, taxas e guias",
    "2.5": "Ocupação, utilidades e tecnologia",
    "2.6": "Máquinas, equipamentos e ferramentas",
    "2.7": "Frota e veículos",
    "2.8": "Serviços de terceiros e comissões",
    "2.10": "Despesas de viagem",
    "2.11": "Serviços externos",
    "2.12": "Materiais e insumos de produção",
    "2.13": "Despesas bancárias e financiamentos",
    "2.13.6": "Liquidação de antecipações de recebíveis",
    "2.13.7": "Parcelas de financiamento de ativos e capital de giro",
    "2.13.7.1": "Parcelas por finalidade do financiamento",
    "2.13.7.1.2": "Financiamento de veículo",
    "2.14": "Movimentações de sócios e beneficiários",
    "2.15": "Publicidade, comunicação e eventos",
    "2.16": "Investimentos",
    "2.17": "Liquidação de empréstimos e financiamentos",
    "2.17.1": "Credinor",
    "2.99": "Saídas pendentes de detalhamento",
}

def normalizar_nome(nome):
    sem_acentos = unicodedata.normalize("NFD", str(nome or "").lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", sem_acentos)

def rota_rev5(c, nome):
    if c == "2.10.2" and normalizar_nome(nome) == "jurosmultaseoutrastarifasbancarias":
        return "2.13.2"
    esperado, destino = ROTAS_REV5.get(c, ("", None))
    if destino and normalizar_nome(nome) == normalizar_nome(esperado):
        return destino
    return None

def traduzir_plano(c, nome=""):
    """Traduz a conta do ERP para o código usado nas fórmulas gerenciais."""
    destino = rota_rev5(c, nome)
    if destino:
        return destino
    for novo, canon in DE_PARA_SUBCONTA + DE_PARA_FIXAS + DE_PARA_PLANO_NOVO:
        if c == novo or c.startswith(novo + "."):
            return canon + c[len(novo):]
    return c

def plano_saude_em_salarios(c, nome, texto, nomes):
    # A antiga descrição da operadora precisa corresponder exatamente ao
    # beneficiário da subconta privada. Nunca usar só o nome da pessoa.
    if c != "2.1.4" or normalizar_nome(nome) != "salariosdaequipe":
        return False
    alvo = normalizar_nome((nomes or {}).get("2.14.1.4") or "")
    if alvo.startswith("planodesaude"):
        alvo = "amil" + alvo[len("planodesaude"):]
    return (alvo.startswith("amil") and len(alvo) > 4
            and normalizar_nome(texto or "") == alvo)


def ajustar_conta(c, nome, texto, nomes=None):
    """ajustar_conta: processa dados recebidos da origem autenticada."""
    if plano_saude_em_salarios(c, nome, texto, nomes):
        return "2.14.1.4", nomes["2.14.1.4"], None
    t = str(texto or "").upper()
    destino = rota_rev5(c, nome)
    if destino == "2.99.1":
        return destino, nome, {
            "tipo": "fatura-cartao-sem-detalhamento", "conta": destino,
            "texto": "O ERP registrou o pagamento da fatura. Confira os itens da fatura para classificar as compras.",
        }
    if destino:
        if c == "2.13.2.2":
            nome = "Financiamento de veículo · Credinor"
        if destino != "2.13.5":
            return destino, nome, None
    if c.startswith("2."):
        c = traduzir_plano(c)

    if c.startswith("2.13.5") and ("AGUARDANDO" in t and "CART" in t):
        return "2.99", "Fatura de cartão (sem detalhamento)", {
            "tipo": "fatura-cartao-em-juros", "conta": c,
            "texto": "Fatura de cartão lançada em Juros Cartão ('aguardando lançamento'). "
                     "Não é juros — enquanto não for itemizada, infla o custo financeiro."}
    if c == "2.13.7.1":
        if "CAPITAL DE GIRO" in t or "GIRO" in t:
            return "2.13.7.1.3", "Capital de Giro", None
        if "SAVEIRO" in t or "VEICUL" in t:
            return "2.13.7.1.2", "Financiamento de Veículo", None
        if t.strip():
            return "2.13.7.1.1", "Financiamento de Máquinas", None

        return c, nome, {"tipo": "nordeste-sem-descricao", "conta": c,
                         "texto": "Parcela do Nordeste sem descrição — não dá para separar máquina/veículo/giro."}

    return c, nome, None

def pendencias_de_classificacao(pagar, receber, valor_janela, regras_privadas=None):
    """pendencias_de_classificacao: processa dados recebidos da origem autenticada."""
    out = []
    for t in pagar:
        d = (str(t.get("descricao") or "") + " " + str(t.get("origem") or "")).upper()
        pc = str(t.get("plano_contas") or "")
        c, _, nome = pc.partition("-")
        c = c.strip()
        gerencial = traduzir_plano(c, nome)

        for regra in (regras_privadas or {}).get("alertas", []):
            marcador = str(regra.get("contem") or "").upper()
            prefixo = str(regra.get("prefixo") or "")
            if marcador and prefixo and marcador in d and gerencial.startswith(prefixo):
                out.append({"tipo":regra["tipo"],"conta":c,"valor":round(valor_janela(t),2),"texto":regra["texto"]})

        forn = str(t.get("origem") or "").upper()
        if "CEMIG" in forn and not gerencial.startswith("2.5.3"):
            out.append({"tipo": "consumo-fora-do-galho", "conta": c,
                        "valor": round(valor_janela(t), 2),
                        "texto": f"Conta da CEMIG lançada em {pc[:34]} — fora do galho de energia. "
                                 f"O painel vai contar como outra coisa."})
        if ("COPASA" in forn or "SANEAMENTO" in forn) and not gerencial.startswith("2.5.1"):
            out.append({"tipo": "consumo-fora-do-galho", "conta": c,
                        "valor": round(valor_janela(t), 2),
                        "texto": f"Conta de água lançada em {pc[:34]} — fora do galho de água."})

    LOAN_WORDS = ("TERCEIRO", "CAPITAL DE GIRO", "PRONAMPE", "EMPRESTIMO",
                  "EMPRÉSTIMO", "CREDINOR", "NORDESTE")
    for t in pagar:
        pc = str(t.get("plano_contas") or "")
        c = pc.split("-")[0].strip()
        nome = pc.split("-", 1)[-1].upper() if "-" in pc else ""
        if c.startswith("2.16") and any(w in nome for w in LOAN_WORDS):
            out.append({"tipo": "dois-significados-216", "conta": c,
                        "valor": round(valor_janela(t), 2),
                        "texto": f"'{pc[:44]}' está em 2.16, que o painel conta como INVESTIMENTO "
                                 f"Pelo nome é empréstimo. "
                                 f"Reaponte o lançamento ou me avise para trocar a fórmula."})

    def _quem(t):
        forn = str(t.get("origem") or "").strip()
        if forn:
            return forn
        d = re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", str(t.get("descricao") or "").lower())
                   .encode("ascii", "ignore").decode())[:30]
        return (d + "|" + str(t.get("plano_contas") or "")[:20]) if d else ""

    vistos, quando = {}, {}
    for t in pagar:
        quem = _quem(t)
        if not quem:
            continue
        cad = str(t.get("data_cadastro") or "")[:13]
        for pg in (t.get("pagamentos") or []):
            dt = str(pg.get("data_pagamento") or pg.get("data_credito") or "")[:10]
            v = round(float(pg.get("valor") or 0), 2)
            if not v:
                continue
            vistos.setdefault((quem, v, dt), []).append((t.get("id"), cad))

    grupos, janelas = [], set()
    for chave, its in vistos.items():
        if len(its) > 1 and chave[1] >= 300:
            grupos.append((chave, its))
            cads = sorted({c for _, c in its})
            if len(cads) > 1:
                janelas.add(tuple(cads))

    for chave, its in vistos.items():
        if len(its) > 1 and chave[1] < 300:
            par = [x for x in its
                   if any(x[1] in j and any(y[1] in j and y[0] != x[0] for y in its) for j in janelas)]
            if len(par) > 1:
                grupos.append((chave, par))

    for (quem, v, dt), its in grupos:
        ids = [i for i, _ in its]
        cads = sorted({c for _, c in its})
        lote = f" — redigitado em {cads[-1][8:10]}/{cads[-1][5:7]} {cads[-1][11:13]}h" if len(cads) > 1 else ""
        out.append({"tipo": "possivel-duplicidade", "conta": "", "valor": round(v * (len(ids) - 1), 2),
                    "texto": f"{quem.split('|')[0][:30]} — R$ {v:,.2f} pago {len(ids)}x em {dt[8:10]}/{dt[5:7]}"
                             f"{lote} (títulos {', '.join(str(i) for i in ids)}). Conferir se não foi pago em duplicidade."})
    return out

def galho_do_produto(nome, mapa_conta):
    conta = mapa_conta.get(nome, "")
    if not conta: return "1.1.99"
    for pref, galho in GALHOS.items():
        if conta == pref or conta.startswith(pref + "."):
            return galho
    return "1.1.1"

def codigos_estaveis(por_produto, registro_codigos, mapa_conta):
    """codigos_estaveis: processa dados recebidos da origem autenticada."""
    reg = dict(registro_codigos or {})
    for nome in por_produto:
        if nome in mapa_conta and str(reg.get(nome, "")).startswith("1.1.99."):
            del reg[nome]
    usados = {g: set() for g in set(list(GALHOS.values()) + ["1.1.1"])}
    for nome, code in reg.items():
        g = code.rsplit(".", 1)[0]
        usados.setdefault(g, set()).add(int(code.rsplit(".", 1)[1]))
    for nome in sorted(por_produto):
        if nome in reg:
            continue
        g = galho_do_produto(nome, mapa_conta)
        n = PRIMEIRO_CODIGO
        while n in usados.setdefault(g, set()):
            n += 1
        usados[g].add(n)
        reg[nome] = f"{g}.{n}"
    return reg

RENOMES = {}  # Renomes aprovados vêm da configuração privada.

def _renome_conhecido(c, nome, regras_privadas=None):
    """_renome_conhecido: processa dados recebidos da origem autenticada."""
    return any(_texto_igual(a, nome) for a in (regras_privadas or {}).get("renomes",RENOMES).get(c, ()))

def _texto_igual(a, b):
    """_texto_igual: processa dados recebidos da origem autenticada."""
    x, y = normalizar_nome(a), normalizar_nome(b)
    if not x or not y:
        return True
    if x == y:
        return True
    menor, maior = (x, y) if len(x) <= len(y) else (y, x)
    return len(menor) >= 5 and menor in maior

def montar(label, receber, pagar, por_produto, valor_janela, codigo,
           registro_codigos=None, mapa_conta=None, nomes_conhecidos=None,
           registro_remanejadas=None, regras_privadas=None):
    """montar: processa dados recebidos da origem autenticada."""
    folhas = {}
    trilha = []
    def vincular(t, natureza, c):
        if t.get("id") is not None:
            trilha.append({"natureza":natureza,"tituloId":str(t["id"]),"empresa":str(t.get("empresa") or t.get("empresa_id") or "Não informada"),"contaGerencial":c,"valor":round(valor_janela(t),2)})
    nomes = dict(nomes_conhecidos or {})
    nomes.update(NOMES_BASE)

    reman = dict(registro_remanejadas or {})
    _chave = lambda p, n: f"{p}|{re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFD', str(n or '').lower()).encode('ascii', 'ignore').decode())}"

    def sem_colisao(c, nome):
        """sem_colisao: processa dados recebidos da origem autenticada."""

        partes = c.split(".")
        for i in range(len(partes) - 1, 1, -1):
            base = ".".join(partes[:i])
            if base in remanejadas and remanejadas[base] != base:
                return remanejadas[base] + c[len(base):]
        antigo = nomes_conhecidos.get(c) if nomes_conhecidos else None
        if not antigo or not nome or _texto_igual(antigo, nome) or _renome_conhecido(c, nome, regras_privadas):
            return c
        p = pai(c) or "2"
        # O novo código fica DENTRO do bloco da conta original: "2.14" (sócios)
        # renomeada ia para "2.51" e virava pagamento operacional.
        b = bloco_de(c)
        if b and not (p == b or p.startswith(b + ".")):
            p = c
        k = _chave(p, nome)
        if k in reman:
            return reman[k]
        usados = {v for v in reman.values()}
        n = 50
        while True:
            n += 1
            novo = f"{p}.{n}"
            if novo not in nomes and novo not in folhas and novo not in usados:
                reman[k] = novo
                return novo

    pendencias = pendencias_de_classificacao(pagar, receber, valor_janela, regras_privadas)

    remanejadas = {}
    vistos_cod = {}
    rotas_confirmadas = set()
    for t in pagar:
        c0, n0 = codigo(t.get("plano_contas"))
        if not c0:
            c0, n0 = "2", "Despesas"
        if c0 == "2":
            c0, n0 = "2.99", "Fatura de cartão (sem detalhamento)"
        destino = rota_rev5(c0, n0)
        if destino:
            rotas_confirmadas.add(destino)
        c0, n0, _ = ajustar_conta(c0, n0, t.get("descricao"), nomes_conhecidos)
        # A ordem de chegada dos títulos não pode determinar qual nome ganha.
        # Duas naturezas com o mesmo destino exigem um vínculo explícito.
        existente = vistos_cod.setdefault(c0, n0)
        if c0 != "2.99" and normalizar_nome(existente) != normalizar_nome(n0):
            raise ValueError("Contas com nomes distintos no mesmo destino gerencial: " + c0)
    if rotas_confirmadas:
        nomes.update(NOMES_REV5)
    for c0 in sorted(vistos_cod, key=lambda x: (x.count("."), x)):
        # O grupo reservado a saídas sem detalhamento é criado na DRE.
        # O rótulo do mês anterior não é um renome feito no Mubisys.
        remanejadas[c0] = c0 if c0 == "2.99" or c0 in rotas_confirmadas else sem_colisao(c0, vistos_cod[c0])

    for t in pagar:
        c, nome = codigo(t.get("plano_contas"))
        if not c:
            c, nome = "2", "Despesas"

        if c == "2":
            c, nome = "2.99", "Fatura de cartão (sem detalhamento)"
        c, nome, pend = ajustar_conta(c, nome, t.get("descricao"), nomes_conhecidos)
        if pend:
            pend["valor"] = round(valor_janela(t), 2)
            pendencias.append(pend)
        c = remanejadas.get(c, c)
        if c != "2.99" or not rotas_confirmadas:
            nomes[c] = nome or nomes.get(c, c)
        folhas[c] = round(folhas.get(c, 0.0) + valor_janela(t), 2)
        vincular(t, "saida", c)

    # Conta separada por mudança de nome: o valor continua no bloco certo, mas
    # alguém precisa dizer se é a mesma conta com nome novo (registrar o renome)
    # ou outra conta que herdou o código.
    for novo in sorted({v for k, v in remanejadas.items() if v != k}):
        origem = next(k for k, v in remanejadas.items() if v == novo)
        antes = (nomes_conhecidos or {}).get(origem)
        pendencias.append({"tipo": "conta-renomeada-no-erp", "conta": novo, "valor": round(folhas.get(novo, 0.0), 2),
            "texto": f"No ERP, a conta {origem} aparece como “{nomes.get(novo, novo)}”"
                     + (f" (antes “{antes}”)" if antes and not _texto_igual(antes, nomes.get(novo)) else "") + f". O valor foi separado em {novo} e segue em "
                     f"{natureza(novo)}. Se for a mesma conta com nome novo, registre o renome."})

    for t in receber:
        if t.get("tipo") == "Receita operacional":
            continue
        c, nome = codigo(t.get("plano_contas"))
        if not c:
            c, nome = "1.7", "Entradas a identificar"
            pendencias.append({"tipo":"receita-sem-conta", "conta":c, "valor":round(valor_janela(t),2), "texto":"Entrada sem natureza identificada."})
        nomes.setdefault(c, nome)
        folhas[c] = round(folhas.get(c, 0.0) + valor_janela(t), 2)
        vincular(t, "entrada", c)

    # Grupo inteiro que o histórico nunca viu (ex.: "2.20"): o prefixo não diz
    # a natureza, e o padrão seria pagamento operacional em silêncio.
    if nomes_conhecidos:
        novos = {}
        for c, v in folhas.items():
            g = ".".join(c.split(".")[:2])
            if "." in g and g != "2.99" and g not in nomes_conhecidos and g not in NOMES_BASE and (not rotas_confirmadas or g not in NOMES_REV5):
                novos[g] = round(novos.get(g, 0.0) + v, 2)
        for g, v in sorted(novos.items()):
            pendencias.append({"tipo": "conta-nova-no-erp", "conta": g, "valor": v,
                "texto": f"Grupo novo no ERP: {g} “{nomes.get(g, g)}”. Pelo código ele entra em {natureza(g)}; "
                         "confirme se é isso antes de comparar meses."})

    sem_rateio = round(sum(valor_janela(t) for t in receber if t.get("tipo") == "Receita operacional") - sum(por_produto.values()), 2)
    if sem_rateio:
        folhas["1.1.98"] = sem_rateio
        nomes["1.1.98"] = "Recebimentos operacionais sem O.S. completa"
        pendencias.append({"tipo":"receita-sem-os", "conta":"1.1.98", "valor":sem_rateio,
                           "texto":"Valor recebido preservado; rateio aguarda todas as O.S."})
    for prod, v in por_produto.items():
        if prod not in (mapa_conta or {}) and not (re.fullmatch(r"1\.(?:1\.[12]|2|5|6)(?:\.\d+)+", str((registro_codigos or {}).get(prod, "")))):
            pendencias.append({"tipo":"produto-sem-categoria", "conta":"1.1.99", "valor":v,
                               "texto":f"Categoria do produto {prod} precisa de revisão."})

    reg = codigos_estaveis(por_produto, registro_codigos, mapa_conta or {})
    for prod, v in por_produto.items():
        c = reg[prod]
        nomes[c] = prod
        folhas[c] = round(folhas.get(c, 0.0) + v, 2)

    versao = "caixa-rev5-2" if rotas_confirmadas else "caixa-trilha-1"
    return ({"id": re.sub(r"[^\w]+", "_", label.strip()), "label": label,
             "company": "Impresilk + Universo", "basis": "Caixa gerencial · compõe DRE",
             "origem": "erp", "cells": _acumular(folhas, nomes),
             "pendencias": pendencias, "trilhaClassificacao":{"versao":versao,"titulos":trilha}}, reg, reman)
