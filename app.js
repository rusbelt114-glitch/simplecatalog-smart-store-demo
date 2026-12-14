'use strict';

const $ = selector => document.querySelector(selector);
const products = new Map();
const imageRequests = new Map();
const imageVersions = new WeakMap();
const catalogCacheKey = 'tony77.catalog.snapshot.v1';
let payment = {};
let orderSignature = '';
let orderReference = '';

function setPhoto(image, source) {
  const version = {};
  imageVersions.set(image, version);
  if (!/^https:\/\//i.test(source)) {
    image.src = './assets/' + source;
    return;
  }
  const url = new URL(source);
  const endpoint = store.catalogEndpoint ? new URL(store.catalogEndpoint) : null;
  if (!endpoint || endpoint.origin !== url.origin || endpoint.pathname !== url.pathname || !url.searchParams.has('image')) {
    image.src = url.href;
    return;
  }
  const load = () => {
    if (!imageRequests.has(source)) {
      const request = fetch(url).then(r => r.json()).then(p => {
        if (!/^image\/(jpeg|png|webp)$/.test(p.mime) || !/^[A-Za-z0-9+/]+=*$/.test(p.data)) throw new Error('Imagen inválida');
        return 'data:' + p.mime + ';base64,' + p.data;
      });
      imageRequests.set(source, request);
      request.catch(() => imageRequests.delete(source));
    }
    imageRequests.get(source).then(uri => {
      if (imageVersions.get(image) === version) image.src = uri;
    }).catch(() => {
      if (imageVersions.get(image) === version) image.alt = image.alt || 'Imagen no disponible';
    });
  };
  if (image.loading === 'lazy' && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); load(); }
    }, { rootMargin: '240px' });
    observer.observe(image);
  } else load();
}

function available(product) {
  if (product.state === 'Agotada' || product.stock === 0) return 0;
  if (!store.catalogEndpoint) return maxQty;
  return product.state === 'Disponible' && Number.isInteger(product.stock) && hasPrice(product)
    ? Math.min(maxQty, product.stock) : 0;
}

const icons = {
  logo: '<path d="M4 6h7l-2 5H4zM13 6h7l-2 5h-7zM8 13h7l-2 5H6z" fill="currentColor" stroke="none"/>',
  bag: '<path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 9V6a3 3 0 1 1 6 0v3"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  diagonal: '<path d="M6 18 18 6M8 6h10v10"/>',
  toy: '<path d="M3 13h18l-2-6H8l-4 6v5h16v-5"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  watch: '<circle cx="12" cy="12" r="6"/><path d="m9 7 1-5h4l1 5m-6 10 1 5h4l1-5m-3-8v3l2 1"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10"/>',
  message: '<path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/><path d="M9 8c0 3 1 4 5 5"/>'
};

function drawIcons(root) {
  root.querySelectorAll('[data-icon]').forEach(element => {
    const icon = icons[element.dataset.icon];
    if (!icon) return;
    element.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg>');
  });
}

function element(tag, className = '', content = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

const format = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const price = cents => (store.currency === 'USD' ? '$' : store.currency + ' ') + format.format(cents / 100);
const hasPrice = product => Number.isInteger(product.cents) && product.cents >= 0;
const productPrice = (product, quantity = 1) => hasPrice(product)
  ? price(product.cents * quantity)
  : 'Consultar precio';
const storageKey = 'simplecatalog-v1.cart';
const maxQty = 99;

function readCart() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return new Map(Object.entries(items).filter(([id, qty]) =>
      products.has(id) && Number.isInteger(qty) && qty >= 1 && qty <= maxQty));
  } catch {
    return new Map();
  }
}

let cart = readCart();
const selectedColors = new Map();
let category = 'Todos';
let toastTimer;
const detailDialog = $('#detail');
const cartDialog = $('#cart');
const orderDialog = $('#order');
const search = $('#search');
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const categoryIcons = ['grid', 'toy', 'watch', 'bag', 'box', 'box', 'box'];
const sort = $('#sort');
const whatsappNumber = /^\d{7,15}$/.test(store.whatsapp) ? store.whatsapp : '';

