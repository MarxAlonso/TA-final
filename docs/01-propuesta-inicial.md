# Propuesta de Proyecto Inicial

**Curso:** Herramientas de Desarrollo Profesional – TIC
**Proyecto:** Diseño e Implementación de una Solución Automatizada con Integración de Tecnologías Emergentes
**Nombre de la solución:** NetTwin AR — Simulador de capacitación en mantenimiento de infraestructura de red con realidad aumentada, gemelo digital e IA
**Grupo:** `[N.º de grupo]`
**Integrantes:** `[completar]`
**Fecha:** `[completar]`

---

## 1. Planteamiento del problema

La formación de técnicos de soporte, NOC y data center en el mantenimiento de infraestructura de red (racks, switches, routers, patch panels, transceptores SFP y cableado estructurado) enfrenta tres limitaciones:

1. **Costo y disponibilidad del equipamiento.** Los equipos de red y sus repuestos son costosos. Las instituciones y empresas no pueden destinar un rack completo a la práctica, menos aún dejar que se manipule o dañe.
2. **Riesgo operativo.** Practicar sobre infraestructura en producción puede provocar caídas de servicio. Por eso el técnico novato llega a su primera incidencia real sin haber practicado el diagnóstico.
3. **Capacitación pasiva y sin medición.** El entrenamiento suele basarse en manuales PDF o videos. No hay retroalimentación personalizada ni datos sobre en qué pasos falla cada aprendiz.

**Sector:** Tecnologías de la información y telecomunicaciones (capacitación técnica).

## 2. Solución propuesta

**NetTwin AR** es una aplicación web progresiva (PWA), instalable en cualquier celular, que proyecta en **realidad aumentada** un rack de comunicaciones 3D sobre un marcador impreso. El aprendiz practica procedimientos de mantenimiento y diagnóstico paso a paso:

| Escenario | Habilidad entrenada |
|---|---|
| Puerto caído | Identificar el puerto por los LED o la telemetría, revisar y reemplazar el patch cord |
| Reemplazo de SFP / fibra | Procedimiento seguro (ESD, desconexión, verificación de enlace) |
| Ponchado RJ45 T568B | Orden correcto de los hilos del cable |
| Sobrecalentamiento | Diagnóstico de ventilación y temperatura del equipo |

El rack virtual funciona como un **gemelo digital**: muestra telemetría (estado de puertos, temperatura, tráfico) generada por un **servicio de red simulada en contenedores Docker**. Ese servicio **inyecta fallas** que el aprendiz debe diagnosticar.

Un **asistente de IA generativa** guía cada paso con el contexto exacto del escenario y del manual técnico, responde preguntas por voz o texto y **evalúa** la explicación final del aprendiz con una rúbrica, devolviendo un puntaje y recomendaciones.

El instructor cuenta con un **dashboard web** de progreso, y el sistema le envía **reportes automáticos** periódicos.

## 3. Ejes temáticos integrados (5 de 5)

| Eje | Implementación |
|---|---|
| Interfaces inmersivas (AR) | PWA con AR por marcador (MindAR + three.js). Modelos 3D creados en Blender |
| IA generativa y prompt engineering | Cloudflare Workers AI: tutor contextual por paso, RAG sobre el manual técnico, evaluador con salida JSON, voz a texto |
| CI/CD con contenedores | GitHub Actions: pruebas, build de la imagen Docker y despliegue automático a Cloudflare |
| Automatización (bots / tareas repetitivas) | Tareas programadas que generan y envían reportes de desempeño. Bot de alertas al instructor |
| Datos IoT y visualización | Telemetría del rack simulado (contenedor), visualizada en AR y en el dashboard |

## 4. Objetivos

**Objetivo general:** desarrollar un prototipo funcional de simulador de capacitación en AR que integre IA generativa, un gemelo digital del rack en contenedores y automatización CI/CD, para entrenar procedimientos de mantenimiento de red sin riesgo ni costo de equipamiento.

**Objetivos específicos (medibles):**

| # | Objetivo | Indicador / meta |
|---|---|---|
| OE1 | Implementar al menos **3 escenarios** de mantenimiento en AR con modelos 3D propios | 3 escenarios completables de inicio a fin en un celular sin soporte ARCore |
| OE2 | Integrar un asistente de IA contextual por paso | Latencia p95 **< 3 s** por respuesta. Al menos **80 %** de respuestas pertinentes en una batería de 20 preguntas de prueba |
| OE3 | Evaluar automáticamente el desempeño del aprendiz | Evaluación con IA en formato JSON (puntaje 0–20 y retroalimentación) en el **100 %** de las sesiones finalizadas |
| OE4 | Simular telemetría e inyectar fallas desde contenedores | Fallas reflejadas en la interfaz AR en **< 5 s** |
| OE5 | Automatizar pruebas y despliegue | Cada *push* a `main` ejecuta pruebas y despliega sin intervención manual |
| OE6 | Automatizar reportes al instructor | Reporte generado y enviado según la programación, sin intervención manual |

## 5. Tecnologías seleccionadas

| Capa | Tecnología | Justificación |
|---|---|---|
| Frontend móvil | PWA (Vite + TypeScript), three.js, MindAR | Funciona en cualquier celular con cámara, sin instalar desde una tienda ni depender de ARCore |
| Modelado 3D | Blender → glTF/GLB | Software libre, formato estándar para la web |
| Backend | Cloudflare Workers + Hono | Serverless en el edge, baja latencia, plan gratuito |
| Base de datos | Cloudflare D1 (SQLite) | Persistencia de sesiones, pasos y evaluaciones |
| Almacenamiento | Cloudflare R2 | Modelos 3D y manuales técnicos |
| IA | Cloudflare Workers AI (+ AI Gateway, Vectorize) | LLM, embeddings y voz a texto en la misma plataforma |
| Contenedores | Docker, Cloudflare Containers | Servicio de telemetría / red simulada y generación de reportes |
| CI/CD | GitHub Actions | Pruebas y despliegue automatizados |
| Dashboard | Cloudflare Pages | Visualización del progreso para el instructor |

## 6. Arquitectura (preliminar)

```
 PWA AR (celular) ──HTTPS──▶ Worker API (Hono) ──▶ D1 · R2 · Workers AI · Vectorize
 Dashboard (Pages) ────────▶        │
                                    ├──▶ Contenedor: telemetría / red simulada (fallas)
                                    └──▶ Cron → reporte automático → instructor
 GitHub ──▶ GitHub Actions: test → docker build → deploy (Workers, Pages, Containers)
```

## 7. Alcance y fuera de alcance

**Incluye:** 3 o 4 escenarios, asistente IA, evaluación automática, telemetría simulada, dashboard, CI/CD y reportes automáticos.

**No incluye:** conexión a equipos de red físicos reales, autenticación corporativa (SSO) ni soporte multi-idioma.

## 8. Plan de trabajo (preliminar)

| Fase | Entregable |
|---|---|
| 1. Análisis y diseño | Propuesta, arquitectura, guiones de escenarios |
| 2. Base técnica | Repositorio, PWA con rack 3D, API, contenedor de telemetría, pipeline CI/CD |
| 3. AR y modelado | Modelos Blender, AR por marcador, interacción por pasos |
| 4. IA | Tutor contextual, RAG del manual, evaluador, voz |
| 5. Automatización y dashboard | Reportes programados, bot, dashboard |
| 6. Pruebas y cierre | Medición de indicadores, informe técnico, video (≤ 5 min), sustentación |

**Distribución de roles:** `[completar cuando se defina el equipo: AR/3D · Backend/CI-CD · IA · Dashboard/Automatización]`
