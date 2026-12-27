"""Baixas de antecipação. Apenas títulos sintéticos, sem conexão ao servidor."""
import datetime
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import erp_previa as p

INICIO, FIM = "2026-03-01", "2026-03-31"


def baixa(i, valor, dia=INICIO, **dados):
    return dict(id=i, valor=valor, data_pagamento=dia, **dados)


def titulo(i, plano, *pgs, incluir="Sim"):
    return dict(id=i, plano_contas=plano, empresa="Teste", compoe_dre=incluir,
                descricao="Reservado", origem="Reservado", status="Pago",
                valor_pagamento=9999, pagamentos=list(pgs))


class Antecipacoes(unittest.TestCase):
    def test_periodo_identificadores_minimos_centavos_e_duplicidade(self):
        t = titulo(10, "1.4.3.1 - Antecipações · Reservado",
                   baixa(11, 2, "2026-02-28"), baixa(12, "4.565", conciliado="Sim", banco="Reservado"),
                   baixa(13, "4.56", FIM, conciliado="Não"), baixa(14, 2, "2026-04-01"))
        lote = p.antecipacoes_do_mes([t, t], [], INICIO, FIM)
        self.assertEqual(lote, {"versao": 1, "movimentos": [
            dict(tipo="entrada", conta="1.4.3.1", titulo="10", baixa="12", dia=INICIO,
                 centavos=457, incluido=True, conciliado=True, empresa="Teste"),
            dict(tipo="entrada", conta="1.4.3.1", titulo="10", baixa="13", dia=FIM,
                 centavos=456, incluido=True, conciliado=False, empresa="Teste")]})
        with self.assertRaises(ValueError):
            p.antecipacoes_do_mes([t, titulo(10, t["plano_contas"], baixa(12, 20))], [], INICIO, FIM)

    def test_somente_contas_de_origem_compativeis_com_o_lado_e_nome(self):
        entrada = titulo(10, "1.4.3 - Antecipação de recebíveis", baixa(1, 90))
        pagamento = titulo(10, "2.13.5 - Liquidação de recebíveis", baixa(1, 50))
        juros = titulo(20, "2.10.4 - Juros de antecipação de recebíveis", baixa(2, 5))
        invalidos = [titulo(30+i, nome, baixa(30+i, 111)) for i, nome in enumerate([
            "1.4.30 - Antecipações", "1.4.3.1 - Empréstimo", "2.13.50 - Liquidação de recebíveis",
            "2.13.5 - Juros de cartão de crédito", "2.13.6 - Liquidação de recebíveis",
            "2.10.4 - Juros de cartão", "2.13.4 - Juros de antecipação de recebíveis"])]
        mov = p.antecipacoes_do_mes([entrada, pagamento, juros] + invalidos,
                                    [entrada, pagamento, juros] + invalidos, INICIO, FIM)["movimentos"]
        self.assertEqual([(m["tipo"], m["centavos"]) for m in mov],
                         [("entrada", 9000), ("liquidacao", 5000), ("juros", 500)])
        self.assertIsNone(mov[2]["conciliado"])

    def test_fora_da_dre_separada_tambem_em_mes_compacto(self):
        receber = [titulo(1, "1.4.3.2 - Antecipações · Canal", baixa(2, 60))]
        pagar = [titulo(3, "2.13.5.2 - Liquidação de recebíveis · Canal", baixa(4, 20)),
                 titulo(5, "2.13.5.2 - Liquidação de recebíveis · Canal", baixa(6, 30), incluir="Não")]
        cfg = {"ok": True, "cfg": {"regras": {"classificacaoPrivada": {"versao": 1}}}}
        for compacta in ("0", "1"):
            with patch.object(p, "call", side_effect=[cfg, {"ok": True}]) as api, \
                 patch.object(p, "coletar", side_effect=[pagar, receber]), \
                 patch.object(p, "buscar_os", return_value={}), patch("builtins.print"), \
                 patch.dict(p.os.environ, {"DRE_PUBLISH": "1", "DRE_SEM_TRILHA": compacta}):
                p.processar(datetime.date(2026, 3, 1), [])
            reg = api.call_args.args[1]["registro"]
            self.assertEqual("eventos" in reg, compacta == "0")
            self.assertEqual(reg["previaERP"]["totais"], {"receita": 60, "despesa": 20})
            self.assertEqual([(m["centavos"], m["incluido"]) for m in reg["antecipacoes"]["movimentos"]],
                             [(6000, True), (2000, True), (3000, False)])
