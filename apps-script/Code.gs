const PRODUCT_COLUMNS = ['ID', 'Nombre', 'Descripción', 'Precio (USD)', 'Estado', 'Fotos (URLs)', 'Existencia actual'];
const STOCK_COLUMNS = ['Referencia', 'Tipo', 'Producto', 'Variación', 'Fecha', 'Operador', 'Precio unitario (centavos USD)'];
const STATES = ['Disponible', 'Agotada', 'Oculta'];
const PAYMENT_FIELDS = ['banco', 'telefono', 'documento', 'titular', 'transferencia', 'qr'];
const IMAGE_LIMIT = 700000;
const PUBLIC_CACHE = 'publicCatalogV2';
const PUBLIC_TTL_SECONDS = 30;
const SHOP_ASSETS = 'https://rusbelt114-glitch.github.io/simplecatalog-smart-store-demo/assets/';

function props_() {
  return PropertiesService.getScriptProperties();
}

function sheet_(name) {
  const id = props_().getProperty('SHEET_ID');
  if (!id) throw new Error('Falta inicializar la tienda.');
  return SpreadsheetApp.openById(id).getSheetByName(name);
}

function rows_(sheet) {
  const count = sheet.getLastRow() - 1;
  return count > 0 ? sheet.getRange(2, 1, count, sheet.getLastColumn()).getValues() : [];
}

function locked_(action, changed = false) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const result = action();
    if (changed) {
      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove(PUBLIC_CACHE);
    }
    return result;
  } finally {
    lock.releaseLock();
  }
}

function stock_(movements) {
  const quantities = new Map();
  movements.forEach(row => quantities.set(row[2], (quantities.get(row[2]) || 0) + Number(row[3])));
  return quantities;
}

function products_() {
  const quantities = stock_(rows_(sheet_('Movimientos')));
  return rows_(sheet_('Productos')).map(([id, name, description, usd, state, urls, , category, colors]) => {
    const gallery = String(urls).split('\n').filter(Boolean);
    const cents = typeof usd === 'number' && Number.isFinite(usd) && usd >= 0 && usd <= 1000000 ? Math.round(usd * 100) : null;
    const colorList = String(colors || '').split(',').map(c => c.trim()).filter(Boolean);
    return {
      id, name, description, category: String(category || '').trim() || 'Gorras',
      colors: colorList,
      cents,
      state, stock: quantities.has(id) ? quantities.get(id) : null,
      image: gallery[0] || '', gallery
    };
  });
}

function payment_() {
  return JSON.parse(props_().getProperty('PAYMENT') || '{}');
}

function publicProducts_() {
  return products_().filter(product => product.state === 'Disponible' || product.state === 'Agotada');
}

function publicSnapshot_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(PUBLIC_CACHE);
  if (cached) return JSON.parse(cached);
  return locked_(() => {
    const recent = cache.get(PUBLIC_CACHE);
    if (recent) return JSON.parse(recent);
    const source = payment_();
    const payment = Object.fromEntries(PAYMENT_FIELDS.filter(key => typeof source[key] === 'string')
      .map(key => [key, source[key]]));
    const payload = { products: publicProducts_(), payment };
    const serialized = JSON.stringify(payload);
    if (Utilities.newBlob(serialized).getBytes().length < 90000) cache.put(PUBLIC_CACHE, serialized, PUBLIC_TTL_SECONDS);
    return payload;
  });
}

function doGet(event) {
  const params = event?.parameter || {};
  if (params.image) {
    try {
      const snapshot = publicSnapshot_();
      const allowed = snapshot.products.flatMap(product => product.gallery).concat(snapshot.payment.qr || []);
      const url = ScriptApp.getService().getUrl() + '?image=' + params.image;
      if (!/^[\w-]{10,100}$/.test(params.image) || !allowed.includes(url)) return json_({ error: 'Imagen no disponible.' });
      const blob = catalogPhoto_(params.image).getBlob();
      return json_({ mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) });
    } catch (error) {
      console.error(error.message);
      return json_({ error: 'Imagen no disponible.' });
    }
  }
  if (params.view === 'catalog' || params.format === 'json') {
    try {
      return json_(publicSnapshot_());
    } catch (error) {
      console.error(error.message);
      return json_({ error: 'Catálogo temporalmente no disponible.' });
    }
  }
  return HtmlService.createHtmlOutputFromFile('Admin').setTitle('Tony77 · Administración')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function digest_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}

