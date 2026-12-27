#!/usr/bin/env python3
"""Monta o site com lista explícita de arquivos públicos, sem dados financeiros."""
from pathlib import Path
import argparse,base64,hashlib,json,re,shutil
ROOT=Path(__file__).resolve().parents[1]
FILES=('antecipacoes.js','inteligencia-modelo.js','inteligencia.js','inteligencia.css','cemig-extrato.js','cemig-modelo.js','cemig.js','cemig.css','rolagem.js','rolagem.css','gerencia-guia.js','gerencia-operacao.js','gerencia-tesouraria.js','gerencia-controle.js','gerencia-dre.js','gerencia.js','gerencia.css','analise-modelo.js','competencia-erp.js','analise-ui.js','analise.css','permutas.js','dre-3d.css','silk-design.css','silk-compacto.webp','plano-contas.js','auditoria.js','fechamento.js','comparativos.js','cache-local.js','gestao.js','parametros.js','dfc.js','compacto.css','graficos.css','indicadores.js','indicadores-modelo.mjs','indicadores.css','cfo-modelo.js','cfo.js','cfo.css','pdf-cfo.js','vendor/jspdf.umd.min.js','vendor/jspdf.plugin.autotable.min.js','vendor/jspdf-LICENSE.txt','vendor/autotable-LICENSE.txt','index.html','styles.css','app.js','coleta-ui.js','financeiro.js','graficos.js','dre-modelo.js','demonstrativos.js','glossario.js','config.js','auth.js','snippets/entrada-google.js','sw.js','data.js','logo.png','logo.webp','favicon.svg','manifest.webmanifest','icone-192.png','icone-512.png','inter-pt-v1.woff2','inter-extra-v1.woff2','inter-OFL.txt')
def conferir_pagina(html,sw):
    """O que a página pede precisa ir no pacote e, se leva ?v=, no cache offline.

    Sem isto um arquivo novo (ou renomeado) passava pelo teste e só aparecia
    quebrado no celular: 404 no Pages ou tela sem estilo offline."""
    locais=[u for u in re.findall(r'(?:src|href)="([^"#]+)"',html) if not re.match(r'[a-z]+:|//',u)]
    for js in sorted(ROOT.glob('*.js')):locais+=re.findall(r"['\"](vendor/[^'\"?]+)['\"]",js.read_text())
    for js in [*ROOT.glob('*.js'),*ROOT.glob('*.mjs')]:locais+=re.findall(r"(?:from|import)\s*['\"]\./([^'\"]+)['\"]",js.read_text())
    faltam=sorted({u.split('?')[0] for u in locais}-set(FILES))
    if faltam:raise ValueError('A página pede arquivos fora do pacote: '+', '.join(faltam))
    shell=set(re.findall(r"`\./([^`?]+)\?v=\$\{V\}`",sw))
    fora=sorted({u.split('?')[0] for u in locais if '?v=' in u and re.search(r'\.(mjs|js|css)\?',u)}-shell)
    if fora:raise ValueError('Arquivos versionados fora do cache offline (SHELL do sw.js): '+', '.join(fora))
    # A CSP da página não aceita script inline: um <script> sem src ficaria mudo.
    if re.search(r'<script(?![^>]*\bsrc=)[^>]*>',html):raise ValueError('Script inline na página: a CSP bloqueia. Mova para um .js.')
    if 'Content-Security-Policy' not in html:raise ValueError('A página perdeu a Content-Security-Policy.')
    app=(ROOT/'app.js').read_text()
    if 'cdn.jsdelivr.net/npm/xlsx' in app and "s.integrity = 'sha384-" not in app:raise ValueError('O leitor de planilhas do CDN precisa de integridade (SRI).')
def preparar_cache(dest,sw,version):
    """Gerar os hashes somente no pacote publicado, a partir dos arquivos finais."""
    marcador='const INTEGRIDADE = {};'
    bloco=re.search(r'const SHELL\s*=\s*\[(.*?)\];',sw,re.S)
    if sw.count(marcador)!=1 or not bloco:raise ValueError('Conferir o manifesto offline do sw.js')
    hashes={}
    for item in bloco.group(1).strip().rstrip(',').split(','):
        item=item.strip()
        if not item or item[0] not in ("'", '"', '`') or item[-1]!=item[0]:
            raise ValueError('O cache offline exige uma lista de caminhos: '+item)
        url=item[1:-1].replace('${V}',version)
        nome=url[2:].split('?')[0] or 'index.html'
        if not url.startswith('./') or nome not in FILES or nome in ('data.js','sw.js') or url in hashes:
            raise ValueError('Recurso inválido no pacote offline: '+url)
        digest=hashlib.sha256((dest/nome).read_bytes()).digest()
        hashes[url]='sha256-'+base64.b64encode(digest).decode('ascii')
    manifesto=json.dumps(hashes,separators=(',',':'))
    (dest/'sw.js').write_text(sw.replace(marcador,'const INTEGRIDADE = '+manifesto+';'))

def build(destination):
    sw=(ROOT/'sw.js').read_text();html=(ROOT/'index.html').read_text()
    version=re.search(r"const CACHE = 'dre-shell-v(\d+)'",sw).group(1)
    # Os imports entre módulos (indicadores.js -> indicadores-modelo.mjs?v=) também seguem a versão do cache.
    vers=set(re.findall(r'\?v=(\d+)',html))|{v for js in [*ROOT.glob('*.js'),*ROOT.glob('*.mjs')] if js.name!='sw.js' for v in re.findall(r"\.m?js\?v=(\d+)",js.read_text())}
    if vers!={version}:raise ValueError('Versões da página, dos imports e do cache não correspondem: '+', '.join(sorted(vers)))
    if len((ROOT/'data.js').read_text())>500:raise ValueError('data.js não deve conter histórico financeiro')
    conferir_pagina(html,sw)
    faltam=[n for n in FILES if not (ROOT/n).is_file()]
    if faltam:raise ValueError('Arquivos do pacote não encontrados: '+', '.join(faltam))
    dest=Path(destination);dest.mkdir(parents=True,exist_ok=True)
    # Não apagar arquivos desconhecidos: usar sempre pasta vazia para o pacote.
    if any(dest.iterdir()):raise ValueError('Use uma pasta vazia para gerar o site')
    for name in FILES:
        (dest/name).parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/name,dest/name)
    preparar_cache(dest,sw,version)
    print('Pacote público validado: %d arquivos, versão %s.'%(len(FILES),version))
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('destination');args=parser.parse_args();build(args.destination)
