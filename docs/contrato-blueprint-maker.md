# Contrato de exportação calculada do Mobile Satisfactory Modeler

Contrato disponibilizado a partir do Modeler v0.4.27.

## Origem dos resultados

O botão de exportação passa por `onAction('export')`, `exportJSON()` e `offerFile()`. Na versão de origem, o JSON contém metadados e uma cópia do projeto editável. `importProjectText()` extrai `project` e segue sua normalização existente. [Exportador de origem](https://github.com/marcosbittar11-maker/Mobile-Satisfactory-Modeler/blob/38ffeb9e4a1e95d7c56de3ad959f0bc129b8db8a/Satisfactory_Mobile_Modeler_Offline.html#L1551-L1558) · [Importador de origem](https://github.com/marcosbittar11-maker/Mobile-Satisfactory-Modeler/blob/38ffeb9e4a1e95d7c56de3ad959f0bc129b8db8a/Satisfactory_Mobile_Modeler_Offline.html#L3156-L3173)

O exportador chama `recompute(true)` no mesmo evento em que copia `project` e prepara o arquivo. Isso força o cálculo mesmo quando a interface está em modo manual, sem mudar a preferência. O motor dimensiona a demanda e calcula o fluxo com contrapressão. As vazões reais vêm de `actualIns`, `actualOuts` e `edgeFlows`. A demanda da conexão vem de `edgeWants`. O valor de disponibilidade exibido no rótulo vem de `edgePreviewFlows`. [Cálculo do Modeler](https://github.com/marcosbittar11-maker/Mobile-Satisfactory-Modeler/blob/38ffeb9e4a1e95d7c56de3ad959f0bc129b8db8a/Satisfactory_Mobile_Modeler_Offline.html#L2154-L2170) · [Resultados e alertas](https://github.com/marcosbittar11-maker/Mobile-Satisfactory-Modeler/blob/38ffeb9e4a1e95d7c56de3ad959f0bc129b8db8a/Satisfactory_Mobile_Modeler_Offline.html#L2542-L2631)

## Envelope e compatibilidade

O arquivo mantém `format: "factory-flow-mobile"`, `version: 1`, `app`, `catalog`, `exported` e `project.schema: 5`. `project` é a mesma árvore de dados do backup anterior, incluindo áreas, IDs, conexões, câmeras, configurações, limites, metas, receitas e extensões já presentes. Acrescenta-se somente `calculated` na raiz, com versão própria `schema: 1`.

| Campo de `calculated` | Semântica |
|---|---|
| `projectId`, `calculatedAt`, `converged` | ID de `project`, instante UTC em que o cálculo terminou e convergência informada pelo motor. A ausência de cálculo deixa instante e convergência em `null`. |
| `status`, `issues[]` | `complete` para snapshot utilizável, `incomplete` para cálculo ausente ou com pendências, `inconsistent` para falha estrutural, numérica ou de convergência. Cada ocorrência tem `severity`, `code` e, quando disponíveis, IDs e porta. Alertas originais trazem texto para exibição. |
| `sources[]` | `nodeId`, `item`, `mode` (`manual`, `auto` ou `node`), `actualPerMin`, `requestedPerMin`, `capacityPerMin`, `referencePerMin` e `unusedCapacityPerMin`. Em modo automático, a capacidade e a folga são `null`. A capacidade de referência da configuração é informativa. |
| `nodes[]` | `nodeId`, `type`, `inputs[]`, `outputs[]`, `machines`, `consumptionMW` e `generationMW`. Portas usam o índice de base zero e a chave estável do material. Entradas trazem `actualPerMin` e `neededPerMin`. Saídas trazem `actualPerMin`, `requestedPerMin`, `plannedPerMin` e `routedPerMin`. A vazão produzida pode superar a expedida nas conexões. Portas de outposts espelham resultados e ficam fora da contagem de fluxos independentes. |
| `nodes[].machines` | `count` inteiro, `equivalent`, `requiredEquivalent`, `clocks[]` como grupos `{count, percent}`, `utilization` como fração para receitas, `shards` e `somersloops`. Nós sem máquina têm `null`. Fontes virtuais têm zero máquinas, exceto a estimativa física do motor para extratores de água automáticos. |
| `connections[]` | `edgeId`, `item`, `actualPerMin`, `demandPerMin`, `deficitPerMin`, `previewPerMin` e `transport`. Os extremos e as portas originais ficam em `project.edges`, ligados pelo ID. O motor usa o grafo achatado para calcular conexões de outposts. |
| `connections[].transport` | `medium` (`belt` ou `pipe`), `selected` (tier explícito), `requiredForFlow` e `requiredForDemand` (menor tier do catálogo para cada vazão), e `maxAllowedCapacityPerMin` (limite da configuração). Cada tier tem `tier` e `capacityPerMin`. `null` indica seleção ausente, taxa zero ou taxa acima de todos os tiers, conforme o campo e a vazão correspondente. Uma exigência acima do máximo permitido é diagnosticada. |
| `products[]` | `nodeId`, `port`, `item`, `kind`, `actualPerMin`, `targetPerMin` e `deficitPerMin`. Inclui saída explícita, depósito ou estoque terminal e o produto primário de uma receita sem conexão nessa porta. Estoque intermediário, descarte e portas de transferência são visíveis em `nodes` e `connections`. |
| `balances[]` | Valores positivos por nó, porta e material. `input-deficit` é necessidade menos consumo. `product-deficit` é meta menos entrega. `node-target-deficit` é o déficit da meta explícita de uma receita conectada a jusante. `unrouted-output` é o produzido que ficou sem conexão. `unrealized-output` é a diferença entre a capacidade planejada e a produção efetiva. `unused-source-capacity` é a folga de uma fonte com teto finito. São indicadores por etapa e podem descrever a mesma restrição. |
| `power` | `consumptionMW` e `generationMW` a partir dos totais do projeto inteiro do Modeler, com `netMW` positivo para saldo de geração. Potência é a estimativa do Modeler para o dimensionamento calculado. |

Vazões sólidas usam itens/min, fluidos usam m³/min e os clocks usam porcentagem. Números vêm com a precisão retornada pelo motor. `0` indica valor calculado, `null` indica indisponível ou inaplicável. Diferenças de balanço abaixo do maior entre 0,0001/min e uma parte por milhão da base são desprezadas na classificação. A distinção entre vazão real, demanda e prévia deve ser preservada na leitura.

## Atualidade e resultados com pendências

- O clique produz uma cópia do projeto e executa a rotina síncrona antes de chamar o compartilhamento ou download. O JSON corresponde ao estado desse clique. Edite no Modeler e exporte novamente para atualizar o bloco.
- Com cálculo desativado, o backup mantém o projeto e traz `status: "incomplete"` com `calculation-disabled`, listas de resultados vazias e energia nula. Metas de receita, entrega ou geração elétrica não atingidas, falta de insumo, limite de transporte ou ausência de resultado terminal também produzem diagnósticos. A meta de geração tem déficit em MW.
- A exportação sinaliza falha do cálculo, não convergência, IDs duplicados, conexão inválida, vazão inconsistente com porta e números não finitos. O backup continua editável, inclusive quando há resultados parciais. Avisos informativos do Modeler podem acompanhar um cálculo completo.
- Para manter o limite de reimportação, o exportador tenta JSON compacto quando necessário. Se a extensão ainda exceder 8 MB, exporta o backup tradicional e avisa que os resultados ficaram de fora. O reimportador existente lê `project` e recalcula, conforme a preferência.

## Integração posterior no Blueprint Maker

Consuma `calculated` como a origem das taxas quando `schema` for suportado, os IDs e os totais conferirem e o estado for `complete`. Valide referências, material, unidade, capacidade e cobertura de IDs antes de encaminhar o plano ao layout. Na ausência da extensão, mantenha explícito o caminho legado. Exiba os diagnósticos de uma extensão incompleta, inconsistente ou de versão desconhecida antes de oferecer uma nova exportação.

O Maker continua responsável por suporte do catálogo nativo, distribuição física, geometria, energia de infraestrutura, encaixes, serialização e prova do par. O Modeler informa o fluxo nominal em regime e os clocks que dimensionou. Partida de ciclos, segurança de rota e folga de tier seguem as regras físicas do Maker. A disponibilidade automática resolve uma demanda do plano e pode exigir uma fonte externa maior que a configuração indicada.

## Reprodução

Com Playwright instalado, execute o teste de exportação com o caminho do Chrome ou Chromium e, opcionalmente, o HTML da v0.4.26 para verificar o importador anterior.

```sh
node tests/export-calculated.js "<Chrome ou Chromium>" "<HTML original>"
```

Para validar o site publicado na mesma rotina, acrescente a URL e, opcionalmente, o caminho onde guardar o JSON exportado da fixture mista.

```sh
node tests/export-calculated.js "<Chrome ou Chromium>" "<HTML original>" "https://marcosbittar11-maker.github.io/Mobile-Satisfactory-Modeler/" "<captura.factory.json>"
```

O teste lê o arquivo baixado pelo menu, compara os valores com o solver e reabre o backup. A fixture mista `Minha_fabrica_v0.4.23.factory.json` está em [tests/fixtures](../tests/fixtures).