# Matriz de validação · Impresilk + Universo

A leitura usa o consolidado recebido. O escopo por empresa e a eliminação de transferências só podem ser detalhados com vínculo documentado. Os indicadores usam o horário de Brasília da origem. O acesso é o perfil autenticado da DRE e o detalhe de carteiras e bancos exige administração. O nível indica capacidade da fonte, sujeito ao corte e à cobertura de cada mês.

O sinal do valor é preservado. A despesa entra uma vez com sinal negativo na formação do resultado. Percentuais usam base positiva indicada na descrição ou receita bruta do mesmo escopo. A cobertura incompleta suspende o total ou identifica o subtotal.

## Dashboard

O que preciso resolver hoje e o que explica o resultado?

Fonte e campos · Bancos, giro, carteira e DRE · saldo, vencimento, valor e resultado\
Chave · conta, título, mês\
Data de referência · posição e período\
Use Visão Geral, DRE, carteiras e Planejamento. O saldo disponível depende de conciliação por conta e informação de bloqueios.

- **Parcial** · Saldo disponível (R$ · posição por conta). Some saldos conciliados livres de bloqueios, sem limite de crédito. Abra os bancos incluídos, a data e as restrições. Se houver apenas saldo calculado, nomeie-o assim.
- **Parcial** · Menor saldo previsto (R$ · semana crítica). Use o mínimo da projeção de 13 semanas, incluindo a abertura e o menor saldo diário quando houver datas conhecidas. Ao clicar, mostre os compromissos que levam ao menor saldo e as lacunas de cobertura.
- **Disponível** · Recebíveis vencidos (R$ · % da carteira). Some o saldo elegível vencido e abra os maiores atrasos por cliente. Indique a data da posição.
- **Disponível** · Pagamentos próximos (R$ · hoje até D+7). Mostre o que vence hoje e nos sete dias seguintes, separado dos atrasados e das provisões. Abra por dia e fornecedor.
- **Disponível** · Resultado do período (R$ · % da receita bruta). Reproduza o segundo quadro da DRE na mesma base. Abra os três grupos com maior impacto na variação, quando comparáveis.

Parta da Visão Geral. Mantenha receita, margem, CMV, variação do caixa e retrabalho acessíveis. Diferencie o mês selecionado da posição de hoje e das projeções futuras.
Mostre uma fila curta com vencimento, exposição em reais, motivo, área responsável e próxima ação. Na falta de responsável cadastrado, proponha a área, sem atribuir uma pessoa.
Permita ir do alerta de falta de caixa à semana, ao título e à cobrança a priorizar. Selecione um alerta de margem para abrir a DRE já na variação que o explica.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Lançamentos

Quais movimentos formam o número e quais ainda precisam de conferência?

Fonte e campos · Baixas Mubisys · eventos.data, valor, natureza, contaOrigem\
Chave · empresa, pagamentoId, tituloId\
Data de referência · pagamento\
Parta da trilha de pagamentos e recebimentos. Banco, centro e contraparte dependem dos vínculos que a carga efetivamente preserva.

- **Parcial** · Entradas realizadas (R$ · baixas de entrada). Abra os recebimentos por data da baixa e natureza, distinguindo vendas de empréstimos e outras entradas.
- **Parcial** · Saídas realizadas (R$ · baixas de saída). Abra despesas, compras, amortizações e investimentos, com a natureza de cada movimento.
- **Parcial** · Movimento líquido (R$ · entradas menos saídas). Concilie com a mesma seleção da DFC. Mostre as duas pontas de transferências próprias por banco e elimine pares comprovados no total consolidado.
- **Parcial** · Sem classificação (R$ · nº de movimentos). Some a magnitude de eventos únicos sem destino confirmado. Abra código original, motivo e opções de revisão.
- **Parcial** · Possíveis duplicidades (Nº de grupos suspeitos). Agrupe ocorrências por chaves de origem e mostre a evidência. Coincidência de valor e data pede conferência, sem exclusão automática.

Use os eventos das cargas com detalhe. Um título pode ter várias baixas. Identifique cada uma por empresa, sentido, título, parcela e ID de pagamento quando fornecido. Separe ID ausente de saldo zero.
Liste empresa, data de competência, vencimento, baixa, crédito, título, parcela, contraparte, banco, plano original e gerencial, centro, O.S., valor, origem e conciliação, conforme cobertura. Permita buscar por título ou O.S.
Abra uma baixa com suas alocações e o caminho inverso até a DRE. Título ligado a várias O.S. vale uma vez. Só rateie com regra documentada que feche em centavos. Mês apenas resumido termina no resumo.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Fluxo de Caixa

