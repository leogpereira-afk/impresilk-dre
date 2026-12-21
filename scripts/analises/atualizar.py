"""Carga privada da Direção. Nenhum dado é enviado a logs ou artefatos do Actions."""
import base64
from datetime import date, datetime, timedelta, timezone
import gzip
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
API = re.search(r"const API_BASE\s*=\s*'([^']+)'", (ROOT.parents[1]/"config.js").read_text())[1]
URL = API + '/dre-analises-coleta'
BR = ZoneInfo('America/Sao_Paulo')
INICIO = '2026-01-01'
os.umask(0o077)


class Erro(Exception):
    """Apenas mensagens definidas no código, sem respostas das fontes."""


def exigir(condicao, mensagem):
    if not condicao:
        raise Erro(mensagem)


def compactar(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def salvar(path, obj):
    path.write_text(compactar(obj), encoding='utf-8')


def carregar(path):
    return json.loads(path.read_text(encoding='utf-8'))


def seguro(obj):
    if isinstance(obj, list):
        for v in obj:
            seguro(v)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            exigir(not re.search(r'token|secret|password|senha|api[_-]?key|authorization|cookie|service[_-]?role|^(cpf|cnpj|email|telefone|origem_chave|origem_cnpj|referencia_documento)$', k, re.I),
                   'Campo privado inesperado.')
            seguro(v)
    elif isinstance(obj, str):
        exigir(not re.search(r'eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_secret_|Bearer\s+\S+', obj), 'Conteúdo inesperado.')


def depois(dia):
    return (date.fromisoformat(dia)+timedelta(days=1)).isoformat()


class Rotina:
    def __init__(self):
        self.identidade, self.ate, self.proxima = '', 0, 0
        self.sal = secrets.token_hex(32)
        self.corte = datetime.now(BR).date().isoformat()

    def jwt(self):
        if time.monotonic() >= self.ate:
            base = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']
            url = base + ('&' if '?' in base else '?') + 'audience=impresilk-dre-analises'
            req = urllib.request.Request(url, headers={'Authorization':'Bearer '+os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
            with urllib.request.urlopen(req, timeout=20) as r:
                self.identidade = json.load(r)['value']
            self.ate = time.monotonic()+170
        return self.identidade

    def chamar(self, action, **kwargs):
        corpo = compactar(dict(action=action, corte=self.corte, sal=self.sal, **kwargs)).encode()
        vazias = 0
        falha = 'conexão'
        for i in range(6):
            if action == 'erp':
                time.sleep(max(0, self.proxima - time.monotonic()))
                self.proxima = time.monotonic() + 2.25
            try:
                req = urllib.request.Request(URL, data=corpo, headers={
                    'content-type':'application/json','x-token':os.environ['DRE_MACHINE_TOKEN'],'x-rotina':self.jwt()})
                with urllib.request.urlopen(req, timeout=120) as r:
                    obj = json.load(r)
                if 'erp' not in obj:
                    return obj
                status = int(obj['erp'])
                falha = 'ERP '+str(status)
                exigir(status not in (401,403,422), falha)
                vazias = vazias+1 if status == 404 else 0
                if status == 429:
                    time.sleep(max(60,int(obj.get('aguardar') or 0)))
                    continue
                if vazias == 3 and kwargs.get('page') == 1:
                    return dict(rows=[], pagina=1, ultima=1, total=0)
            except urllib.error.HTTPError as exc:
                falha = 'HTTP '+str(exc.code)
                if exc.code in (400,401,403,409,422):
                    raise Erro(action+' · '+falha) from None
                vazias=0
            except (OSError, ValueError, TimeoutError):
                falha='rede'
                vazias=0
            time.sleep(4*(i+1))
        raise Erro(action+' · '+falha)

    def lote(self, fonte):
        rows = []
        while True:
            lista = self.chamar('lote', fonte=fonte, offset=len(rows))['rows']
            exigir(isinstance(lista,list) and len(lista)<=400, 'Fonte inválida.')
            rows.extend(lista)
            if len(lista)<400:
                return rows

    def erp(self, recurso, filtro, inicio, fim):
        rows, total, paginas = [], None, None
        for i in range(1,5001):
            r=self.chamar('erp',recurso=recurso,filtro=filtro,inicio=inicio,fim=fim,page=i,n=500)
            if total is None:
                total,paginas=r['total'],r['ultima']
            exigir((total,paginas,i)==(r['total'],r['ultima'],r['pagina']), 'Paginação alterada durante a coleta.')
            rows.extend(r['rows'])
            if i==paginas:
                break
        exigir(len(rows)==total==len({str(x['id']) for x in rows}), 'Coleta incompleta ou repetida.')
        return rows

    def executar(self, raiz):
        exigir(self.corte==self.chamar('relogio')['corte'], 'Cortes divergentes.')
        comercial,fin,rh=[raiz/k for k in ('comercial','financeiro','rh')]
        for p in (comercial,fin,rh):
            p.mkdir(mode=0o700)
        def rodar(pasta,arquivo):
            cmd=[sys.executable,'-B'] if arquivo.endswith('.py') else ['node']
            env={'PATH':os.environ['PATH'],'DRE_CORTE':self.corte,'TZ':'America/Sao_Paulo','LANG':'C.UTF-8'}
            r=subprocess.run(cmd+[str(ROOT/pasta.name/arquivo)],cwd=pasta,env=env, capture_output=True)
            exigir(r.returncode==0,'Conferir processamento de '+pasta.name+' · '+arquivo)
        def linhas(nome,lista):
            (comercial/(nome+'.ndjson')).write_text(''.join(compactar(x)+'\n' for x in lista),encoding='utf-8')
        print('Ordens por aprovação, propostas e itens',flush=True)
        linhas('mubi',self.erp('ordem-servico','APROVACAO',INICIO,depois(self.corte)))
        for nome in ('os','orc'):
            linhas(nome,self.lote(nome))
        (comercial/'corte.txt').write_text(self.corte)
        rodar(comercial,'consolidar.py')
        ano=int(self.corte[:4])
        for lado in ('receber','pagar'):
            for suf,filtro,ini,fim in [('', 'VENCIMENTO',INICIO,str(ano+2)+'-01-01'),
                    ('-baixas','PAGAMENTO',INICIO,depois(self.corte)),('-vencido','VENCIMENTO','2000-01-01',INICIO),
                    ('-emissao','EMISSAO',INICIO,depois(self.corte))]:
                print('Conferindo '+lado+suf,flush=True)
                rows=self.erp('contas-'+lado,filtro,ini,fim)
                exigir(rows or suf=='-vencido', 'Consulta financeira vazia.')
                salvar(fin/(lado+suf+'.json'),dict(data=rows,total=len(rows),recebidos=len(rows),corte=self.corte))
        rodar(fin,'coletar.mjs')
        rodar(fin,'validar.mjs')
        print('Vínculos do RH, PCP e conciliação anual',flush=True)
        (rh/'.sal').write_text(self.sal)
        salvar(rh/'input.json',{k:self.lote(k) for k in ('pessoas','vinculos','eventos','entregas')})
        rodar(rh,'consolidar.py')
        meses={}
        for a in range(2026,ano+1):
            meses.update(self.chamar('competencia',ano=a)['meses'])
        pacote=preparar(raiz,self.corte,meses)
        print('Conferências concluídas. Atualizando a posição privada.',flush=True)
        r=self.chamar('publicar',pacote=pacote)
        exigir(r.get('ok') and r.get('corte')==self.corte,'Gravação sem confirmação.')
        print('Atualização confirmada · '+self.corte)


def preparar(raiz,corte,meses):
    dados={k:carregar(raiz/k/'dados.json') for k in ('rh','comercial','financeiro')}
    exigir(all(x['data']==corte for x in dados.values()), 'Datas distintas.')
    exigir(meses.get(corte[:7]) and dados['rh']['pessoas'] and dados['comercial']['itens']
           and dados['financeiro']['receber'] and dados['financeiro']['pagar'], 'Fonte vazia.')
    dados.update(data=corte,inicio=INICIO,meses=meses,atualizadoEm=datetime.now(timezone.utc).isoformat(timespec='milliseconds'),
        adicional=carregar(raiz/'comercial/adicional.json'),rhResumo=carregar(raiz/'rh/resumo.json'))
    seguro(dados)
    return base64.b64encode(gzip.compress(compactar(dict(ok=True,fonte=dados)).encode(),compresslevel=6)).decode()


if __name__=='__main__':
    try:
        with tempfile.TemporaryDirectory(prefix='dados-dre-') as tmp:
            Rotina().executar(Path(tmp))
    except Erro as e:
        sys.exit('Atualização interrompida. '+str(e))
    except Exception as e:
        sys.exit('Atualização interrompida, sem divulgar os dados da fonte. '+type(e).__name__)
