# Comandos de Koma · guía rápida

Todos se ejecutan desde la raíz del repositorio. Los que llevan `sudo` piden la contraseña del equipo.

## 1. Desarrollo diario

| Comando | Para qué sirve |
| --- | --- |
| `docker compose up -d db` | Levanta solo Postgres en segundo plano. Es lo primero de cada sesión |
| `npm run watch` | Compila TypeScript cada vez que guardas (terminal 1) |
| `npm run dev` | Arranca la app en `http://localhost:3000` y la reinicia al recompilar (terminal 2) |
| `npm run build` | Compila una vez. También sirve para comprobar tipos |
| `npm run typecheck` | Comprueba tipos sin arrancar nada |

### 1.1. Entrar desde el móvil (misma LAN, sin Docker)

1. En tu archivo de entorno: `HOST=0.0.0.0` (con `NODE_ENV=development`). Arranca con `npm run dev`.
2. El log «Entrada desde la LAN» da las URL `http://<ip-lan>:<PORT>`; esos orígenes se aceptan en CSRF solo en ese arranque. Si cambia la IP, reinicia la terminal 2.
3. `npm run abrir-puerto [-- <puerto>]` revisa el cortafuegos (ufw, firewalld o iptables; en Windows, `New-NetFirewallRule`/`netsh`, perfil privado) e imprime los comandos; no ejecuta nada.

## 2. Base de datos y contenido (local)

| Comando | Para qué sirve |
| --- | --- |
| `npm run migrate` | Aplica las migraciones pendientes |
| `npm run seed` | Crea las cuentas demo, etiquetas, anuncios y parámetros. Repetirlo no duplica nada |
| `npm run content:import` | Importa las obras de `content/`. Solo añade lo nuevo |
| `npm run demo:data` | Datos de demostración del panel del autor (obras, lectores, lecturas, comentarios). Solo BD local: aborta si no lo es |
| `npm run demo:masivo` | 30 días de uso simulado sobre las obras ya publicadas: 150 cuentas `masivo*@demo.test` (~15 % premium), ~5.000 lecturas, ~600 comentarios, ~800 favoritos, 60 reportes, 14 solicitudes de autor y 3 suspensiones, con su auditoría. No crea obras: antes antedata las importadas con capítulos de hace < 2 días (alta y capítulos repartidos en 45 días, el último hace ≥ 3). Solo BD local; si sus cuentas ya existen sin lecturas, completa (antedatar, lecturas y comentarios); si ya tienen lecturas, no toca nada |
| `npm run demo:ilustradores` | Solo las 10 cuentas `ilustrador1…10@demo.test` que publican las ilustraciones, sin obras de muestra. Solo BD local; repetirlo no duplica nada |
| `npm run demo:activity` | Una pasada de la actividad simulada (idea 24), con la app arrancada: seis cuentas `actividad*@demo.test` y tres invitados leen y comentan por la API. Solo en local (`http` y host local); `-- --fast` para probar. Online: `npm run demo:activity:online -- --confirm <host de APP_URL>` |

Orden en una BD vacía con contenido real: `migrate` → `seed` → `import_comics.py` → `demo:ilustradores` → `ilustraciones` (apartado 2.1). `demo:data` solo si quieres además las obras de muestra.

### 2.1. Cargar obras e ilustraciones con los scripts de Python

Solo en local. Python 3.10 o más reciente, sin instalar nada con `pip`, y siempre desde la raíz. En **Windows** es `python`; en **Linux**, `python3`. Los de `npm run` son iguales en los dos. Cómo organizar las carpetas: `comics-inbox/LEEME.txt` y `comics-inbox/LEEME_ILUSTRACIONES.txt`.

**Antes**, con la BD en marcha (Linux: `docker compose up -d db`; portátil Windows: `Get-Service postgresql-x64-18`), y en una BD nueva, `npm ci`, `npm run build`, `npm run migrate` y `npm run seed`.

**Obras** (una carpeta o un `.cbz` por obra en `comics-inbox/`; la app no hace falta arrancada):