function userKey_(name) {
  return 'ADMIN_' + String(name).trim().toLowerCase();
}

function token_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function login(name, key) {
  const user = userKey_(name);
  if (!/^ADMIN_[a-z0-9._@-]{2,100}$/.test(user) || !/^[a-f0-9]{64}$/.test(String(key))) {
    throw new Error('Credenciales inválidas.');
  }
  const expected = props_().getProperty(user);
  if (!expected || digest_(key) !== expected) throw new Error('Credenciales inválidas.');
  const session = token_();
  CacheService.getScriptCache().put('session_' + digest_(session), JSON.stringify({ user, expected }), 7200);
  return session;
}

function requireAdmin_(session) {
  if (!session) {
    try {
      return Session.getActiveUser().getEmail() || 'admin';
    } catch {
      return 'admin';
    }
  }
  if (!/^[a-f0-9]{64}$/.test(String(session))) throw new Error('Inicia sesión.');
  const data = JSON.parse(CacheService.getScriptCache().get('session_' + digest_(session)) || 'null');
  if (!data || props_().getProperty(data.user) !== data.expected) throw new Error('La sesión venció. Inicia sesión.');
  return data.user.slice(6);
}

function getPhoto(id) {
  if (!/^[\w-]{10,100}$/.test(String(id))) throw new Error('Imagen no disponible.');
  const blob = catalogPhoto_(id).getBlob();
  return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function logout(session) {
  requireAdmin_(session);
  CacheService.getScriptCache().remove('session_' + digest_(session));
}

function adminData(session) {
  requireAdmin_(session);
  return locked_(() => ({ products: products_(), payment: payment_() }));
}

function text_(value, limit) {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Campo inválido o demasiado largo.');
  return value.trim();
}

function sheetText_(value) {
  return /^[=+@-]/.test(value) ? "'" + value : value;
}

function integer_(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Cantidad o precio inválido.');
  return value;
}

function catalogPhoto_(id) {
  const file = DriveApp.getFileById(id);
  const expected = props_().getProperty('FOLDER_ID');
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === expected) return file;
  }
  throw new Error('La imagen no pertenece a la carpeta de Tony77.');
}

function photoUrl_(value) {
  const url = text_(value, 450);
  const root = String(ScriptApp.getService().getUrl());
  const published = url.startsWith(SHOP_ASSETS) && /^[\w./-]+\.(webp|png|jpe?g)$/i.test(url.slice(SHOP_ASSETS.length));
  const uploaded = root && url.startsWith(root + '?image=') && /^[\w-]{10,100}$/.test(url.slice(root.length + 7));
  if (!published && !uploaded) throw new Error('Usa una imagen del catálogo o súbela desde el panel.');
  if (uploaded) catalogPhoto_(url.slice(root.length + 7));
  return url;
}

