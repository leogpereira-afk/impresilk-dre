/* Perguntas e critérios usados pelos painéis de detalhe. */
window.GGuia = {
  "inicio": [
    "Dashboard",
    "O que preciso resolver hoje e o que explica o resultado?",
    [
      "Saldo disponível (R$ · posição por conta). Some saldos conciliados livres de bloqueios, sem limite de crédito. Abra os bancos incluídos, a data e as restrições. Se houver apenas saldo calculado, nomeie-o assim.",
      "Menor saldo previsto (R$ · semana crítica). Use o mínimo da projeção de 13 semanas, incluindo a abertura e o menor saldo diário quando houver datas conhecidas. Ao clicar, mostre os compromissos que levam ao menor saldo e as lacunas de cobertura.",
      "Recebíveis vencidos (R$ · % da carteira). Some o saldo elegível vencido e abra os maiores atrasos por cliente. Indique a data da posição.",
      "Pagamentos próximos (R$ · hoje até D+7). Mostre o que vence hoje e nos sete dias seguintes, separado dos atrasados e das provisões. Abra por dia e fornecedor.",
      "Resultado do período (R$ · % da receita bruta). Reproduza o segundo quadro da DRE na mesma base. Abra os três grupos com maior impacto na variação, quando comparáveis."
    ]
  ],
  "lancamentos": [
    "Lançamentos",
    "Quais movimentos formam o número e quais ainda precisam de conferência?",
    [
      "Entradas realizadas (R$ · baixas de entrada). Abra os recebimentos por data da baixa e natureza, distinguindo vendas de empréstimos e outras entradas.",
      "Saídas realizadas (R$ · baixas de saída). Abra despesas, compras, amortizações e investimentos, com a natureza de cada movimento.",
      "Movimento líquido (R$ · entradas menos saídas). Concilie com a mesma seleção da DFC. Mostre as duas pontas de transferências próprias por banco e elimine pares comprovados no total consolidado.",
      "Sem classificação (R$ · nº de movimentos). Some a magnitude de eventos únicos sem destino confirmado. Abra código original, motivo e opções de revisão.",
      "Possíveis duplicidades (Nº de grupos suspeitos). Agrupe ocorrências por chaves de origem e mostre a evidência. Coincidência de valor e data pede conferência, sem exclusão automática."
    ]
  ],
  "caixa": [
    "Fluxo de Caixa",
    "De onde veio o dinheiro, onde foi aplicado e quando pode faltar?",
    [
      "Saldo inicial (R$ · abertura). Abra a origem do saldo e o fechamento anterior por conta. Mostre divergências de continuidade.",
      "Entradas (R$ · realizado e esperado). Exiba as baixas até o corte e o saldo a receber projetado depois dele em linhas separadas.",
      "Saídas (R$ · realizado e esperado). Distinga baixas, títulos ainda abertos e provisões sem título. Uma provisão convertida em título sai da previsão original.",
      "Saldo final (R$ · realizado ou projetado). Abertura mais entradas menos saídas e ajustes documentados. Abra a memória por dia ou semana.",
      "Menor saldo (R$ · data ou semana). Inclua a abertura e os saldos de encerramento na frequência disponível. Informe separadamente o primeiro rompimento da reserva, a data do mínimo e a insuficiência máxima."
    ]
  ],
  "diario": [
    "Fechamento de Caixa Diário",
    "O saldo observado confere com o que o sistema esperava para cada conta?",
    [
      "Abertura (R$ · dia e conta). Use o saldo final conferido anterior. Destaque abertura ausente ou alterada.",
      "Movimento líquido (R$ · créditos menos débitos). Mostre os lançamentos do dia na conta, incluindo a respectiva ponta das transferências.",
      "Saldo esperado (R$ · fim do dia). Some a abertura e os movimentos registrados na mesma data de corte, discriminando ajustes comprovados.",
      "Saldo observado (R$ · extrato ou contagem). Use uma evidência independente, com hora e responsável. Um saldo do próprio ERP não valida a si mesmo.",
      "Diferença (R$ · observado menos esperado). Mostre o valor com sinal por conta. Na visão geral, some os valores absolutos das diferenças e mostre quantas contas estão pendentes."
    ]
  ],
  "pagar": [
    "Contas a Pagar",
    "Quais obrigações exigem atenção para evitar atraso ou interrupção da produção?",
    [
      "A pagar em aberto (R$ · saldo na janela). Some uma vez o saldo dos títulos elegíveis, inclusive vencidos. Informe a última data coberta.",
      "Vencido (R$ · % do aberto). Use vencimento anterior à data de posição. Separe a dívida antiga conforme o corte configurado.",
      "Vence hoje (R$ · quantidade). Abra os títulos da data, com fornecedor e prioridade operacional documentada.",
      "Próximos 7 dias (R$ · D+1 a D+7). Agrupe por dia e destaque compromissos vinculados a entregas. Mostre D+8 a D+30 e o restante em separado na grade.",
      "Provisões (R$ · fora do aberto). Separe previsões de folha, cartão e recorrências que ainda não viraram título. Mostre vínculos pendentes antes de projetar."
    ]
  ],
  "receber": [
    "Contas a Receber",
    "Quem deve, há quanto tempo e que recebimento está em risco?",
    [
      "A receber em aberto (R$ · saldo da carteira). Use o saldo líquido informado pela carga. Não desconte de novo o valor já recebido.",
      "Vencido (R$ · títulos em atraso). Mostre as faixas de 1 a 30, 31 a 60, 61 a 90 e acima de 90 dias. Abra a lista de cobrança.",
      "Vence hoje (R$ · quantidade). Destaque os vencimentos do dia sem considerá-los em atraso. Diferencie baixa de promessa para não antecipar o caixa.",
      "Próximos 7 dias (R$ · D+1 a D+7). Abra recebimentos esperados por vencimento. Exiba promessa documentada em coluna distinta da data contratual.",
      "Inadimplência (% · vencido sobre aberto). Use numerador e denominador do mesmo corte e horizonte. Abra a concentração por cliente e a dívida antiga excluída."
    ]
  ],
  "dre": [
    "DRE Gerencial",
    "Quanto das vendas sobra para pagar a estrutura, qual é o resultado e por que o banco variou?",
    [
      "Receita Bruta (R$ · período e comparação). Em Caixa, rotule “Receita bruta recebida” e use as vendas recebidas. Em Competência, use as vendas reconhecidas. Abra por linha de negócio disponível e mostre quantos meses compõem o total.",
      "Lucro Final (R$ · % da receita bruta). Em Caixa, exiba “Resultado gerencial de caixa” antes das movimentações fora do resultado. Em Competência, mostre “Lucro líquido” ou “Prejuízo líquido”. Abra a formação do resultado e a ponte até o caixa quando disponível.",
      "Margem de Contribuição (R$ · % da receita bruta). Receita bruta menos deduções, custos e despesas variáveis. Abra insumos, terceirização, comissões e demais parcelas conforme classificação. Se faltar separação entre fixos e variáveis, informe a pendência.",
      "Ponto de Equilíbrio (R$/mês · janela da média). Reutilize a memória de Preço e margem. Mostre quanto é preciso vender por mês para cobrir a estrutura, as premissas e a distância para uma venda mensal comparável.",
      "Custo com Pessoal (% da receita bruta · R$). Abra apenas a rubrica Pessoal e seus componentes. Mostre as inclusões e exclusões. Compare o peso em pontos percentuais e o custo em reais. Proteja os dados individuais."
    ]
  ],
  "auditoria": [
    "DRE Auditoria",
    "Quanto do resultado consigo comprovar e o que impede o fechamento?",
    [
      "Diferença de caixa (R$ · após a ponte). Compare resultado ajustado pelos movimentos fora da DRE com entradas menos saídas da mesma fonte. Abra a diferença por empresa e mês. Mostre o total absoluto sem compensar divergências.",
      "Sem classificação (R$ · % das saídas). Mostre saídas sem plano sobre saídas totais, incluindo a parcela própria de 2.99 quando aplicável. Identifique entradas a classificar em separado.",
      "Cobertura da trilha (% · valor rastreável). Divida o valor absoluto dos movimentos com vínculo único reconciliado pelo total absoluto elegível do mesmo universo. Mostre também a cobertura em quantidade e a parte sem evidência. Só informe cobertura integral quando a carga reconciliar com um total de controle independente.",
      "Conflitos de contas (Nº de casos). Liste códigos repetidos, renomeações, destinos ambíguos, rateios inválidos e divergências de totalização sem contar a mesma causa várias vezes.",
      "Pendências críticas (Nº · valor afetado). Abra falhas que exigem revisão, com prazo e responsável se registrados. Conte o valor de cada movimento uma única vez. Sem chave confiável, informe apenas a quantidade."
    ]
  ],
  "orcamento": [
    "Orçado vs Realizado",
    "Quanto nos afastamos da meta aprovada e quais contas explicam a diferença?",
    [
      "Orçado (R$ · versão aprovada). Mostre a medida escolhida e o orçamento aprovado do período. Preserve o original, a revisão e as respectivas vigências.",
      "Realizado (R$ · mesma base). Use a mesma rubrica, empresa, centro e intervalo. Mostre a parcela sem referência orçamentária.",
      "Desvio em reais (R$ · realizado menos orçado). Abra a contribuição de cada conta. Sinalize o efeito gerencial conforme a natureza, sem inverter o sinal matemático.",
      "Desvio relativo (% · sobre orçado positivo). Calcule o desvio dividido pela referência positiva. Quando a referência for zero, mostre “Sem base percentual” e o valor em reais. Meta ausente significa “Sem orçamento”.",
      "Projeção de fechamento (R$ · cenário identificado). Some o realizado até o corte à previsão documentada do restante. Mostre a diferença para o aprovado. Sem premissas, mantenha a projeção indisponível."
    ]
  ],
  "planejamento": [
    "Planejamento",
    "Em que semana a empresa fica abaixo da reserva e qual decisão evita isso?",
    [
      "Saldo inicial (R$ · data de partida). Abra a conta e a fonte do saldo. Mostre se veio de fechamento, cálculo parcial ou premissa manual.",
      "Recebimentos previstos (R$ · cenário). Mostre entradas elegíveis, fator de recebimento e premissas manuais. Abra por semana e origem.",
      "Pagamentos previstos (R$ · obrigações e previsões). Separe títulos, provisões e compromissos manuais. Sinalize sobreposição antes de incluir no cenário.",
      "Menor saldo (R$ · semana e data). Inclua a abertura e o menor saldo no nível disponível. Quando houver datas reais, detecte o menor saldo diário mesmo dentro de uma semana positiva. Mostre quando a reserva foi rompida pela primeira vez. Abra os movimentos que mais pesam.",
      "Necessidade de caixa (R$ · para manter a reserva). Calcule o máximo entre zero e (reserva − menor saldo projetado) e indique as premissas e a janela. Sem cobertura, indique o risco de subestimação."
    ]
  ],
  "detalhe": [
    "Plano de Contas",
    "Cada conta tem o destino correto na DRE e no caixa?",
    [
      "Contas no catálogo (Nº · por origem e versão). Conte chaves únicas do catálogo selecionado. Diferencie o cadastro completo das contas observadas em determinado período.",
      "Contas com movimento (Nº · no recorte). Conte contas com lançamentos próprios identificados, inclusive as que zeraram por estorno. Se houver só saldos, use o título “Contas com saldo diferente de zero”.",
      "Mapeadas (% · quantidade coberta). Use contas elegíveis com destino explícito e vigente sobre contas elegíveis. Abra o que compõe o denominador e o tratamento das contas fora do resultado.",
      "Sem vínculo (Nº · valor associado). Abra contas sem correspondência confirmada e sua exposição, sem somar pai e filhas.",
      "Conflitos (Nº · a conferir). Mostre códigos com múltiplos significados, nomes alterados, vigência sobreposta ou alocação sem regra."
    ]
  ],
  "pessoas": [
    "Clientes / Fornecedores",
    "De quem dependemos para receber e quais fornecedores concentram nossos compromissos?",
    [
      "Contrapartes com saldo (Nº · por papel). Conte clientes ou fornecedores identificados na aba selecionada. Separe saldos sem identificação estável.",
      "Em aberto (R$ · posição da aba). Na aba Clientes, use Contas a Receber. Em Fornecedores, use Contas a Pagar. Repita exatamente o mesmo corte e horizonte da respectiva carteira.",
      "Vencido (R$ · % do aberto). Abra os títulos vencidos por faixa e contraparte. Destaque o maior atraso documentado.",
      "Próximos 7 dias (R$ · D+1 a D+7). Abra a agenda de vencimentos por cliente ou fornecedor. Mostre os vencimentos de hoje à parte.",
      "Concentração dos cinco maiores (% · saldo aberto). Divida o saldo dos cinco maiores identificados pelo saldo total elegível da aba. Exiba o peso do saldo sem identificação. Não use um ranking só de vencidos para representar toda a carteira."
    ]
  ],
  "config": [
    "Configurações",
    "As informações estão atualizadas, completas e liberadas para o perfil correto?",
    [
      "Última coleta válida (Data e hora · por fonte). Mostre corte do ERP, hora da coleta e última leitura da nuvem como eventos distintos. Abra o histórico de cargas.",
      "Fontes atrasadas (Nº · atualização esperada). Compare com a frequência cadastrada por fonte. Sem prazo definido, informe a idade sem inventar um limite.",
      "Cargas com falha (Nº · período selecionado). Abra o motivo resumido, a última versão íntegra e os módulos atingidos. Não exponha credenciais nem respostas privadas.",
      "Cobertura dos meses (Nº válidos / esperados). Mostre lacunas e períodos parciais por base. Ter registros é diferente de ter encerrado o período.",
      "Fechamentos (Nº · por situação). Abra o calendário de períodos fechados, pendentes ou reabertos. Diferencie os fechamentos diários dos mensais."
    ]
  ]
};
