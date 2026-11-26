import { createServer } from 'node:http';

const rota = '/route/v1/driving/';

createServer((req, res) => {
  const path = new URL(req.url, 'http://osrm').pathname;
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'GET' || !path.startsWith(rota)) {
    res.writeHead(404).end(JSON.stringify({ code: 'InvalidUrl' }));
    return;
  }

  const coordinates = path.slice(rota.length).split(';').map((point) => point.split(',').map(Number));
  if (coordinates.length !== 2 || coordinates.some((point) => point.length !== 2 || !point.every(Number.isFinite))) {
    res.writeHead(400).end(JSON.stringify({ code: 'InvalidValue' }));
    return;
  }

  res.end(JSON.stringify({
    code: 'Ok',
    routes: [{ distance: 4800, duration: 720, geometry: { type: 'LineString', coordinates } }],
  }));
}).listen(5000, '0.0.0.0');
