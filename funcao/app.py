import base64
import json
import time


# Contador didático. Seu valor pertence ao ambiente de execução do Lambda.
invocacoes = 0


def responder(status, dados):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(dados, ensure_ascii=True),
    }


def lambda_handler(event, context):
    global invocacoes
    invocacoes += 1

    body = event.get("body")
    if body is None:
        body = "{}"

    try:
        if event.get("isBase64Encoded"):
            body = base64.b64decode(body, validate=True)
        pedido = json.loads(body)
    except (TypeError, ValueError):
        return responder(400, {"erro": "O corpo deve conter JSON válido"})

    if not isinstance(pedido, dict):
        return responder(400, {"erro": "O corpo deve ser um objeto JSON"})

    requisicao_id = pedido.get("requisicaoId")
    if not isinstance(requisicao_id, str) or not requisicao_id.strip():
        return responder(400, {"erro": "requisicaoId obrigatório"})

    hospital = pedido.get("hospital")
    if hospital is not None and (not isinstance(hospital, str) or not hospital.strip()):
        return responder(400, {"erro": "hospital deve ser um texto não vazio"})

    bolsas = pedido.get("bolsas", [])
    if not isinstance(bolsas, list) or any(
        not isinstance(bolsa, str) or not bolsa.strip() for bolsa in bolsas
    ):
        return responder(400, {"erro": "bolsas deve ser uma lista de identificadores"})

    demorar = pedido.get("demorar", False)
    if not isinstance(demorar, bool):
        return responder(400, {"erro": "demorar deve ser booleano"})
    if demorar:
        time.sleep(5)

    return responder(201, {
        "guia": f"G-{requisicao_id.strip()}",
        "hospital": hospital,
        "bolsas": bolsas,
        "invocacaoNesteAmbiente": invocacoes,
    })