function updateCount() {
  const count = [...cart.values()].reduce((sum, qty) => sum + qty, 0);
  document.querySelectorAll('[data-count]').forEach(badge => {
    badge.textContent = count;
    badge.hidden = count === 0;
    badge.setAttribute('aria-hidden', 'true');
  });
  document.querySelectorAll('[data-cart]').forEach(button => {
    button.setAttribute('aria-label', count ? 'Abrir carrito, ' + count + (count === 1 ? ' unidad' : ' unidades') : 'Abrir carrito');
  });
}

function saveCart() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(cart)));
  } catch {
    // The order still works in the current tab when storage is unavailable.
  }
  updateCount();
}

function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 2600);
}

function add(product, qty, color = '') {
  const previous = cart.get(product.id) || 0;
  const next = Math.min(available(product), previous + qty);
  if (next <= previous) {
    notify('La cantidad supera las unidades disponibles.');
    return;
  }
  if (color) selectedColors.set(product.id, color);
  cart.set(product.id, next);
  saveCart();
  document.querySelectorAll('[data-count]').forEach(badge => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && badge.animate) {
      badge.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 280 });
    }
  });
  notify((next - previous) + ' × ' + product.name + ' en el carrito');
}

function renderCatalog() {
  const query = normalize(search.value.trim());
  const items = [...products.values()].filter(product =>
    (category === 'Todos' || product.category === category) &&
    normalize(product.name + ' ' + product.category + ' ' + product.description).includes(query));
  const spot = sort.value === 'featured' && category === 'Todos' && !query
    ? items.find(product => product.id === store.featured) : null;
  if (sort.value !== 'featured') {
    const direction = sort.value === 'asc' ? 1 : -1;
    items.sort((a, b) => Number(hasPrice(b)) - Number(hasPrice(a)) ||
      (hasPrice(a) && hasPrice(b) ? direction * (a.cents - b.cents) : 0));
  }
  if (spot) {
    items.splice(items.indexOf(spot), 1);
    items.unshift(spot);
  }
  const grid = $('#products');
  grid.replaceChildren();
  $('#result-count').textContent = items.length + (items.length === 1 ? ' producto' : ' productos');
  $('#reset').hidden = category === 'Todos' && !query && sort.value === 'featured';
  document.querySelectorAll('.filter').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  });
  if (!items.length) {
    grid.append(element('p', 'empty', 'No encontramos productos para esta búsqueda.'));
    return;
  }

  items.forEach(product => grid.append(productCard(product)));
}

function gallerySources(product) {
  return product.gallery?.length ? product.gallery : [product.image];
}

