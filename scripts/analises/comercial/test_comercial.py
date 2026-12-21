"""Cenários sintéticos para o coletor diário. Executar com python3 -B test_comercial.py."""
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import consolidar as motor
else:
    import consolidar as motor


class Hoje(dt.datetime):
    @classmethod
    def now(cls, tz=None):
        # 2 de janeiro em UTC ainda é 1 de janeiro em Brasília.
        return cls(2027, 1, 2, 1, tzinfo=dt.timezone.utc).astimezone(tz)


class ColetaComercial(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(pasta.name)
        relogio = patch.object(motor.dt, "datetime", Hoje)
        relogio.start()
        self.addCleanup(relogio.stop)
        Path("corte.txt").write_text("2027-01-01")
        self.registros = {"orc": [], "os": [], "mubi": []}
        for n, dia in enumerate(("2025-12-31", "2026-02-01", "2027-01-01", "2027-01-02"), 1):
            base = dict(id=str(n), numero=str(n), cid="1", vendedor="Equipe", empresa="Teste",
                        bruto=10, desconto=1.01, valor=8.99)
            self.registros["orc"].append(dict(base, data=dia, fim=dia, situacao="ganho", custo=3))
            self.registros["os"].append(dict(base, tipo="Normal", aprovacao=dia, itens=[
                dict(produto="Item", categoria="Grupo", quantidade=1, valorTotal=5, valorUnit=5),
                dict(produto="Item", categoria="Grupo", quantidade=1, valorTotal=5, valorUnit=5),
            ]))
            self.registros["mubi"].append(dict(
                id=n, cliente_id=1, empresa="Teste", cliente="Teste", vendedor="Equipe",
                tipo="Normal", status="Entregue", sequencial_ordem=n, sequencial_orcamento=n,
                data_aprovacao=dia, data_entregue=dia, data_faturamento=None,
                valor_total=10, valor_desconto=1.01, valor_custo=3, valor_fixo_rateado=1,
                valor_materia_prima=2, valor_tributos=0, valor_terceiros=0,
                valor_comissao_interna=0, valor_comissao_externa=0,
                itens=[dict(itens_agrupados=[dict(id=i, item="Item", produto_id=5) for i in (1, 2)])],
            ))

    def escrever(self):
        for nome, linhas in self.registros.items():
            Path(nome + ".ndjson").write_text("".join(json.dumps(x) + "\n" for x in linhas))

    def test_concilia_anos_e_centavos_ate_o_corte(self):
        self.escrever()
        motor.consolidar()
        for f in ("dados.json", "adicional.json"):
            self.assertEqual(Path(f).stat().st_mode & 0o077, 0)
        d = json.loads(Path("dados.json").read_text())
        a = json.loads(Path("adicional.json").read_text())
        self.assertEqual(d["cobertura"]["inicio"], "2026-01-01")
        self.assertEqual(d["cobertura"]["ate"], "2027-01-01")
        self.assertEqual([o["ordemId"] for o in d["ordens"]], ["2", "3"])
        self.assertEqual([o["ordemId"] for o in d["orcamentos"]], ["2", "3"])
        self.assertEqual([i["desconto"] for i in d["itens"]], [0.51, 0.5] * 2)
        self.assertTrue(all(i["custo"] is None for i in d["itens"]))
        self.assertEqual(a["resumo"]["produto"]["coberturaPct"], 100)

    def test_corte_futuro_rejeitado_em_brasilia(self):
        Path("corte.txt").write_text("2027-01-02")
        with self.assertRaisesRegex(motor.Divergencia, "Corte"):
            motor.consolidar()

    def test_fontes_incompletas_e_repetidas_preservam_lote_anterior(self):
        self.escrever()
        motor.consolidar()
        anterior = [Path(f).read_bytes() for f in ("dados.json", "adicional.json")]
        self.registros["os"].pop(1)
        self.escrever()
        with self.assertRaisesRegex(motor.Divergencia, "OS vigentes"):
            motor.consolidar()
        self.registros["mubi"].append(self.registros["mubi"][1])
        self.escrever()
        with self.assertRaisesRegex(motor.Divergencia, "repetido"):
            motor.consolidar()
        self.assertEqual(anterior, [Path(f).read_bytes() for f in ("dados.json", "adicional.json")])

    def test_falha_nao_imprime_conteudo_privado(self):
        Path("corte.txt").write_text("CONTEUDO_PRIVADO")
        r = subprocess.run([sys.executable, "-OB", motor.__file__], capture_output=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertNotIn(b"CONTEUDO_PRIVADO", r.stdout + r.stderr)
        self.assertFalse(Path("dados.json").exists())


if __name__ == "__main__":
    unittest.main()
