
"""Módulo financeiro: processa dados recebidos da origem autenticada."""
import json
import os
import uuid
import re
import sys
import time
import datetime
import urllib.request
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import erp_os
import erp_mes

RAIZ = Path(__file__).resolve().parent.parent
cfg_js = (RAIZ / "config.js").read_text(encoding="utf-8")
TOKEN = os.environ.get("DRE_MACHINE_TOKEN", "")
BASE = re.search(r"const API_BASE\s*=\s*'([^']+)'", cfg_js).group(1)

PT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]

def call(fn, payload, timeout=90, tentativas=4):
    """call: processa dados recebidos da origem autenticada."""
    if not TOKEN:
        raise RuntimeError("Configure DRE_MACHINE_TOKEN no ambiente da rotina. Não use credencial de navegador.")
    ultimo = None
    for n in range(tentativas):
        ultimo_http = None
        try:
            req = urllib.request.Request(
                f"{BASE}/{fn}",
                data=json.dumps(payload).encode(),
                headers={"content-type": "application/json", "x-token": TOKEN},
            )
            return json.loads(urllib.request.urlopen(req, timeout=timeout).read().decode())
        except urllib.error.HTTPError as e:
            corpo = e.read().decode()[:200]
            ultimo_http = e.code
            ultimo = f"HTTP {e.code}: falha no serviço {fn}"
            # O dre-financas repassa o 404 do Mubisys ("nenhum registro", mas que também
            # pisca) como 502: não é estouro de tempo; quem decide é coletar (três 404).
            if e.code == 502 and "Mubisys HTTP 429" in corpo:
                raise MubisysLimite()
            if e.code == 502 and "Mubisys HTTP 404" in corpo:
                raise Mubisys404()
            if e.code in (401, 403):
                raise RuntimeError("Autenticação da rotina recusada; configure o segredo do servidor no GitHub.")
        except Exception as e:
            ultimo = str(e)[:160]
        if eh_estouro(ultimo):

            raise JanelaGrande(ultimo, http=ultimo_http)
        time.sleep(5 * (n + 1))
    raise RuntimeError(ultimo)

class JanelaGrande(Exception):
    """Permite reduzir a janela sem confundir HTTP do gateway com timeout."""

    def __init__(self, mensagem="Consulta incompleta", http=None):
        super().__init__(mensagem)
        self.http = http if type(http) is int and 100 <= http <= 599 else None

class MubisysLimite(Exception):
    """Limite do ERP: o cliente aguarda antes de retomar a mesma O.S."""

class Mubisys404(Exception):
    """O Mubisys respondeu 404 (nenhum registro, ou o 404 que pisca em rota válida)."""

# Mesmo título em duas janelas (pago em parcelas em semanas diferentes): os pagamentos
# de cada janela se juntam. Conta, "compõe DRE" ou um mesmo pagamento com outro valor
# continuam sendo "título alterado".
def _pagamentos(t):
    ps = t.get("pagamentos")
    if isinstance(ps, list) and ps:
        return ps
    if t.get("valor_pagamento") not in (None, "") and t.get("data_pagamento"):
        return [{"data_pagamento": t["data_pagamento"], "valor": t["valor_pagamento"]}]
    return None

def unir_titulo(a, b):
    alterado = RuntimeError("Título alterado durante a coleta; repita para obter uma versão consistente.")
    if [a.get(k) for k in ("compoe_dre", "plano_contas")] != [b.get(k) for k in ("compoe_dre", "plano_contas")]:
        raise alterado
    pa, pb = _pagamentos(a), _pagamentos(b)
    if pa is None or pb is None:
        raise alterado
    por_id, sem_id = {}, {}
    for lado in (pa, pb):
        contagem = {}
        for p in lado:
            if p.get("id") is not None:
                k = str(p["id"])
                if k in por_id and por_id[k] != p:
                    raise alterado
                por_id[k] = p
            else:
                k = json.dumps([p.get("data_pagamento"), p.get("valor")])
                contagem.setdefault(k, []).append(p)
        # Sem id: o mesmo pagamento visto nas duas janelas conta uma vez (o maior número de repetições).
        for k, xs in contagem.items():
            if len(xs) > len(sem_id.get(k, [])):
                sem_id[k] = xs
    return {**a, "pagamentos": list(por_id.values()) + [p for xs in sem_id.values() for p in xs]}