function catalogGroup(product) {
  const group = element('section', 'cap-model');
  const title = element('h3', '', product.name);
  title.id = 'modelo-' + product.id;
  group.setAttribute('aria-labelledby', title.id);
  const heading = element('div', 'cap-model-heading');
  const summary = element('div');
  summary.append(title, element('p', 'cap-model-price', productPrice(product)));
  showStock(summary, product);
  const addButton = element('button', 'round add');
  addButton.type = 'button';
  addButton.dataset.icon = 'plus';
  addButton.setAttribute('aria-label', 'Agregar ' + product.name);
  addButton.disabled = available(product) === 0;
  addButton.addEventListener('click', () => add(product, 1));
  heading.append(summary, addButton);
  drawIcons(heading);

  const photos = element('div', 'cap-model-photos');
  for (const [index, source] of gallerySources(product).entries()) {
    const preview = element('button', 'cap-photo');
    preview.type = 'button';
    preview.setAttribute('aria-label', 'Ver foto ' + (index + 1) + ' de ' + product.name);
    const image = element('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    setPhoto(image, source);
    preview.append(image);
    preview.addEventListener('click', () => openProduct(product, index));
    photos.append(preview);
  }
  group.append(heading, photos);
  return group;
}

function showStock(parent, product) {
  if (product.state === 'Agotada' || product.stock === 0) parent.append(element('small', 'stock-note', 'Agotada'));
  else if (store.catalogEndpoint && product.stock === null) parent.append(element('small', 'stock-note', 'Disponibilidad por confirmar'));
}

function productCard(product, spotlight = false) {
  const card = $('#product-template').content.cloneNode(true);
  const article = card.querySelector('article');
  if (spotlight) article.classList.add('product--spotlight');
  article.dataset.cents = product.cents;
  const photo = card.querySelector('.photo');
  photo.setAttribute('aria-label', 'Ver ' + product.name);
  setPhoto(photo.querySelector('img'), product.image);
  photo.addEventListener('click', () => openProduct(product));
  const name = card.querySelector('.product-name');
  name.textContent = product.name;
  name.addEventListener('click', () => openProduct(product));
  card.querySelector('.product-cat').textContent = product.category;
  card.querySelector('.price').textContent = productPrice(product);
  showStock(card.querySelector('.product-cat').parentElement, product);
  if (hasPrice(product) && product.previousCents > product.cents) {
    const previous = card.querySelector('.previous');
    previous.hidden = false;
    previous.textContent = price(product.previousCents);
    previous.setAttribute('aria-label', 'Precio anterior de demostración: ' + previous.textContent);
  }
  const addButton = card.querySelector('.add');
  addButton.setAttribute('aria-label', 'Agregar ' + product.name);
  addButton.disabled = available(product) === 0;
  addButton.addEventListener('click', () => add(product, 1));
  drawIcons(card);
  return card;
}

function renderShelves() {
  const items = [...products.values()];
  const shelves = [
    ['Destacados', [...items.filter(product => product.id === store.featured), ...items.filter(product => product.id !== store.featured)].slice(0, 5)],
    ['Novedades', items.filter(product => product.new)],
    [store.demo ? 'Ofertas de demostración' : 'Ofertas', items.filter(product => hasPrice(product) && product.previousCents > product.cents)]
  ];
  for (const [title, selection] of shelves) {
    if (!selection.length) continue;
    const section = element('section', 'shelf');
    const head = element('div', 'shelf-head');
    const track = element('div', 'shelf-track');
    const prev = element('button', 'round shelf-prev');
    const next = element('button', 'round');
    prev.dataset.icon = next.dataset.icon = 'arrow';
    prev.type = next.type = 'button';
    prev.setAttribute('aria-label', title + ', anterior');
    next.setAttribute('aria-label', title + ', siguiente');
    prev.addEventListener('click', () => track.scrollBy({ left: -track.clientWidth * .7 }));
    next.addEventListener('click', () => track.scrollBy({ left: track.clientWidth * .7 }));
    head.append(element('h2', '', title), prev, next);
    track.setAttribute('aria-label', title);
    selection.forEach(product => track.append(productCard(product, false)));
    section.append(head, track);
    drawIcons(head);
    $('#shelves').append(section);
  }
}

function stepper(initial, name, onChange, limit = maxQty) {
  const control = element('div', 'stepper');
  const minus = element('button', '', '−');
  const plus = element('button', '', '+');
  const quantity = element('output', '', String(initial));
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', 'Reducir cantidad de ' + name);
  plus.setAttribute('aria-label', 'Aumentar cantidad de ' + name);
  let value = initial;
  function set(next) {
    value = next;
    quantity.value = next;
    minus.disabled = next <= 1;
    plus.disabled = next >= limit;
  }
  minus.addEventListener('click', () => { set(value - 1); onChange(value); });
  plus.addEventListener('click', () => { set(value + 1); onChange(value); });
  set(initial);
  control.append(minus, quantity, plus);
  return control;
}

function openProduct(product, selectedPhoto = 0) {
  const sources = gallerySources(product);
  let currentPhoto = Math.max(0, Math.min(selectedPhoto, sources.length - 1));
  const stage = element('div', 'detail-stage');
  const image = element('img', 'detail-image');
  setPhoto(image, sources[currentPhoto]);
  image.alt = product.name;
  stage.append(image);

  const gallery = element('div', 'gallery');
  const showPhoto = index => {
    currentPhoto = (index + sources.length) % sources.length;
    setPhoto(image, sources[currentPhoto]);
    gallery.querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === currentPhoto)));
  };
  if (sources.length > 1) {
    const prev = element('button', 'detail-nav prev', '‹');
    prev.type = 'button'; prev.setAttribute('aria-label', 'Foto anterior');
    prev.addEventListener('click', () => showPhoto(currentPhoto - 1));
    const next = element('button', 'detail-nav next', '›');
    next.type = 'button'; next.setAttribute('aria-label', 'Foto siguiente');
    next.addEventListener('click', () => showPhoto(currentPhoto + 1));
    stage.append(prev, next);
  }
  for (const [index, source] of sources.entries()) {
    const thumbnail = element('button', 'thumbnail');
    const thumb = element('img');
    setPhoto(thumb, source);
    thumb.alt = '';
    thumbnail.type = 'button';
    thumbnail.setAttribute('aria-label', 'Ver imagen ' + (index + 1));
    thumbnail.setAttribute('aria-pressed', String(index === currentPhoto));
    thumbnail.append(thumb);
    thumbnail.addEventListener('click', () => showPhoto(index));
    gallery.append(thumbnail);
  }

  let chosenColor = selectedColors.get(product.id) || product.colors?.[0] || '';
  const colorBox = element('div', 'color-picker');
  if (product.colors?.length) {
    colorBox.append(element('span', '', 'Color:'));
    for (const colorName of product.colors) {
      const chip = element('button', 'color-chip', colorName);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(colorName === chosenColor));
      chip.addEventListener('click', () => {
        chosenColor = colorName;
        selectedColors.set(product.id, colorName);
        colorBox.querySelectorAll('.color-chip').forEach(b => b.setAttribute('aria-pressed', String(b === chip)));
      });
      colorBox.append(chip);
    }
  }

  const actions = element('div', 'detail-action');
  const addButton = element('button', 'cta', 'Agregar al carrito');
  addButton.type = 'button';
  let qty = 1;
  const limit = available(product);
  addButton.disabled = limit === 0;
  if (limit) actions.append(stepper(qty, product.name, value => { qty = value; }, limit));
  actions.append(addButton);
  showStock(actions, product);
  addButton.addEventListener('click', () => { detailDialog.close(); add(product, qty, chosenColor); });
  $('#detail-title').textContent = product.name;
  const related = element('div', 'related');
  const choices = [...products.values()].filter(item => item.id !== product.id && item.category === product.category).slice(0, 3);
  if (choices.length) {
    related.append(element('h3', '', 'Relacionados'));
    for (const item of choices) {
      const choice = element('button', 'text-button', item.name);
      choice.type = 'button';
      choice.addEventListener('click', () => openProduct(item));
      related.append(choice);
    }
  }
  const nodes = [stage, gallery, element('strong', 'detail-price', productPrice(product))];
  if (product.colors?.length) nodes.push(colorBox);
  nodes.push(element('p', '', product.description), actions, related);
  $('#detail-body').replaceChildren(...nodes);
  if (!detailDialog.open) detailDialog.showModal();
  detailDialog.scrollTop = 0;
  detailDialog.querySelector('[data-close]').focus();
}

