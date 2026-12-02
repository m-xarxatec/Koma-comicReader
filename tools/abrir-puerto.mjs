// Revisa el cortafuegos de este equipo y SUGIERE (no ejecuta) cómo permitir el puerto de Koma en la LAN.
// Uso: npm run abrir-puerto [-- <puerto>]   (por defecto, 3000). Solo biblioteca estándar.
import { execFileSync } from 'node:child_process';
import { networkInterfaces, platform } from 'node:os';

const port = Number(process.argv[2] ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Puerto no válido: ${process.argv[2]}`);
  process.exit(1);
}

const has = (cmd) => {
  try {
    execFileSync(platform() === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const ips = Object.values(networkInterfaces()).flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n.address);
console.log(`Puerto: ${port}. IPv4 de este equipo: ${ips.join(', ') || 'ninguna'}`);
console.log(`Desde el móvil: ${ips.map((ip) => `http://${ip}:${port}`).join('  ') || '(sin red)'}`);
console.log('La app debe arrancar con HOST=0.0.0.0 y NODE_ENV=development.\n');
console.log('Comandos sugeridos (no se ejecuta nada; revísalos y cópialos tú):\n');

if (platform() === 'win32') {
  console.log('PowerShell como administrador (perfil Privado): el puerto de la app y UDP 5353 para koma.local (npm run demo:mdns):');
  console.log(`  New-NetFirewallRule -DisplayName "Koma ${port}" -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow -Profile Private`);
  console.log('  New-NetFirewallRule -DisplayName "Koma mDNS" -Direction Inbound -Protocol UDP -LocalPort 5353 -Action Allow -Profile Private');
  console.log('La wifi o el hotspot del portátil (192.168.137.1) deben figurar como «Privada»:');
  console.log('  Get-NetConnectionProfile   # si sale Public: Set-NetConnectionProfile -InterfaceAlias "<nombre>" -NetworkCategory Private');
  console.log('o, en cmd como administrador:');
  console.log(`  netsh advfirewall firewall add rule name="Koma ${port}" dir=in action=allow protocol=TCP localport=${port} profile=private`);
  console.log('  netsh advfirewall firewall add rule name="Koma mDNS" dir=in action=allow protocol=UDP localport=5353 profile=private');
  console.log(`Para quitarlas: Remove-NetFirewallRule -DisplayName "Koma ${port}","Koma mDNS"`);
} else if (platform() === 'linux') {
  const found = ['ufw', 'firewall-cmd', 'nft', 'iptables'].filter(has);
  console.log(`Detectado: ${found.join(', ') || 'ningún cortafuegos conocido (probablemente no hace falta nada)'}`);
  if (found.includes('ufw')) {
    console.log('ufw (comprueba si está activo: sudo ufw status):');
    for (const net of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']) {
      console.log(`  sudo ufw allow from ${net} to any port ${port} proto tcp`);
    }
    console.log(`  # quitar: sudo ufw delete allow from <red> to any port ${port} proto tcp`);
  } else if (found.includes('firewall-cmd')) {
    console.log('firewalld (zona activa: sudo firewall-cmd --get-active-zones):');
    console.log(`  sudo firewall-cmd --add-port=${port}/tcp   # hasta reiniciar`);
    console.log(`  # quitar: sudo firewall-cmd --remove-port=${port}/tcp`);
  } else if (found.includes('iptables') || found.includes('nft')) {
    console.log('iptables (regla temporal, se pierde al reiniciar):');
    for (const net of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']) {
      console.log(`  sudo iptables -I INPUT -p tcp --dport ${port} -s ${net} -j ACCEPT`);
    }
    console.log('  # quitar: los mismos comandos con -D en lugar de -I');
  }
} else {
  console.log(`Sistema ${platform()}: permite la entrada TCP ${port} desde la red privada en su cortafuegos.`);
}