De onde veio o dinheiro, onde foi aplicado e quando pode faltar?

Fonte e campos · DFC e eventos · saldo, entradas, saídas, data\
Chave · mês, pagamentoId\
Data de referência · movimentação\
Combine DFC, saldos de abertura e agenda de títulos em camadas distintas. Faltas de data impedem o detalhamento diário.

- **Parcial** · Saldo inicial (R$ · abertura). Abra a origem do saldo e o fechamento anterior por conta. Mostre divergências de continuidade.
- **Disponível** · Entradas (R$ · realizado e esperado). Exiba as baixas até o corte e o saldo a receber projetado depois dele em linhas separadas.
- **Disponível** · Saídas (R$ · realizado e esperado). Distinga baixas, títulos ainda abertos e provisões sem título. Uma provisão convertida em título sai da previsão original.
- **Parcial** · Saldo final (R$ · realizado ou projetado). Abertura mais entradas menos saídas e ajustes documentados. Abra a memória por dia ou semana.
- **Parcial** · Menor saldo (R$ · data ou semana). Inclua a abertura e os saldos de encerramento na frequência disponível. Informe separadamente o primeiro rompimento da reserva, a data do mínimo e a insuficiência máxima.

Mantenha a demonstração dos fluxos de caixa (DFC) por operação, investimento e financiamento. Separe a visão histórica da agenda futura. A fronteira entre ambas é a última data coberta.
Na grade, mostre abertura, recebimentos, pagamentos, fluxo líquido, ajustes, encerramento e reserva. Ofereça dias, semanas e meses quando a fonte permitir. Mantenha a data efetiva das baixas e a data prevista de liquidação visíveis. Use linha contínua para o realizado e tracejada para previsão. Interrompa lacunas.
Abra a data crítica, identifique títulos, despesas e cenário. Preserve Capital de Giro e Balanço. Mantenha permutas sem trânsito bancário fora da disponibilidade e explique a diferença para a leitura gerencial.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Fechamento de Caixa Diário

O saldo observado confere com o que o sistema esperava para cada conta?

Fonte e campos · DFC e extrato · saldo anterior, eventos, saldo observado\
Chave · conta bancária e dia\
Data de referência · dia bancário\
Use as baixas e uma fonte independente de extratos ou contagens. O fechamento mensal existente é outra rotina.

- **Parcial** · Abertura (R$ · dia e conta). Use o saldo final conferido anterior. Destaque abertura ausente ou alterada.
- **Parcial** · Movimento líquido (R$ · créditos menos débitos). Mostre os lançamentos do dia na conta, incluindo a respectiva ponta das transferências.
- **Parcial** · Saldo esperado (R$ · fim do dia). Some a abertura e os movimentos registrados na mesma data de corte, discriminando ajustes comprovados.
- **Depende de nova fonte** · Saldo observado (R$ · extrato ou contagem). Use uma evidência independente, com hora e responsável. Um saldo do próprio ERP não valida a si mesmo.
- **Depende de nova fonte** · Diferença (R$ · observado menos esperado). Mostre o valor com sinal por conta. Na visão geral, some os valores absolutos das diferenças e mostre quantas contas estão pendentes.

Preserve o fechamento mensal existente. Crie uma conferência diária separada por empresa, conta bancária ou caixa físico e data. Exija origem do extrato ou contagem e confira saldos e itens, inclusive tarifas e valores em trânsito.
Liste correspondências, itens somente no banco, somente no sistema, divergências de data ou valor, justificativa e evidência. Sem extrato, marque “Conciliação pendente”. Saldo igual com itens em aberto exige revisão.
Projete o fluxo Aberto → Em conferência → Conciliado → Fechado. Separe preparação e aprovação. Reabertura exige perfil autorizado, motivo, data e registro da situação anterior. Na prévia, simule os estados com dados fictícios.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Contas a Pagar

Quais obrigações exigem atenção para evitar atraso ou interrupção da produção?

Fonte e campos · Carteira a pagar · valor, tipo, vencimento, pago\
Chave · id + tipo\
Data de referência · carga e vencimento\
Reutilize os títulos e as provisões de Capital de Giro. Complete o detalhamento paginado antes de assumir a carteira integral.