function totalPrice(withCurrency = false) {
  let total = 0;
  for (const [id, quantity] of cart) {
    const product = products.get(id);
    if (!hasPrice(product)) return 'Por confirmar';
    total += product.cents * quantity;
  }
  return price(total) + (withCurrency ? ' ' + store.currency : '');
}

function renderCart() {
  const list = $('#cart-items');
  list.replaceChildren();
  $('#cart-footer').hidden = !cart.size;
  $('#subtotal').textContent = totalPrice();
  if (!cart.size) {
    const link = element('a', 'cta', 'Explorar catálogo');
    link.href = '#catalogo';
    link.addEventListener('click', () => cartDialog.close());
    list.append(element('p', '', 'Aún no has agregado productos.'), link);
    return;
  }

  for (const [id, qty] of cart) {
    const product = products.get(id);
    const line = element('article', 'cart-line');
    const image = element('img');
    image.alt = '';
    setPhoto(image, product.image);
    const info = element('div');
    const heading = element('div', 'line-heading');
    const lineTotal = element('span', '', productPrice(product, qty));
    heading.append(element('strong', '', product.name), lineTotal);
    const controls = element('div', 'line-controls');
    const remove = element('button', 'text-button', 'Quitar');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Quitar ' + product.name);
    remove.addEventListener('click', () => {
      cart.delete(id);
      saveCart();
      renderCart();
      (list.querySelector('button.text-button, a') || cartDialog.querySelector('[data-close]')).focus();
    });
    controls.append(stepper(qty, product.name, value => {
      cart.set(id, value);
      saveCart();
      lineTotal.textContent = productPrice(product, value);
      $('#subtotal').textContent = totalPrice();
    }, available(product)), remove);
    info.append(heading, controls);
    line.append(image, info);
    list.append(line);
  }
}

