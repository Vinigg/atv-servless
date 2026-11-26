# Hemovia · Guia de transporte serverless

Atividade individual 1 da Unidade II de Infraestrutura de Software. A função gera uma guia em JSON a partir de uma requisição hospitalar. O **Caminho A** usa AWS SAM CLI e Docker no computador, com Python 3.12.

## Relação com o Hemovia

A guia é uma adaptação do fluxo de requisições e transporte do Hemovia. O detalhe de `GET /requests/{id}` fornece `request.id`, `request.hospitalName` e as bolsas por alocação. Quando o transporte já existe, `GET /transports/{id}` fornece os IDs das bolsas selecionadas em `bloodBagIds`. Na atividade, esses dados chegam no corpo da requisição como `requisicaoId`, `hospital` e `bolsas`. O retorno inclui o código `G-<requisicaoId>` e um contador das chamadas tratadas pelo mesmo ambiente Lambda.

Os arquivos de exemplo usam dados sintéticos. A função roda de forma independente do backend Spring Boot e do PostgreSQL.

## Como rodar

Abra o Docker Desktop com contêineres Linux e instale o [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) e o [Python 3.12](https://www.python.org/downloads/). Os comandos a seguir usam PowerShell na raiz desta pasta.

```powershell
docker info --format '{{.ServerVersion}}'
sam --version
python --version
sam validate --region us-east-1
sam build
```

### 1. Invocar pelo evento

[`events/pedido.json`](events/pedido.json) contém um evento do API Gateway, com o pedido serializado no campo `body`. Rode duas invocações em sequência. `Duration` aparece no log `REPORT` e `Tempo total` mede o comando SAM inteiro.

```powershell
1..2 | ForEach-Object {
    $total = Measure-Command { sam local invoke GerarGuiaFunction -e events/pedido.json | Out-Host }
    Write-Host ('Tempo total: {0:N2} s' -f $total.TotalSeconds)
}
```

### 2. Chamar por HTTP sem e com reaproveitamento

No primeiro terminal, inicie a API com `sam local start-api`. Em um segundo terminal na mesma pasta, faça três requisições.

```powershell
1..3 | ForEach-Object {
    curl.exe -sS -w '\nHTTP %{http_code} | %{time_total}s\n' -X POST http://127.0.0.1:3000/guias `
        -H 'Content-Type: application/json' --data-binary '@events/pedido-http.json'
}
```

Encerre a API no primeiro terminal com `Ctrl+C`, inicie com `sam local start-api --warm-containers LAZY` e repita as três chamadas do segundo terminal. Compare `invocacaoNesteAmbiente` entre as duas execuções da API.

### 3. Comparar os limites de 3 e 10 segundos

Com a API ainda no limite padrão de 3 s, envie o pedido que faz a função aguardar 5 s. Observe a resposta do `curl.exe` e a mensagem de tempo limite no terminal do SAM.

```powershell
curl.exe -sS -w '\nHTTP %{http_code} | %{time_total}s\n' -X POST http://127.0.0.1:3000/guias `
    -H 'Content-Type: application/json' --data-binary '@events/pedido-lento.json'
