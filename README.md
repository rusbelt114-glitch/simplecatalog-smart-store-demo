# SimpleCatalog V1 — Smart Store V02

Demo de Sistemas Simples VE con 22 productos ficticios. Incluye un catálogo de seis categorías y carrito con pedido por WhatsApp.

## Ejecutar

En la carpeta del proyecto, ejecuta `python -m http.server 8000` y abre `http://localhost:8000`. El catálogo JSON se carga por HTTP y el service worker requiere HTTPS o localhost.

## Publicar en GitHub Pages

Crea el repositorio público `simplecatalog-smart-store-demo`, sube el contenido de esta carpeta a `main` y selecciona `main` y `/ (root)` en Settings → Pages → Deploy from a branch. GitHub mostrará la URL una vez termine el despliegue. Para actualizaciones, sube cambios a la misma rama.

## Personalizar

- `config.js` contiene el nombre, logotipo, WhatsApp internacional sin espacios ni signos, colores, moneda, categorías, redes, información comercial y modo demo.
- `data/products.json` contiene los productos. Cada identificador debe ser único. Los precios se expresan en centavos enteros. `previousCents`, `gallery` y `new` son opcionales.
- `assets/` contiene fotos WebP, iconos y tipografías. Actualiza el nombre y los iconos de la aplicación en `manifest.json` si cambia la marca.
- Configura el WhatsApp de la tienda y cambia `demo` a `false` al reemplazar el catálogo, fotos, precios y promociones ficticias. El comprador confirma el envío en WhatsApp.
- El service worker consulta primero la red y usa su copia local cuando la conexión falla. Si cambia la lógica de caché, actualiza la constante `version` de `service-worker.js`.

Las imágenes se generaron para la demostración. Space Grotesk y DM Sans incluyen sus licencias SIL OFL en `assets/`.