- **Disponível** · A pagar em aberto (R$ · saldo na janela). Some uma vez o saldo dos títulos elegíveis, inclusive vencidos. Informe a última data coberta.
- **Disponível** · Vencido (R$ · % do aberto). Use vencimento anterior à data de posição. Separe a dívida antiga conforme o corte configurado.
- **Disponível** · Vence hoje (R$ · quantidade). Abra os títulos da data, com fornecedor e prioridade operacional documentada.
- **Disponível** · Próximos 7 dias (R$ · D+1 a D+7). Agrupe por dia e destaque compromissos vinculados a entregas. Mostre D+8 a D+30 e o restante em separado na grade.
- **Disponível** · Provisões (R$ · fora do aberto). Separe previsões de folha, cartão e recorrências que ainda não viraram título. Mostre vínculos pendentes antes de projetar.

Dê acesso à carteira usada em Capital de Giro. A carga examinada alcança vencimentos futuros até 60 dias após a coleta e limita a lista aos 200 maiores títulos. Exiba o horizonte efetivo. Não trate a lista como o universo.
Liste credor, parcela, vencimento, atraso, título original, baixado, encargos, descontos, saldo, centro, conta gerencial, aprovação se informada e pedido ou O.S. se houver vínculo. Mostre itens sem vencimento em separado.
Permita ordenar por vencimento, risco para a produção e exposição. Abra os títulos de fornecedores de ACM ou impressão que podem afetar uma entrega, apenas quando houver ligação comprovada. Sem agendar pagamento.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Contas a Receber

Quem deve, há quanto tempo e que recebimento está em risco?

Fonte e campos · Carteira a receber · valor, vencimento, pago, corte\
Chave · id da parcela\
Data de referência · carga e vencimento\
Reutilize Recebíveis e suas faixas. Exija evidência para promessas e contatos ainda ausentes da carga.

- **Disponível** · A receber em aberto (R$ · saldo da carteira). Use o saldo líquido informado pela carga. Não desconte de novo o valor já recebido.
- **Disponível** · Vencido (R$ · títulos em atraso). Mostre as faixas de 1 a 30, 31 a 60, 61 a 90 e acima de 90 dias. Abra a lista de cobrança.
- **Disponível** · Vence hoje (R$ · quantidade). Destaque os vencimentos do dia sem considerá-los em atraso. Diferencie baixa de promessa para não antecipar o caixa.
- **Disponível** · Próximos 7 dias (R$ · D+1 a D+7). Abra recebimentos esperados por vencimento. Exiba promessa documentada em coluna distinta da data contratual.
- **Disponível** · Inadimplência (% · vencido sobre aberto). Use numerador e denominador do mesmo corte e horizonte. Abra a concentração por cliente e a dívida antiga excluída.

Preserve Recebíveis. A carga examinada alcança até 90 dias após a coleta e detalha até 200 títulos vencidos. Exija detalhe autorizado também para os títulos a vencer antes de prometer uma agenda completa.
Liste cliente, título, parcela, nota ou O.S. vinculada, vencimento, saldo, dias de atraso, último contato, promessa e responsável, se disponíveis. Mostre os vencidos antigos fora da régua em seção própria. Separe prazo concedido de prazo efetivo.
Priorize promessas vencidas, valor e tempo de atraso. Separe provisão de perda, valor em aberto e dinheiro recebido. O clique abre a ficha de cobrança, sem enviar mensagens nem registrar baixas.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## DRE Gerencial

Quanto das vendas sobra para pagar a estrutura, qual é o resultado e por que o banco variou?

Fonte e campos · DRE gerencial · cells, valores, apuracao, qualidade\
Chave · mês + código e nome\
Data de referência · caixa ou competência\
Use o modelo gerencial de Caixa e a apuração revisada de Competência. Concilie cada leitura com a mesma seleção no Plano de Contas.

- **Disponível** · Receita Bruta (R$ · período e comparação). Em Caixa, rotule “Receita bruta recebida” e use as vendas recebidas. Em Competência, use as vendas reconhecidas. Abra por linha de negócio disponível e mostre quantos meses compõem o total.
- **Disponível** · Lucro Final (R$ · % da receita bruta). Em Caixa, exiba “Resultado gerencial de caixa” antes das movimentações fora do resultado. Em Competência, mostre “Lucro líquido” ou “Prejuízo líquido”. Abra a formação do resultado e a ponte até o caixa quando disponível.
- **Disponível** · Margem de Contribuição (R$ · % da receita bruta). Receita bruta menos deduções, custos e despesas variáveis. Abra insumos, terceirização, comissões e demais parcelas conforme classificação. Se faltar separação entre fixos e variáveis, informe a pendência.
- **Disponível** · Ponto de Equilíbrio (R$/mês · janela da média). Reutilize a memória de Preço e margem. Mostre quanto é preciso vender por mês para cobrir a estrutura, as premissas e a distância para uma venda mensal comparável.
- **Disponível** · Custo com Pessoal (% da receita bruta · R$). Abra apenas a rubrica Pessoal e seus componentes. Mostre as inclusões e exclusões. Compare o peso em pontos percentuais e o custo em reais. Proteja os dados individuais.

