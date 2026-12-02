import assert from 'node:assert/strict';
import type { NetworkInterfaceInfo } from 'node:os';
import { test } from 'node:test';
import { DEMO_MDNS_HOST, lanOrigins } from '../../utils/origin.js';

const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({
  address, family: 'IPv4', internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: `${address}/24`,
});
const NICS: NodeJS.Dict<NetworkInterfaceInfo[]> = {
  lo: [v4('127.0.0.1', true)],
  wlan0: [v4('10.90.218.76'), { address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff::', mac: '00:00:00:00:00:00', cidr: 'fe80::1/64', scopeid: 2 }],
  eth0: [v4('192.168.1.20')],
  docker0: [v4('172.17.0.1')],
  pub: [v4('8.8.8.8')],
  link: [v4('169.254.3.4')],
};
const DEV_LAN = { nodeEnv: 'development', host: '0.0.0.0', appUrl: 'http://localhost:3000', port: 3000 } as const;

test('Seguridad: orígenes LAN solo de IPv4 privadas, con el puerto exacto', () => {
  assert.deepEqual(lanOrigins(NICS, DEV_LAN), ['http://10.90.218.76:3000', 'http://192.168.1.20:3000', 'http://172.17.0.1:3000']);
});

test('Seguridad: sin orígenes LAN en producción, con https o sin HOST=0.0.0.0', () => {
  assert.deepEqual(lanOrigins(NICS, { ...DEV_LAN, nodeEnv: 'production' }), []);
  assert.deepEqual(lanOrigins(NICS, { ...DEV_LAN, appUrl: 'https://koma.test' }), []);
  assert.deepEqual(lanOrigins(NICS, { ...DEV_LAN, host: '127.0.0.1' }), []);
});

test('Seguridad: en modo LAN se acepta el origen exacto del nombre mDNS de la demo (koma.local)', () => {
  assert.equal(DEMO_MDNS_HOST, 'koma.local');
  const nics = { wlan0: [v4('192.168.137.1')] };
  assert.deepEqual(lanOrigins(nics, { ...DEV_LAN, port: 80, mdnsHost: DEMO_MDNS_HOST }), ['http://192.168.137.1', 'http://koma.local']);
  assert.deepEqual(lanOrigins(nics, { ...DEV_LAN, mdnsHost: DEMO_MDNS_HOST }), ['http://192.168.137.1:3000', 'http://koma.local:3000']);
  for (const ctx of [{ nodeEnv: 'production' }, { appUrl: 'https://koma.local' }, { host: '127.0.0.1' }]) {
    assert.deepEqual(lanOrigins(nics, { ...DEV_LAN, ...ctx, mdnsHost: DEMO_MDNS_HOST }), []);
  }
  assert.deepEqual(lanOrigins({}, { ...DEV_LAN, mdnsHost: '*.local' }), []); // sin comodines
});
