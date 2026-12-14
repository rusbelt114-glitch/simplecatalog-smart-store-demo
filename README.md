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

## Operación con Google Drive

El directorio `apps-script/` contiene el panel privado y el servicio de catálogo. La configuración del repositorio conserva el modo demostración hasta que se active el servicio de Google.

1. En el proyecto de Apps Script de Tony77, copia `Code.gs`, `Admin.html` y el manifiesto. En las propiedades del proyecto configura `SHEET_ID` con la hoja existente, `FOLDER_ID` con la carpeta privada de fotos y `BACKUP_FOLDER_ID` con la carpeta privada de respaldos. Usa los identificadores privados de Drive. Configura `OWNER_EMAIL` con el correo de la cuenta propietaria. Ejecuta `initializeTony77` con la cuenta propietaria y autoriza Sheets, Drive y el disparador diario. La inicialización comprueba encabezados y accesos. La hoja existente ya contiene los ocho modelos y las 36 URLs originales. Los precios se editan en dólares y las existencias se calculan desde Movimientos. Usa el registro privado del editor para obtener la clave inicial.
2. Implementa la aplicación web **ejecutada como propietario** y accesible para cualquiera, de forma que el catálogo se pueda leer en GitHub Pages. La URL terminada en `/exec` entrega únicamente catálogo visible y datos comerciales de pago. El panel está en esa misma URL con `?view=admin`. Todas las operaciones privadas requieren la clave individual creada en el servidor. Para dar o renovar acceso, configura `NEXT_OPERATOR` en Propiedades del script y ejecuta `provisionOperator` desde el editor. Entrega la clave por un canal privado. Elimina `ADMIN_<usuario>` para revocar el acceso.
3. Añade los precios y registra la existencia inicial como reposición. Carga el QR del banco y los datos comerciales autorizados para publicar. Guarda la URL `/exec` en `catalogEndpoint` de `config.js` y cambia `demo` a `false` tras verificar el flujo en la página pública.
4. El comprador envía el pedido por WhatsApp. El operador pega el mensaje en el panel, lo revisa y confirma la venta cuando verifique el pago. En ese momento se registran las salidas bajo una referencia única. Una reposición suma unidades desde el panel. La hoja de movimientos conserva el historial. El carrito nunca reserva existencias. El servicio mantiene una caché de 30 segundos, invalidada al guardar desde el panel, y el navegador puede mostrar su última copia si Google no responde. El pedido requiere una consulta en línea. El respaldo diario copia la hoja completa y sus URLs; las imágenes de origen permanecen en sus carpetas.

Pruebas del servidor con servicios simulados: `node --test tests/operations.test.cjs`.