Mantenha os cinco quadros, nessa ordem, em DRE Detalhada, Cascata e comparação, Tabela anual, Análise Vertical, Análise Horizontal e Gráficos. Abaixo deles, preserve a faixa de CMV e a ponte do resultado ao caixa.
Organize a grade por código de seção, descrição, código original, R$ e percentual por mês, referência e acumulado. Destaque títulos das grandes contas e subtotais. Ao expandir, mostre grupos, subcontas e parcelas próprias por destino.
Se a margem cair, ordene as contas pelo impacto em reais e pela mudança de participação. Abra a composição, o lançamento e a O.S. vinculada. Em Competência, mostre a última rubrica comprovada e a memória da apuração.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## DRE Auditoria

Quanto do resultado consigo comprovar e o que impede o fechamento?

Fonte e campos · DRE e trilha · previaERP, eventos, composição, pendencias\
Chave · id, código e versão\
Data de referência · mês da coleta\
Parta da Conferência de dados, das regras de classificação e dos registros de fechamento. Uma divergência só pode ser encerrada com evidência.

- **Disponível** · Diferença de caixa (R$ · após a ponte). Compare resultado ajustado pelos movimentos fora da DRE com entradas menos saídas da mesma fonte. Abra a diferença por empresa e mês. Mostre o total absoluto sem compensar divergências.
- **Parcial** · Sem classificação (R$ · % das saídas). Mostre saídas sem plano sobre saídas totais, incluindo a parcela própria de 2.99 quando aplicável. Identifique entradas a classificar em separado.
- **Parcial** · Cobertura da trilha (% · valor rastreável). Divida o valor absoluto dos movimentos com vínculo único reconciliado pelo total absoluto elegível do mesmo universo. Mostre também a cobertura em quantidade e a parte sem evidência. Só informe cobertura integral quando a carga reconciliar com um total de controle independente.
- **Parcial** · Conflitos de contas (Nº de casos). Liste códigos repetidos, renomeações, destinos ambíguos, rateios inválidos e divergências de totalização sem contar a mesma causa várias vezes.
- **Parcial** · Pendências críticas (Nº · valor afetado). Abra falhas que exigem revisão, com prazo e responsável se registrados. Conte o valor de cada movimento uma única vez. Sem chave confiável, informe apenas a quantidade.

Aproveite a Conferência. Separe “Recorte atual” e “Todo o histórico”. Agrupe por cobertura da coleta, estrutura do plano, classificação, duplicidade, datas, caixa, saldo bancário, parâmetros e balanço.
Por ocorrência, mostre gravidade, período, código de origem e destino, esperado, encontrado, diferença, evidência, responsável, prazo e situação. Vá do achado à origem e da origem à linha afetada. Invalide a conferência quando a fonte mudar.
Diferencie consistência matemática, classificação revisada e conciliação com extrato. Uma diferença de R$ 0,01 precisa aparecer. Investigue parcelas próprias antes de apontar erro. Concluir a revisão de um alerta não altera o ERP.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Orçado vs Realizado

Quanto nos afastamos da meta aprovada e quais contas explicam a diferença?

Fonte e campos · Metas e caixa · cfg.gestao, entradas, saídas\
Chave · mês + chave da meta\
Data de referência · mês e revisão\
Verifique se existe orçamento mensal de caixa na configuração de gestão. Exija versão aprovada para comparar a DRE por rubrica.

- **Parcial** · Orçado (R$ · versão aprovada). Mostre a medida escolhida e o orçamento aprovado do período. Preserve o original, a revisão e as respectivas vigências.
- **Disponível** · Realizado (R$ · mesma base). Use a mesma rubrica, empresa, centro e intervalo. Mostre a parcela sem referência orçamentária.
- **Parcial** · Desvio em reais (R$ · realizado menos orçado). Abra a contribuição de cada conta. Sinalize o efeito gerencial conforme a natureza, sem inverter o sinal matemático.
- **Parcial** · Desvio relativo (% · sobre orçado positivo). Calcule o desvio dividido pela referência positiva. Quando a referência for zero, mostre “Sem base percentual” e o valor em reais. Meta ausente significa “Sem orçamento”.
- **Depende de nova fonte** · Projeção de fechamento (R$ · cenário identificado). Some o realizado até o corte à previsão documentada do restante. Mostre a diferença para o aprovado. Sem premissas, mantenha a projeção indisponível.