| Linux | Windows | Para qué sirve |
| --- | --- | --- |
| `python3 tools/import_comics.py --simular` | `python tools/import_comics.py --simular` | Enseña qué haría, sin escribir nada. Empieza por aquí |
| `python3 tools/import_comics.py` | `python tools/import_comics.py` | Pregunta lo que falte, prepara `content/`, compila e importa |
| `python3 tools/import_comics.py --si --autor "Nombre"` | `python tools/import_comics.py --si --autor "Nombre"` | Sin preguntas, salvo las etiquetas que falten; con autor por defecto |
| `python3 tools/import_comics.py --sin-importar` | `python tools/import_comics.py --sin-importar` | Solo prepara `content/`, para revisarlo; después, `npm run content:import` |
| `python3 tools/import_comics.py -- --replace <slug>:2,3` | `python tools/import_comics.py -- --replace <slug>:2,3` | Cambia capítulos ya importados (retira los anteriores) |

Se puede repetir: solo entra lo nuevo. Los datos de una obra ya importada (título, sinopsis, portada, etiquetas) no cambian al repetir. Las +18 se apartan en `content-adultos/` y no se importan.

**Ilustraciones** (imágenes en `comics-inbox/ilustraciones/`; con la app arrancada en otra terminal, `npm run dev`):

| Comando | Para qué sirve |
| --- | --- |
| `npm run demo:ilustradores` | Una vez por BD: crea las cuentas que publican |
| `npm run ilustraciones -- --simular` | Enseña título, autor, etiquetas y cuenta de cada imagen, sin subir nada |
| `npm run ilustraciones` | Publica y aprueba. Pregunta las etiquetas que falten |
| `npm run ilustraciones -- --dejar-pendientes 3` | Deja las 3 últimas sin aprobar, para enseñar `/admin` |
| `npm run ilustraciones -- --sin-aprobar` | Todo queda pendiente (como mucho 5 por cuenta) |
| `npm run ilustraciones -- --url http://koma.local` | Con la app arrancada para los móviles (apartado 9), no en `localhost:3000` |

Al pasar a otro equipo, o si vacías la BD, no copies (o borra) `comics-inbox/ilustraciones/.koma-subidas.json`: recuerda lo subido y lo saltaría.

**Vídeos de Tutoriales (respaldo sin internet):** `python3 tools/descargar_tutoriales.py` (`--simular`, `--solo ID…`, `--destino`) baja a `./videos` los que falten (necesita `yt-dlp` y `ffmpeg`; si falla, `yt-dlp -U` o `pipx upgrade yt-dlp`). Luego pon `TUTORIAL_VIDEOS_DIR=<ruta absoluta de videos>` en `.env` y reinicia `npm run dev`.

**Tests de los scripts:** `python3 -m unittest discover -s tools -p "test_*.py"` (Windows: `python`).

## 3. Tests

| Comando | Para qué sirve |
| --- | --- |
| `npm test` | Tests unitarios (funciones puras) |
| `npm run test:api` | Reinicia la BD `koma_test` y ejecuta las pruebas de API. No toca la BD de desarrollo |
| `npm run build && node --test server/dist/tests/unit/<tema>.test.js` | Un solo archivo de tests |
| `node --test --test-name-pattern="RN-02" server/dist/tests/unit/<tema>.test.js` | Solo los tests de una regla |

## 4. Demo local en contenedores (respaldo sin internet)

> Los apartados 4 a 6 son el flujo con Docker y Avahi (Linux). La presentación se hace en el portátil Windows **sin Docker**: apartado 9 y 10.12.

| Comando | Para qué sirve |
| --- | --- |
| `mkdir -p storage` | Crea la carpeta de imágenes con tu usuario. Si la crea Docker, es de root y la app no puede escribir |
| `docker compose up --build` | Construye y levanta app + BD. La web queda en el puerto 80 |
| `docker compose up -d` | Lo mismo, en segundo plano y sin reconstruir |
| `docker compose up -d app` | Recrea solo la app. Úsalo tras cambiar `docker-compose.yml`; `restart` no relee el archivo |
| `docker compose ps` | Qué contenedores están en marcha |
| `docker compose logs -f app` | Logs de la app en directo (Ctrl+C para salir) |
| `docker compose stop app` | Apaga la app y deja la BD encendida |
| `docker compose stop` | Apaga todo. Los datos se conservan |
| `docker compose down` | Apaga y elimina los contenedores. Los datos se conservan |
| `docker compose down -v` | **Borra también los datos** (BD incluida). Solo si quieres empezar de cero |

## 5. Avahi: `http://koma.local` en la red local

