"""Divide a fonte local para enviar os caracteres de uso comum primeiro.

Execute na raiz com Python, fonttools[woff] e a fonte original sob a licença
inter-OFL.txt. Ao mudar o conteúdo dos binários, altere a versão dos nomes
aqui e também no pacote, na página, no teste e no cache do aplicativo.
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

raiz = Path(__file__).resolve().parents[1]
fonte = raiz / 'inter-variable.woff2'


def faixas(codigos):
    grupos = []
    for c in sorted(codigos):
        if not grupos or c > grupos[-1][1] + 1:
            grupos.append([c, c])
        else:
            grupos[-1][1] = c
    return ','.join(f'U+{a:04X}' + (f'-{b:04X}' if a != b else '') for a, b in grupos)


def recorte(original, codigos, nome):
    nova = TTFont(fonte, recalcTimestamp=False)
    opcoes = subset.Options()
    opcoes.layout_features = ['*']
    recortar = subset.Subsetter(options=opcoes)
    recortar.populate(unicodes=sorted(codigos))
    recortar.subset(nova)
    nova.save(raiz / nome)
    salva = TTFont(raiz / nome)
    mapa = salva.getBestCmap()
    base = original.getBestCmap()
    assert codigos <= set(mapa) <= set(base)
    assert all(salva['hmtx'][mapa[c]] == original['hmtx'][base[c]] for c in mapa)
    print(nome, len(mapa), 'caracteres', (raiz / nome).stat().st_size, 'bytes')
    return set(mapa)


def regra(nome, codigos):
    return ('@font-face{font-family:"Inter DRE";src:url("./' + nome +
            '") format("woff2");font-style:normal;font-weight:100 900;font-display:swap;unicode-range:' +
            faixas(codigos) + '}')


if __name__ == '__main__':
    original = TTFont(fonte, recalcTimestamp=False)
    todos = set(original.getBestCmap())
    interface = ''.join(p.read_text() for p in raiz.iterdir()
                        if p.suffix in ('.html', '.js', '.mjs', '.css'))
    principais = (set(range(0x250)) | set(range(0x300, 0x370)) |
                   set(range(0x2000, 0x2070)) | set(range(0x20a0, 0x20d0)) |
                   set(map(ord, interface))) & todos
    pt = 'inter-pt-v1.woff2'
    extra = 'inter-extra-v1.woff2'
    comuns = recorte(original, principais, pt)
    # Alguns glifos são dependências de outros. Atribuir cada código a uma
    # única faixa CSS evita baixar as duas partes para os textos em português.
    outros = recorte(original, todos - comuns, extra) - comuns
    assert comuns | outros == todos
    css = raiz / 'styles.css'
    linhas = css.read_text().splitlines(keepends=True)
    while linhas[0].startswith('@font-face{font-family:"Inter DRE"'):
        linhas.pop(0)
    css.write_text(regra(pt, comuns) + '\n' + regra(extra, outros) + '\n' + ''.join(linhas))
