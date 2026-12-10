# Retrabalho · fontes e contrato de leitura

## Fonte confirmada e implementação

O PCP compartilha o projeto Supabase e mantém O.S. na coleção `os` de `pcp_registros`. A inspeção de metadados confirmou `retrabalho` booleano, `dataRetrabalho`, `causa`, `causaRaiz`, `problema`, `servico`, `numero`, `cliente` e `statusERP`. Nenhum registro empresarial foi incorporado ao repositório.

A ação autenticada `dre-sync / retrabalhos` consulta essa coleção com `SELECT`, projeta apenas os campos necessários e mantém paginação ordenada por ID. Exige crachá DRE válido; o token de máquina/coleta não abre essa consulta. Nenhuma tabela, política, credencial ou permissão existente é alterada.

O retorno identifica a cobertura como incompleta: uma marcação atual por O.S. não comprova o histórico de todas as ocorrências. `dataRetrabalho` é obrigatória para atribuir a marcação ao mês. `atualizado_em`, data de venda e data de fechamento não a substituem. Registros sem data válida são contados separadamente.

`valorTotal` da O.S. não é usado como custo. A empresa financeira, o custo e os vínculos contábeis ficam ausentes até haver uma fonte explícita e validada.

## Resposta da leitura PCP

```json
{
  "ok": true,
  "versao": 1,
  "fonte": "PCP · cache de O.S.",
  "consultadoEm": "2026-09-12T12:00:00Z",
  "periodo": {"de": "2026-09-01", "ate": "2026-09-30"},
  "itens": [],
  "cobertura": {
    "completa": false,
    "semData": 0,
    "limitada": false,
    "custoDisponivel": false,
    "historicoOcorrenciasCompleto": false
  }
}
```

Datas e IDs dos exemplos são fictícios. A projeção exclui telefone, CPF/CNPJ, endereço, GPS, equipe, fotos e anexos. A consulta não chama a API do ERP.

## Contrato opcional do cache mensal do DRE

A interface também lê `registro.retrabalhos` ou `registro.previaERP.retrabalhos`, sem gravar esses campos. Um coletor futuro poderá acrescentar a estrutura abaixo ao JSON existente, após confirmar a origem e as regras; não é necessária uma tabela nova para a interface atual.

```json
{
  "retrabalhoCobertura": {"completa": false, "fonte": "Fonte validada", "ate": "2026-09-12"},
  "retrabalhos": [{
    "id": "RT-FICTICIO-001",
    "empresa": "Empresa Fictícia",
    "osId": null,
    "osNumero": "OS-FICTICIA-001",
    "osOrigemId": null,
    "cliente": "Cliente Fictício",
    "servico": "Impressão de teste",
    "motivo": "Ajuste de acabamento de teste",
    "data": "2026-09-12",
    "status": "Concluído",
    "custoRegistrado": 250.00,
    "custoEstimado": 300.00,
    "contas": ["2.12.1"],
    "movimentosIds": ["PAGAMENTO-FICTICIO-001"],
    "incluidoDRE": true
  }]
}
```

- Valores são números em reais, com centavos; ausente é `null`, não zero. Valores negativos são recusados neste contrato de custo; estornos exigem regra específica futura.
- `contas` usa os códigos canônicos do DRE. Código de origem do ERP deve passar pela tradução já existente, com rastreabilidade.
- `movimentosIds` identifica pagamentos; a interface exige também a empresa para abrir o vínculo. Número de O.S. e ID do ERP não são tratados como a mesma coisa.
- `incluidoDRE` é uma informação da fonte, não uma dedução. Nunca gera uma nova subtração no resultado.
- Estimativa é somada separadamente apenas nos itens sem custo registrado.
- IDs estáveis são deduplicados dentro da mesma empresa. Versões divergentes são sinalizadas.
- Eventos financeiros com `retrabalho: true` e `retrabalhoId` podem alimentar a análise; pagamentos distintos são somados e IDs de pagamento repetidos não são contados novamente.

## Pendências da carga

1. Registrar todas as ocorrências, e não apenas a última marcação da O.S.; distinguir O.S. original e O.S. de retrabalho.
2. Preencher data de ocorrência e empresa financeira a partir de campos próprios.
3. Definir custo registrado: materiais, horas, terceiros, transporte e demais componentes, com origem e critério. Uma estimativa precisa de versão e data.
4. Vincular as contas canônicas e os pagamentos ou lançamentos por identificadores reais.
5. Confirmar se o custo já está no resultado, sua base (Caixa/Competência) e os períodos em que foi reconhecido.
6. Tratar cancelamentos, estornos e múltiplas ocorrências sem duplicação.
7. Atestar cobertura e reconciliação antes de marcar `completa: true`.

Sem esses campos, a lista operacional funciona, mas custo total, impacto contábil e margem de retrabalho continuam pendentes. Nenhum preenchimento foi realizado automaticamente no ERP ou no PCP.