async function prepareOrder() {
  if (!cart.size) return;
  if (store.catalogEndpoint) {
    const button = $('#prepare');
    button.disabled = true;
    try {
      const live = await loadLiveCatalog();
      const latest = new Map(live.products.map(product => [product.id, product]));
      const changed = [...cart].some(([id, qty]) => !latest.has(id) || available(latest.get(id)) < qty ||
        latest.get(id).cents !== products.get(id).cents);
      if (changed) {
        notify('Cambió el precio o el inventario. Recarga el catálogo y revisa el pedido.');
        return;
      }
      payment = live.payment || {};
    } catch {
      notify('No se pudo comprobar la disponibilidad. Intenta de nuevo.');
      return;
    } finally { button.disabled = false; }
  }
  const signature = JSON.stringify([...cart]);
  if (signature !== orderSignature) {
    orderSignature = signature;
    orderReference = 'T77-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
  }
  const lines = [...cart].map(([id, qty]) => {
    const product = products.get(id);
    const color = selectedColors.get(id);
    return '• ' + qty + ' × [' + id + '] ' + product.name + (color ? ' (' + color + ')' : '') + ' — ' + productPrice(product, qty);
  });
  const message = [
    ...(store.demo ? ['Pedido de demostración', ''] : []),
    'Hola, me gustaría consultar este pedido en ' + store.name + '.', '',
    'Pedido ' + orderReference, ...lines, '', 'TOTAL: ' + totalPrice(true),
    '', '¿Me confirman disponibilidad, formas de pago y opciones de entrega?', 'Gracias.'
  ].join('\n');
  const data = Object.entries({
    Banco: payment.banco, Teléfono: payment.telefono, Documento: payment.documento,
    Titular: payment.titular, Transferencia: payment.transferencia
  }).filter(([, value]) => value);
  $('#checkout-payment').hidden = !data.length && !payment.qr;
  $('#payment-details').textContent = data.map(([label, value]) => label + ': ' + value).join('\n');
  const qr = $('#payment-qr');
  qr.hidden = !payment.qr;
  if (payment.qr) setPhoto(qr, payment.qr);
  $('#order-message').textContent = message;
  $('#order-note').textContent = whatsappNumber
    ? 'Revisa el resumen. Podrás confirmar el envío en WhatsApp.'
    : 'El número comercial está pendiente. Puedes revisar y copiar este pedido de demostración.';
  const link = $('#whatsapp');
  link.hidden = !whatsappNumber;
  if (whatsappNumber) link.href = 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent(message);
  $('#copy-status').textContent = '';
  cartDialog.close();
  orderDialog.showModal();
}

async function copyOrder() {
  const message = $('#order-message');
  try {
    await navigator.clipboard.writeText(message.textContent);
    $('#copy-status').textContent = 'Pedido copiado';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(message);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $('#copy-status').textContent = 'Seleccionado. Usa la opción Copiar de tu dispositivo.';
  }
}