def eh_estouro(msg):
    m = str(msg or "").lower()
    return ("signal has been aborted" in m or "aborted" in m
            or "timed out" in m or "timeout" in m
            or "http 504" in m or "http 502" in m)

def fatias(ini, fim, dias=7):
    out, d = [], ini
    while d <= fim:
        b = min(d + datetime.timedelta(days=dias - 1), fim)
        out.append((d, b))
        d = b + datetime.timedelta(days=1)
    return out

def fim_consulta(ini, fim_mes, hoje=None):
    """Não consulta datas futuras; o ERP responde 404 fora do período já ocorrido."""
    hoje = hoje or datetime.date.today()
    return min(fim_mes, hoje) if ini <= hoje else fim_mes

def valor_na_janela(t, ini, fim):
    """valor_na_janela: processa dados recebidos da origem autenticada."""
    from decimal import Decimal, ROUND_HALF_UP
    def centavos(v):
        if v is None or v == "": raise ValueError("Pagamento sem valor válido")
        n = Decimal(str(v))
        if not n.is_finite(): raise ValueError("Pagamento sem valor finito")
        return n.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    def data(x):
        d = str(x.get("data_pagamento") or x.get("data_credito") or "")[:10]
        datetime.date.fromisoformat(d)
        return d
    pgs = t.get("pagamentos") or []
    if pgs:
        soma = Decimal("0")
        for pg in pgs:
            dp = data(pg)
            if ini <= dp <= fim: soma += centavos(pg.get("valor"))
        return float(soma)
    dp = data(t)
    return float(centavos(t.get("valor_pagamento"))) if ini <= dp <= fim else 0.0

def codigo(pc):
    m = re.match(r"^([\d][\d.]*?)\s*-\s*(.*)$", str(pc or "").strip())
    return (m.group(1).rstrip("."), (m.group(2) or "").strip()) if m else ("", "")

