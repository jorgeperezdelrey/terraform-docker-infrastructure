import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const host = process.platform === 'win32' ? 'npipe:////./pipe/dockerDesktopLinuxEngine' : 'unix:///var/run/docker.sock';
const command = (...args) => execFileSync('docker', ['--host', host, ...args],
  {encoding:'utf8', windowsHide:true, timeout:30000}).trim();
const names = ['gateway','frontend','api','database','cache'];
const items = JSON.parse(command('inspect','--type=container',...names.map(n=>'tfboard-'+n)));
const byName = Object.fromEntries(items.map(c=>[c.Name.slice('/tfboard-'.length), c]));
const state = readFileSync(new URL('../infra/terraform.tfstate',import.meta.url), 'utf8');

test('five healthy application containers and one loopback port for the app',()=>{
  let count = 0;
  for (const c of items) {
    assert.equal(c.Config.Labels['lab.stack'], 'tfboard');
    assert.equal(c.State.Health.Status,'healthy');
    for (const [port, bindings] of Object.entries(c.NetworkSettings.Ports ?? {})) {
      for (const binding of bindings ?? []) {
        count++;
        assert.equal(c.Name,'/tfboard-gateway');
        assert.equal(port,'8080/tcp');
        assert.equal(binding.HostIp,'127.0.0.1');
        assert.equal(binding.HostPort,'18088');
      }
    }
  }
  assert.equal(count,1);
});

test('only the API connects the web and data bridges, and the data bridge is internal',()=>{
  const networks = JSON.parse(command('network','inspect','tfboard-data','tfboard-web'));
  const members = network => Object.values(network.Containers).map(c=>c.Name).sort();
  assert.equal(networks[0].Internal,true);
  assert.deepEqual(members(networks[0]),['tfboard-api','tfboard-cache','tfboard-database']);
  assert.deepEqual(members(networks[1]),['tfboard-api','tfboard-frontend','tfboard-gateway','tfboard-probe']);
  for (const name of names) {
    const expected = name==='api' ? 2 : 1;
    assert.equal(Object.keys(byName[name].NetworkSettings.Networks).length, expected);
  }
});

test('state and container environments exclude both database passwords',()=>{
  const env = JSON.stringify(items.map(c=>c.Config.Env));
  for (const file of ['db-admin','db-password']) {
    const secret=readFileSync(new URL('../.local/'+file,import.meta.url),'utf8').trim();
    assert.ok(secret.length===64 && !state.includes(secret) && !env.includes(secret), 'unexpected credential material');
  }
  assert.ok(byName.api.HostConfig.ReadonlyRootfs);
  assert.equal(byName.api.Config.User,'node');
  const binds=byName.api.Mounts.filter(v=>v.Type==='bind');
  assert.equal(binds.length,1);
  assert.equal(binds[0].Destination,'/run/secrets/db-password');
  assert.equal(binds[0].RW,false);
  assert.equal(byName.database.Mounts.find(m=>m.Destination==='/var/lib/postgresql/data').Name,'tfboard-postgres');
});

test('the application database role has no administrative attributes',()=>{
  const sql="SELECT count(*) FROM pg_roles WHERE rolname='board_api' AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole";
  assert.equal(command('exec','tfboard-database','psql','-U','postgres','-d','tasks','-Atc',sql),'1');
});

