# SimpleCatalog V1 — Smart Store V02

Catálogo de ocho modelos de gorras para la demostración de Sistemas Simples VE. La sección Gorras muestra las 36 fotografías del álbum comercial en grupos por modelo, con un carrito por modelo.

## Ejecutar

En la carpeta del proyecto, ejecuta `python -m http.server 8000` y abre `http://localhost:8000`. El catálogo JSON se carga por HTTP y el service worker requiere HTTPS o localhost.

## Publicar en GitHub Pages

Crea el repositorio público `simplecatalog-smart-store-demo`, sube el contenido de esta carpeta a `main` y selecciona `main` y `/ (root)` en Settings → Pages → Deploy from a branch. GitHub mostrará la URL una vez termine el despliegue. Para actualizaciones, sube cambios a la misma rama.

## Personalizar

- `config.js` contiene el nombre, logotipo, WhatsApp internacional sin espacios ni signos, colores, moneda, categorías, imagen de portada, redes, información comercial y modo demo.
- `data/products.json` contiene los productos. Cada identificador debe ser único. Los precios se expresan en centavos enteros. Usa `null` cuando falte el precio y se deba consultar. `previousCents`, `gallery` y `new` son opcionales.
- `assets/` contiene fotos WebP, iconos y tipografías. Actualiza el nombre y los iconos de la aplicación en `manifest.json` si cambia la marca.
- Configura el WhatsApp de la tienda y cambia `demo` a `false` al completar los precios y datos comerciales. El comprador confirma el envío en WhatsApp.
- El service worker consulta primero la red y usa su copia local cuando la conexión falla. Si cambia la lógica de caché, actualiza la constante `version` de `service-worker.js`.

Las fotografías de las fichas corresponden al álbum suministrado para el proyecto. La portada usa un retoque de fondo de una de esas fotos. Space Grotesk y DM Sans incluyen sus licencias SIL OFL en `assets/`.