Comece com entradas, saídas e variação de caixa quando houver orçamento mensal. Só habilite resultado da DRE por grupo, conta ou setor quando existir orçamento nessa base e nesse nível. Meta isolada não é orçamento detalhado.
Liste versão, mês, centro, conta, original, revisado, realizado, comprometido em aberto, projeção, desvios, justificativa, responsável e prazo. Evite repetir no comprometido um título já liquidado.
Ordene desvios desfavoráveis pelo impacto. Se o mês estiver em aberto e só houver orçamento mensal, mostre consumo do orçamento até o corte, sem classificar a diferença como economia definitiva.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Planejamento

Em que semana a empresa fica abaixo da reserva e qual decisão evita isso?

Fonte e campos · Giro e projeção · bancos, semanas, vencimento, cenário\
Chave · título + data + cenário\
Data de referência · posição e 13 semanas\
Use a projeção de 13 semanas, os saldos, as carteiras e as premissas documentadas do cenário. Declare a data limite de cada fonte.

- **Parcial** · Saldo inicial (R$ · data de partida). Abra a conta e a fonte do saldo. Mostre se veio de fechamento, cálculo parcial ou premissa manual.
- **Parcial** · Recebimentos previstos (R$ · cenário). Mostre entradas elegíveis, fator de recebimento e premissas manuais. Abra por semana e origem.
- **Parcial** · Pagamentos previstos (R$ · obrigações e previsões). Separe títulos, provisões e compromissos manuais. Sinalize sobreposição antes de incluir no cenário.
- **Parcial** · Menor saldo (R$ · semana e data). Inclua a abertura e o menor saldo no nível disponível. Quando houver datas reais, detecte o menor saldo diário mesmo dentro de uma semana positiva. Mostre quando a reserva foi rompida pela primeira vez. Abra os movimentos que mais pesam.
- **Parcial** · Necessidade de caixa (R$ · para manter a reserva). Calcule o máximo entre zero e (reserva − menor saldo projetado) e indique as premissas e a janela. Sem cobertura, indique o risco de subestimação.

Preserve os cenários de recebimento de 100%, 80% e 60%. Compare cenários na mesma escala. Mostre a reserva, o saldo final e o primeiro aperto semana a semana. Um cenário nunca altera o realizado.
Ao reimportar, substitua apenas linhas importadas e mantenha as manuais. Pagamentos vencidos entram no início. Recebíveis vencidos ficam fora do cenário padrão até existir premissa explícita de recuperação. Indique as semanas incompletas. Ao importar semanas agrupadas, a data técnica de início não comprova o dia do mínimo.
Permita simular a compra de chapas de ACM, uma contratação ou o atraso de um cliente. Mostre a mudança do menor saldo, da data crítica e da necessidade de caixa. Identifique cenário, autor e versão quando disponíveis.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Plano de Contas

Cada conta tem o destino correto na DRE e no caixa?

Fonte e campos · Catálogo gerencial · cells, composicao, regra\
Chave · código + nome + competência\
Data de referência · mês da vigência\
Combine a árvore do painel, o cadastro original do Mubisys e as regras de tradução versionadas. Preserve os dois códigos.

- **Disponível** · Contas no catálogo (Nº · por origem e versão). Conte chaves únicas do catálogo selecionado. Diferencie o cadastro completo das contas observadas em determinado período.
- **Disponível** · Contas com movimento (Nº · no recorte). Conte contas com lançamentos próprios identificados, inclusive as que zeraram por estorno. Se houver só saldos, use o título “Contas com saldo diferente de zero”.
- **Parcial** · Mapeadas (% · quantidade coberta). Use contas elegíveis com destino explícito e vigente sobre contas elegíveis. Abra o que compõe o denominador e o tratamento das contas fora do resultado.
- **Parcial** · Sem vínculo (Nº · valor associado). Abra contas sem correspondência confirmada e sua exposição, sem somar pai e filhas.
- **Parcial** · Conflitos (Nº · a conferir). Mostre códigos com múltiplos significados, nomes alterados, vigência sobreposta ou alocação sem regra.

