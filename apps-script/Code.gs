const PRODUCT_COLUMNS = ['ID', 'Nombre', 'Descripción', 'Precio (centavos USD)', 'Estado', 'Fotos (URLs)'];
const STOCK_COLUMNS = ['Referencia', 'Tipo', 'Producto', 'Variación', 'Fecha', 'Operador', 'Precio unitario (centavos USD)'];
const STATES = ['Disponible', 'Agotada', 'Oculta'];
const PAYMENT_FIELDS = ['banco', 'telefono', 'documento', 'titular', 'transferencia', 'qr'];
const IMAGE_LIMIT = 700000;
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

function locked_(action) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const result = action();
    SpreadsheetApp.flush();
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
  return rows_(sheet_('Productos')).map(([id, name, description, cents, state, urls]) => {
    const gallery = String(urls).split('\n').filter(Boolean);
    return {
      id, name, description, category: 'Gorras',
      cents: cents === '' ? null : Number(cents),
      state, stock: quantities.has(id) ? quantities.get(id) : null,
      image: gallery[0] || '', gallery
    };
  });
}

function payment_() {
  return JSON.parse(props_().getProperty('PAYMENT') || '{}');
}

function publicProducts_() {
  return products_().filter(product => product.state !== 'Oculta');
}

function doGet(event) {
  const params = event?.parameter || {};
  if (params.view === 'admin') {
    return HtmlService.createHtmlOutputFromFile('Admin').setTitle('Tony77 · Administración')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  try {
    if (params.image) {
      const allowed = publicProducts_().flatMap(product => product.gallery).concat(payment_().qr || []);
      const url = ScriptApp.getService().getUrl() + '?image=' + params.image;
      if (!/^[\w-]{10,100}$/.test(params.image) || !allowed.includes(url)) return json_({ error: 'Imagen no disponible.' });
      const blob = catalogPhoto_(params.image).getBlob();
      return json_({ mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) });
    }
    return json_({ products: publicProducts_(), payment: payment_() });
  } catch (error) {
    console.error(error.message);
    return json_({ error: 'Catálogo temporalmente no disponible.' });
  }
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
  if (!/^[a-f0-9]{64}$/.test(String(session))) throw new Error('Inicia sesión.');
  const data = JSON.parse(CacheService.getScriptCache().get('session_' + digest_(session)) || 'null');
  if (!data || props_().getProperty(data.user) !== data.expected) throw new Error('La sesión venció. Inicia sesión.');
  return data.user.slice(6);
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
  const price = input.cents === null ? '' : integer_(input.cents, 0, 100000000);
  if (!name || !STATES.includes(input.state) || !Array.isArray(input.gallery) ||
      !input.gallery.length || input.gallery.length > 15) throw new Error('Revisa el nombre, el estado y las fotos.');
  const urls = [...new Set(input.gallery.map(photoUrl_))];
  return locked_(() => {
    const sheet = sheet_('Productos');
    const existing = rows_(sheet);
    const index = existing.findIndex(row => row[0] === input.id);
    if (input.id && index < 0) throw new Error('El producto ya no existe.');
    const id = input.id || 'gorra-' + Utilities.getUuid().slice(0, 12);
    sheet.getRange(index < 0 ? sheet.getLastRow() + 1 : index + 2, 1, 1, PRODUCT_COLUMNS.length)
      .setValues([[id, sheetText_(name), sheetText_(description), price, input.state, urls.join('\n')]]);
    return id;
  });
}

function savePayment(session, input) {
  requireAdmin_(session);
  const values = {};
  PAYMENT_FIELDS.forEach(field => {
    const value = text_(input[field] || '', field === 'transferencia' ? 600 : 450);
    if (value) values[field] = field === 'qr' ? photoUrl_(value) : value;
  });
  props_().setProperty('PAYMENT', JSON.stringify(values));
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
  });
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
  });
}

function initializeTony77_() {
  const settings = props_();
  if (!settings.getProperty('SHEET_ID')) {
    const book = SpreadsheetApp.create('Tony77 — Catálogo e inventario');
    const products = book.getSheets()[0].setName('Productos');
    products.appendRow(PRODUCT_COLUMNS);
    const items = initialCatalog_().map(item => [
      item.id, sheetText_(item.name), sheetText_(item.description), item.cents ?? '', 'Disponible',
      (item.gallery || [item.image]).map(photo => SHOP_ASSETS + photo).join('\n')
    ]);
    products.getRange(2, 1, items.length, PRODUCT_COLUMNS.length).setValues(items);
    book.insertSheet('Movimientos').appendRow(STOCK_COLUMNS);
    book.getSheets().forEach(sheet => sheet.setFrozenRows(1));
    settings.setProperty('SHEET_ID', book.getId());
    console.log(book.getUrl());
  }
  if (!settings.getProperty('FOLDER_ID')) {
    settings.setProperty('FOLDER_ID', DriveApp.createFolder('Tony77 — Fotos de productos').getId());
  }
  if (!settings.getProperty('ADMIN_propietario')) {
    const secret = token_();
    settings.setProperty('ADMIN_propietario', digest_(secret));
    console.log('Acceso inicial de propietario: ' + secret);
  }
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