function updateNav() {
  const active = ['catalogo', 'buscar'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio';
  const showHome = active === 'inicio';
  $('.hero').hidden = $('#home-content').hidden = !showHome;
  $('#catalogo').hidden = showHome;
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (active === 'buscar') search.focus();
}

function expandFrom(originEl, targetSelector) {
  if (!originEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rect = originEl.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  requestAnimationFrame(() => {
    const target = $(targetSelector);
    if (!target || target.hidden || !target.animate) return;
    const box = target.getBoundingClientRect();
    const x = Math.max(0, Math.min(box.width, originX - box.left));
    const y = Math.max(0, Math.min(box.height, originY - box.top));
    const radius = Math.ceil(Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)));
    target.animate([
      { clipPath: `circle(18px at ${x}px ${y}px)`, opacity: 0.7, transform: 'scale(0.97)' },
      { clipPath: `circle(${radius}px at ${x}px ${y}px)`, opacity: 1, transform: 'scale(1)' }
    ], { duration: 340, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' });
  });
}

function createFilters() {
  const dynamicCategories = [...new Set([
    ...store.categories,
    ...[...products.values()].map(product => product.category).filter(Boolean)
  ])];
  $('#filters').replaceChildren();
  $('#quick-categories').replaceChildren();
  ['Todos', ...dynamicCategories].forEach((name, index) => {
    const button = element('button', 'filter', name);
    button.dataset.icon = categoryIcons[index] || 'box';
    button.type = 'button';
    button.dataset.category = name;
    button.addEventListener('click', () => {
      category = name;
      renderCatalog();
      expandFrom(button, '#products');
    });
    $('#filters').append(button);
    const quick = button.cloneNode(true);
    quick.classList.remove('filter');
    quick.classList.add('quick');
    quick.addEventListener('click', () => {
      search.value = '';
      category = name;
      if (name === 'Todos') {
        if (location.hash && location.hash !== '#inicio') location.hash = '#inicio';
        else updateNav();
        expandFrom(quick, 'main.shell');
        return;
      }
      location.hash = '#catalogo';
      renderCatalog();
      expandFrom(quick, '#catalogo');
    });
    $('#quick-categories').append(quick);
  });
  drawIcons($('#filters'));
  drawIcons($('#quick-categories'));
}

$('#reset').addEventListener('click', () => {
  search.value = '';
  category = 'Todos';
  sort.value = 'featured';
  renderCatalog();
  search.focus();
});
search.addEventListener('input', renderCatalog);
$('#home-search').addEventListener('submit', event => {
  event.preventDefault();
  search.value = event.currentTarget.querySelector('input').value;
  category = 'Todos';
  location.hash = '#buscar';
  renderCatalog();
});
sort.addEventListener('change', renderCatalog);
document.querySelectorAll('[data-cart]').forEach(button => button.addEventListener('click', () => {
  renderCart();
  cartDialog.showModal();
  const dockCart = $('.dock [data-cart]');
  $('.dock [aria-current]')?.removeAttribute('aria-current');
  dockCart.setAttribute('aria-current', 'location');
}));
cartDialog.addEventListener('close', () => {
  $('.dock [data-cart]').removeAttribute('aria-current');
  const active = ['catalogo', 'buscar'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio';
  document.querySelector('[data-nav="' + active + '"]').setAttribute('aria-current', 'location');
});
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const area = dialog.getBoundingClientRect();
      if (event.clientX < area.left || event.clientX >= area.right ||
          event.clientY < area.top || event.clientY >= area.bottom) dialog.close();
    }
  });
});
$('#clear-cart').addEventListener('click', () => {
  cart.clear();
  saveCart();
  renderCart();
  $('#cart-items a').focus();
});
$('#continue-shopping').addEventListener('click', () => {
  cartDialog.close();
  location.hash = '#catalogo';
});
$('#contact').addEventListener('click', () => {
  if (whatsappNumber) window.open('https://wa.me/' + whatsappNumber, '_blank', 'noopener,noreferrer');
  else $('#contact-dialog').showModal();
});
$('#contact-catalog').addEventListener('click', () => $('#contact-dialog').close());
$('#prepare').addEventListener('click', prepareOrder);
$('#copy').addEventListener('click', copyOrder);
window.addEventListener('hashchange', updateNav);
document.querySelector('[data-nav="buscar"]').addEventListener('click', () => {
  if (location.hash === '#buscar') search.focus();
});
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    cart = readCart();
    updateCount();
    if (cartDialog.open) renderCart();
  }
});