| Comando | Para qué sirve |
| --- | --- |
| `sudo apt install avahi-daemon` | Instala Avahi (una sola vez) |
| `sudo systemctl enable --now avahi-daemon` | Lo arranca y lo deja activado en cada inicio |
| `sudo systemctl start avahi-daemon` | Lo arranca |
| `sudo systemctl restart avahi-daemon` | Lo reinicia. Necesario tras cambiar el nombre del equipo |
| `sudo systemctl stop avahi-daemon` | Lo apaga |
| `systemctl status avahi-daemon` | Comprueba que está `active (running)` |
| `hostname` | Muestra el nombre actual del equipo. Anótalo antes de cambiarlo |
| `sudo hostnamectl set-hostname koma` | Renombra el equipo para que Avahi anuncie `koma.local`. Cambia también la línea `127.0.1.1` de `/etc/hosts` y reinicia Avahi |
| `ip -4 addr show` | IP del portátil en la wifi |
| `avahi-publish -a -R koma.local <IP>` | Alternativa sin renombrar: publica `koma.local` mientras el comando siga abierto |
| `avahi-resolve -n koma.local` | Comprueba que el nombre resuelve a la IP del portátil |
| `sudo ufw status` | Mira si el cortafuegos está activo |
| `sudo ufw allow 5353/udp comment 'mDNS'` | Abre mDNS si `ufw` está activo |

Para restaurar el nombre del equipo después de la demo: `sudo hostnamectl set-hostname <nombre anotado>`, la línea de `/etc/hosts` y `sudo systemctl restart avahi-daemon`.

## 6. Si algo falla en la demo local

| Situación | Comando |
| --- | --- |
| Comprobar que la app responde | `curl -i http://koma.local/api/health` → 200 y `{"status":"ok","db":"ok"}` |
| Un dispositivo no resuelve `koma.local` (plan C) | Añade `http://<IP del portátil>` a `ALLOWED_ORIGINS` en `docker-compose.yml`, ejecuta `docker compose up -d app` y entra por `http://<IP>`. Quítalo al terminar y no lo subas a git |
| La red aísla a los dispositivos (plan B) | Activa la zona wifi del portátil y conecta el móvil a ella |
| El puerto 80 está ocupado | `sudo ss -ltnp 'sport = :80'` y `docker ps` para ver quién lo usa; después, por ejemplo, `sudo systemctl stop apache2` |

## 7. Online (Render + Neon + R2)

| Comando | Para qué sirve |
| --- | --- |
| `git push origin main` | **Despliega.** Render reconstruye y arranca con cada push a la rama principal; las migraciones corren al arrancar |
| `curl -i https://<servicio>.onrender.com/api/health` | Comprueba que la web online responde. Si estaba dormida, tarda entre 30 y 60 s |
| `npm run build && npm run seed:online` | Seed contra Neon, desde local, con `.env.online`. La primera línea debe mostrar el host de Neon sin `-pooler` |
| `npm run content:import:online` | Importa `content/` a Neon y R2, desde local |
| `stripe trigger customer.subscription.created` | Envía un evento de prueba al webhook de Stripe |

- Las variables de la web online se cambian en el panel de Render. `.env.online` solo lo leen los scripts que ejecutas desde local.
- En el log de build de Render, la línea «Using Node.js version…» debe ser 24.2 o superior.
- `npm run demo:data` nunca se ejecuta online.

## 8. Git (lo manejas solo tú)

| Comando | Para qué sirve |
| --- | --- |
| `git status` | Qué archivos cambiaron |
| `git diff` | Qué cambió dentro de cada archivo |
| `git add <archivos>` | Prepara archivos para el commit |
| `git commit -m "tipo(módulo): mensaje (RN-xx)"` | Guarda el commit. En español y sin firmas de la IA |
| `git log --oneline -10` | Los últimos 10 commits |
| `git push origin main` | Sube los commits y despliega online |

## 9. Día de la presentación, en orden

En el portátil Windows, **sin Docker**: Node directamente y el PostgreSQL nativo. Es la demo probada del apartado 10.12, que tiene el detalle de cada paso. Todo en **PowerShell**, desde la raíz del repositorio.

**Antes del día (una vez, y otra si hay código nuevo):** prepara el portátil como dice el 10.12 («Preparar el portátil»). Después carga las obras con `python tools/import_comics.py --si` y las ilustraciones con `npm run demo:ilustradores` y `npm run ilustraciones` (apartado 2.1). `demo:data` no: crearía las obras de muestra. Haz un ensayo completo con estos mismos pasos.