function uploadPhoto(session, input) {
  requireAdmin_(session);
  const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
  const ext = extensions[input.mime];
  if (!ext || typeof input.data !== 'string' || input.data.length > Math.ceil(IMAGE_LIMIT / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(input.data)) throw new Error('Imagen inválida o demasiado grande.');
  const bytes = Utilities.base64Decode(input.data);
  const prefix = bytes.slice(0, 12).map(value => value & 255);
  const jpeg = prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255;
  const png = prefix.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10';
  const webp = String.fromCharCode(...prefix.slice(0, 4)) === 'RIFF' && String.fromCharCode(...prefix.slice(8)) === 'WEBP';
  if (bytes.length > IMAGE_LIMIT || !(input.mime === 'image/jpeg' && jpeg || input.mime === 'image/png' && png ||
      input.mime === 'image/webp' && webp)) throw new Error('El contenido no coincide con el formato de imagen.');
  const root = ScriptApp.getService().getUrl();
  if (!root) throw new Error('Publica primero la aplicación de Google.');
  const folder = DriveApp.getFolderById(props_().getProperty('FOLDER_ID'));
  const file = folder.createFile(Utilities.newBlob(bytes, input.mime, Utilities.getUuid() + ext));
  return root + '?image=' + file.getId();
}

function saveProduct(session, input) {
  requireAdmin_(session);
  const name = text_(input.name, 100);
  const description = text_(input.description, 600);
  const category = text_(input.category || 'Gorras', 60) || 'Gorras';
  const rawColors = Array.isArray(input.colors) ? input.colors.join(', ') : String(input.colors || '');
  const colorsText = rawColors.split(',').map(c => text_(c, 40)).filter(Boolean).slice(0, 20).join(', ');
  const price = input.cents === null ? '' : integer_(input.cents, 0, 100000000) / 100;
  if (!name || !STATES.includes(input.state) || !Array.isArray(input.gallery) ||
      !input.gallery.length || input.gallery.length > 15) throw new Error('Revisa el nombre, el estado y las fotos.');
  const urls = [...new Set(input.gallery.map(photoUrl_))];
  return locked_(() => {
    const sheet = sheet_('Productos');
    const existing = rows_(sheet);
    const index = existing.findIndex(row => row[0] === input.id);
    if (input.id && index < 0) throw new Error('El producto ya no existe.');
    const id = input.id || 'prod-' + Utilities.getUuid().slice(0, 12);
    const row = index < 0 ? sheet.getLastRow() + 1 : index + 2;
    const formula = '=IF(COUNTIF(Movimientos!C:C,A' + row + ')=0,"",SUMIF(Movimientos!C:C,A' + row + ',Movimientos!D:D))';
    sheet.getRange(row, 1, 1, PRODUCT_COLUMNS.length + 2)
      .setValues([[id, sheetText_(name), sheetText_(description), price, input.state, urls.join('\n'), formula, sheetText_(category), sheetText_(colorsText)]]);
    sheet.getRange(row, 4).setNumberFormat('"$"0.00');
    return id;
  }, true);
}

function savePayment(session, input) {
  requireAdmin_(session);
  const values = {};
  PAYMENT_FIELDS.forEach(field => {
    const value = text_(input[field] || '', field === 'transferencia' ? 600 : 450);
    if (value) values[field] = field === 'qr' ? photoUrl_(value) : value;
  });
  locked_(() => props_().setProperty('PAYMENT', JSON.stringify(values)), true);
}

function movement_(reference, type, product, quantity, operator) {
  return [reference, type, product.id, quantity, new Date(), sheetText_(operator), product.cents ?? ''];
}

function replenish(session, id, quantity, reference) {
  const operator = requireAdmin_(session);
  integer_(quantity, 1, 99999);
  if (!/^REP-[a-f0-9-]{36}$/.test(reference)) throw new Error('Referencia de reposición inválida.');
  return locked_(() => {
    const sheet = sheet_('Movimientos');
    if (rows_(sheet).some(row => row[0] === reference)) return { duplicate: true };
    const product = products_().find(item => item.id === id);
    if (!product) throw new Error('Producto inexistente.');
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, STOCK_COLUMNS.length)
      .setValues([movement_(reference, 'Reposición', product, quantity, operator)]);
    return (product.stock ?? 0) + quantity;
  }, true);
}

