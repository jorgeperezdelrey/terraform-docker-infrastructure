import http from 'node:http';
import {performance} from 'node:perf_hooks';

// Fixed destinations only. No user-supplied URLs or task contents are collected.
const targets = {
  gateway: ['tfboard-gateway', 8080, '/healthz', body => body.trim() === 'ok'],
  frontend: ['frontend', 8080, '/', body => body.includes('id="root"')],
  api: ['backend-api', 3000, '/api/health', body => JSON.parse(body)],
  board: ['tfboard-gateway', 8080, '/', body => body.includes('id="root"')]
};

function probe([hostname, port, path, parse]) {
  const started = performance.now();
  return new Promise(resolve => {
    const fail = () => resolve({ok: 0});
    const req = http.get({hostname, port, path, headers: {Host:'localhost'},
      signal: AbortSignal.timeout(2400)}, response => {
      if (response.statusCode !== 200) { response.resume(); return fail(); }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 65536) response.destroy(new Error('oversize probe reply'));
      });
      response.on('error', fail);
      response.on('end', () => {
        try {
          const value = parse(body);
          const ok = value === true || value?.api === true;
          resolve({ok: Number(ok), value, duration: (performance.now() - started)/1000});
        } catch { fail(); }
      });
    });
    req.on('error', fail);
  });
}

async function collect() {
  const results = Object.fromEntries(await Promise.all(
    Object.entries(targets).map(async ([name, target]) => [name, await probe(target)])));
  const viaApi = key => results.api.ok && typeof results.api.value[key] === 'boolean'
    ? Number(results.api.value[key]) : -1;
  const services = {nginx:results.gateway.ok, react:results.frontend.ok, api:results.api.ok,
    postgres:viaApi('postgres'), redis:viaApi('redis')};
  const lines = [
    '# HELP tfboard_service_status 1 healthy, 0 failed, -1 dependency unobservable via API.',
    '# TYPE tfboard_service_status gauge',
    ...Object.entries(services).map(([name,value]) => 'tfboard_service_status{service="'+name+'"} '+value),
    '# HELP tfboard_probe_success Successful synthetic HTTP check (1 or 0).',
    '# TYPE tfboard_probe_success gauge',
    ...Object.entries(results).map(([name,r]) => 'tfboard_probe_success{probe="'+name+'"} '+r.ok),
    '# HELP tfboard_probe_duration_seconds Successful HTTP check latency including body.',
    '# TYPE tfboard_probe_duration_seconds gauge',
    ...Object.entries(results).filter(([,r])=>r.ok).map(([name,r]) =>
      'tfboard_probe_duration_seconds{probe="'+name+'"} '+r.duration.toFixed(6))
  ];
  return lines.join('\n')+'\n';
}

http.createServer(async (req,res) => {
  if(req.method!=='GET') return res.writeHead(405).end();
  if(req.url==='/healthz') return res.writeHead(200).end('ok');
  if(req.url!=='/metrics') return res.writeHead(404).end();
  try {
    const lines=await collect();
    res.writeHead(200,{'Content-Type':'text/plain; version=0.0.4; charset=utf-8'}).end(lines);
  } catch {res.writeHead(500).end();}
}).listen(9108,'0.0.0.0');