1. Conecta el portátil a la wifi de la presentación, la misma que los móviles, y comprueba la BD: `Get-Service postgresql-x64-18` debe decir `Running`.
2. **Terminal 1, la app** (puerto 80):

   ```powershell
   $ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi*" | Select-Object -First 1).IPAddress
   $env:HOST = "0.0.0.0"
   $env:PORT = "80"
   $env:APP_URL = "http://koma.local"
   $env:ALLOWED_ORIGINS = "http://koma.local,http://$ip,http://127.0.0.1,http://localhost"
   "Plan B para los móviles: http://$ip"
   node --env-file=.env server/dist/server.js
   ```

   Si Windows pregunta si permite a Node.js en esta red, pulsa «Permitir».
3. **Terminal 2, el nombre en la red:** `npm run demo:mdns`.
4. Comprueba desde el portátil: `curl.exe http://koma.local/api/health` debe devolver `{"status":"ok","db":"ok"}`.
5. **Terminal 3, la actividad simulada** (idea 24), con la app ya arrancada: `npm run demo:activity`.
6. Abre `http://koma.local` desde tu móvil, escribiendo `http://` delante. Cada móvil que entra aparece en la terminal 2.
7. Unos 5 minutos antes, abre la web online para que Render despierte, y comprueba su `/api/health`.
8. **Si algo falla:**
   - **Un móvil no resuelve `koma.local` (plan B):** que entre por la dirección `http://<IP>` que imprime la terminal 1.
   - **Nadie entra, ni por nombre ni por IP:** la wifi aísla a los dispositivos. Activa la zona wifi de un móvil, conecta a ella el portátil y los demás móviles, y reinicia las terminales 1 y 2. Está sin probar, y la zona wifi del propio portátil no sirvió.
   - **Cambió la IP del portátil:** reinicia la terminal 1, porque `ALLOWED_ORIGINS` lleva la IP.
   - **Sin internet:** la demo local funciona igual. Solo la web online lo necesita.
9. **Al terminar:** Ctrl+C en las terminales 1 y 2. No dejes el puerto 80 abierto en una red ajena.

## 10. Levantar la app en local accesible desde la red

> **En el portátil Windows de la presentación, usa el 10.12.** Probado el 17-nov con un Android: en la misma wifi, `http://koma.local` carga Koma, sin Docker y sin administrador. Con la app en Docker (10.8), ningún móvil llegó a ella en Windows.

Paso a paso para el portátil de la presentación con Windows, en **PowerShell**, desde la raíz del repositorio. El móvil entra por `http://<nombre-del-equipo>.local`, sin cambiar el nombre del portátil: Windows 10 y 11 ya anuncian su propio nombre por mDNS, igual que Avahi en Linux (en el equipo de desarrollo, `3vil4n0n.local`).

> **Importante:** el control CSRF solo acepta los orígenes de `ALLOWED_ORIGINS`. Si entras por un nombre o una IP que no está ahí, las páginas cargan, pero entrar, registrarse, comentar o pagar dan **403**. Por eso el paso 10.6 añade el nombre y la IP del portátil en un archivo aparte, fuera del repositorio.

Los pasos 10.1 a 10.4 solo se hacen la primera vez. Para volver a levantarla, ve directo al 10.5.

### 10.1. Requisitos (una vez)

Instala Docker Desktop (con WSL 2), Node 24.2 o posterior y Git. Abre Docker Desktop y espera a que diga que está en marcha. Después comprueba las versiones:

```powershell
docker version
node --version          # v24.2 o superior
git --version
```

Si PowerShell dice que «la ejecución de scripts está deshabilitada» al usar `npm`, ejecuta esto una vez:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

### 10.2. Código y obras (una vez)

```powershell
git clone <URL del repositorio> koma
cd koma
```

Copia también la carpeta `content/` del equipo de desarrollo a la raíz del repositorio: no está en git.

### 10.3. Archivo `.env` (una vez)

```powershell
Copy-Item .env.example .env
New-Item -ItemType Directory -Force storage | Out-Null
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # ejecútalo dos veces
notepad .env
```

En `.env`:
- `JWT_SECRET` y `COOKIE_SECRET`: pega uno de los dos valores generados en cada una, distintos.
- `SEED_ADMIN_PASSWORD`, `SEED_AUTHOR_PASSWORD`, `SEED_PREMIUM_PASSWORD` y `SEED_READER_PASSWORD`: las contraseñas de las cuentas demo (de 10 caracteres a 72 bytes).
- `DISCORD_INVITE_URL`: la invitación, si quieres el enlace (sin internet, no abre nada).
- El resto, como viene: `NODE_ENV=development`, `STORAGE_DRIVER=local` y `PAYMENTS_DRIVER=fake`.

