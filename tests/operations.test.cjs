const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { createHash } = require('node:crypto');

function backend() {
  const ledger = [['ref', 'kind', 'id', 'qty', 'date', 'owner', 'price']];
  const products = [
    ['id', 'name', 'desc', 'price', 'state', 'photos'],
    ['negra', 'Gorra negra', '', 13.50, 'Disponible', 'https://example.test/negra.webp'],
    ['blanca', 'Gorra blanca', '', '', 'Disponible', 'https://example.test/blanca.webp'],
    ['oculta', 'Gorra oculta', '', 28, 'Oculta', 'https://example.test/hidden.webp']
  ];
  const map = new Map([['SHEET_ID', 'book']]);
  const sessions = new Map();
  const settings = { getProperty: key => map.get(key), setProperty: (key, value) => map.set(key, value), deleteProperty: key => map.delete(key) };
  const session = '1'.repeat(64);
  const key = '2'.repeat(64);
  const table = rows => ({
    getLastRow: () => rows.length,
    getLastColumn: () => rows[0].length,
    getRange: (row, col, count, columns) => ({
      getValues: () => rows.slice(row - 1, row - 1 + count).map(r => r.slice(col - 1, col - 1 + columns)),
      setValues: values => {
        assert.equal(values.length, count);
        values.forEach((data, index) => { rows[row - 1 + index] = [...data]; });
      },
      setNumberFormat: () => {}
    })
  });
  let locked = false;
  const global = {
    session, key,
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (algorithm, value) => createHash(algorithm).update(value).digest(),
      base64EncodeWebSafe: value => Buffer.from(value).toString('base64url'),
      getUuid: () => 'x-test-uuid',
      newBlob: value => ({getBytes: () => Buffer.from(value)})
    },
    PropertiesService: { getScriptProperties: () => settings },
    CacheService: { getScriptCache: () => ({
      put: (k, v) => sessions.set(k, v), get: k => sessions.get(k), remove: k => sessions.delete(k)
    }) },
    LockService: { getScriptLock: () => ({
      waitLock: () => { assert.equal(locked, false); locked = true; },
      releaseLock: () => { assert.equal(locked, true); locked = false; }
    }) },
    SpreadsheetApp: {
      openById: id => {
        assert.equal(id, 'book');
        return { getSheetByName: name => table(name === 'Movimientos' ? ledger : products) };
      },
      flush() { assert.equal(locked, true); }
    },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/test/exec' }) },
    console: { log: () => {} }
  };
  const source = fs.readFileSync('apps-script/Code.gs', 'utf8');
  const context = vm.createContext(global);
  const run = code => vm.runInContext(code, context);
  run(source + '\nprops_().setProperty("ADMIN_propietario", digest_(key));' +
    '\nCacheService.getScriptCache().put("session_" + digest_(session), JSON.stringify({user:"ADMIN_propietario",expected:digest_(key)}));');
  return { run, ledger };
}

test('permite acceso directo sin sesión o con sesión válida, y rechaza sesiones inválidas', () => {
  const { run, ledger } = backend();
  assert.throws(() => run('replenish("incorrecta", "negra", 2, "REP-123")'), /Inicia sesión/);
  run('logout(session)');
  assert.throws(() => run('adminData(session)'), /venció/);
  assert.equal(run('adminData("").products.length'), 3);
  assert.equal(ledger.length, 1);
});

test('repone existencias, confirma una venta una vez y rechaza sobreventa', () => {
  const { run, ledger } = backend();
  const rep = 'replenish(session, "negra", 4, "REP-01234567-89ab-cdef-0123-456789abcdef")';
  assert.equal(run(rep), 4);
  assert.equal(run(rep).duplicate, true);
  const sale = 'confirmSale(session, {reference:"T77-AABBCCDDEEFF",items:[{id:"negra",qty:2}]})';
  assert.equal(run(sale).duplicate, false);
  assert.equal(run(sale).duplicate, true);
  assert.equal(run('products_()[0].stock'), 2);
  assert.throws(() => run('confirmSale(session, {reference:"T77-FFEEDDCCBBAA",items:[{id:"negra",qty:3}]})'), /insuficiente/);
  assert.equal(ledger.length, 3);
});

test('si una línea es inválida, el pedido completo queda por confirmar', () => {
  const { run, ledger } = backend();
  run('replenish(session, "negra", 3, "REP-01234567-89ab-cdef-0123-456789abcdef")');
  run('replenish(session, "blanca", 2, "REP-01234567-89ab-cdef-0123-456789abcdee")');
  assert.throws(() => run('confirmSale(session, {reference:"T77-AABBCCDDEEFF",items:[{id:"negra",qty:1},{id:"blanca",qty:1}]})'), /Falta el precio/);
  assert.equal(ledger.length, 3);
  assert.equal(run('products_()[0].stock'), 3);
});

test('el catálogo público omite productos ocultos y conserva precio pendiente', () => {
  const { run } = backend();
  assert.equal(run('publicProducts_().length'), 2);
  assert.equal(run('publicProducts_()[1].cents'), null);
});

test('se preparan los ocho modelos y las 36 fotos del catálogo existente', () => {
  const source = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
  assert.equal(source.length, 8);
  assert.equal(source.flatMap(item => item.gallery).length, 36);
});

test('el catálogo comparte una instantánea y repone invalidando la caché', () => {
  const { run } = backend();
  assert.equal(run('publicSnapshot_().products[0].cents'), 1350);
  assert.equal(run('publicSnapshot_().products[0].stock'), null);
  run('replenish(session, "negra", 2, "REP-01234567-89ab-cdef-0123-456789abcdef")');
  assert.equal(run('publicSnapshot_().products[0].stock'), 2);
});

test('guarda productos, datos de pago y aprovisiona operadores adicionales', () => {
  const { run } = backend();
  run('saveProduct(session, {id:"negra", name:"Gorra negra", description:"Editada", cents:1850, state:"Disponible", gallery:["https://rusbelt114-glitch.github.io/simplecatalog-smart-store-demo/assets/gorras/36.webp"]})');
  assert.equal(run('publicSnapshot_().products[0].cents'), 1850);
  run('savePayment(session, {banco:"Banesco", telefono:"0414-0000000", documento:"V-00000000", titular:"Prueba", transferencia:"Cuenta prueba", qr:""})');
  assert.equal(run('publicSnapshot_().payment.banco'), 'Banesco');
  run('props_().setProperty("NEXT_OPERATOR", "ponce")');
  run('provisionOperator_()');
  assert.ok(run('props_().getProperty("ADMIN_ponce")'));
  assert.equal(run('props_().getProperty("NEXT_OPERATOR")'), undefined);
});
