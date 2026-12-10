# Evidências da reestruturação

Verificação local: 794 testes JavaScript e 134 testes Python aprovados; pacote estático público com 49 arquivos, cache v150. Aceite real de navegador em desktop (1440 × 1000) e celular (390 × 844), com temas claro/escuro e respostas sintéticas de Supabase/PCP. Toda rede externa é bloqueada nesse aceite.

| Critério | Evidência | Situação |
|---|---|---|
| Plano de Contas hierárquico, busca, valores e histórico | Navegação real, busca por código, favoritos e histórico de 12 meses; testes de árvore e soma mantidos | Verificado com dados fictícios |
| Retrabalho e impacto | Lista do cache mensal e da leitura PCP, filtro por cliente, custo/estimativa separados, detalhe com contas/pagamentos | Visualização verificada; custo e vínculos reais dependem da carga |
| Detalhe em 2–3 cliques | Card → composição → conta; movimentos/O.S. e atalhos explícitos de retrabalho | Verificado nos vínculos presentes na fixture |
| Entender o mês em 10 segundos | Quatro indicadores principais, situação do período e top 3 grupos | Hierarquia visual revisada; tempo de compreensão exige teste com a Direção |
| Mês parcial consistente | Mesma fotografia e modelo para Visão Geral, DRE e contas, com selo parcial | Verificado e reconciliado em centavos |
| Avisos discretos | Notas recolhíveis e situação constante da fonte | Revisado visualmente |
| CSV e PDF | Downloads em navegador de DRE, Plano de Contas e Retrabalho; CSV com números e defesa contra fórmulas; PDF anual em dois semestres | Verificado; PDFs renderizados e inspecionados |
| Desktop e celular | Navegação pelo menu, filtros, exportações, detalhe, tema e ausência de rolagem horizontal da página | Verificado em 1440px e 390px |

## Cobertura de segurança e cálculo

- Composição das rubricas confere com o modelo financeiro existente; pais e filhas não são somados duas vezes.
- Competência não é preenchida a partir do caixa; ausência não vira zero.
- Custos de retrabalho já registrados não são subtraídos novamente.
- Consulta PCP exige crachá DRE vigente; credencial ausente, expirada, de outro sistema ou de máquina não acessa a nova ação.
- Projeção PCP exclui telefone, CPF/CNPJ, endereço, equipe, anexos e GPS.
- Falha de consulta não retorna conjunto vazio com sucesso.
- Valores de venda da O.S. não alimentam custo.

## O que a verificação não afirma

Não houve publicação do site ou da Edge Function, alteração de esquema, preenchimento de custo empresarial ou teste de escrita no ERP/PCP. O funcionamento da nova ação publicada ainda exige verificação autenticada no ambiente online após autorização de implantação. A inspeção de produção desta tarefa foi somente leitura de metadados e cobertura, sem incorporar registros empresariais ao código ou às evidências.

O fluxo de CI de pull request executa os mesmos testes e produz capturas e exportações fictícias como artefato. A execução local não substitui o resultado desse fluxo nem um teste de aceitação pela Direção.