### 10.4. Base de datos y contenido (una vez)

```powershell
docker compose up -d db
npm ci
npm run build
npm run migrate
npm run seed
npm run content:import
npm run demo:ilustradores   # cuentas de las ilustraciones (apartado 2.1)
```

### 10.5. Nombre e IP del portátil

Conéctalo a la wifi de la presentación y anota los dos valores:

```powershell
$nombre = (hostname).ToLower()
$ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi*" | Select-Object -First 1).IPAddress
"http://$nombre.local  ·  http://$ip"
```

Si la wifi tiene otro nombre de interfaz, mírala con `Get-NetIPAddress -AddressFamily IPv4`.

### 10.6. Orígenes permitidos de la demo (fuera del repositorio)

Crea `koma-lan.yml` en tu carpeta de usuario. Sustituye `APP_URL` y `ALLOWED_ORIGINS` de `docker-compose.yml` sin tocarlo:

```powershell
$lan = @"
services:
  app:
    environment:
      APP_URL: http://$nombre.local
      ALLOWED_ORIGINS: http://$nombre.local,http://$ip,http://localhost
"@
[System.IO.File]::WriteAllText("$HOME\koma-lan.yml", $lan)   # UTF-8 sin BOM
Get-Content "$HOME\koma-lan.yml"
```

Si cambian la red o la IP, repite los pasos 10.5 y 10.6.

### 10.7. Red privada y cortafuegos (PowerShell como administrador, una vez por red)

```powershell
Get-NetConnectionProfile                                                   # mira el nombre y la categoría
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private  # si sale Public
New-NetFirewallRule -DisplayName "Koma demo (HTTP 80)" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "Koma demo (mDNS)" -Direction Inbound -Protocol UDP -LocalPort 5353 -Action Allow -Profile Private
```

Con la red en «Pública», Windows no responde a los demás dispositivos aunque la app esté en marcha.

### 10.8. Levantar la app

```powershell
docker compose -f docker-compose.yml -f "$HOME\koma-lan.yml" up -d --build app
docker compose ps                          # db (healthy) y app en marcha
docker compose logs -f app                 # Ctrl+C para salir; sin "level":"error"
```

### 10.9. Comprobar

```powershell
curl.exe -i http://localhost/api/health    # 200 y {"status":"ok","db":"ok"}
curl.exe -i "http://$nombre.local/api/health"
```

En PowerShell, `curl` a secas es otro comando: usa `curl.exe`.

Desde el móvil, en la misma wifi y escribiendo `http://`:
1. `http://<nombre>.local/api/health` responde `{"status":"ok","db":"ok"}`.
2. `http://<nombre>.local` muestra la portada.
3. Entra con una cuenta demo: si da 403, el nombre por el que entras no está en `ALLOWED_ORIGINS` (paso 10.6).

### 10.10. Si algo falla

| Situación | Qué hacer |
| --- | --- |
| El móvil no resuelve `<nombre>.local` (pasa en algunos Android) | Entra por `http://<IP>`: ya está en `ALLOWED_ORIGINS` |
| No carga ni por nombre ni por IP | Revisa el paso 10.7: red en «Privada» y regla del puerto 80 |
| La red aísla a los dispositivos (wifi de invitados o de centros) | Activa la zona con cobertura inalámbrica móvil de Windows, conecta el móvil a ella y repite los pasos 10.5, 10.6 y 10.8 |
| El puerto 80 está ocupado | `Get-NetTCPConnection -LocalPort 80 -State Listen` y `Get-Process -Id <OwningProcess>`; para IIS, `Stop-Service W3SVC` (como administrador) |
| Docker no arranca | Abre Docker Desktop y espera a que esté en marcha; `docker version` debe mostrar «Server» |

### 10.11. Apagar

```powershell
docker compose stop app          # la BD sigue encendida
docker compose stop              # todo; los datos se conservan
```

Para quitar las reglas del cortafuegos (como administrador):

```powershell
Remove-NetFirewallRule -DisplayName "Koma demo (HTTP 80)", "Koma demo (mDNS)"
```

### 10.12. Windows sin Docker: la demo que funciona (probada el 17-nov)

Probado en el portátil Windows con un Android en la misma wifi: `http://koma.local` carga Koma.

