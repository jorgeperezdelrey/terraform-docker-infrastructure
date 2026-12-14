import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const base = 'http://127.0.0.1:19090/api/v1';
const grafana = 'http://127.0.0.1:13000';
const host = process.platform === 'win32' ? 'npipe:////./pipe/dockerDesktopLinuxEngine' : 'unix:///var/run/docker.sock';
const file = path => readFileSync(new URL(path,import.meta.url), 'utf8');
const docker = (args, input) => execFileSync('docker', ['--host', host, ...args],
  {input, encoding:'utf8', windowsHide:true, timeout:30000}).trim();
const inspect = (...args) => JSON.parse(docker(args));
const services = ['api','nginx','postgres','react','redis'];
async function get(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
  assert.equal(response.status,200,url);
  return response.json();
}
async function query(expr, prefix=base) {
  const json = await get(prefix + '/query?' + new URLSearchParams({query:expr}));
  assert.equal(json.status,'success',expr);
  assert.ok(json.data.result.length, 'Missing data for ' + expr);
  return json.data.result;
}

test('monitoring stays off the data bridge, with two loopback ports and no Docker socket', () => {
  const [probe, prom, grafana] = inspect('inspect', '--type=container',
    'tfboard-probe','tfboard-prometheus','tfboard-grafana');
  const [monitor,consoleNet] = inspect('network','inspect','tfboard-monitor','tfboard-console');
  assert.equal(monitor.Internal,true);
  assert.equal(consoleNet.Internal,false);
  const items = [probe,prom,grafana];
  for (const c of items) {
    assert.equal(c.Config.Labels['lab.stack'],'tfboard');
    assert.equal(c.State.Health.Status,'healthy');
    assert.equal(c.HostConfig.Privileged,false);
    assert.deepEqual(Object.keys(c.NetworkSettings.Networks).sort(),
      c === probe ? ['tfboard-monitor','tfboard-web'] : ['tfboard-console','tfboard-monitor']);
    const published = Object.entries(c.NetworkSettings.Ports).flatMap(([port,bindings]) =>
      (bindings ?? []).map(b => [port,b.HostIp,b.HostPort]));
    assert.deepEqual(published,c === probe ? [] : c === prom ?
      [['9090/tcp','127.0.0.1','19090']] : [['3000/tcp','127.0.0.1','13000']]);
    assert.deepEqual(c.Mounts.filter(m=>m.Type==='bind').map(m=>[m.Destination,m.RW]),
      c===grafana ? [['/run/secrets/grafana-admin',false]] : []);
  }
  assert.equal(probe.HostConfig.ReadonlyRootfs,true);
  assert.equal(probe.Config.User,'node');
  const state = file('../infra/terraform.tfstate');
  const environment = JSON.stringify(items.map(c=>c.Config.Env));
  for (const key of ['grafana-admin','db-admin','db-password']) {
    const secret = file('../.local/'+key).trim();
    assert.ok(secret.length===64 && !state.includes(secret) && !environment.includes(secret),
      'unexpected credential material');
  }
});

test('three scrape targets report up, with five app statuses and four successful probes', async () => {
  const targets = (await get(base+'/targets?state=active')).data.activeTargets;
  assert.deepEqual(targets.map(t=>t.labels.job).sort(),['grafana','prometheus','tfboard']);
  assert.ok(targets.every(t=>t.health==='up'));
  const status = await query('tfboard_service_status');
  assert.deepEqual(status.map(s=>s.metric.service).sort(),services);
  assert.ok(status.every(s=>s.value[1]==='1'));
  const probes = await query('tfboard_probe_success');
  assert.deepEqual(probes.map(p=>p.metric.probe).sort(),['api','board','frontend','gateway']);
  assert.ok(probes.every(p=>p.value[1]==='1'));
});

test('all four local alert rules evaluate without errors', async () => {
  const rules = (await get(base+'/rules?type=alert')).data.groups.flatMap(g=>g.rules);
  assert.deepEqual(rules.map(r=>r.name).sort(),
    ['GrafanaInaccesible','ServicioCaido','SinSonda','TableroInaccesible']);
  assert.ok(rules.every(r=>r.health==='ok' && !r.lastError));
});

test('promtool simulates failures, unknown dependencies, delays and recovery in isolation', () => {
  const result = docker(['exec','-i','tfboard-prometheus','/bin/promtool','test','rules','/dev/stdin'],
    file('rules.test.yml'));
  assert.match(result,/SUCCESS/);
});

test('the deployed service map links to the provisioned dashboard and local alerts', async () => {
  const app = 'http://127.0.0.1:18088';
  const {meta} = await get(grafana+'/api/dashboards/uid/tfboard');
  const html = await (await fetch(app+'/',{signal:AbortSignal.timeout(6000)})).text();
  const path = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(path,'Expected the local React bundle');
  const code = await (await fetch(app+path,{signal:AbortSignal.timeout(6000)})).text();
  assert.ok(code.includes(grafana+meta.url));
  assert.ok(code.includes('http://127.0.0.1:19090/alerts'));
  for (const url of [grafana+meta.url,'http://127.0.0.1:19090/alerts']) {
    const response = await fetch(url,{signal:AbortSignal.timeout(6000),redirect:'error'});
    assert.equal(response.status,200);
    await response.body.cancel();
  }
});

test('Grafana provisions a read-only dashboard and every PromQL expression returns data through it', async () => {
  const {meta,dashboard} = await get(grafana+'/api/dashboards/uid/tfboard');
  assert.ok(meta.provisioned && !meta.canEdit && !meta.canSave);
  assert.equal(dashboard.uid,'tfboard');
  assert.equal(dashboard.refresh,'5s');
  const source = JSON.parse(file('../monitoring/grafana/dashboard.json'));
  const targets = dashboard.panels.flatMap(p=>p.targets ?? []);
  assert.deepEqual(targets.map(t=>t.expr),source.panels.flatMap(p=>p.targets ?? []).map(t=>t.expr));
  assert.ok(targets.length >= 19);
  for (const t of targets) {
    assert.equal(t.datasource.uid,'tfboard-prom');
    const series = await query(t.expr,grafana+'/api/datasources/proxy/uid/tfboard-prom/api/v1');
    assert.ok(series.every(s=>Number.isFinite(Number(s.value[1]))),t.expr);
  }
});