async function loadLiveCatalog() {
  const response = await fetch(store.catalogEndpoint, { cache: 'no-store' });
  if (!response.ok) throw new Error('No se pudo cargar el catálogo.');
  const data = await response.json();
  if (!Array.isArray(data.products)) throw new Error('Catálogo inválido.');
  try {
    localStorage.setItem(catalogCacheKey, JSON.stringify({
      endpoint: store.catalogEndpoint, products: data.products
    }));
  } catch {
    // The live catalog works even when local storage is unavailable.
  }
  return data;
}

function lastCatalog() {
  try {
    const data = JSON.parse(localStorage.getItem(catalogCacheKey) || 'null');
    return data?.endpoint === store.catalogEndpoint && Array.isArray(data.products) ? data.products : null;
  } catch {
    return null;
  }
}

async function init() {
  for (const [key, value] of Object.entries(store.colors)) document.documentElement.style.setProperty('--' + key, value);
  $('#brand-name').textContent = store.name;
  $('#brand-link').setAttribute('aria-label', store.name + ', inicio');
  $('#commercial-info').textContent = store.commercialInfo;
  $('.demo').hidden = !store.demo;
  if (store.logo) {
    const logo = element('img');
    logo.src = store.logo;
    logo.alt = '';
    $('.brand-icon').removeAttribute('data-icon');
    $('.brand-icon').replaceChildren(logo);
  }
  for (const [platform, url] of Object.entries(store.socials)) {
    if (!/^https:\/\//i.test(url)) continue;
    const link = element('a', '', platform);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    $('#socials').append(link);
  }
  drawIcons(document);
  updateNav();
  $('#brand-link').addEventListener('click', () => {
    if (!location.hash || location.hash === '#inicio') updateNav();
    expandFrom($('#brand-link'), 'main.shell');
  });
  try {
    if (store.catalogEndpoint) {
      let current;
      try {
        const live = await loadLiveCatalog();
        payment = live.payment || {};
        current = live.products;
      } catch (error) {
        current = lastCatalog();
        if (!current) throw error;
        $('#catalog-status').textContent = 'Estás viendo la última copia del catálogo. El carrito verificará precios y existencias al preparar el pedido.';
        $('#catalog-status').hidden = false;
      }
      for (const product of current) products.set(product.id, product);
    } else {
      const response = await fetch('./data/products.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('No se pudo cargar el catálogo.');
      for (const product of await response.json()) products.set(product.id, product);
    }
  } catch {
    $('#catalog-status').textContent = 'No pudimos cargar el catálogo. Recarga para volver a intentarlo.';
    $('#catalog-status').hidden = false;
    return;
  }
  const allProducts = [...products.values()];
  const inStockHero = allProducts.filter(p => p.state === 'Disponible' && Number.isInteger(p.stock) && p.stock > 0 && p.image);
  const availableHero = allProducts.filter(p => p.state === 'Disponible' && p.image);
  const heroPool = inStockHero.length ? inStockHero : (availableHero.length ? availableHero : allProducts.filter(p => p.image));
  if (heroPool.length) {
    const heroImage = $('#hero-image');
    const featuredIndex = heroPool.findIndex(p => p.id === store.featured);
    let heroIndex = featuredIndex >= 0 ? featuredIndex : 0;
    const showHero = index => {
      const item = heroPool[index];
      setPhoto(heroImage, item.image);
      heroImage.alt = item.name;
    };
    showHero(heroIndex);
    $('#hero-detail').addEventListener('click', () => openProduct(heroPool[heroIndex]));
    if (heroPool.length > 1) {
      setInterval(() => {
        if (!$('.hero').hidden && !document.hidden) {
          heroIndex = (heroIndex + 1) % heroPool.length;
          showHero(heroIndex);
        }
      }, 4500);
    }
  } else {
    $('#hero-detail').hidden = true;
  }
  createFilters();
  $('#sort').disabled = ![...products.values()].some(hasPrice);
  cart = readCart();
  updateCount();
  renderShelves();
  renderCatalog();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
}
init();