def antecipacoes_do_mes(receber, pagar, si, sf):
    """Detalhe das baixas pelo plano de origem, sem somar novamente ao caixa."""
    from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
    vistos = {}
    for lado, titulos in (("receber", receber), ("pagar", pagar)):
        for t in titulos:
            conta, rotulo = codigo(t.get("plano_contas"))
            nome = erp_mes.normalizar_nome(rotulo)
            # A numeração gerencial e a histórica reutilizam estes códigos.
            if lado == "receber" and re.fullmatch(r"1\.4\.3(?:\.\d+)*", conta) and nome.startswith(("antecipacoes", "antecipacao")):
                tipo = "entrada"
            elif lado == "pagar" and re.fullmatch(r"2\.13\.5(?:\.\d+)*", conta) and nome.startswith((
                    "liquidacaoderecebiveis", "liquidacaodeantecipacoesderecebiveis")):
                tipo = "liquidacao"
            elif lado == "pagar" and conta == "2.10.4" and nome == "jurosdeantecipacaoderecebiveis":
                tipo = "juros"
            else:
                continue
            if str(t.get("status") or "").strip().lower().startswith("cancel"):
                continue
            empresa = str(t.get("empresa") or t.get("empresa_id") or "Não informada")
            titulo = str(t["id"]).strip() if t.get("id") is not None else ""
            incluido = str(t.get("compoe_dre", "")).lower() == "sim"
            for pg in t.get("pagamentos") or []:
                dia = str(pg.get("data_pagamento") or pg.get("data_credito") or "")[:10]
                try:
                    dia = datetime.date.fromisoformat(dia).isoformat()
                except ValueError:
                    raise ValueError("Data inválida na baixa de antecipação.") from None
                if not si <= dia <= sf:
                    continue
                baixa = str(pg["id"]).strip() if pg.get("id") is not None else ""
                if not titulo or not baixa:
                    raise ValueError("Antecipação sem identificador de título ou baixa.")
                try:
                    valor = Decimal(str(pg.get("valor")))
                    if not valor.is_finite():
                        raise InvalidOperation
                    centavos = int((valor * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
                except InvalidOperation:
                    raise ValueError("Valor inválido na baixa de antecipação.") from None
                conciliado = pg.get("conciliado")
                if not isinstance(conciliado, bool):
                    conciliado = {"sim": True, "nao": False}.get(erp_mes.normalizar_nome(conciliado))
                mov = dict(tipo=tipo, conta=conta, titulo=titulo, baixa=baixa, dia=dia,
                           centavos=centavos, incluido=incluido, conciliado=conciliado, empresa=empresa)
                chave = (lado, titulo, baixa)
                if chave in vistos and vistos[chave] != mov:
                    raise ValueError("Baixa de antecipação alterada durante a coleta.")
                vistos[chave] = mov
    return {"versao": 1, "movimentos": list(vistos.values())}

def por_dia(titulos, ini, fim):
    """por_dia: processa dados recebidos da origem autenticada."""
    dias = {}
    for t in titulos:
        pgs = t.get("pagamentos") or []
        if pgs:
            for p in pgs:
                d = str(p.get("data_pagamento") or p.get("data_credito") or "")[:10]
                if ini <= d <= fim:
                    dias[d] = round(dias.get(d, 0.0) + float(p.get("valor") or 0), 2)
        else:
            d = str(t.get("data_pagamento") or "")[:10]
            if ini <= d <= fim:
                dias[d] = round(dias.get(d, 0.0) + valor_na_janela(t, ini, fim), 2)
    return dict(sorted(dias.items()))

def eventos_financeiros(titulos, natureza, ini, fim):
    """eventos_financeiros: processa dados recebidos da origem autenticada."""
    eventos = []
    for t in titulos:
        code, nome = codigo(t.get("plano_contas"))
        pgs = t.get("pagamentos") or [{"data_pagamento":t.get("data_pagamento"),"data_credito":t.get("data_credito"),"valor":t.get("valor_pagamento")}]
        for i, pg in enumerate(pgs):
            data = str(pg.get("data_pagamento") or pg.get("data_credito") or "")[:10]
            if not (ini <= data <= fim): continue
            valor = valor_na_janela({"pagamentos":[pg]}, ini, fim)
            eventos.append({"natureza":natureza,"empresa":str(t.get("empresa") or t.get("empresa_id") or "Não informada"),
                "tituloId":str(t.get("id")),"pagamentoId":str(pg["id"]) if pg.get("id") is not None else None,
                "indiceNaColeta":i,"data":data,"valor":valor,"contaOrigem":code,"nomeConta":nome,
                "ordensServico":erp_os.numeros_de_os(t.get("despesa")) if natureza=="entrada" else []})
    return eventos

def aplicar_trilha(registro, ini, fim, coletado_em):
    """Anexa somente vínculos inequívocos e reconciliados dentro da janela."""
    trilha = registro.get("trilhaClassificacao") or {}
    trilha.update({"de":ini,"ate":fim,"coletadoEm":coletado_em})
    chave = lambda e: (e.get("natureza"), e.get("empresa"), e.get("tituloId"))
    titulos, eventos = {}, {}
    for t in trilha.get("titulos", []): titulos.setdefault(chave(t), []).append(t)
    for e in registro.get("eventos", []): eventos.setdefault(chave(e), []).append(e)
    for k, itens in eventos.items():
        links = titulos.get(k, [])
        if len(links) != 1: continue
        if sum(round(e["valor"]*100) for e in itens) != round(links[0]["valor"]*100): continue
        for e in itens:
            e["contaGerencial"] = links[0]["contaGerencial"]
            e["regraClassificacao"] = trilha["versao"]
    # Não duplica a lista de títulos no mês: os pagamentos guardam o vínculo.
    trilha.pop("titulos", None)
    trilha["movimentosVinculados"] = sum(bool(e.get("contaGerencial")) for e in registro.get("eventos", []))
    registro["trilhaClassificacao"] = trilha

def diagnostico_janela(resposta):
    """Somente motivos fixos e status HTTP; nunca corpo, itens ou credenciais."""
    d = resposta.get("diagnostico") if isinstance(resposta, dict) else None
    d = d if isinstance(d, dict) else {}
    motivos = {
        "tempo-ou-rede": "tempo de resposta ou rede",
        "tempo-esgotado": "tempo esgotado na consulta",
        "rede-indisponivel": "rede indisponível para consultar o Mubisys",
        "orcamento-esgotado": "tempo total esgotado no conector",
        "http": "falha HTTP",
        "resposta-invalida": "resposta fora do contrato",
        "lista-ausente": "lista de títulos ausente",
        "paginacao-inconsistente": "paginação inconsistente",
        "pagina-repetida": "página repetida",
        "limite-de-paginas": "limite de páginas",
    }
    motivo = d.get("motivo")
    motivo = motivo if isinstance(motivo, str) and motivo in motivos else "nao-informado"
    http = d.get("http")
    http = http if type(http) is int and 100 <= http <= 599 else None
    texto = f"HTTP {http}" if motivo == "http" and http else motivos.get(motivo, "motivo não informado pelo conector")
    return {"motivo": motivo, "http": http, "texto": texto}


def coletar(recurso, ini, fim):
    """coletar: processa dados recebidos da origem autenticada."""
    vistos = {}

    def buscar(a, b, nivel=0):
        r, vazios, limites, tentativa = None, 0, 0, 0
        for rodada in range(12):
            try:
                r = call("dre-financas", {
                    "action": "listar", "recurso": recurso, "status": "PAGO",
                    "filtrodata": "PAGAMENTO",
                    # O ERP corta datafinal na meia-noite. [a, b] continua sendo
                    # o período contabilizado; só o limite enviado é exclusivo.
                    "datainicial": a.isoformat(), "datafinal": (b + datetime.timedelta(days=1)).isoformat(),
                })
            except JanelaGrande as e:
                r = {"ok": True, "parcial": True, "diagnostico": {"motivo": "http", "http": e.http} if e.http else {"motivo": "tempo-ou-rede"}}
            except Mubisys404:
                r = {"ok": True, "parcial": True, "diagnostico": {"motivo": "http", "http": 404}}
            if not isinstance(r, dict):
                r = {"ok": False, "parcial": True, "diagnostico": {"motivo": "resposta-invalida"}}
            diag = diagnostico_janela(r)
            completa = r.get("ok") is True and not r.get("parcial") and isinstance(r.get("itens"), list)
            if completa:
                break
            if diag.get("http") == 429:
                limites += 1
                vazios, tentativa = 0, 0
                if limites > 3:
                    break
                print(f"  limite de requisições; aguardando {60 * limites}s antes de confirmar a janela", flush=True)
                time.sleep(60 * limites)
                continue
            # O 404 também chega como resposta parcial do dre-financas (paginação): conta igual.
            if diag.get("motivo") == "http" and diag.get("http") == 404 and not (r.get("itens") or []):
                vazios += 1
            else:
                vazios = 0
            nome_recurso = recurso if recurso in ("contas-pagar", "contas-receber") else "recurso financeiro"
            print(f"  {nome_recurso} · janela {a} → {b} · tentativa {tentativa + 1}/3 incompleta: {diag['texto']}", flush=True)
            if tentativa >= 2:
                break
            time.sleep(31 if diag.get("http") == 404 else 5 * (tentativa + 1))
            tentativa += 1
        # Regra da casa: só é vazio quando três 404 seguidos concordam.
        if vazios == 3:
            print(f"  janela {a} → {b}: três 404 seguidos do Mubisys, sem pagamentos", flush=True)
            time.sleep(1.2)
            return
        diag = diagnostico_janela(r)
        expansiva = diag.get("motivo") in ("tempo-esgotado", "tempo-ou-rede", "orcamento-esgotado") or (
            diag.get("motivo") == "http" and diag.get("http") in (502, 504))
        if not completa and expansiva:
            if a >= b:
                print(f"  janela mínima {a}: consulta continua incompleta ({diag['texto']}); última versão preservada", flush=True)
                raise RuntimeError("Coleta incompleta; última versão preservada.")
            meio = a + (b - a) // 2
            print(f"  janela {a} → {b} incompleta ({diag['texto']}); partindo ao meio", flush=True)
            buscar(a, meio, nivel + 1)
            buscar(meio + datetime.timedelta(days=1), b, nivel + 1)
            return
        if r.get("ok") is not True or r.get("parcial") or not isinstance(r.get("itens"), list):
            print(f"  janela {a} → {b} não confirmada ({diag['texto']}); última versão preservada", flush=True)
            raise RuntimeError("Coleta incompleta; última versão preservada.")
        for t in (r.get("itens") or []):
            if t.get("id") is None:
                raise RuntimeError("Título sem identificador; coleta não verificável.")
            key = (str(t.get("empresa_id") or t.get("empresa") or ""), str(t["id"]))
            def financeiro(x): return [x.get(k) for k in ("compoe_dre","plano_contas","valor_pagamento","data_pagamento","pagamentos")]
            if key in vistos and financeiro(vistos[key]) != financeiro(t):
                t = unir_titulo(vistos[key], t)
            vistos[key] = t
        time.sleep(1.2)

    for a, b in fatias(ini, fim):
        buscar(a, b)
    return list(vistos.values())

CACHE_OS = RAIZ / ".cache" / "os.json"

def buscar_os(recebimentos, orcamento_s=1500):
    """buscar_os: processa dados recebidos da origem autenticada."""
    cache = {}
    if CACHE_OS.exists():
        try:
            cache = json.loads(CACHE_OS.read_text())
        except Exception:
            cache = {}
    querer = []
    for t in recebimentos:
        querer.extend(erp_os.numeros_de_os(t.get("despesa")))

    def _precisa(n):
        o = cache.get(n)
        if not isinstance(o, dict) or "_erro" in o:
            return True
        return (str(o.get("status") or "").strip().lower() != "entregue"
                or time.time() - float(o.get("_dreConsultadoEm") or 0) > 6 * 3600)
    falta = [n for n in sorted(set(querer)) if _precisa(n)]
    print(f"OS citadas: {len(set(querer))} · em cache: {len(set(querer)) - len(falta)} · a buscar: {len(falta)}")

    inicio = time.time()
    buscadas = 0
    falhou = []
    for n in falta:
        if time.time() - inicio > orcamento_s:
            print(f"  orçamento de tempo estourou com {len(falta) - buscadas} OS pendentes")
            break
        concluida = False
        for tentativa in range(4):
            espera = 5 * (tentativa + 1)
            try:
                r = call("dre-financas", {"action": "listar", "recurso": f"ordem-servico/numero/{n}"},
                         timeout=60, tentativas=2)
                if r.get("ok") and not r.get("parcial"):
                    itens = r.get("itens")
                    resposta = itens[0] if isinstance(itens, list) and len(itens) == 1 else None
                    if not isinstance(resposta, dict): raise ValueError("O.S. inválida")
                    cache[n] = {**resposta, "_dreConsultadoEm": time.time()}
                    concluida = True
                    break
                if (r.get("diagnostico") or {}).get("http") == 429:
                    espera = 60 * (tentativa + 1)
            except MubisysLimite:
                espera = 60 * (tentativa + 1)
            except Mubisys404:
                espera = 31
            except Exception:
                pass
            if tentativa < 3 and time.time() - inicio + espera < orcamento_s:
                time.sleep(espera)
            else:
                break
        if not concluida:
            cache.pop(n, None)
            falhou.append(n)
        buscadas += 1
        time.sleep(2.5)

    if falhou:
        print(f"  {len(falhou)} OS falharam e NÃO entraram no cache (serão rebuscadas)")
    CACHE_OS.parent.mkdir(parents=True, exist_ok=True)
    CACHE_OS.write_text(json.dumps(cache, ensure_ascii=False))

    return {n:o for n,o in cache.items() if isinstance(o,dict) and "_erro" not in o
            and time.time() - float(o.get("_dreConsultadoEm") or 0) <= 6 * 3600}

def listar_meses():
    """Todos os meses gravados no servidor (paginado; falha em vez de meia lista)."""
    lista = call("dre-sync", {"action": "list"}, 90) or {}
    if lista.get("ok") is not True or not isinstance(lista.get("itens"),list): raise RuntimeError("Histórico não confirmado")
    meses_servidor = lista["itens"]
    offset = lista.get("nextOffset")
    while offset is not None:
        lista = call("dre-sync", {"action":"list", "offset":offset}, 90)
        if lista.get("ok") is not True or not isinstance(lista.get("itens"),list): raise RuntimeError("Histórico parcial")
        meses_servidor.extend(lista["itens"])
        prox = lista.get("nextOffset")
        if prox is not None and prox <= offset: raise RuntimeError("Paginação inválida")
        offset = prox
    return meses_servidor

# Baixa lançada com data retroativa (pagamento de julho registrado em
# setembro) só entrava se alguém pedisse o mês à mão: a rotina relê M-1 e M.
# Agora M-2 e M-3 também são relidos, mas no máximo uma vez a cada
# RECOLETA_DIAS e só se vieram do ERP (planilha segue protegida).
RECOLETA_DIAS = 7
def retroativos(corrente, meses_servidor, agora):
    m1 = (corrente - datetime.timedelta(days=1)).replace(day=1)
    m2 = (m1 - datetime.timedelta(days=1)).replace(day=1)
    m3 = (m2 - datetime.timedelta(days=1)).replace(day=1)
    alvos = []
    for ini in (m3, m2):
        label = f"{PT[ini.month - 1]}/{ini.year}"
        reg = next((r for r in meses_servidor if r.get("label") == label), None)
        if not reg or reg.get("origem") != "erp":
            continue
        ts = (reg.get("qualidade") or {}).get("coletadoEm") or reg.get("atualizadoEm") or ""
        try:
            quando = datetime.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        except ValueError:
            quando = None
        if quando is None or quando.tzinfo is None or agora - quando >= datetime.timedelta(days=RECOLETA_DIAS):
            alvos.append(ini)
    return alvos

def sem_trilha(registro):
    """Carga histórica (Fase 10.1): o mês antigo vai sem a trilha por pagamento, que é
    ~80% do registro e o app baixaria a cada entrada (10 anos dariam ~36 MB). A trilha
    já foi conferida contra os totais antes daqui; contas, totais e qualidade ficam.
    A tela trata o mês como "sem trilha detalhada", como os meses de planilha."""
    eventos = registro.pop("eventos", None) or []
    if isinstance(registro.get("trilhaClassificacao"), dict):
        trilha = registro["trilhaClassificacao"]
        trilha["movimentosVinculados"] = 0
        # Meses compactados conservam a correspondência das contas, sem
        # armazenar títulos, pessoas ou pagamentos individuais.
        origens = {}
        for e in eventos:
            conta, origem = e.get("contaGerencial", ""), e.get("contaOrigem", "")
            if (e.get("natureza") == "saida" and e.get("regraClassificacao") == trilha.get("versao")
                    and all(re.fullmatch(r"2(?:\.[0-9]+)+", cod or "") for cod in (conta, origem))):
                origens.setdefault(conta, set()).add(origem)
        if origens:
            trilha["origensPorConta"] = {c: sorted(itens) for c, itens in origens.items()}
    registro.setdefault("qualidade", {})["trilha"] = "resumida"
    return registro

def main(on_month=None):
    hoje = datetime.date.today()
    arg_mes = next((a for a in sys.argv[1:] if not a.startswith("--")), None)
    if arg_mes:
        ano, mes = (int(x) for x in arg_mes.split("-")[:2])
        alvos = [datetime.date(ano, mes, 1)]
    else:
        corrente = hoje.replace(day=1)
        alvos = [corrente]

        alvos.insert(0, (corrente - datetime.timedelta(days=1)).replace(day=1))
        if os.environ.get("DRE_PUBLISH") == "1":
            agora = datetime.datetime.now(datetime.timezone.utc)
            try:
                alvos = retroativos(corrente, listar_meses(), agora) + alvos
            except Exception as e:
                # Releitura antiga é extra: não pode travar a coleta de M-1 e M.
                print(f"Releitura de meses antigos adiada: {e}")
    for ini in alvos:
        resultado = processar(ini)
        if on_month:
            on_month(resultado)

def nomes_do_historico(meses):
    # A lista chega em ordem de id (Abr, Ago, ...). Uma linha anterior à
    # renumeração nunca deve desfazer a classificação já conferida.
    nomes = {}
    def prioridade(reg):
        revisado = (reg.get("trilhaClassificacao") or {}).get("versao") == "caixa-rev5-2"
        return (revisado, reg.get("atualizadoEm") or "")
    for reg in sorted(meses, key=prioridade, reverse=True):
        for c in reg.get("cells") or []:
            if c.get("name") and c.get("code") and c["name"] != c["code"]:
                nomes.setdefault(c["code"], c["name"])
    return nomes


def processar(ini, meses_servidor=None):
    """Um mês do ERP. meses_servidor: a lista já lida do servidor (a carga histórica lê
    uma vez só); sem ela, lê aqui. Devolve o estado e quantas O.S. citadas não foram lidas."""
    fim = (ini + datetime.timedelta(days=32)).replace(day=1) - datetime.timedelta(days=1)
    fim_coleta = fim_consulta(ini, fim)
    label = f"{PT[ini.month - 1]}/{ini.year}"
    si, sf = ini.isoformat(), fim_coleta.isoformat()
    execucao_id = os.environ.get("GITHUB_RUN_ID") or str(uuid.uuid4())
    print(f"lendo {label} ({si} → {sf})")

    cfg_res = call("dre-sync", {"action": "getCfg"}, 60)
    if cfg_res.get("ok") is not True: raise RuntimeError("Configurações não confirmadas")
    cfg_atual = cfg_res.get("cfg") or {}
    regras_privadas = (cfg_atual.get("regras") or {}).get("classificacaoPrivada")
    if not isinstance(regras_privadas,dict) or regras_privadas.get("versao") != 1:
        raise RuntimeError("Configuração privada de classificação não validada; nada foi gravado.")

    produtos_aprovados = regras_privadas.get("produtos", {})
    if not isinstance(produtos_aprovados, dict) or any(
        not isinstance(nome, str) or conta not in set(erp_os.MAPA_CONTA.values())
        for nome, conta in produtos_aprovados.items()
    ):
        raise RuntimeError("Famílias privadas de produtos inválidas; nada foi gravado.")
    mapa_produtos, destinos = erp_os.vincular_modelos(
        {**erp_os.MAPA_CONTA, **produtos_aprovados}, regras_privadas.get("modelos", {}))

    pagar = coletar("contas-pagar", ini, fim_coleta)
    receber = coletar("contas-receber", ini, fim_coleta)
    antecipacoes = antecipacoes_do_mes(receber, pagar, si, sf)
    na_dre = lambda L: [t for t in L if str(t.get("compoe_dre", "")).lower() == "sim"]
    pagar, receber = na_dre(pagar), na_dre(receber)

    por_codigo, sem_codigo_desp = {}, 0.0
    for t in pagar:
        v = valor_na_janela(t, si, sf)
        c, nome = codigo(t.get("plano_contas"))
        if not c:
            sem_codigo_desp += v
            continue
        e = por_codigo.setdefault(c, {"nome": nome, "valor": 0.0})
        e["valor"] += v
    for c in por_codigo:
        por_codigo[c]["valor"] = round(por_codigo[c]["valor"], 2)

    rec_total = round(sum(valor_na_janela(t, si, sf) for t in receber), 2)
    rec_class = round(sum(valor_na_janela(t, si, sf) for t in receber if codigo(t.get("plano_contas"))[0]), 2)
    desp_total = round(sum(valor_na_janela(t, si, sf) for t in pagar), 2)

    def fatura_sem_detalhe(titulo):
        conta, nome = codigo(titulo.get("plano_contas"))
        gerencial, _, _ = erp_mes.ajustar_conta(conta, nome, titulo.get("descricao"))
        return gerencial in ("", "2", "2.99", "2.99.1")

    fatura = [t for t in pagar if fatura_sem_detalhe(t)]
    fatura_v = round(sum(valor_na_janela(t, si, sf) for t in fatura), 2)

    operacionais = [t for t in receber if t.get("tipo") == "Receita operacional"]
    cache_os = buscar_os(operacionais)
    por_produto, diag_os = erp_os.ratear(operacionais, cache_os,
                                         lambda t: valor_na_janela(t, si, sf), destinos)

    contas_os, produtos_sem_conta = erp_os.por_conta(por_produto, mapa_produtos)
    for t in receber:
        if t.get("tipo") == "Receita operacional":
            continue
        c, _ = codigo(t.get("plano_contas"))
        if c:
            contas_os[c] = round(contas_os.get(c, 0.0) + valor_na_janela(t, si, sf), 2)

    empresas = {}
    for nome, L in (("receita", receber), ("despesa", pagar)):
        for t in L:
            e = empresas.setdefault(str(t.get("empresa") or "?"), {"receita": 0.0, "despesa": 0.0})
            e[nome] = round(e[nome] + valor_na_janela(t, si, sf), 2)

    previa = {
        "label": label,
        "geradoEm": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "periodo": {"de": si, "ate": sf},
        "totais": {"receita": rec_total, "despesa": desp_total},
        "receitaClassificada": rec_class,
        "porCodigo": por_codigo,
        "porDia": {"receita": por_dia(receber, si, sf), "despesa": por_dia(pagar, si, sf)},
        "receitaPorProduto": por_produto,
        "receitaPorConta": contas_os,
        "produtosSemConta": produtos_sem_conta,
        "diagOS": diag_os,
        "empresas": empresas,
        "faturaCartao": {
            "valor": fatura_v,
            "titulos": [{"origem": t.get("origem"), "descricao": t.get("descricao"),
                         "valor": round(valor_na_janela(t, si, sf), 2)} for t in fatura],
        },
        "diag": {
            "titulosReceita": len(receber),
            "titulosDespesa": len(pagar),
            "despesaSemCodigo": round(sem_codigo_desp, 2),
            "despesaSemQuebra": fatura_v,
            "receitaSemCodigo": round(rec_total - rec_class, 2),
            "contas": len(por_codigo),
        },
    }

    if meses_servidor is None:
        meses_servidor = listar_meses()
    for reg in sorted(meses_servidor, key=lambda r:r.get("atualizadoEm", "")):
        for campo, mapa in (reg.get("mapeamento") or {}).items():
            cfg_atual.setdefault(campo, {}).update(mapa)
    nomes_contas = nomes_do_historico(meses_servidor)

    registro, cod_produtos, cod_remanejadas = erp_mes.montar(
        label, receber, pagar, por_produto, lambda t: valor_na_janela(t, si, sf),
        codigo, cfg_atual.get("produtosCodigo"), mapa_produtos, nomes_contas,
        cfg_atual.get("contasRemanejadas"), regras_privadas)

    previa["pendencias"] = registro.get("pendencias") or []
    registro["antecipacoes"] = antecipacoes

    registro["eventos"] = eventos_financeiros(receber,"entrada",si,sf) + eventos_financeiros(pagar,"saida",si,sf)
    for natureza,total in (("entrada",rec_total),("saida",desp_total)):
        if abs(sum(e["valor"] for e in registro["eventos"] if e["natureza"]==natureza)-total) > .011:
            raise RuntimeError("Trilha de pagamentos não fecha; nada foi gravado.")
    aplicar_trilha(registro,si,sf,previa["geradoEm"])
    registro["previaERP"] = previa
    registro["mapeamento"] = {"produtosCodigo":cod_produtos, "contasRemanejadas":cod_remanejadas}
    registro["qualidade"] = {
        "execucaoId":execucao_id, "coletadoEm":previa["geradoEm"], "de":si,
        "ate":min(fim, datetime.date.today()).isoformat(), "regra":"caixa-v2",
        "estado":"parcial" if fim >= datetime.date.today() else "aguardando-conferencia",
        "escopo":"compõe DRE", "conciliado":False, "apiContratoValidado":False,
        "titulosReceita":len(receber), "titulosDespesa":len(pagar)
    }
    valores = {c["code"]:c["value"] for c in registro["cells"]}
    if abs(valores.get("1",0)-rec_total) > .011 or abs(valores.get("2",0)-desp_total) > .011:
        raise RuntimeError("Os totais de controle não fecham; nada foi gravado.")
    from erp_permutas import separar
    confirmacoes_permutas=cfg_atual.get("regras",{}).get("permutas",{}).get("confirmacoesDinheiro",[])
    registro["permutas"] = separar(pagar, receber, si, sf,confirmacoes_permutas)
    from erp_permutas_detalhes import detalhar
    registro["permutasDetalhes"] = detalhar(pagar, receber, si, sf,confirmacoes_permutas)
    registro["permutasDetalhes"]["totaisConferemDRE"] = True
    if os.environ.get("DRE_SEM_TRILHA") == "1":
        sem_trilha(registro)

    # O estado sai igual com ou sem gravar: a simulação diz o que a gravação faria.
    antigo = next((r for r in meses_servidor if r.get("id") == registro["id"]), None)
    if not (receber or pagar):
        print(f"NÃO gravei {label}: nenhum lançamento no período ainda.")
        estado = 'vazio'
    elif antigo and antigo.get("origem") != "erp" and "--forcar" not in sys.argv:
        print(f"NÃO gravei {label}: já existe e veio da planilha "
              f"(atualizado em {antigo.get('atualizadoEm')}). "
              f"Use --forcar para substituir.")
        estado = 'preservado'
    elif "--dry" in sys.argv or os.environ.get("DRE_PUBLISH") != "1":
        print("(--dry: não gravou nada no servidor)")
        estado = 'simulado'
    else:
        registro["atualizadoEm"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        r = call("dre-sync", {"action": "upsert", "registro": registro, "baseAtualizadoEm":(antigo or {}).get("atualizadoEm"), "operacaoId":execucao_id+":"+registro["id"]}, 90)
        if r.get("conflito"):
            raise RuntimeError("Conflito: versão concorrente preservada.")
        elif r.get("ok") is not True:
            raise RuntimeError("Gravação não confirmada pelo servidor.")
        else:
            print(f"mês {label} gravado do ERP ({len(registro['cells'])} contas)")
            estado = 'gravado'

    d = previa["diag"]
    print(f"Conferência: {d['titulosReceita']} títulos de receita; {d['titulosDespesa']} de despesa; "
          f"{d['contas']} contas; {diag_os['rateados']}/{diag_os['titulos']} títulos rateados; "
          f"{len(registro['pendencias'])} pendências. Valores comerciais omitidos do log.")
    return {'label': label, 'estado': estado, 'osFaltando': len(diag_os.get('osFaltando') or [])}

if __name__ == "__main__":
    main()