Mantenha a árvore, favoritas, busca, filtros, histórico de 12 meses, participação no pai e na receita. Mostre código e nome do ERP, código e nome gerencial, pai, nível, natureza, destino na DRE e na DFC, vigência e origem.
Abra o caminho nas duas direções. Se uma conta se divide entre seções, exiba a parcela de cada seção e, ao clicar, o total da conta com a distribuição. Exija que a soma das parcelas reconcilie com o total.
Compare catálogos por empresa e versão. Cada sugestão de correspondência traz evidência e impacto antes e depois. Código coincidente ou nome parecido não autoriza fusão nem reclassificação.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Clientes / Fornecedores

De quem dependemos para receber e quais fornecedores concentram nossos compromissos?

Fonte e campos · Carteiras · papel, grupo, valor, vencimento\
Chave · papel + vínculo comprovado\
Data de referência · posição da carteira\
Vincule as posições por empresa, papel e identificador validado. Um ranking por nome não comprova um cadastro único.

- **Parcial** · Contrapartes com saldo (Nº · por papel). Conte clientes ou fornecedores identificados na aba selecionada. Separe saldos sem identificação estável.
- **Parcial** · Em aberto (R$ · posição da aba). Na aba Clientes, use Contas a Receber. Em Fornecedores, use Contas a Pagar. Repita exatamente o mesmo corte e horizonte da respectiva carteira.
- **Parcial** · Vencido (R$ · % do aberto). Abra os títulos vencidos por faixa e contraparte. Destaque o maior atraso documentado.
- **Parcial** · Próximos 7 dias (R$ · D+1 a D+7). Abra a agenda de vencimentos por cliente ou fornecedor. Mostre os vencimentos de hoje à parte.
- **Parcial** · Concentração dos cinco maiores (% · saldo aberto). Divida o saldo dos cinco maiores identificados pelo saldo total elegível da aba. Exiba o peso do saldo sem identificação. Não use um ranking só de vencidos para representar toda a carteira.

Ofereça listas de clientes e fornecedores com busca e ficha por empresa, papel e ID. Quem compra e vende mantém os dois papéis. Não compense saldos opostos nem una homônimos.
Mostre títulos, baixas, prazos, atrasos, última movimentação, documentos e O.S. vinculadas. Separe vendas, notas emitidas e recebimentos. Proteja dados de contato e informações bancárias.
Abra uma exposição relevante e simule seu atraso em Planejamento. Para fornecedores, mostre dependência por insumo somente com ligação comprovada entre compra, material e fornecedor.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.

## Configurações

As informações estão atualizadas, completas e liberadas para o perfil correto?

Fonte e campos · Status e qualidade · coletadoEm, tentativas, estado\
Chave · mês + fonte\
Data de referência · hora da coleta\
Use os registros de carga, parâmetros, perfis e fechamentos disponíveis. Diferencie ausência de registro de falta de autorização.

- **Disponível** · Última coleta válida (Data e hora · por fonte). Mostre corte do ERP, hora da coleta e última leitura da nuvem como eventos distintos. Abra o histórico de cargas.
- **Parcial** · Fontes atrasadas (Nº · atualização esperada). Compare com a frequência cadastrada por fonte. Sem prazo definido, informe a idade sem inventar um limite.
- **Parcial** · Cargas com falha (Nº · período selecionado). Abra o motivo resumido, a última versão íntegra e os módulos atingidos. Não exponha credenciais nem respostas privadas.
- **Disponível** · Cobertura dos meses (Nº válidos / esperados). Mostre lacunas e períodos parciais por base. Ter registros é diferente de ter encerrado o período.
- **Parcial** · Fechamentos (Nº · por situação). Abra o calendário de períodos fechados, pendentes ou reabertos. Diferencie os fechamentos diários dos mensais.

Preserve parâmetros, saldos iniciais, reserva, corte da dívida antiga, política de perdas, glossário, atualização autorizada, versões e resolução de conflitos. Mostre a origem, a vigência e o responsável de cada regra.
Separe o que cada perfil pode consultar, exportar, preparar, revisar e aprovar. Aplique o controle também nos dados enviados pelo servidor. Mostre administração de acesso apenas a quem já possui permissão.
Abrir uma configuração permite conferir seu efeito e o histórico. Salvar, reabrir ou solicitar nova coleta são ações distintas da consulta. Na prévia, mantenha a produção intacta.

Conferência · abra cada quadro e reconcilie o detalhe ou a memória de cálculo com a mesma seleção. Valores sem lastro devem identificar a lacuna.