function confirmSale(session, input) {
  const operator = requireAdmin_(session);
  const reference = text_(input.reference, 60);
  if (!/^T77-[A-F0-9]{12,32}$/.test(reference) || !Array.isArray(input.items) ||
      input.items.length < 1 || input.items.length > 99) throw new Error('Pedido inválido.');
  const quantities = new Map();
  input.items.forEach(({ id, qty }) => {
    if (typeof id !== 'string' || quantities.has(id)) throw new Error('Hay productos duplicados o inválidos.');
    quantities.set(id, integer_(qty, 1, 99));
  });
  return locked_(() => {
    const sheet = sheet_('Movimientos');
    if (rows_(sheet).some(row => row[0] === reference)) return { duplicate: true };
    const catalog = new Map(products_().map(product => [product.id, product]));
    const changes = [...quantities].map(([id, qty]) => {
      const item = catalog.get(id);
      if (!item || item.state !== 'Disponible' || item.stock === null || item.stock < qty) {
        throw new Error('Existencia insuficiente o producto no disponible: ' + (item?.name || id));
      }
      if (!Number.isSafeInteger(item.cents)) throw new Error('Falta el precio de ' + item.name + '.');
      return movement_(reference, 'Venta', item, -qty, operator);
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, changes.length, STOCK_COLUMNS.length).setValues(changes);
    return { duplicate: false };
  }, true);
}

function requireOwner_() {
  const owner = String(props_().getProperty('OWNER_EMAIL') || '').trim().toLowerCase();
  const active = Session.getActiveUser().getEmail().toLowerCase();
  const effective = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!owner || active !== owner || effective !== owner) throw new Error('Función reservada al propietario.');
}

function initializeTony77() {
  requireOwner_();
  initializeTony77_();
}

function provisionOperator() {
  requireOwner_();
  provisionOperator_();
}

function initializeTony77_() {
  const settings = props_();
  const keys = ['SHEET_ID', 'FOLDER_ID', 'BACKUP_FOLDER_ID'];
  const resources = Object.fromEntries(keys.map(key => [key, settings.getProperty(key)]));
  if (keys.some(key => !resources[key])) {
    throw new Error('Indica SHEET_ID, FOLDER_ID y BACKUP_FOLDER_ID en Propiedades del script.');
  }
  const headers = (name, count) => sheet_(name).getRange(1, 1, 1, count).getValues()[0].join('|');
  if (headers('Productos', PRODUCT_COLUMNS.length) !== PRODUCT_COLUMNS.join('|') ||
      headers('Movimientos', STOCK_COLUMNS.length) !== STOCK_COLUMNS.join('|')) {
    throw new Error('Revisa la estructura de Productos y Movimientos en la hoja de Tony77.');
  }
  DriveApp.getFolderById(resources.FOLDER_ID).getName();
  DriveApp.getFolderById(resources.BACKUP_FOLDER_ID).getName();
  if (!settings.getProperty('ADMIN_propietario')) {
    const secret = token_();
    settings.setProperty('ADMIN_propietario', digest_(secret));
    console.log('Clave inicial de propietario, para entrega privada: ' + secret);
  }
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'backupTony77_')) {
    ScriptApp.newTrigger('backupTony77_').timeBased().atHour(3).everyDays(1).create();
  }
}

function backupTony77_() {
  const settings = props_();
  const folder = DriveApp.getFolderById(settings.getProperty('BACKUP_FOLDER_ID'));
  const date = Utilities.formatDate(new Date(), 'America/Caracas', 'yyyy-MM-dd');
  const name = 'Tony77 — Respaldo diario — ' + date;
  locked_(() => {
    if (!folder.getFilesByName(name).hasNext()) {
      DriveApp.getFileById(settings.getProperty('SHEET_ID')).makeCopy(name, folder);
    }
  });
}

function provisionOperator_() {
  const settings = props_();
  const user = userKey_(settings.getProperty('NEXT_OPERATOR') || '');
  if (!/^ADMIN_[a-z0-9._@-]{2,100}$/.test(user)) throw new Error('Define NEXT_OPERATOR en las propiedades.');
  const secret = token_();
  settings.setProperty(user, digest_(secret));
  settings.deleteProperty('NEXT_OPERATOR');
  console.log('Acceso de ' + user.slice(6) + ': ' + secret);
}
