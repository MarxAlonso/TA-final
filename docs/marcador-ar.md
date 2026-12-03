# Marcador AR (MindAR)

El modo AR ancla el rack 3D sobre una **imagen marcador**. No requiere ARCore: funciona en cualquier celular con cámara.

## Uso
1. En la PC, abrir **https://nettwin-ar.marxchip99.workers.dev/marcador** en pantalla completa, o imprimirlo (A4 horizontal, papel mate).
2. En el celular: escenario → botón **AR** → elegir dónde está el marcador (pantalla o mesa) → **Iniciar cámara**.
3. Apuntar la cámara al marcador. El rack aparece sobre él.

Consejos: buena iluminación, pantalla con brillo alto, sin reflejos y a unos 30–60 cm de distancia.

## Archivos
| Archivo | Uso |
|---|---|
| `apps/pwa/public/targets/rack-marker.png` | Imagen para mostrar o imprimir |
| `apps/pwa/public/targets/rack-marker.mind` | Datos de seguimiento compilados por MindAR |
| `tools/marker/generate-marker.cjs` | Genera la imagen (requiere `sharp`) |
| `tools/marker/compile.mjs` | Compila la imagen a `.mind` |

## Regenerar el marcador
El compilador de MindAR usa `canvas`, que solo tiene binarios para Node 18–21. Se ejecuta en Docker con Node 20 para no depender de la versión local de Node:

```bash
# Desde la raíz del repositorio (Git Bash)
cp apps/pwa/public/targets/rack-marker.png tools/marker/
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/tools/marker:/work" -w /work node:20-bookworm \
  sh -c "npm init -y >/dev/null && npm pkg set type=module && npm i mind-ar@1.2.5 canvas@2.11.2 && node compile.mjs"
cp tools/marker/rack-marker.mind apps/pwa/public/targets/
```

Alternativa sin Docker: compilador web oficial de MindAR (<https://hiukim.github.io/mind-ar-js-doc/tools/compile>).
