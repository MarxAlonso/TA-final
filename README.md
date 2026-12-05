# NetTwin AR

Simulador de capacitación en **mantenimiento de infraestructura de red** con **realidad aumentada**, **gemelo digital** en contenedores e **IA generativa**.

Proyecto final del curso *Herramientas de Desarrollo Profesional – TIC* (UTP). La propuesta está en [docs/01-propuesta-inicial.md](docs/01-propuesta-inicial.md).

## Estructura

```
apps/
  pwa/                 App móvil (PWA): rack 3D, modo AR por marcador (MindAR), asistente IA
  api/                 Cloudflare Worker (Hono): escenarios, sesiones (D1), IA (Workers AI)
services/
  telemetry-sim/       Gemelo digital del rack en Docker: telemetría + inyección de fallas
docs/                  Propuesta, guía del marcador AR, informe
.github/workflows/     Pipeline CI/CD (tests, build Docker, despliegue a Cloudflare)
docker-compose.yml     Entorno local del gemelo digital
```

## Cómo funciona

1. El aprendiz elige un escenario (puerto caído, reemplazo de SFP, sobrecalentamiento).
2. El API crea un **gemelo digital propio para la sesión** e **inyecta la falla** del escenario.
3. La PWA muestra el rack (en 3D o en AR) con los LED, ventiladores y alarmas según la telemetría en vivo (cada 2 s), y grafica la temperatura y el tráfico de cada equipo de los últimos 2 minutos.
4. En cada paso, el aprendiz debe **tocar el elemento correcto** del rack. Los aciertos y errores se registran.
5. El **asistente IA** responde con el contexto del paso actual y la telemetría real.
6. Al completar el paso de reparación, la falla se retira del gemelo digital y el aprendiz verifica el resultado.
7. Al final, la IA **evalúa** la explicación del aprendiz con una rúbrica (0–20) y el resultado se guarda en D1.
8. El **bot de Telegram** avisa al instructor la nota de cada evaluación.
9. El **Panel del instructor** (en la misma PWA) muestra KPIs, nota por escenario, pasos con más errores y sesiones recientes.
10. Cada día a las 08:00 (Lima), un **Cron Trigger** junta las métricas, la IA redacta un reporte y el bot lo envía. También se puede generar desde el panel.

### Gemelo digital: un motor, dos formas de ejecutarlo

El motor de simulación ([services/telemetry-sim/src/state.mjs](services/telemetry-sim/src/state.mjs)) es el mismo en los dos casos:

- **Producción**: un *Durable Object* (`RackTwin`) por sesión, dentro de Cloudflare. Cada aprendiz tiene su propio rack.
- **Contenedor Docker** (`services/telemetry-sim`): para desarrollo local, para la prueba de humo del CI y como imagen publicada en GHCR. El API lo usa si existe `TELEMETRY_URL`.

## Desarrollo local

Requisitos: Node 22+, Docker y una cuenta de Cloudflare (para Workers AI).

```bash
# 1. Gemelo digital (contenedor)
docker compose up --build -d

# 2. API (otra terminal)
cd apps/api
npm install
echo TELEMETRY_URL=http://localhost:8080 > .dev.vars   # opcional: usar el contenedor en vez del Durable Object
npx wrangler login                 # solo la primera vez
npm run db:migrate:local
npm run dev                        # http://localhost:8787

# 3. PWA (otra terminal)
cd apps/pwa
npm install
npm run dev                        # http://localhost:5173
```

Para probar en el celular (la cámara exige HTTPS):

```bash
npx cloudflared tunnel --url http://localhost:5173
```

Para el modo AR hace falta el marcador: ver [docs/marcador-ar.md](docs/marcador-ar.md).

## Pruebas

```bash
cd services/telemetry-sim && npm test
cd apps/api && npm run typecheck && npm test
cd apps/pwa && npm run build
```

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/scenarios` | Escenarios (sin las notas del experto) |
| GET | `/api/telemetry?session=ID` | Telemetría y alarmas del gemelo digital de la sesión |
| POST | `/api/sessions` | Inicia una sesión: crea su gemelo e inyecta la falla del escenario |
| POST | `/api/sessions/:id/events` | Registra eventos (`step_completed`, `mistake`, `target_found`, `ai_question`) |
| POST | `/api/ai/guide` | Tutor IA contextual por paso |
| POST | `/api/sessions/:id/evaluate` | Evaluación final con IA (JSON con rúbrica) + alerta por Telegram |
| GET | `/api/dashboard?days=7` | KPIs, resultados por escenario, pasos con más errores, sesiones y reportes |
| GET | `/api/reports` | Últimos reportes generados |
| POST | `/api/reports/run` | Genera un reporte ahora (IA + Telegram) |
| GET | `/api/stats` | Métricas por escenario |
| — | Cron `0 13 * * *` | Reporte diario automático (08:00 Lima) |

## Bot de Telegram (opcional)

1. En Telegram, habla con **@BotFather**, envía `/newbot` y copia el *token*.
2. Escríbele cualquier mensaje a tu bot (o agrégalo a un grupo) y abre `https://api.telegram.org/bot<TOKEN>/getUpdates` para ver el `chat.id`.
3. Guárdalos como secrets del Worker (nunca en el código):

```bash
cd apps/api
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

Sin estos secrets todo funciona igual; los reportes solo se guardan en el panel.

## Despliegue (CI/CD)

El workflow [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml) ejecuta en cada push o PR:

- tests del gemelo digital, build de la imagen Docker y una prueba de humo del contenedor;
- typecheck y tests del API;
- build de la PWA.

En `main` además publica la imagen en GHCR y despliega el API (Workers + migraciones D1) y la PWA (Worker con archivos estáticos, antes Pages). Para el despliegue hay que configurar los secrets `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`. La base D1 `nettwin-db` ya está creada.

En producción: <https://nettwin-ar.marxchip99.workers.dev>

## Modelos 3D (Blender)

El rack actual se genera por código como marcador de posición. Los modelos de Blender deben exportarse a **GLB** respetando los nombres de objeto que usa la app:

| Objeto | Nombre |
|---|---|
| Chasis de equipo | `sw-core-01`, `rt-edge-01`, `pp-01`, `ups-01` |
| Puerto | `sw-core-01:port:7` |
| LED de puerto | `sw-core-01:led:7` |
| Ventilador | `rt-edge-01:fan:1` |