```

Encerre a API, refaça a compilação e reinicie com o parâmetro de 10 s. Rode o mesmo `curl.exe` para confirmar a geração da guia.

```powershell
sam build --parameter-overrides TempoLimite=10
sam local start-api --parameter-overrides TempoLimite=10
```

O parâmetro só vale para o comando em que foi passado. Para repetir o cenário de 3 s, inicie novamente a API sem `--parameter-overrides`.

## Resultados e evidências

### Execução da gravação de 26/11/2026

O PowerShell mediu o tempo total de cada invocação por evento. O `curl` mediu o tempo total das chamadas HTTP, da conexão local ao recebimento da resposta. O campo `Duration` do SAM registra a duração da função. [Log do SAM](evidencias/gravacao/sam.txt) · [Saídas do curl](evidencias/gravacao/curl.txt)

| Experimento | Resultado da gravação |
| --- | --- |
| Evento, primeira invocação | Status 201, contador 1, total de 3,34 s e duração de 62,78 ms no `REPORT` |
| Evento, segunda invocação | Status 201, contador 1, total de 3,21 s e duração de 53,91 ms no `REPORT` |
| HTTP sem reaproveitamento | HTTP 201 nas três chamadas, contador `1, 1, 1`, tempos de 1,788 s, 1,736 s e 1,776 s |
| HTTP com `LAZY` | HTTP 201 nas três chamadas, contador `1, 2, 3`, tempos de 1,400 s, 1,038 s e 1,035 s |
| Pedido lento com limite de 3 s | Função interrompida em 3,000 s no SAM e HTTP 502 em 4,145 s no `curl` |
| Pedido lento com limite de 10 s | Função concluída em 5,053 s no SAM e HTTP 201 em 6,791 s no `curl`, com guia `G-R-003` |

### Execução do vídeo de 54 segundos

Medições locais com SAM CLI 1.174.1 e Docker Desktop 29.9.3. Os arquivos `.txt` preservam as saídas dos testes exibidos nas capturas. O tempo total inclui a preparação feita pelo SAM e, nas chamadas HTTP, a ida e volta até o servidor local.

| Experimento | Resultado medido | Captura |
| --- | --- | --- |
| Ambiente e build | Template SAM válido e build concluído | [Ambiente](evidencias/01-ambiente.png) |
| Evento, primeira invocação | HTTP 201 no retorno do handler, contador 1, duração de 63,33 ms no `REPORT`, total de 3,45 s | [Evento](evidencias/02-evento.png) |
| Evento, segunda invocação | HTTP 201 no retorno do handler, contador 1, duração de 60,29 ms no `REPORT`, total de 3,50 s | [Evento](evidencias/02-evento.png) |
| HTTP sem reaproveitamento | HTTP 201 nas três chamadas, contador `1, 1, 1`, tempos de 1,751 s, 1,746 s e 1,714 s | [HTTP sem reaproveitamento](evidencias/03-http-sem-reuso.png) |
| HTTP com `LAZY` | HTTP 201 nas três chamadas, contador `1, 2, 3`, tempos de 1,464 s, 1,037 s e 1,035 s | [HTTP com reaproveitamento](evidencias/04-http-com-reuso.png) |
| Pedido lento com limite de 3 s | Função interrompida em 3,000 s, HTTP 502 em 4,135 s | [Limite de 3 s](evidencias/05-timeout-3s.png) |
| Pedido lento com limite de 10 s | Função concluída em 5,060 s, HTTP 201 em 6,846 s e guia `G-R-003` | [Limite de 10 s](evidencias/06-timeout-10s.png) |

A [gravação da demonstração](evidencias/demonstracao.mp4) acompanha a execução local do build, das invocações pelo evento, das chamadas HTTP e dos dois limites de tempo.

## Teste de integração com o Hemovia

O [roteiro automatizado](integracao/testar.mjs) usa a API Spring Boot e o PostgreSQL do Hemovia. Ele cadastra um hospital, um hemocentro e duas doações sintéticas, cria uma requisição como `HOSPITAL`, aloca as bolsas e inicia o transporte como `HEMOCENTRO`. Então consulta `GET /api/v1/requests/{id}` e `GET /api/v1/transports/{id}` e envia o ID, o nome do hospital e as bolsas ao `POST /guias` no SAM.

Na execução gravada, a requisição passou por `PENDING`, `ALLOCATED` e `IN_TRANSIT`. O SAM retornou HTTP 201 e a guia com o ID da mesma requisição, o mesmo hospital e as duas bolsas registradas no transporte. O Compose usou um PostgreSQL temporário e um simulador local do OSRM para fornecer o trecho viário. O teste foi feito pelas APIs, com o frontend dispensado.

- [Vídeo da integração](evidencias/integracao/demonstracao.mp4)
- [Capturas do ambiente](evidencias/integracao/01-ambiente.png), [cadastros](evidencias/integracao/02-cadastros.png), [transporte](evidencias/integracao/03-transporte.png) e [guia](evidencias/integracao/04-guia-sam.png)
- [Saída do terminal](evidencias/integracao/execucao.txt) e [JSON com os IDs, dados enviados e resposta](evidencias/integracao/fluxo.json)

### Como repetir a integração

Use Node.js 20 ou superior, Docker Compose e os pré-requisitos do SAM descritos acima. O [Compose da atividade](integracao/compose.yaml) usa a imagem local `hemovia-api:local`. Se a imagem ainda estiver ausente, gere-a a partir do backend com `docker build -t hemovia-api:local ../hemovia-backend/api`, executado na raiz da atividade.

No primeiro terminal, gere as credenciais temporárias e suba a pilha. O teste usa essa mesma sessão do PowerShell para acessar a variável de senha do administrador.

```powershell
$env:HEMOVIA_TEST_DB_PASSWORD = [guid]::NewGuid().ToString('N')
$env:HEMOVIA_TEST_ADMIN_PASSWORD = [guid]::NewGuid().ToString('N')
$env:HEMOVIA_TEST_JWT_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
docker compose -f integracao/compose.yaml up -d --wait
```

No segundo terminal, construa a função e inicie a API do SAM na porta usada pela integração.

```powershell
sam build
sam local start-api --port 3001
```

No primeiro terminal, execute `node integracao/testar.mjs`. O teste imprime os status HTTP e grava `evidencias/integracao/fluxo.json` com os IDs da nova execução. Ao terminar, pare o SAM com `Ctrl+C` e execute `docker compose -f integracao/compose.yaml down` no primeiro terminal. O banco usa armazenamento temporário e seus registros são descartados ao encerrar o contêiner.

## Perguntas da atividade

### 1. Por que a primeira invocação pode demorar mais? O que acontece na fase Init?

Na minha gravação, a primeira chamada levou 3,34 s e a segunda levou 3,21 s. Quando a função recebe uma chamada em um ambiente novo, ela passa pelo *cold start*. Na fase `Init`, o Lambda inicia o Python, carrega o módulo da função e executa o código que está fora do handler. No meu código, é aí que os imports são feitos e o contador recebe zero.

O detalhe que me ajudou a interpretar os tempos foi o ID do contêiner. Ele mudou entre as duas chamadas, então as duas passaram pela inicialização. O PowerShell mediu o comando inteiro, incluindo o trabalho do SAM e do Docker. Só por esses tempos, não dá para apontar a causa exata da diferença de 0,13 s. [Ciclo de vida do Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)

### 2. O que mostrou `invocacaoNesteAmbiente`?

Enviei o mesmo pedido três vezes por HTTP. Sem `--warm-containers`, o resultado foi `1, 1, 1`. Cada contêiner começou com o contador em zero e somou um ao atender a chamada. Depois, com `--warm-containers LAZY`, vi `1, 2, 3`, porque as três chamadas usaram o mesmo contêiner. Por isso eu usaria essa variável para observar o teste. Para guardar algo como a quantidade de guias emitidas pelo Hemovia, eu usaria o banco de dados, já que outro contêiner começaria sua própria contagem. [Reutilização de contêineres no SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-start-api.html)

### 3. O que aconteceu com `demorar = true`? Qual é o máximo de execução?

Com `demorar = true`, a função espera 5 segundos antes de devolver a guia. No primeiro teste, o limite era de 3 segundos. O SAM interrompeu a execução e o `curl` mostrou HTTP 502. Aumentei o limite para 10 segundos e enviei o mesmo pedido. Dessa vez recebi HTTP 201 e a guia `G-R-003`.

Para uma função de eventos sob demanda como essa, o máximo é de **30 minutos por execução**. A AWS aumentou o limite de 15 para 30 minutos em 19/11/2026. Se eu precisasse gerar milhares de guias em um processo que ultrapassasse esse tempo, dividiria os pedidos em lotes e colocaria cada lote em uma fila para ser processado em uma execução mais curta. [Anúncio da AWS](https://aws.amazon.com/about-aws/whats-new/2026/11/aws-lambda-30-minute-ondemand-event-functions/)

### 4. Quanto custa um milhão de execuções a 128 MB e 100 ms?

Pelos preços da aula para `us-east-1`, cheguei a **aproximadamente US$ 0,41** por um milhão de execuções do Lambda, antes de aplicar a faixa gratuita. Para chegar ao total, converti a memória para GB e o tempo para segundos. Depois somei o custo de execução ao valor cobrado pelas requisições.

| Passo | Cálculo |
| --- | --- |
| Memória em GB | 128 ÷ 1.024 = 0,125 GB |
| Tempo em segundos | 100 ÷ 1.000 = 0,1 s |
| Consumo por execução | 0,125 × 0,1 = 0,0125 GB-s |
| Consumo de 1.000.000 de execuções | 1.000.000 × 0,0125 = 12.500 GB-s |
| Preço de computação | 12.500 × US$ 0,0000166667 = US$ 0,20833375 |
| Preço de requisições | US$ 0,20 |
| **Total** | **US$ 0,40833375 ≈ US$ 0,41** |

### 5. Onde isso faz sentido no Rota Vital?

Eu usaria essa função para emitir a guia logo depois que o Hemovia registra a saída do transporte. Nesse ponto, o sistema já sabe qual hospital fez o pedido e quais bolsas estão no veículo. No teste de integração, o script consultou esses dados na API e chamou a função. A guia voltou com o mesmo hospital e as mesmas duas bolsas do transporte.

Eu deixaria a reserva das bolsas no backend, dentro de uma transação no PostgreSQL. Se dois hospitais pedirem a última bolsa disponível ao mesmo tempo, o sistema precisa garantir que só um deles consiga reservá-la. Essa decisão depende do estoque atualizado e precisa ficar registrada junto com a alocação.

## Uso de IA

Foi usado o OpenAI Codex para identificar o recorte no Hemovia, implementar a função, o template SAM e o roteiro de integração, redigir a documentação e registrar os experimentos. A validação incluiu a conferência dos DTOs, testes do handler e uma execução ponta a ponta da API Hemovia com PostgreSQL, simulador de rotas e SAM local. As saídas estão em `evidencias/`.
