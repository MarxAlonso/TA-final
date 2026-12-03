# Marcador AR (MindAR)

El modo AR ancla el rack 3D sobre una **imagen impresa**. No requiere ARCore: funciona en cualquier celular con cámara.

## 1. Diseñar la imagen marcador
Una buena imagen para seguimiento tiene **muchos detalles y alto contraste**, sin zonas lisas ni patrones repetitivos.

- Formato horizontal, por ejemplo 1600 × 1000 px.
- Incluir el logo de NetTwin AR, texto y formas irregulares (líneas de red, nodos, un diagrama de rack).
- Evitar fondos de un solo color, degradados suaves y simetrías.
- Guardar como `docs/assets/rack-marker.png` (fuente) e imprimir en tamaño A5 o A4, en papel mate.

## 2. Compilar el marcador
1. Abrir el compilador oficial de MindAR: <https://hiukim.github.io/mind-ar-js-doc/tools/compile>
2. Subir la imagen y pulsar **Start**. Revisar los puntos de seguimiento: deben estar distribuidos por toda la imagen.
3. Descargar el archivo `targets.mind`.
4. Guardarlo como `apps/pwa/public/targets/rack-marker.mind`.

## 3. Probar
- La cámara del navegador **requiere HTTPS**. En local, exponer el servidor de Vite con un túnel (`npx cloudflared tunnel --url http://localhost:5173`) y abrir la URL `https://…trycloudflare.com` en el celular.
- Colocar el marcador sobre la mesa. El rack aparece "de pie" sobre la imagen.
- Si el marcador estará pegado en una pared o pantalla, cambiar `MARKER_PLACEMENT` a `'wall'` en `apps/pwa/src/ar.ts`.
