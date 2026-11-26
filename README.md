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

Um *cold start* acontece quando a chamada precisa de um ambiente novo. Na fase `Init`, o Lambda inicializa o runtime, as extensões configuradas e o código executado fora do handler, como imports e o valor inicial do contador. Na gravação, a primeira invocação levou 3,34 s no total e a segunda levou 3,21 s. Os IDs dos contêineres mostram que ambas usaram ambientes novos. O tempo total também inclui a preparação e a execução do comando pelo SAM e pelo Docker. O reaproveitamento apareceu nas chamadas HTTP com `LAZY`, em que a primeira levou 1,400 s e as seguintes cerca de 1,04 s. [Ciclo de vida do ambiente Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html).

### 2. O que mostrou `invocacaoNesteAmbiente`?

Sem contêineres quentes, cada chamada começa com o contador em 1. Com `LAZY`, chamadas sequenciais no mesmo contêiner produzem 1, 2 e 3. A variável global vive apenas enquanto aquele processo é reaproveitado. Novos ambientes e reinicializações voltam a zero. Dados de negócio, como o número oficial de uma guia, precisam de armazenamento persistente quando devem sobreviver a invocações. [Reutilização com SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-start-api.html).

### 3. O que aconteceu com `demorar = true`? Qual é o máximo de execução?

A espera de 5 s ultrapassou o limite de 3 s, o SAM encerrou a invocação e a API respondeu HTTP 502. Com 10 s, a mesma função terminou e devolveu a guia com HTTP 201. Em 19/11/2026, a AWS ampliou o teto das funções de eventos sob demanda de 900 s (15 min) para 1.800 s (30 min). Para um trabalho maior, é possível dividir em etapas menores disparadas por uma fila ou coordená-las com Step Functions. Um trabalho contínuo pode rodar em um serviço de contêineres. [Anúncio da AWS](https://aws.amazon.com/about-aws/whats-new/2026/11/aws-lambda-30-minute-ondemand-event-functions/).

### 4. Quanto custa um milhão de execuções a 128 MB e 100 ms?

Usando as tarifas fornecidas na aula para `us-east-1`, antes da faixa gratuita e considerando apenas Lambda:

| Passo | Cálculo |
| --- | --- |
| Memória em GB | 128 ÷ 1.024 = 0,125 GB |
| Tempo em segundos | 100 ÷ 1.000 = 0,1 s |
| Consumo por execução | 0,125 × 0,1 = 0,0125 GB-s |
| Consumo de 1.000.000 de execuções | 12.500 GB-s |
| Preço de computação | 12.500 × US$ 0,0000166667 = US$ 0,20833375 |
| Preço de requisições | US$ 0,20 |
| **Total** | **US$ 0,40833375 ≈ US$ 0,41** |

### 5. Onde isso faz sentido no Rota Vital?

A função se encaixa na emissão da guia quando o Hemovia já conhece a requisição, o hospital e as bolsas destinadas ao transporte. É uma transformação curta de um conjunto de dados já definido. A reserva de bolsas exige consistência entre estoque, requisição e alocação, por isso faz sentido mantê-la na transação do backend. O acompanhamento contínuo de um veículo também precisa de outro desenho. Uma Lambda pode processar cada evento de telemetria em separado, com o histórico mantido em armazenamento externo.

## Uso de IA

Foi usado o OpenAI Codex para identificar o recorte no Hemovia, implementar a função, o template SAM e o roteiro de integração, redigir a documentação e registrar os experimentos. A validação incluiu a conferência dos DTOs, testes do handler e uma execução ponta a ponta da API Hemovia com PostgreSQL, simulador de rotas e SAM local. As saídas estão em `evidencias/`.
