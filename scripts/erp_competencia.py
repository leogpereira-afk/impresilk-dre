"""Prévia por competência dos títulos a pagar de Impresilk e Universo.

A consulta combina emissão e vencimento. Só a competência informada no ERP
reconhece um gasto. Sem ela o título fica em um grupo separado para revisão.
O primeiro mês de consulta é margem para títulos de competência posterior.
Não há gravação parcial, dados individuais no lote ou valores no log.
"""
import datetime as dt
import os
from pathlib import Path
import re
import sys
import time
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import erp_previa as previa
from erp_posicoes import ColetaIncompleta, cent, dia, janelas_mensais

EMPRESAS = {"impresilk c. v. ltda", "universo c. v ltda"}
UM_DIA = dt.timedelta(days=1)
# Algumas contas do ERP usam o nome do sócio ou o endereço da unidade
# como título da conta. No resumo, preservamos seus códigos e a natureza.
NOMES_RESERVADOS = {
    "2.14.3.4": "Investimento",
    "2.14.3": "Dívida",
    "2.14": "Movimentação de sócios",
    "2.5.1": "Ocupação e utilidades",
    "2.5.2": "Ocupação e utilidades",
    "2.5.3": "Ocupação e utilidades",
    "2.4.5": "Tributos e taxas",
    "2.13.6.1": "Dívida financeira",
}


def _nome_conta(codigo, nome):
    for raiz, rotulo in NOMES_RESERVADOS.items():
        if codigo == raiz or codigo.startswith(raiz + "."):
            return rotulo
    if len(nome) > 180 or re.search(r"[@<>\r\n]|(?:[0-9][.() /-]*){8,}|\b(?:rua|avenida|bairro)\b", nome, re.I):
        return "Conta reservada"
    return nome or "Sem plano de contas"


def _mes(titulo):
    comp = titulo.get("competencia")
    if isinstance(comp, str) and re.fullmatch(r"[0-9]{4}(0[1-9]|1[0-2])", comp) and comp[:4] != "0000":
        return comp[:4] + "-" + comp[4:], False
    referencia = dia(titulo.get("data_despesa")) or dia(titulo.get("data_vencimento"))
    if not referencia:
        raise ColetaIncompleta("Título sem competência nem data para revisão.")
    return referencia.isoformat()[:7], True


def consolidar(titulos, desde, ate):
    """Recebe datas ISO inclusivas. Em cada mês, desde/ate registram a janela consultada."""
    if not dia(desde) or not dia(ate) or desde > ate:
        raise ValueError("Janela de competência inválida.")
    vistos, meses, nomes = {}, {}, {}
    aceitos = []
    for t in titulos:
        if not isinstance(t, dict) or not isinstance(t.get("empresa"), str) or not t["empresa"].strip():
            raise ColetaIncompleta("Título sem empresa identificável.")
        empresa = t["empresa"].strip().casefold()
        # Mesmo emissor com e sem o último ponto no cadastro. Normalizar
        # antes de formar a chave evita contar título idêntico em duas consultas.
        if empresa == "universo c. v. ltda":
            empresa = "universo c. v ltda"
        if empresa not in EMPRESAS:
            continue
        if t.get("id") is None or not str(t["id"]).strip():
            raise ColetaIncompleta("Título sem identificador.")
        chave = (empresa, str(t["id"]).strip(), str(t.get("parcela", 0)))
        compoe = str(t.get("compoe_dre") or "").strip().casefold() == "sim"
        cancelado = str(t.get("status") or "").strip().casefold().startswith("cancel")
        # O pagamento pode mudar no intervalo entre consultas. Só comparar os
        # campos que afetam o reconhecimento do título e sua classificação.
        origem, nome = previa.codigo(t.get("plano_contas"))
        valor = cent(t.get("valor_titulo"))
        assinatura = (compoe, cancelado, t.get("competencia"), dia(t.get("data_despesa")),
                      dia(t.get("data_vencimento")), origem, nome, valor)
        if chave in vistos:
            if vistos[chave] != assinatura:
                raise ColetaIncompleta("Título alterado entre consultas.")
            continue
        vistos[chave] = assinatura
        if not compoe or cancelado:
            continue
        mes, pendente = _mes(t)
        if not desde[:7] <= mes <= ate[:7]:
            continue
        if valor is None or valor < 0:
            raise ColetaIncompleta("Título sem valor válido.")
        if origem and not re.fullmatch(r"2(?:\.[0-9]+)*", origem):
            raise ColetaIncompleta("Plano de contas incompatível com os gastos.")
        if origem == "2.11.1.4":
            nomes["2.14.1.4"] = nome
        aceitos.append((mes, pendente, origem, nome, valor, t.get("descricao")))
    for mes, pendente, origem, nome, valor, descricao in aceitos:
        codigo = previa.erp_mes.traduzir_plano(origem, nome) if origem not in ("", "2") else "2.99"
        if previa.erp_mes.plano_saude_em_salarios(origem, nome, descricao, nomes):
            codigo = "2.14.1.4"
        nome = _nome_conta(codigo, nome)
        linhas = meses.setdefault(mes, {})
        linha = linhas.setdefault((pendente, origem, nome), {
            "codigo": codigo, "origem": origem, "nome": nome,
            "n": 0, "centavos": 0, "pendente": pendente,
        })
        linha["n"] += 1
        linha["centavos"] += valor
    return [{"mes": mes, "desde": desde, "ate": ate,
             "linhas": [linhas[k] for k in sorted(linhas)]}
            for mes, linhas in sorted(meses.items())]


