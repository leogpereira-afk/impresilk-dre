"""Casos artificiais. Não acessa os arquivos financeiros reais."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import hashlib

if __package__:
    from .consolidar import extrato, centavos, gerar, gravar, ler
else:
    from consolidar import extrato, centavos, gerar, gravar, ler

def pessoa(k):
    return dict(id=k,nome='Teste',matricula=k,empresa='Impresilk',chave=hashlib.sha256(('s'+k).encode()).hexdigest())
def evento(k,p='a',ligacao='vinculo',valor=100,data='2026-12-03'):
    return ['rh'+k,p,k,'2026-11','2026-12-04',data,'Salário',valor,'PAGO',ligacao,'2026-12-04']
def titulo(k,origem=42,valor=100,data='2026-12-03',plano='2.1.4',**kwargs):
    t=dict(id=k,empresa='Impresilk C. V. Ltda',origem='Pessoa fictícia',origem_tipo='Colaborador',origem_id=origem,
           plano_contas=plano+'-Teste',competencia='202612',status='Pago',data_pagamento=data,data_vencimento='2026-12-04',
           valor_pagamento=valor,valor_titulo=valor,valor_saldo=0,pagamentos=[dict(id='b'+k,data_pagamento=data,valor=valor,conciliado='Sim')])
    t.update(kwargs)
    return t
def testar(ev,ts,manual=None):
    return extrato([pessoa('a'),pessoa('b'),pessoa('0'*11)],ev,manual or {},{t['id']:t for t in ts},'s','2026-12-20')

class TesteRH(unittest.TestCase):
    def test_universo_grafia_atual(self):
        d=testar([evento('1')],[titulo('1',empresa='Universo C. V. Ltda')])
        self.assertEqual(d['pagamentos'][0]['empresa'],'Universo')

    def test_sem_nome(self):
        for modo in ('nome','descricao',None):
            d=testar([evento('1',ligacao=modo)],[titulo('1')])
            self.assertFalse(d['pagamentos']);self.assertTrue(d['aConferir'])
    def test_competencia_x_pagamento(self):
        d=testar([evento('1')],[titulo('1')])
        self.assertEqual(len(d['pagamentos']),1)
        b=d['pagamentos'][0];self.assertEqual((b['competencia'],b['competenciaErp'],b['data']),('2026-11','2026-12','2026-12-03'))
        self.assertEqual(len(d['custos']),1)
    def test_origem_e_generica(self):
        d=testar([evento('1')],[titulo('1'),titulo('2'),titulo('3',origem=0),titulo('4',origem=42)])
        self.assertEqual([b['documento'] for b in d['pagamentos']],['1','2','4'])
        self.assertEqual(len(d['aConferir']),1)
    def test_titulo_em_revisao_nao_confirma_origem_para_outro(self):
        for caso, original in [
            ('data divergente', titulo('1',data='2026-12-02')),
            ('sem baixa', titulo('1',pagamentos=[])),
            ('rubrica a validar', titulo('1',plano='2.12.1')),
        ]:
            with self.subTest(caso=caso):
                d=testar([evento('1')],[original,titulo('2')])
                self.assertFalse(d['pagamentos'])
                self.assertEqual({r['documento'] for r in d['aConferir']},{'1','2'})
    def test_origem_com_outra_confirmacao_valida(self):
        d=testar([evento('1'),evento('2')],[titulo('1',data='2026-12-02'),titulo('2'),titulo('3')])
        self.assertEqual([r['documento'] for r in d['pagamentos']],['2','3'])
        self.assertEqual([r['documento'] for r in d['aConferir']],['1'])
    def test_conflito_de_pessoa(self):
        d=testar([evento('1'),evento('2',p='b')],[titulo('1'),titulo('2'),titulo('3')])
        self.assertEqual(len(d['pagamentos']),2);self.assertEqual(len(d['aConferir']),1)
        d=testar([evento('1')],[titulo('1')],{'1':'b'})
        self.assertFalse(d['pagamentos'])
    def test_fora_folha_e_terceiros(self):
        d=testar([], [titulo('1',plano='2.11.2.2',origem_tipo='Fornecedor',origem_cnpj='0'*11),titulo('2',plano='2.1.12.1')],{'2':'a'})
        self.assertEqual([k['tipo'] for k in d['pagamentos']],['outros','terceiro'])
        self.assertTrue(all('chave' not in p for p in d['pessoas']))
    def test_parcial(self):
        d=testar([], [titulo('1',status='Parcial',valor=30,valor_titulo=100,valor_saldo=70)],{'1':'a'})
        self.assertEqual({b['tipo']:b['valor'] for b in d['pagamentos']},{'pendente':70,'folha':30})
    def test_duplicada(self):
        t=titulo('1');t['pagamentos']*=2
        d=testar([evento('1')],[t])
        self.assertFalse(d['pagamentos'])
    def test_ausencia_de_baixa(self):
        d=testar([evento('1')],[titulo('1',pagamentos=[])])
        self.assertFalse(d['pagamentos']);self.assertFalse(d['custos'])
    def test_pagamento_em_duas_datas(self):
        t=titulo('1',pagamentos=[dict(id='a',valor=33.67,data_pagamento='2026-11-30'),dict(id='b',valor=66.33,data_pagamento='2026-12-03')])
        d=testar([evento('1')],[t])
        self.assertEqual(len(d['custos']),1);self.assertEqual(len(d['pagamentos']),2)
        self.assertEqual(sum(centavos(b['valor']) for b in d['pagamentos']),10000)
    def test_estorno(self):
        t=titulo('1',valor=75,pagamentos=[dict(id='a',valor=100,data_pagamento='2026-11-30'),dict(id='b',valor=-25,data_pagamento='2026-12-03',tipo='ESTORNO')])
        d=testar([], [t],{'1':'a'})
        self.assertEqual([(k['tipo'],k['valor']) for k in d['pagamentos']],[('folha',100),('estorno',-25)])
    def test_futuro(self):
        d=testar([], [titulo('1',data='2026-12-24')],{'1':'a'})
        self.assertFalse(d['pagamentos'])

    def test_chave_do_servidor_equivale_ao_documento_local(self):
        documento = '0' * 11
        chave = hashlib.sha256(('s' + documento).encode()).hexdigest()
        t = titulo('1', plano='2.11.2.2', origem_tipo='Fornecedor')
        local = testar([], [dict(t, origem_cnpj=documento)])
        remoto = testar([], [dict(t, origem_chave=chave.upper())])
        self.assertEqual(remoto, local)
        self.assertEqual(len(remoto['pagamentos']), 1)
        self.assertNotIn(chave, json.dumps(remoto).lower())

    def test_chave_do_servidor_invalida_bloqueia_sem_buscar_documento_local(self):
        t = titulo('1', origem_cnpj='0' * 11)
        with self.assertRaises(ValueError):
            testar([], [dict(t, origem_chave='incompleta')])
        self.assertFalse(testar([], [dict(t, origem_chave=None)])['pagamentos'])


class TesteLote(unittest.TestCase):
    def setUp(self):
        raiz = tempfile.TemporaryDirectory()
        self.addCleanup(raiz.cleanup)
        self.rh = Path(raiz.name) / 'rh'
        self.fin = Path(raiz.name) / 'financeiro'
        self.rh.mkdir(mode=0o700)
        self.fin.mkdir(mode=0o700)
        (self.rh / '.sal').write_text('a' * 40)
        (self.rh / '.sal').chmod(0o600)
        self.lote = dict(
            pessoas=[dict(pessoa('a'), cpf='REMOVER', outra='REMOVER')],
            eventos=[dict(e=evento('1', data='2026-01-01'))],
            entregas=[], vinculos=[]
        )
        gravar(self.rh / 'input.json', self.lote)
        t = titulo('1', data='2026-01-01', descricao='REMOVER')
        for nome in ('pagar', 'pagar-baixas', 'pagar-vencido', 'pagar-emissao'):
            gravar(self.fin / (nome + '.json'), dict(data=[t], total=1, recebidos=1))
        self.fonte = dict(data='2026-01-01', pagar=[
            dict(id='1', empresa=t['empresa'], linha='pessoal',
                 pagamentos=[dict(id='b1', data='2026-01-01', valor=100)])])
        gravar(self.fin / 'dados.json', self.fonte)

    def test_historico_preservado_na_virada(self):
        ts = [titulo('1'), titulo('2', data='2027-01-02'), titulo('3', data='2027-01-03')]
        extr = extrato([pessoa('a')], [], {t['id']: 'a' for t in ts},
                       {t['id']: t for t in ts}, 's', '2027-01-02')
        self.assertEqual([x['documento'] for x in extr['pagamentos']], ['1', '2'])

    def test_lote_repetido_de_consultas_conta_uma_vez_e_nao_expoe_chaves(self):
        gerar(self.rh, self.fin)
        dados = ler(self.rh / 'dados.json')
        resumo = ler(self.rh / 'resumo.json')
        self.assertEqual(resumo['totais']['baixasRH'], 1)
        self.assertEqual(resumo['totais']['pagamento'], 100)
        self.assertEqual(resumo['totais']['diferenca'], 0)
        self.assertNotIn('REMOVER', json.dumps(dados))
        self.assertNotIn('chave', dados['pessoas'][0])
        for nome in ('dados.json', 'resumo.json'):
            self.assertEqual((self.rh / nome).stat().st_mode & 0o777, 0o600)

    def test_falha_no_financeiro_preserva_ultima_carga(self):
        gerar(self.rh, self.fin)
        anterior = (self.rh / 'dados.json').read_bytes()
        self.fonte['pagar'][0]['pagamentos'][0]['valor'] = 100.01
        gravar(self.fin / 'dados.json', self.fonte)
        with self.assertRaises(ValueError):
            gerar(self.rh, self.fin)
        self.assertEqual((self.rh / 'dados.json').read_bytes(), anterior)

    def test_evento_ou_vinculo_repetido_bloqueia(self):
        self.lote['eventos'] *= 2
        gravar(self.rh / 'input.json', self.lote)
        with self.assertRaises(ValueError):
            gerar(self.rh, self.fin)
        self.lote['eventos'].pop()
        self.lote['vinculos'] = [dict(titulo='1', pessoa='a')] * 2
        gravar(self.rh / 'input.json', self.lote)
        with self.assertRaises(ValueError):
            gerar(self.rh, self.fin)
        self.assertFalse((self.rh / 'dados.json').exists())

    def test_corte_divergente_e_arquivo_aberto_bloqueiam(self):
        with self.assertRaises(ValueError):
            gerar(self.rh, self.fin, '2026-01-02')
        (self.rh / '.sal').chmod(0o644)
        with self.assertRaises(ValueError):
            gerar(self.rh, self.fin)
        self.assertFalse((self.rh / 'dados.json').exists())

    def test_erro_de_conversao_nao_vaza_conteudo(self):
        self.lote['eventos'][0]['e'][7] = 'REMOVER'
        gravar(self.rh / 'input.json', self.lote)
        resposta = subprocess.run(
            [sys.executable, '-B', str(Path(__file__).with_name('consolidar.py').resolve()),
             '--corte', '2026-01-01'], cwd=self.rh, capture_output=True, text=True)
        self.assertNotEqual(resposta.returncode, 0)
        self.assertNotIn('REMOVER', resposta.stdout + resposta.stderr)
        self.assertNotIn('Traceback', resposta.stdout + resposta.stderr)


if __name__=='__main__':unittest.main()
