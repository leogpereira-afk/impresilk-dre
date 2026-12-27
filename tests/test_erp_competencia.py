"""Competência dos gastos. Conector simulado e títulos sintéticos."""
import datetime as dt
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import erp_competencia as C

HOJE = dt.date(2026, 12, 20)
INICIO, CORTE = "2025-11-01", HOJE.isoformat()


def titulo(**campos):
    return {"empresa": "Impresilk C. V. Ltda", "id": 1, "parcela": 0, "status": "Pendente",
            "compoe_dre": "Sim", "competencia": "202612", "data_despesa": "2026-11-28",
            "data_vencimento": "2027-01-03", "plano_contas": "2.3.1.1 - Parcelamento",
            "valor_titulo": "10.15", "descricao": "Sigiloso", "fornecedor": "Sigiloso",
            **campos}


def resposta(*itens):
    return {"ok": True, "total": len(itens), "itens": list(itens)}


class Competencia(unittest.TestCase):
    def test_excecao_do_plano_privado_preserva_origem_e_oculta_beneficiario(self):
        salario = titulo(id=2, plano_contas="2.1.4-Salários da equipe", descricao="AMIL TESTE UM")
        plano = titulo(id=3, plano_contas="2.11.1.4-Plano de saúde · Teste Um")
        for ts in [[salario, plano],[plano, salario]]:
            linhas = C.consolidar(ts, INICIO, CORTE)[0]["linhas"]
            self.assertEqual({l["codigo"] for l in linhas}, {"2.14.1.4"})
            self.assertEqual({l["origem"] for l in linhas}, {"2.1.4","2.11.1.4"})
            self.assertNotIn("Teste Um", str(linhas))

    def test_duas_grafias_da_universo_representam_a_mesma_empresa(self):
        atual = titulo(empresa="Universo C. V. Ltda")
        anterior = titulo(empresa="Universo C. V Ltda")
        excluir = titulo(empresa="Universo Holding")
        for lote in ([atual], [atual, anterior, excluir]):
            linha = C.consolidar(lote, INICIO, CORTE)[0]["linhas"][0]
            self.assertEqual((linha["n"],linha["centavos"]), (1,1015))

    def test_reconhece_pelo_mes_do_erp_e_soma_titulo_uma_vez_por_empresa_e_parcela(self):
        t = titulo()
        pago = titulo(status="Pago", valor_pagamento=4, pagamentos=[{"valor": 4}])
        outra = titulo(empresa="Universo C. V Ltda", valor_titulo="0.015")
        parcela = titulo(parcela=1, valor_titulo=0, status="Inadimplente")
        ignorar = [titulo(empresa="Outra empresa"), titulo(id=2, compoe_dre="Não"),
                   titulo(id=3, status="CANCELADO"), titulo(id=4, competencia="202701"),
                   titulo(id=5, competencia="202510")]
        meses = C.consolidar([t, pago, outra, parcela, *ignorar], INICIO, CORTE)
        self.assertEqual(meses, [{"mes": "2026-12", "desde": INICIO, "ate": CORTE, "linhas": [
            {"codigo": "2.4.1.1", "origem": "2.3.1.1", "nome": "Parcelamento", "n": 3,
             "centavos": 1017, "pendente": False}]}])

    def test_pendencias_separam_falta_de_competencia_sem_usar_pagamento(self):
        invalidos = ["0", "000000", "202613", "202600", None, 202611, "2026-11"]
        titulos = [titulo(id=i+2, competencia=v) for i, v in enumerate(invalidos)]
        titulos += [titulo(competencia="202611"), titulo(id=10, competencia="0", data_despesa=None,
                                                           data_vencimento="2026-12-01", valor_pagamento=999)]
        nov, dez = C.consolidar(titulos, INICIO, CORTE)
        self.assertEqual(nov["mes"], "2026-11")
        self.assertEqual([(l["pendente"], l["n"], l["centavos"]) for l in nov["linhas"]],
                         [(False, 1, 1015), (True, len(invalidos), 1015 * len(invalidos))])
        self.assertEqual(dez["mes"], "2026-12")
        self.assertTrue(dez["linhas"][0]["pendente"])
        self.assertEqual(dez["linhas"][0]["centavos"], 1015)

    def test_preserva_plano_original_mesmo_se_o_codigo_gerencial_coincidir(self):
        planos = ["2.13.1 - Crédito", "2.13.2 - Empréstimo", "2.13.1 - Outro nome",
                  "2 - Despesas", "Sigiloso"]
        titulos = [titulo(id=i, plano_contas=p) for i, p in enumerate(planos)]
        mes, = C.consolidar(titulos, INICIO, CORTE)
        self.assertEqual([(l["origem"], l["codigo"], l["nome"]) for l in mes["linhas"]], [
            ("", "2.99", "Sem plano de contas"), ("2", "2.99", "Despesas"),
            ("2.13.1", "2.13.7.1", "Crédito"), ("2.13.1", "2.13.7.1", "Outro nome"),
            ("2.13.2", "2.13.7.1", "Empréstimo")])
        self.assertNotIn("Sigiloso", json.dumps(mes))

    def test_contas_com_dados_privados_recebem_rotulos_pela_natureza(self):
        planos = {"2.11.1.3": "Movimentação de sócios", "2.11.3": "Dívida",
                  "2.11.3.4.1": "Investimento", "2.4.1": "Ocupação e utilidades",
                  "2.4.2.1": "Ocupação e utilidades", "2.4.3.2": "Ocupação e utilidades",
                  "2.3.5.1": "Tributos e taxas", "2.13.5.1": "Dívida financeira"}
        titulos = [titulo(id=i, plano_contas=f"{c} - Sigiloso") for i, c in enumerate(planos)]
        mes, = C.consolidar(titulos, INICIO, CORTE)
        self.assertEqual({l["origem"]: l["nome"] for l in mes["linhas"]}, planos)
        self.assertNotIn("Sigiloso", json.dumps(mes))
        for privado in ["nome@teste.local", "Rua Exemplo", "000.000.000-00", "(00) 00000-0000"]:
            self.assertEqual(C._nome_conta("2.1.1", privado), "Conta reservada")

    def test_titulo_inconsistente_ou_ilegivel_interrompe(self):
        for mudanca in [dict(competencia="0"), dict(compoe_dre="Não"), dict(status="Cancelado"),
                        dict(plano_contas=None), dict(valor_titulo="10.16"), dict(data_despesa=None)]:
            with self.subTest(mudanca=mudanca), self.assertRaises(C.ColetaIncompleta):
                C.consolidar([titulo(), titulo(**mudanca)], INICIO, CORTE)
        for t in [None, {}, titulo(id=None), titulo(valor_titulo="NaN"), titulo(valor_titulo=-1),
                  titulo(plano_contas="1.1 - Receita"),
                  titulo(competencia="0", data_despesa=None, data_vencimento=None)]:
            with self.assertRaises(C.ColetaIncompleta):
                C.consolidar([t], INICIO, CORTE)
        self.assertEqual(C.consolidar([], INICIO, CORTE), [])


