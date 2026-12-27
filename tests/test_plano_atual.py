"""Casos sintéticos de contas reaproveitadas no cadastro do ERP."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import erp_previa as p
from erp_mes import montar, traduzir_plano

class TestPlanoAtual(unittest.TestCase):
    def montar(self, pares):
        titulos = [dict(id=i, plano_contas=conta, valor=valor) for i,(conta,valor) in enumerate(pares)]
        return montar('Jan/2026', [], titulos, {}, lambda t:t['valor'], p.codigo,
                      nomes_conhecidos={'2.4.1.1':'Parcelamento','2.1.13':'Uniformes', '2.1.18':'Padaria'})[0]

    def test_separacao_independe_da_ordem(self):
        contas = [('2.1.11 - Uniformes da equipe', 40), ('2.1.13 - INSS da folha', 1),
                  ('2.1.18 - Divulgação de vagas', 2), ('2.1.15.1 - Padaria e lanches da equipe', 3),
                  ('2.3.7 - ISSQN por competência', 5), ('2.3.1.1 - DAS parcelado · Impresilk', 6),
                  ('2.10.2 - Juros, multas e outras tarifas bancárias', 7)]
        for seq in (contas, list(reversed(contas))):
            r=self.montar(seq)
            v={c['code']:c['value'] for c in r['cells']}
            self.assertEqual(v['2'],64)
            for c,a in [('2.1.13',40),('2.1.27',1),('2.1.28',2),('2.1.18',3),
                        ('2.4.8',5), ('2.4.1.1',6), ('2.13.2',7)]:
                self.assertEqual(v.get(c),a,c)
            self.assertNotIn('2.4.7',v)
            self.assertEqual(len(r['trilhaClassificacao']['titulos']),7)
        self.assertEqual(traduzir_plano('2.3.7','IOF em guias'),'2.4.7')

    def test_destino_ambiguo_bloqueia_sobrescrita(self):
        with self.assertRaisesRegex(ValueError, 'mesmo destino'):
            self.montar([('2.2.2 - Material de escritório',22),('2.2.3 - Outra conta',9)])

    def test_historico_de_nomes_prefere_revisao_mais_recente(self):
        antigos={'atualizadoEm':'2025-01-02','cells':[dict(code='2.1.13',name='Antigo'),dict(code='1.1',name='Receita')]}
        recente={'atualizadoEm':'2026-01-02','trilhaClassificacao':{'versao':'caixa-rev5-2'},'cells':[dict(code='2.1.13',name='Atual')]}
        for rows in ([antigos,recente],[recente,antigos]):
            self.assertEqual(p.nomes_do_historico(rows),{'2.1.13':'Atual','1.1':'Receita'})

    def test_origem_resumida_exclui_identificadores_e_vinculos_invalidos(self):
        dados={'natureza':'saida', 'regraClassificacao':'caixa-rev5-2','tituloId':'privado',
               'contaOrigem':'2.3.7','contaGerencial':'2.4.8'}
        r={'eventos':[dados, dados,dict(dados, contaOrigem='invalido'),
                      dict(dados, contaOrigem='2.3.6',regraClassificacao='antiga')],
           'trilhaClassificacao':{'versao':'caixa-rev5-2'}}
        p.sem_trilha(r)
        self.assertNotIn('eventos',r)
        self.assertEqual(r['trilhaClassificacao']['origensPorConta'],{'2.4.8':['2.3.7']})
        self.assertNotIn('privado',str(r))

    def test_conta_sem_detalhamento_nao_e_renome(self):
        r,_,_=montar('Fev/2026',[],[dict(plano_contas='2-Despesas',valor=11)],{},
                     lambda t:t['valor'],p.codigo,nomes_conhecidos={'2.99':'Saídas pendentes de detalhamento'})
        self.assertEqual({x['code'] for x in r['cells']},{'2','2.99'})
        self.assertFalse(r['pendencias'])

    def test_plano_na_folha_exige_descricao_exata_da_conta_privada(self):
        nomes = {'2.14.1.4':'Plano de saúde · Teste Um'}
        ts = [dict(id=i, plano_contas='2.1.4-Salários da equipe', descricao=d, valor=v)
              for i,(d,v) in enumerate([('AMIL TESTE UM',11), ('SALÁRIO TESTE UM',30),
                                         ('AMIL TESTE DOIS',20), ('AMIL TESTE UM ADIANTAMENTO',8)])]
        r,_,_=montar('Mar/2026',[],ts,{},lambda t:t['valor'],p.codigo,nomes_conhecidos=nomes)
        v={c['code']:c['value'] for c in r['cells']}
        self.assertEqual((v['2.14.1.4'],v['2.1.4'],v['2']), (11,58,69))

    def test_modelo_distingue_contas_sem_multiplicar_o_recebimento(self):
        contas, destinos = p.erp_os.vincular_modelos({'Original':'1.1.2'}, {
            'Exemplo':{'Opção A':'1.1.1.3.1', 'Opção B':'1.2.1'},
            'Outro':{'Opção A':'1.5.1'}})
        itens = [dict(item=n, modelo=m, variacao=v, valor_final=1) for n,m,v in (
            ('Exemplo','Opção A','R'), ('Exemplo','Opção B','R'), ('Exemplo','Opção A','V'),
            ('Outro','Opção A','R'), ('Original','Opção A','R'), ('Novo','Opção A','V'))]
        por, diag = p.erp_os.ratear([dict(despesa='123')],{'123':{'itens':itens}},lambda t:60, destinos)
        self.assertEqual(diag['valorRateado'],60)
        self.assertEqual(p.erp_os.por_conta(por,contas),
                         ({'1.1.1.3.1':20,'1.2.1':10,'1.5.1':10,'1.1.2':10},{'Novo':10}))
        self.assertEqual(p.erp_mes.galho_do_produto('Exemplo · Opção B',contas),'1.2')
        self.assertEqual(p.erp_mes.galho_do_produto('Outro · Opção A',contas),'1.5')

    def test_modelos_rejeitam_destino_financeiro_custo_e_chave_ambigua(self):
        for modelo in ({'A':{'B':'2.1'}}, {'A':{'B':'1.4'}}, {'A':{'B':'1.7'}},
                       {'A':{'B':'1.2', ' B ':'1.5'}}, {'A · B':{'C':'1.2'},'A':{'B · C':'1.2'}}):
            with self.assertRaises(ValueError):
                p.erp_os.vincular_modelos({}, modelo)
