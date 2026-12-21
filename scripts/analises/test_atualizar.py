"""Respostas artificiais do ERP. Não lê credenciais nem consulta a rede."""
from io import BytesIO
import unittest
from unittest.mock import patch

if __package__:
    from . import atualizar
else:
    import atualizar


class TesteColeta(unittest.TestCase):
    def vencidos(self, respostas):
        rotina = atualizar.Rotina()
        with patch.dict(atualizar.os.environ, {'DRE_MACHINE_TOKEN': 'teste'}, clear=True), \
                patch.object(rotina, 'jwt', return_value='teste'), \
                patch.object(atualizar.time, 'sleep'), \
                patch.object(atualizar.urllib.request, 'urlopen', side_effect=[
                    BytesIO(atualizar.compactar(obj).encode()) for obj in respostas
                ]):
            return rotina.erp('contas-pagar', 'VENCIMENTO', '2000-01-01', atualizar.INICIO)

    def test_limite_de_requisicoes_interrompe_sequencia_vazia(self):
        respostas = [{'erp': codigo} for codigo in (404, 404, 429, 404)]
        respostas.append(dict(pagina=1, ultima=1, total=1, rows=[{'id': '1'}]))
        self.assertEqual(self.vencidos(respostas), [{'id': '1'}])

    def test_tres_respostas_vazias_consecutivas(self):
        self.assertEqual(self.vencidos([{'erp': 404}] * 3), [])


if __name__ == '__main__':
    unittest.main()