def _listar(inicio, fim, filtro, chamar, dormir):
    consulta = {
        "action": "listar", "recurso": "contas-pagar", "status": "TODOS",
        "filtrodata": filtro, "datainicial": inicio.isoformat(),
        "datafinal": (fim + UM_DIA).isoformat(),
    }
    for tentativa in range(3):
        try:
            resposta = chamar("dre-financas", consulta)
        except previa.MubisysLimite:
            http = 429
        except previa.Mubisys404:
            http = 404
        except previa.JanelaGrande as erro:
            http = erro.http
        else:
            diag = previa.diagnostico_janela(resposta)
            http = diag["http"]
            if (isinstance(resposta, dict) and resposta.get("ok") is True
                    and not resposta.get("parcial") and not resposta.get("diagnostico")):
                itens = resposta.get("itens")
                if isinstance(itens, list) and resposta.get("total", len(itens)) == len(itens):
                    for t in itens:
                        if not isinstance(t, dict) or t.get("parcela") is None or not t.get("status") or not t.get("compoe_dre"):
                            raise ColetaIncompleta("Resposta do ERP sem campos de controle.")
                    return itens
            if diag["motivo"] not in ("tempo-esgotado", "tempo-ou-rede", "orcamento-esgotado",
                                      "limite-de-paginas") and http not in (404, 429, 502, 504):
                break
        # Só o conector pode confirmar uma lista vazia. Um 404 persistente
        # não prova ausência de gastos e não autoriza substituir a prévia.
        if http in (429, 404):
            if tentativa < 2:
                dormir(65 if http == 429 else 31)
        elif inicio < fim:
            meio = inicio + (fim - inicio) // 2
            return (_listar(inicio, meio, filtro, chamar, dormir)
                    + _listar(meio + UM_DIA, fim, filtro, chamar, dormir))
        else:
            break
    raise ColetaIncompleta("Consulta de títulos incompleta. Prévia anterior preservada.")


def main(hoje=None, chamar=None, dormir=time.sleep, aviso=print):
    hoje = hoje or dt.datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    chamar = chamar or previa.call
    primeiro_mes = hoje.replace(year=hoje.year - 1, day=1)
    inicio = (primeiro_mes - UM_DIA).replace(day=1)

    def titulos():
        for a, b in janelas_mensais(inicio, hoje):
            for filtro in ("EMISSAO", "VENCIMENTO"):
                yield from _listar(a, b, filtro, chamar, dormir)
                dormir(2.1)

    meses = [m for m in consolidar(titulos(), inicio.isoformat(), hoje.isoformat())
             if m["mes"] >= primeiro_mes.isoformat()[:7]]
    if not meses:
        raise ColetaIncompleta("Nenhum mês com títulos. Prévia anterior preservada.")
    total = sum(linha["n"] for m in meses for linha in m["linhas"])
    pendentes = sum(linha["n"] for m in meses for linha in m["linhas"] if linha["pendente"])
    aviso(f"{len(meses)} meses, {total} títulos, {pendentes} pendentes de competência.")
    if os.environ.get("DRE_PUBLISH") == "1":
        resposta = chamar("dre-sync", {"action": "competenciaColeta", "meses": meses})
        if not isinstance(resposta, dict) or resposta.get("ok") is not True:
            raise RuntimeError("O servidor não confirmou a gravação da prévia.")
        aviso("Prévia por competência gravada.")
    else:
        aviso("Simulação concluída sem gravação.")
    return meses


if __name__ == "__main__":
    try:
        main()
    except ColetaIncompleta as erro:
        sys.exit(str(erro))
    except Exception:
        # A exceção do transporte pode conter trechos da resposta privada.
        sys.exit("Falha na consulta ou na confirmação da prévia por competência.")