class Coleta(unittest.TestCase):
    def rodar(self, chamar, publicar="1", hoje=HOJE):
        self.log, self.pausas = [], []
        with patch.dict(os.environ, {"DRE_PUBLISH": publicar}):
            return C.main(hoje, chamar, self.pausas.append, self.log.append)

    def test_janela_com_margem_limite_exclusivo_e_gravacao_unica(self):
        def chamar(fn, dados):
            if fn == "dre-sync":
                return {"ok": True}
            ini = dados["datainicial"]
            return resposta(titulo(id=ini, competencia=ini[:7].replace("-", "")))
        conector = Mock(side_effect=chamar)
        meses = self.rodar(conector)
        self.assertEqual(len(meses), 13)
        self.assertEqual(meses[0]["mes"], "2025-12")
        self.assertEqual(meses[-1]["mes"], "2026-12")
        self.assertEqual(conector.call_count, 29)
        for i, c in enumerate(conector.call_args_list[:-1]):
            fn, d = c.args
            self.assertEqual(fn, "dre-financas")
            self.assertEqual((d["action"], d["recurso"], d["status"]), ("listar", "contas-pagar", "TODOS"))
            self.assertEqual(d["filtrodata"], ("EMISSAO", "VENCIMENTO")[i % 2])
            self.assertEqual(d["datainicial"], INICIO if i < 2 else conector.call_args_list[i-2].args[1]["datafinal"])
        self.assertEqual(conector.call_args_list[-2].args[1]["datafinal"], "2026-12-21")
        conector.assert_called_with("dre-sync", {"action": "competenciaColeta", "meses": meses})
        self.assertNotRegex(str(self.log), r"Sigiloso|Parcelamento|1015|10[.,]15")

    def test_simulacao_bissexto_e_repeticao_429_e_404(self):
        conector = Mock(side_effect=[C.previa.MubisysLimite(), C.previa.Mubisys404(),
                                     resposta(titulo(competencia="202402")), *[resposta()] * 27])
        meses = self.rodar(conector, publicar="", hoje=dt.date(2024, 2, 29))
        self.assertEqual(meses[0]["desde"], "2023-01-01")
        self.assertEqual(self.pausas[:2], [65, 31])
        self.assertEqual(conector.call_count, 30)
        self.assertTrue(all(c.args[0] == "dre-financas" for c in conector.call_args_list))
        self.assertEqual(conector.call_args.args[1]["datafinal"], "2024-03-01")

    def test_timeout_divide_a_janela_sem_lacuna(self):
        conector = Mock(side_effect=[C.previa.JanelaGrande(), resposta(titulo()), resposta(titulo()),
                                     *[resposta()] * 27, {"ok": True}])
        meses = self.rodar(conector)
        a, b = [c.args[1] for c in conector.call_args_list[1:3]]
        self.assertEqual(a["datainicial"], INICIO)
        self.assertEqual(a["datafinal"], b["datainicial"])
        self.assertEqual(b["datafinal"], "2025-12-01")
        self.assertEqual(meses[0]["linhas"][0]["n"], 1)

    def test_nunca_grava_se_a_ultima_janela_falhar_ou_divergir(self):
        for falha in [{"ok": True, "itens": [], "total": 1}, None, {"ok": True},
                      resposta(titulo(parcela=None)), resposta(titulo(compoe_dre=None)),
                      resposta(titulo(valor_titulo=100)), {"ok": False, "itens": []},
                      {"ok": True, "parcial": True, "itens": [titulo()]},
                      *[{"ok": True, "parcial": True, "diagnostico": {"motivo": "http", "http": http}}
                        for http in (429, 404)]]:
            conector = Mock(side_effect=[resposta(titulo()), *[resposta()] * 26, *[falha] * 3])
            with self.subTest(falha=falha), self.assertRaises(C.ColetaIncompleta):
                self.rodar(conector)
            self.assertTrue(all(c.args[0] == "dre-financas" for c in conector.call_args_list))

    def test_sem_meses_ou_sem_confirmacao_do_servidor(self):
        conector = Mock(return_value=resposta())
        with self.assertRaises(C.ColetaIncompleta):
            self.rodar(conector)
        self.assertEqual(conector.call_count, 28)
        with self.assertRaises(RuntimeError):
            self.rodar(Mock(side_effect=[*[resposta(titulo())] * 28, {"ok": False}]))


if __name__ == "__main__":
    unittest.main()
