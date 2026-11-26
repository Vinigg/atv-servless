import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const hemovia = 'http://127.0.0.1:18081/api/v1';
const sam = 'http://127.0.0.1:3001';
const senhaAdmin = process.env.HEMOVIA_TEST_ADMIN_PASSWORD;
assert.ok(senhaAdmin, 'Defina HEMOVIA_TEST_ADMIN_PASSWORD com a senha usada no Compose.');

class Sessao {
  #cookies = new Map();

  async chamar(method, path, status, dados) {
    if (method === 'POST' && path !== '/auth/login') await this.chamar('GET', '/auth/csrf', 204);
    const headers = {};
    if (this.#cookies.size) {
      headers.cookie = [...this.#cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
    }
    if (method === 'POST' && this.#cookies.has('XSRF-TOKEN')) {
      headers['X-XSRF-TOKEN'] = decodeURIComponent(this.#cookies.get('XSRF-TOKEN'));
    }
    if (dados !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(hemovia + path, {
      method, headers, body: dados === undefined ? undefined : JSON.stringify(dados),
      signal: AbortSignal.timeout(15000),
    });

    for (const cookie of response.headers.getSetCookie()) {
      const [par] = cookie.split(';');
      const separador = par.indexOf('=');
      this.#cookies.set(par.slice(0, separador), par.slice(separador + 1));
    }
    const texto = await response.text();
    assert.equal(response.status, status, `${method} ${path}: HTTP ${response.status}, esperado ${status}`);
    if (!path.startsWith('/auth/')) console.log(`${method} ${path} → HTTP ${response.status}`);
    return texto ? JSON.parse(texto) : null;
  }

  async entrar(identifier, password) {
    await this.chamar('GET', '/auth/csrf', 204);
    await this.chamar('POST', '/auth/login', 200, { identifier, password });
  }
}

function cpfSintetico() {
  const digitos = Array.from({ length: 9 }, () => randomInt(10));
  for (const tamanho of [9, 10]) {
    const soma = digitos.reduce((total, digito, indice) => total + digito * (tamanho + 1 - indice), 0);
    digitos.push((soma * 10 % 11) % 10);
  }
  return digitos.join('');
}

async function operador(admin, role, vinculo, sufixo) {
  const email = `${role.toLowerCase()}-${sufixo}@hemovia.test`;
  const password = randomUUID();
  await admin.chamar('POST', '/users', 201, {
    name: `Operador de teste ${role}`, email, password, cpf: cpfSintetico(), role, ...vinculo,
  });
  const sessao = new Sessao();
  await sessao.entrar(email, password);
  return sessao;
}

const sufixo = randomUUID().slice(0, 8);
const agora = Date.now();
const dia = 86400000;
const admin = new Sessao();
await admin.entrar('administrador@hemovia.test', senhaAdmin);
console.log('=== 1 · Cadastros, malha e estoque no Hemovia ===');

const hospital = await admin.chamar('POST', '/hospitals', 201, {
  name: `Hospital Escola Recife ${sufixo}`, city: 'Recife',
  latitude: -8.055, longitude: -34.883, priority: 3,
});
const hemocentro = await admin.chamar('POST', '/blood-centers', 201, {
  name: `Hemocentro Escola Recife ${sufixo}`, city: 'Recife',
  latitude: -8.042, longitude: -34.91,
});
const origem = await admin.chamar('POST', '/route-graph/nodes', 201, { name: 'Origem de teste', bloodCenterId: hemocentro.id });
const destino = await admin.chamar('POST', '/route-graph/nodes', 201, { name: 'Destino de teste', hospitalId: hospital.id });
await admin.chamar('POST', '/route-graph/edges', 201, { fromNodeId: origem.id, toNodeId: destino.id });
console.log('Trecho viário cadastrado com resposta do simulador local do OSRM.');
const veiculo = await admin.chamar('POST', '/vehicles', 201, { code: `TESTE-${sufixo}`, capacity: 4 });
const bolsasCriadas = [];
for (let i = 0; i < 2; i++) {
  const doacao = await admin.chamar('POST', '/donations', 201, {
    collectionCenter: hemocentro.name, bloodCenterId: hemocentro.id,
    bloodType: 'O', rhFactor: 'POSITIVE', component: 'RED_BLOOD_CELLS',
    collectionDate: new Date(agora - dia).toISOString().slice(0, 10),
    expirationDate: new Date(agora + (30 + i) * dia).toISOString().slice(0, 10),
  });
  const bolsa = doacao.bloodBags[0];
  const bolsaId = bolsa.id ?? bolsa.bloodBagId;
  assert.ok(bolsaId);
  bolsasCriadas.push(bolsaId);
  console.log(`Bolsa registrada no estoque: ${bolsaId}`);
}
const sessaoHospital = await operador(admin, 'HOSPITAL', { hospitalId: hospital.id }, sufixo);
const sessaoCentro = await operador(admin, 'HEMOCENTRO', { bloodCenterId: hemocentro.id }, sufixo);

console.log('=== 2 · Requisição, alocação e transporte ===');
const requisicao = await sessaoHospital.chamar('POST', '/requests', 201, {
  bloodType: 'O', rhFactor: 'POSITIVE', component: 'RED_BLOOD_CELLS', quantity: 2,
  priority: 'MEDIUM', deliveryDeadline: new Date(agora + dia).toISOString(),
});
assert.equal(requisicao.status, 'PENDING');
console.log(`Requisição ${requisicao.id} · ${requisicao.status}`);
const alocacao = await sessaoCentro.chamar('POST', `/requests/${requisicao.id}/allocate`, 201);
assert.equal(alocacao.status, 'ALLOCATED');
assert.equal(alocacao.requestId, requisicao.id);
assert.deepEqual([...alocacao.bloodBagIds].sort(), [...bolsasCriadas].sort());
console.log(`Alocação ${alocacao.id} · ${alocacao.status} · ${alocacao.bloodBagIds.length} bolsas`);
const inicio = await sessaoCentro.chamar('POST', '/transports/start', 201, {
  allocationId: alocacao.id, vehicleId: veiculo.id,
});
assert.equal(inicio.status, 'IN_TRANSIT');
console.log(`Transporte ${inicio.id} · ${inicio.status}`);

console.log('=== 3 · Consulta ao Hemovia e chamada HTTP ao SAM ===');
const consultaPedido = await sessaoHospital.chamar('GET', `/requests/${requisicao.id}`, 200);
const consultaTransporte = await sessaoHospital.chamar('GET', `/transports/${inicio.id}`, 200);
assert.equal(consultaPedido.request.id, requisicao.id);
assert.equal(consultaPedido.request.hospitalName, hospital.name);
assert.equal(consultaPedido.request.status, 'IN_TRANSIT');
assert.equal(consultaTransporte.transport.id, inicio.id);
assert.equal(consultaTransporte.transport.status, 'IN_TRANSIT');
assert.equal(consultaTransporte.transport.requestId, consultaPedido.request.id);
assert.equal(consultaTransporte.transport.allocationId, alocacao.id);
assert.deepEqual([...consultaTransporte.bloodBagIds].sort(), [...bolsasCriadas].sort());

const payload = {
  requisicaoId: consultaPedido.request.id,
  hospital: consultaPedido.request.hospitalName,
  bolsas: consultaTransporte.bloodBagIds,
};
console.log(`POST ${sam}/guias`);
console.log(JSON.stringify(payload, null, 2));
const resposta = await fetch(`${sam}/guias`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload), signal: AbortSignal.timeout(30000),
});
const guia = await resposta.json();
console.log(`HTTP ${resposta.status}`);
console.log(JSON.stringify(guia, null, 2));
assert.equal(resposta.status, 201);
assert.equal(guia.guia, `G-${payload.requisicaoId}`);
assert.equal(guia.hospital, payload.hospital);
assert.deepEqual(guia.bolsas, payload.bolsas);
assert.ok(Number.isInteger(guia.invocacaoNesteAmbiente) && guia.invocacaoNesteAmbiente > 0);
console.log('PASS · Guia corresponde à requisição, ao hospital e às duas bolsas do transporte.');

const evidencias = new URL('../evidencias/integracao/', import.meta.url);
await mkdir(evidencias, { recursive: true });
await writeFile(new URL('fluxo.json', evidencias), JSON.stringify({
  requisicaoCriada: requisicao,
  alocacao: { id: alocacao.id, requestId: alocacao.requestId, status: alocacao.status, bloodBagIds: alocacao.bloodBagIds },
  requisicaoConsultada: consultaPedido.request,
  transporteConsultado: consultaTransporte.transport,
  bolsasConsultadas: consultaTransporte.bloodBagIds,
  requisicaoSam: payload,
  respostaSam: { status: resposta.status, guia },
}, null, 2) + '\n');