- **La app** corre con Node directamente en Windows, en el puerto 80 y con el PostgreSQL nativo (servicio `postgresql-x64-18`, que arranca con Windows).
- **`koma.local`** lo anuncia `npm run demo:mdns`: Windows solo anuncia su propio nombre y no tiene Avahi.
- **No hace falta administrador:** el cortafuegos ya deja entrar a Node.
- Todo en **PowerShell**, desde la raíz del repositorio.

#### Subir los cambios (en el equipo donde trabajas)

```powershell
git status
git add <ruta> <ruta>                      # cada archivo por su nombre
git commit -m "tipo(módulo): qué cambia"
git push
```

#### Preparar el portátil (cada vez que haya código nuevo)

```powershell
cd C:\Users\micha\Desktop\portfolio\ultimo_entregable_xarxa
git pull
npm ci                                     # solo si cambió package-lock.json
npm run build
npm run migrate
Get-Service postgresql-x64-18              # Status: Running
```

La primera vez, además: `npm run seed`, `python tools/import_comics.py --si` (con `comics-inbox/` copiada de casa), `npm run demo:ilustradores` y, con la app arrancada, `npm run ilustraciones` (apartado 2.1). Van contra el PostgreSQL nativo, que es el de `.env`.

#### Arrancar (dos terminales, con el portátil en la misma wifi que los móviles)

Terminal 1, la app:

```powershell
$ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi*" | Select-Object -First 1).IPAddress
$env:HOST = "0.0.0.0"
$env:PORT = "80"
$env:APP_URL = "http://koma.local"
$env:ALLOWED_ORIGINS = "http://koma.local,http://$ip,http://127.0.0.1,http://localhost"
"Plan B para los móviles: http://$ip"
node --env-file=.env server/dist/server.js
```

Las variables de la terminal mandan sobre `.env` (contingencia del plan, nivel 3).

Terminal 2, el nombre en la red:

```powershell
npm run demo:mdns
```

Cada móvil que pregunta por `koma.local` aparece aquí. «resolvedor simple» es Android; «mDNS», iPhone o un ordenador.

#### Alternativa: modo LAN, sin escribir `ALLOWED_ORIGINS` (también con la zona wifi del portátil, 192.168.137.1)

1. Una vez, en PowerShell como administrador: `npm run abrir-puerto -- 80` y copia lo que sugiere (TCP 80 y UDP 5353, perfil privado; la red, «Privada» con `Set-NetConnectionProfile`).
2. Terminal 1: `$env:HOST = "0.0.0.0"; $env:PORT = "80"; $env:APP_URL = "http://koma.local"; npm start` (con `NODE_ENV=development`; o `npm run dev`). Sin `$env:ALLOWED_ORIGINS`: al arrancar se suman `http://koma.local` (con `:PORT` si no es 80) y `http://<ip-privada>`, y salen en el log «Entrada desde la LAN».
3. Terminal 2: `npm run demo:mdns`. Responde con la IP del portátil en la red de quien pregunta (192.168.137.1 en la zona wifi).

#### Comprobar

```powershell
curl.exe http://koma.local/api/health      # {"status":"ok","db":"ok"}
```

Desde un móvil en la misma wifi, abre `http://koma.local` escribiendo `http://` delante. Si no carga, usa la dirección del plan B que imprime la terminal 1.

#### Bajar

Ctrl+C en las dos terminales. Las variables `$env:` solo viven en esa terminal: al cerrarla, el desarrollo diario (`npm run dev`, puerto 3000) sigue igual.

#### En la red del instituto, para que otros entren por `koma.local`

- **Misma wifi:** el portátil y los móviles, en la misma red. `demo:mdns` anuncia el nombre en la wifi a la que esté conectado el portátil. Si cambias de wifi, se une a la nueva en unos 10 s.
- **Si cambia la IP:** reinicia la terminal 1, porque `ALLOWED_ORIGINS` lleva la IP del plan B.
- **Primera vez en una red nueva:** si Windows pregunta si permite a Node.js, pulsa «Permitir».
- **Antes de empezar,** prueba con tu móvil y mira la terminal 2.
- **Si nadie entra, ni por nombre ni por IP,** la wifi aísla a los dispositivos (pasa en las de invitados). Activa la zona wifi de un móvil, conecta a ella el portátil y los demás móviles, y reinicia las dos terminales. Sin probar todavía. La zona wifi del propio portátil no sirvió.
- **Sin internet funciona igual:** todo es local.
- **Al terminar, Ctrl+C:** no dejes el puerto 80 abierto en una red ajena.
