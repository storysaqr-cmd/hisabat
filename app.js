'use strict';
/* حساباتي — برنامج حسابات ومخازن عربي. بيانات المتجر كلها محفوظة في المتصفح على الجهاز. */
var STORE_KEY = 'hisabat.v1';
var TRIAL_LIMIT = 30;
var ACTIVATION_SECRET = 'HISABAT-2026';

var state = loadState();
var currentTab = 'home';
var cart = [];       // سطور فاتورة البيع أو الشراء الحالية
var cartType = 'sale';

function defaultState() {
  return {
    settings: { shopName: 'محلّي', owner: '', phone: '', currency: 'ج.م', license: '', createdAt: today() },
    items: [],
    invoices: [],
    counters: { sale: 1, purchase: 1, saleReturn: 1, purchaseReturn: 1 }
  };
}
function loadState() {
  try {
    var raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    var s = JSON.parse(raw);
    var d = defaultState();
    s.settings = Object.assign(d.settings, s.settings || {});
    s.counters = Object.assign(d.counters, s.counters || {});
    s.items = s.items || [];
    s.invoices = s.invoices || [];
    return s;
  } catch (e) { return defaultState(); }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('مش قادر أحفظ على الجهاز. جرّب تفضّي مساحة أو تستخدم متصفح تاني.'); }
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function today() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function num(n) {
  var v = Number(n) || 0;
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function money(n) { return num(n) + ' ' + (state.settings.currency || 'ج.م'); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function $(sel, root) { return (root || document).querySelector(sel); }
function el(id) { return document.getElementById(id); }

function toast(msg) {
  var t = el('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { t.hidden = true; }, 2600);
}

function openModal(title, bodyHtml, onMount, opts) {
  opts = opts || {};
  var root = el('modalRoot');
  root.innerHTML =
    '<div class="modal-bg" data-close="1"><div class="modal" role="dialog" aria-modal="true">' +
      '<div class="row between no-print"><h3>' + esc(title) + '</h3>' +
      '<button class="close" type="button" data-close="1" aria-label="إغلاق">✕</button></div>' +
      '<div class="modal-body">' + bodyHtml + '</div>' +
    '</div></div>';
  root.querySelectorAll('[data-close="1"]').forEach(function (b) {
    b.addEventListener('click', function (e) { if (e.target === b) closeModal(); });
  });
  if (onMount) onMount($('.modal', root));
}
function closeModal() { el('modalRoot').innerHTML = ''; }

/* ---------- الترخيص والنسخة التجريبية ---------- */
function hashStr(s) {
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function normName(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function expectedCode() {
  var raw = hashStr(normName(state.settings.shopName) + '|' + ACTIVATION_SECRET).toString(36).toUpperCase();
  return (raw + '000000').slice(0, 6);
}
function isLicensed() { return !!state.settings.license && state.settings.license.trim().toUpperCase() === expectedCode(); }
function invoiceCount() { return state.invoices.filter(function (v) { return v.type === 'sale' || v.type === 'purchase'; }).length; }
function trialLeft() { return Math.max(0, TRIAL_LIMIT - invoiceCount()); }
function canCreateInvoice() { return isLicensed() || trialLeft() > 0; }
function refreshBadge() {
  var b = el('trialBadge');
  if (isLicensed()) { b.hidden = false; b.className = 'badge'; b.textContent = 'نسخة كاملة ✓'; }
  else { b.hidden = false; b.className = 'badge locked'; b.textContent = 'تجريبي: باقي ' + trialLeft() + ' فاتورة'; }
}

/* ---------- التنقل ---------- */
var TABS = { home: renderHome, items: renderItems, sale: renderSale, buy: renderBuy, invoices: renderInvoices, reports: renderReports, settings: renderSettings };
function go(tab) {
  currentTab = tab;
  document.querySelectorAll('#tabbar button').forEach(function (b) {
    b.classList.toggle('on', b.getAttribute('data-tab') === tab);
  });
  window.scrollTo(0, 0);
  (TABS[tab] || renderHome)();
  refreshBadge();
}
document.addEventListener('DOMContentLoaded', function () {
  el('tabbar').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]');
    if (b) go(b.getAttribute('data-tab'));
  });
  el('trialBadge').addEventListener('click', function () { go('settings'); });
  go('home');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
});

/* ---------- حسابات مساعدة ---------- */
function itemById(id) { return state.items.find(function (i) { return i.id === id; }); }
function stockValue() {
  return state.items.reduce(function (sum, i) { return sum + (Number(i.qty) || 0) * (Number(i.buyPrice) || 0); }, 0);
}
function invoicesBetween(from, to) {
  return state.invoices.filter(function (v) { return v.date >= from && v.date <= to; });
}
function salesTotal(list) {
  return list.filter(function (v) { return v.type === 'sale'; }).reduce(function (s, v) { return s + v.total; }, 0);
}
function purchasesTotal(list) {
  return list.filter(function (v) { return v.type === 'purchase'; }).reduce(function (s, v) { return s + v.total; }, 0);
}
function returnsTotal(list) {
  return list.filter(function (v) { return v.type === 'saleReturn' || v.type === 'purchaseReturn'; })
    .reduce(function (s, v) { return s + v.total; }, 0);
}
function costOfSales(list) {
  return list.filter(function (v) { return v.type === 'sale'; }).reduce(function (s, v) {
    return s + v.lines.reduce(function (x, l) { return x + (Number(l.cost) || 0) * l.qty; }, 0);
  }, 0);
}
function profitOf(list) {
  return salesTotal(list) - costOfSales(list) - list.filter(function (v) { return v.type === 'saleReturn'; })
    .reduce(function (s, v) { return s + v.total; }, 0);
}
function daysAgo(n) {
  var d = new Date();
  d.setDate(d.getDate() - n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function monthStart() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; }

/* ---------- الرئيسية ---------- */
function renderHome() {
  var todayList = invoicesBetween(today(), today());
  var monthList = invoicesBetween(monthStart(), today());
  var low = state.items.filter(function (i) { return (Number(i.qty) || 0) <= (Number(i.minQty) || 0); });
  var html = '' +
    '<h2>أهلاً' + (state.settings.owner ? ' يا ' + esc(state.settings.owner) : '') + '</h2>' +
    '<p class="hint">كل حاجة محفوظة على جهازك، والبرنامج شغال من غير إنترنت.</p>' +
    '<div class="grid3">' +
      '<div class="stat"><span class="k">مبيعات اليوم</span><span class="v">' + num(salesTotal(todayList)) + '</span></div>' +
      '<div class="stat good"><span class="k">ربح الشهر</span><span class="v">' + num(profitOf(monthList)) + '</span></div>' +
      '<div class="stat gold"><span class="k">قيمة المخزون</span><span class="v">' + num(stockValue()) + '</span></div>' +
    '</div>' +
    '<div class="row wrap" style="margin:14px 0">' +
      '<button class="btn" type="button" onclick="startCart(\'sale\')">🧾 فاتورة بيع</button>' +
      '<button class="btn ghost" type="button" onclick="startCart(\'purchase\')">🛒 فاتورة شراء</button>' +
      '<button class="btn ghost" type="button" onclick="openItemForm()">➕ صنف جديد</button>' +
    '</div>' +
    '<div class="sec-title"><h3>أصناف محتاجة تزويد</h3><span class="small-muted">' + low.length + '</span></div>' +
    (low.length ? '<div class="list">' + low.slice(0, 8).map(function (i) {
      return '<div class="item"><div class="r"><div><div class="t">' + esc(i.name) + '</div>' +
        '<div class="s">باقي ' + num(i.qty) + ' ' + esc(i.unit || '') + ' · حد التنبيه ' + num(i.minQty) + '</div></div>' +
        '<span class="pill warn">تزويد</span></div></div>';
    }).join('') + '</div>' : '<div class="card empty">مفيش أصناف قربت تخلص. 👌</div>') +
    '<div class="sec-title"><h3>آخر الفواتير</h3><button class="btn small ghost" type="button" onclick="go(\'invoices\')">الكل</button></div>' +
    (state.invoices.length ? '<div class="list">' + state.invoices.slice(-5).reverse().map(invoiceRow).join('') + '</div>'
      : '<div class="card empty">لسه مفيش فواتير. ابدأ بفاتورة بيع أو شراء.</div>');
  el('view').innerHTML = html;
}
function typeLabel(t) {
  return { sale: 'بيع', purchase: 'شراء', saleReturn: 'مرتجع بيع', purchaseReturn: 'مرتجع شراء' }[t] || t;
}
function typeClass(t) {
  return t === 'sale' ? 'ok' : t === 'purchase' ? 'warn' : 'bad';
}
function invoiceRow(v) {
  return '<div class="item" onclick="openInvoice(\'' + v.id + '\')">' +
    '<div class="r"><div><div class="t">' + esc(v.no) + ' · ' + (v.party ? esc(v.party) : 'بدون اسم') + '</div>' +
    '<div class="s">' + esc(v.date) + ' · ' + v.lines.length + ' صنف</div></div>' +
    '<div style="text-align:left"><div class="t">' + num(v.total) + '</div>' +
    '<span class="pill ' + typeClass(v.type) + '">' + typeLabel(v.type) + '</span></div></div></div>';
}

/* ---------- الأصناف ---------- */
var itemsQuery = '';
function renderItems() {
  var q = itemsQuery.trim().toLowerCase();
  var list = state.items.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  if (q) list = list.filter(function (i) { return i.name.toLowerCase().indexOf(q) > -1; });
  var html = '' +
    '<div class="row between"><h2>الأصناف</h2><button class="btn small" type="button" onclick="openItemForm()">➕ صنف</button></div>' +
    '<p class="hint">' + state.items.length + ' صنف · قيمة المخزون ' + money(stockValue()) + '</p>' +
    '<div class="searchbar"><input id="itemsSearch" type="search" placeholder="دوّر على صنف بالاسم" value="' + esc(itemsQuery) + '"></div>' +
    (list.length ? '<div class="list">' + list.map(function (i) {
      var low = (Number(i.qty) || 0) <= (Number(i.minQty) || 0);
      return '<div class="item"><div class="r"><div style="min-width:0">' +
        '<div class="t">' + esc(i.name) + '</div>' +
        '<div class="s">بيع ' + num(i.sellPrice) + ' · شراء ' + num(i.buyPrice) + ' · ' + esc(i.unit || 'قطعة') + '</div>' +
        '<div class="s">الكمية: <b>' + num(i.qty) + '</b>' + (low ? ' <span class="pill warn">قرب يخلص</span>' : '') + '</div>' +
        '</div><div style="text-align:left; display:flex; flex-direction:column; gap:6px">' +
        '<button class="btn small ghost" type="button" onclick="openItemForm(\'' + i.id + '\')">تعديل</button>' +
        '<button class="btn small danger" type="button" onclick="deleteItem(\'' + i.id + '\')">حذف</button>' +
        '</div></div></div>';
    }).join('') + '</div>' : '<div class="card empty">مفيش أصناف. اضغط «صنف» وابدأ تضيف بضاعتك.</div>');
  el('view').innerHTML = html;
  var s = el('itemsSearch');
  if (s) {
    s.addEventListener('input', function () { itemsQuery = s.value; var p = s.selectionStart; renderItems(); var n = el('itemsSearch'); n.focus(); try { n.setSelectionRange(p, p); } catch (e) {} });
  }
}
function openItemForm(id) {
  var it = id ? itemById(id) : null;
  var body = '' +
    '<label class="field"><span>اسم الصنف</span><input id="fName" value="' + esc(it ? it.name : '') + '" placeholder="مثال: شاي العروسة 250 جرام"></label>' +
    '<div class="grid">' +
      '<label class="field"><span>الوحدة</span><select id="fUnit">' +
        ['قطعة', 'كرتونة', 'كيلو', 'لتر', 'علبة', 'متر'].map(function (u) {
          return '<option' + (it && it.unit === u ? ' selected' : '') + '>' + u + '</option>';
        }).join('') + '</select></label>' +
      '<label class="field"><span>الكمية الحالية</span><input id="fQty" type="number" inputmode="decimal" step="any" value="' + (it ? it.qty : 0) + '"></label>' +
      '<label class="field"><span>سعر الشراء</span><input id="fBuy" type="number" inputmode="decimal" step="any" value="' + (it ? it.buyPrice : 0) + '"></label>' +
      '<label class="field"><span>سعر البيع</span><input id="fSell" type="number" inputmode="decimal" step="any" value="' + (it ? it.sellPrice : 0) + '"></label>' +
      '<label class="field"><span>حد التنبيه (أقل كمية)</span><input id="fMin" type="number" inputmode="decimal" step="any" value="' + (it ? it.minQty : 0) + '"></label>' +
    '</div>' +
    '<button class="btn wide" type="button" id="fSave">حفظ الصنف</button>';
  openModal(it ? 'تعديل صنف' : 'صنف جديد', body, function (m) {
    $('#fSave', m).addEventListener('click', function () {
      var name = el('fName').value.trim();
      if (!name) { toast('اكتب اسم الصنف'); return; }
      var data = {
        name: name, unit: el('fUnit').value,
        qty: Number(el('fQty').value) || 0,
        buyPrice: Number(el('fBuy').value) || 0,
        sellPrice: Number(el('fSell').value) || 0,
        minQty: Number(el('fMin').value) || 0
      };
      if (it) { Object.assign(it, data); }
      else { state.items.push(Object.assign({ id: uid(), createdAt: today() }, data)); }
      save(); closeModal(); toast(it ? 'تم التعديل' : 'تمت إضافة الصنف');
      if (currentTab === 'sale' || currentTab === 'buy') renderCart(cartType); else renderItems();
      refreshBadge();
    });
  });
}
function deleteItem(id) {
  var it = itemById(id);
  if (!it) return;
  var used = state.invoices.some(function (v) { return v.lines.some(function (l) { return l.itemId === id; }); });
  if (used) { toast('الصنف ده مستخدم في فواتير، مش هينفع يتحذف. عدّله بدل ما تحذفه.'); return; }
  if (!confirm('تحذف «' + it.name + '»؟')) return;
  state.items = state.items.filter(function (i) { return i.id !== id; });
  save(); renderItems(); toast('تم الحذف');
}

/* ---------- فاتورة البيع والشراء ---------- */
function startCart(type) {
  cartType = type;
  cart = [];
  go(type === 'sale' ? 'sale' : 'buy');
}
function renderSale() { cartType = 'sale'; renderCart('sale'); }
function renderBuy() { cartType = 'purchase'; renderCart('purchase'); }

function cartTotals() {
  var subtotal = cart.reduce(function (s, l) { return s + l.qty * l.price; }, 0);
  var disc = Number(cartDiscount) || 0;
  var total = Math.max(0, subtotal - disc);
  return { subtotal: subtotal, discount: disc, total: total };
}
var cartDiscount = 0;
var cartParty = '';
var cartPaid = '';

function renderCart(type) {
  var isSale = type === 'sale';
  var t = cartTotals();
  var html = '' +
    '<div class="row between"><h2>' + (isSale ? 'فاتورة بيع' : 'فاتورة شراء') + '</h2>' +
    '<button class="btn small ghost" type="button" onclick="startCart(\'' + type + '\')">تفريغ</button></div>' +
    '<p class="hint">' + (isSale ? 'اختار الأصناف اللي هتبيعها، والبرنامج هيخصم من المخزون لوحده.' : 'اختار الأصناف اللي بتشتريها، والبرنامج هيزوّد المخزون ويحدّث سعر الشراء.') + '</p>' +
    '<div class="card">' +
      '<div class="searchbar"><input id="cartSearch" type="search" placeholder="دوّر على صنف وزوده للفاتورة"></div>' +
      '<div id="cartResults"></div>' +
      '<button class="btn small ghost wide" type="button" onclick="openItemForm()">➕ صنف جديد مش موجود</button>' +
    '</div>' +
    '<div class="card">' +
      '<div class="sec-title" style="margin-top:0"><h3>الفاتورة</h3><span class="small-muted">' + cart.length + ' صنف</span></div>' +
      (cart.length ? cart.map(function (l, idx) {
        return '<div class="cart-line">' +
          '<div><div class="t">' + esc(l.name) + '</div>' +
          '<div class="s">' + num(l.price) + ' × ' + num(l.qty) + ' = ' + num(l.price * l.qty) + '</div>' +
          '<input type="number" inputmode="decimal" step="any" value="' + l.price + '" data-price="' + idx + '" style="margin-top:6px;max-width:130px" aria-label="السعر">' +
          '</div>' +
          '<div class="qty"><button type="button" data-dec="' + idx + '">−</button><b>' + num(l.qty) + '</b><button type="button" data-inc="' + idx + '">+</button></div>' +
          '<button class="btn small danger" type="button" data-del="' + idx + '">✕</button>' +
        '</div>';
      }).join('') : '<div class="empty">الفاتورة فاضية. اختار صنف من فوق.</div>') +
    '</div>' +
    (cart.length ? '<div class="card">' +
      '<label class="field"><span>' + (isSale ? 'اسم العميل' : 'اسم المورد') + ' (اختياري)</span><input id="cartParty" value="' + esc(cartParty) + '" placeholder="' + (isSale ? 'عميل نقدي' : 'مورد') + '"></label>' +
      '<div class="grid">' +
        '<label class="field"><span>خصم</span><input id="cartDiscount" type="number" inputmode="decimal" step="any" value="' + (Number(cartDiscount) || 0) + '"></label>' +
        '<label class="field"><span>المدفوع</span><input id="cartPaid" type="number" inputmode="decimal" step="any" value="' + (cartPaid === '' ? t.total : cartPaid) + '"></label>' +
      '</div>' +
      '<div class="total-row"><span>الإجمالي قبل الخصم</span><b>' + money(t.subtotal) + '</b></div>' +
      '<div class="total-row"><span>الخصم</span><b>' + money(t.discount) + '</b></div>' +
      '<div class="total-row big"><span>المطلوب</span><b>' + money(t.total) + '</b></div>' +
      '<button class="btn wide" type="button" id="saveInvoice" style="margin-top:12px">حفظ الفاتورة</button>' +
    '</div>' : '');
  el('view').innerHTML = html;

  var search = el('cartSearch');
  if (search) {
    search.addEventListener('input', function () { renderCartResults(type, search.value); });
    renderCartResults(type, '');
  }
  document.querySelectorAll('[data-inc]').forEach(function (b) {
    b.addEventListener('click', function () { cart[+b.getAttribute('data-inc')].qty += 1; renderCart(type); });
  });
  document.querySelectorAll('[data-dec]').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = +b.getAttribute('data-dec');
      cart[i].qty = Math.max(1, cart[i].qty - 1); renderCart(type);
    });
  });
  document.querySelectorAll('[data-del]').forEach(function (b) {
    b.addEventListener('click', function () { cart.splice(+b.getAttribute('data-del'), 1); renderCart(type); });
  });
  document.querySelectorAll('[data-price]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      cart[+inp.getAttribute('data-price')].price = Number(inp.value) || 0;
      renderCart(type);
    });
  });
  var dp = el('cartDiscount');
  if (dp) dp.addEventListener('input', function () { cartDiscount = Number(dp.value) || 0; renderCart(type); });
  var pp = el('cartParty');
  if (pp) pp.addEventListener('input', function () { cartParty = pp.value; });
  var pd = el('cartPaid');
  if (pd) pd.addEventListener('input', function () { cartPaid = pd.value; });
  var sv = el('saveInvoice');
  if (sv) sv.addEventListener('click', function () { saveInvoice(type); });
}
function renderCartResults(type, q) {
  var box = el('cartResults');
  if (!box) return;
  q = (q || '').trim().toLowerCase();
  var list = state.items.filter(function (i) { return !q || i.name.toLowerCase().indexOf(q) > -1; }).slice(0, q ? 12 : 6);
  box.innerHTML = list.length ? list.map(function (i) {
    return '<div class="item" style="margin-bottom:6px;cursor:pointer" onclick="addToCart(\'' + i.id + '\')">' +
      '<div class="r"><div><div class="t">' + esc(i.name) + '</div>' +
      '<div class="s">متاح ' + num(i.qty) + ' · ' + (type === 'sale' ? 'بيع ' + num(i.sellPrice) : 'شراء ' + num(i.buyPrice)) + '</div></div>' +
      '<span class="pill">إضافة +</span></div></div>';
  }).join('') : '<div class="empty">مفيش نتايج. تقدر تضيف صنف جديد.</div>';
}
function addToCart(itemId) {
  var it = itemById(itemId);
  if (!it) return;
  var existing = cart.find(function (l) { return l.itemId === itemId; });
  if (existing) { existing.qty += 1; }
  else {
    cart.push({
      itemId: it.id, name: it.name, unit: it.unit || 'قطعة', qty: 1,
      price: cartType === 'sale' ? Number(it.sellPrice) || 0 : Number(it.buyPrice) || 0
    });
  }
  renderCart(cartType);
  toast('تمت الإضافة');
}

/* ---------- حفظ الفاتورة ---------- */
function saveInvoice(type) {
  if (!canCreateInvoice()) {
    openModal('النسخة التجريبية خلصت', '<p>النسخة التجريبية بتسمح بـ' + TRIAL_LIMIT + ' فاتورة. عشان تفتح النسخة الكاملة وتكمّل شغلك من غير حدود، فعّل النسخة من الإعدادات.</p><button class="btn wide" type="button" onclick="closeModal();go(\'settings\')">الإعدادات والتفعيل</button>');
    return;
  }
  if (!cart.length) { toast('الفاتورة فاضية'); return; }
  var t = cartTotals();
  if (type === 'sale') {
    var short = cart.filter(function (l) { var it = itemById(l.itemId); return it && l.qty > (Number(it.qty) || 0); });
    if (short.length && !confirm('فيه أصناف الكمية المطلوبة فيها أكبر من المخزون (' + short.map(function (l) { return l.name; }).join('، ') + '). تحفظ برضه؟')) return;
  }
  var counterKey = type === 'sale' ? 'sale' : 'purchase';
  var prefix = type === 'sale' ? 'بيع-' : 'شراء-';
  var no = prefix + String(state.counters[counterKey]).padStart(4, '0');
  var inv = {
    id: uid(), type: type, no: no, date: today(),
    party: (cartParty || '').trim(),
    lines: cart.map(function (l) {
      var it = itemById(l.itemId);
      return { itemId: l.itemId, name: l.name, unit: l.unit, qty: l.qty, price: l.price, cost: it ? Number(it.buyPrice) || 0 : 0 };
    }),
    subtotal: t.subtotal, discount: t.discount, total: t.total,
    paid: cartPaid === '' ? t.total : (Number(cartPaid) || 0),
    createdAt: new Date().toISOString()
  };
  inv.lines.forEach(function (l) {
    var it = itemById(l.itemId);
    if (!it) return;
    if (type === 'sale') { it.qty = (Number(it.qty) || 0) - l.qty; }
    else { it.qty = (Number(it.qty) || 0) + l.qty; if (l.price > 0) it.buyPrice = l.price; }
  });
  state.counters[counterKey] += 1;
  state.invoices.push(inv);
  save();
  cart = []; cartDiscount = 0; cartParty = ''; cartPaid = '';
  refreshBadge();
  openModal('تم حفظ الفاتورة', '<p>' + esc(inv.no) + ' بإجمالي <b>' + money(inv.total) + '</b>.</p>' +
    '<div class="row wrap" style="margin-top:12px">' +
    '<button class="btn" type="button" onclick="closeModal();printInvoice(\'' + inv.id + '\')">🖨️ طباعة</button>' +
    '<button class="btn ghost" type="button" onclick="closeModal();openInvoice(\'' + inv.id + '\')">عرض الفاتورة</button>' +
    '<button class="btn ghost" type="button" onclick="closeModal();startCart(\'' + type + '\')">فاتورة جديدة</button>' +
    '</div>');
}

/* ---------- عرض الفاتورة والمرتجعات ---------- */
function openInvoice(id) {
  var v = state.invoices.find(function (x) { return x.id === id; });
  if (!v) return;
  var rows = v.lines.map(function (l) {
    return '<tr><td>' + esc(l.name) + '</td><td>' + num(l.qty) + '</td><td>' + num(l.price) + '</td><td>' + num(l.qty * l.price) + '</td></tr>';
  }).join('');
  var body = '' +
    '<div class="row between"><span class="pill ' + typeClass(v.type) + '">' + typeLabel(v.type) + '</span><span class="small-muted">' + esc(v.date) + '</span></div>' +
    '<p class="small-muted">رقم: ' + esc(v.no) + (v.party ? ' · ' + esc(v.party) : '') + '</p>' +
    '<table class="table"><thead><tr><th>الصنف</th><th>كمية</th><th>سعر</th><th>إجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="total-row"><span>الإجمالي</span><b>' + money(v.subtotal) + '</b></div>' +
    '<div class="total-row"><span>الخصم</span><b>' + money(v.discount) + '</b></div>' +
    '<div class="total-row big"><span>المطلوب</span><b>' + money(v.total) + '</b></div>' +
    '<div class="total-row"><span>المدفوع</span><b>' + money(v.paid) + '</b></div>' +
    '<div class="total-row"><span>الباقي</span><b>' + money(v.total - v.paid) + '</b></div>' +
    '<div class="row wrap no-print" style="margin-top:14px">' +
      '<button class="btn" type="button" onclick="printInvoice(\'' + v.id + '\')">🖨️ طباعة</button>' +
      (v.type === 'sale' || v.type === 'purchase'
        ? '<button class="btn danger" type="button" onclick="makeReturn(\'' + v.id + '\')">↩️ عمل مرتجع</button>' : '') +
      '<button class="btn ghost" type="button" onclick="closeModal()">إغلاق</button>' +
    '</div>';
  openModal('فاتورة ' + v.no, body);
}
function makeReturn(id) {
  var v = state.invoices.find(function (x) { return x.id === id; });
  if (!v) return;
  var isSaleReturn = v.type === 'sale';
  if (!confirm('هيتعمل مرتجع كامل للفاتورة ' + v.no + ' وهيرجع المخزون زي ما كان. تمام؟')) return;
  var counterKey = isSaleReturn ? 'saleReturn' : 'purchaseReturn';
  var inv = {
    id: uid(), type: isSaleReturn ? 'saleReturn' : 'purchaseReturn',
    no: (isSaleReturn ? 'مرتجع بيع-' : 'مرتجع شراء-') + String(state.counters[counterKey]).padStart(4, '0'),
    date: today(), party: v.party, refNo: v.no,
    lines: v.lines.map(function (l) { return Object.assign({}, l); }),
    subtotal: v.total, discount: 0, total: v.total, paid: v.total,
    createdAt: new Date().toISOString()
  };
  inv.lines.forEach(function (l) {
    var it = itemById(l.itemId);
    if (!it) return;
    if (isSaleReturn) { it.qty = (Number(it.qty) || 0) + l.qty; }
    else { it.qty = (Number(it.qty) || 0) - l.qty; }
  });
  state.counters[counterKey] += 1;
  state.invoices.push(inv);
  save();
  closeModal();
  toast('تم عمل المرتجع');
  go('invoices');
}

/* ---------- الفواتير ---------- */
var invoiceFilter = 'all';
function renderInvoices() {
  var list = state.invoices.slice().reverse();
  if (invoiceFilter !== 'all') list = list.filter(function (v) { return v.type === invoiceFilter; });
  var chips = [['all', 'الكل'], ['sale', 'بيع'], ['purchase', 'شراء'], ['saleReturn', 'مرتجع بيع'], ['purchaseReturn', 'مرتجع شراء']];
  el('view').innerHTML = '' +
    '<h2>الفواتير</h2>' +
    '<p class="hint">' + state.invoices.length + ' فاتورة · مبيعات ' + money(salesTotal(state.invoices)) + '</p>' +
    '<div class="row wrap" style="margin-bottom:12px">' + chips.map(function (c) {
      return '<button class="btn small ' + (invoiceFilter === c[0] ? '' : 'ghost') + '" type="button" onclick="invoiceFilter=\'' + c[0] + '\';renderInvoices()">' + c[1] + '</button>';
    }).join('') + '</div>' +
    (list.length ? '<div class="list">' + list.map(invoiceRow).join('') + '</div>' : '<div class="card empty">مفيش فواتير في القسم ده.</div>');
}

/* ---------- التقارير ---------- */
var reportPeriod = 'month';
function renderReports() {
  var from = reportPeriod === 'today' ? today() : reportPeriod === 'week' ? daysAgo(6) : reportPeriod === 'month' ? monthStart() : '2000-01-01';
  var list = invoicesBetween(from, today());
  var sales = salesTotal(list), cost = costOfSales(list), rets = returnsTotal(list), profit = profitOf(list);
  var buys = purchasesTotal(list);
  var topMap = {};
  list.filter(function (v) { return v.type === 'sale'; }).forEach(function (v) {
    v.lines.forEach(function (l) {
      topMap[l.name] = topMap[l.name] || { qty: 0, total: 0 };
      topMap[l.name].qty += l.qty;
      topMap[l.name].total += l.qty * l.price;
    });
  });
  var top = Object.keys(topMap).map(function (k) { return { name: k, qty: topMap[k].qty, total: topMap[k].total }; })
    .sort(function (a, b) { return b.total - a.total; }).slice(0, 8);
  var periods = [['today', 'اليوم'], ['week', 'آخر ٧ أيام'], ['month', 'الشهر'], ['all', 'كل الفترة']];
  el('view').innerHTML = '' +
    '<h2>التقارير</h2>' +
    '<div class="row wrap" style="margin-bottom:12px">' + periods.map(function (p) {
      return '<button class="btn small ' + (reportPeriod === p[0] ? '' : 'ghost') + '" type="button" onclick="reportPeriod=\'' + p[0] + '\';renderReports()">' + p[1] + '</button>';
    }).join('') + '</div>' +
    '<div class="grid">' +
      '<div class="stat"><span class="k">المبيعات</span><span class="v">' + num(sales) + '</span></div>' +
      '<div class="stat"><span class="k">تكلفة البضاعة المبيعة</span><span class="v">' + num(cost) + '</span></div>' +
      '<div class="stat"><span class="k">مرتجعات</span><span class="v">' + num(rets) + '</span></div>' +
      '<div class="stat good"><span class="k">الربح</span><span class="v">' + num(profit) + '</span></div>' +
      '<div class="stat"><span class="k">المشتريات</span><span class="v">' + num(buys) + '</span></div>' +
      '<div class="stat gold"><span class="k">قيمة المخزون الحالي</span><span class="v">' + num(stockValue()) + '</span></div>' +
    '</div>' +
    '<div class="sec-title"><h3>أكتر الأصناف مبيعًا</h3></div>' +
    (top.length ? '<div class="card"><table class="table"><thead><tr><th>الصنف</th><th>كمية</th><th>قيمة</th></tr></thead><tbody>' +
      top.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td>' + num(r.qty) + '</td><td>' + num(r.total) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<div class="card empty">مفيش مبيعات في الفترة دي.</div>') +
    '<p class="hint">الربح = المبيعات − تكلفة البضاعة المبيعة − مرتجعات البيع. تكلفة الصنف بتتسجل بسعر الشراء وقت البيع.</p>';
}

/* ---------- الطباعة ---------- */
function printInvoice(id) {
  var v = state.invoices.find(function (x) { return x.id === id; });
  if (!v) return;
  var s = state.settings;
  var root = el('printRoot');
  if (!root) { root = document.createElement('div'); root.id = 'printRoot'; document.body.appendChild(root); }
  root.innerHTML =
    '<div class="invoice-head"><div><div class="shop">' + esc(s.shopName) + '</div>' +
    (s.phone ? '<div class="small-muted">' + esc(s.phone) + '</div>' : '') + '</div>' +
    '<div style="text-align:left"><b>' + typeLabel(v.type) + '</b><div class="small-muted">' + esc(v.no) + '</div>' +
    '<div class="small-muted">' + esc(v.date) + '</div></div></div>' +
    (v.party ? '<p>الاسم: ' + esc(v.party) + '</p>' : '') +
    '<table class="table"><thead><tr><th>الصنف</th><th>كمية</th><th>سعر</th><th>إجمالي</th></tr></thead><tbody>' +
    v.lines.map(function (l) {
      return '<tr><td>' + esc(l.name) + '</td><td>' + num(l.qty) + '</td><td>' + num(l.price) + '</td><td>' + num(l.qty * l.price) + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<div class="total-row"><span>الإجمالي</span><b>' + money(v.subtotal) + '</b></div>' +
    '<div class="total-row"><span>الخصم</span><b>' + money(v.discount) + '</b></div>' +
    '<div class="total-row big"><span>المطلوب</span><b>' + money(v.total) + '</b></div>' +
    '<div class="total-row"><span>المدفوع</span><b>' + money(v.paid) + '</b></div>' +
    '<div class="total-row"><span>الباقي</span><b>' + money(v.total - v.paid) + '</b></div>' +
    '<p class="small-muted" style="margin-top:18px;text-align:center">شكرًا لتعاملكم معنا</p>';
  document.body.classList.add('printing');
  window.print();
  setTimeout(function () { document.body.classList.remove('printing'); root.innerHTML = ''; }, 800);
}

/* ---------- الإعدادات ---------- */
function renderSettings() {
  var s = state.settings;
  var lic = isLicensed();
  el('view').innerHTML = '' +
    '<h2>الإعدادات</h2>' +
    '<div class="card">' +
      '<label class="field"><span>اسم المحل</span><input id="sShop" value="' + esc(s.shopName) + '"></label>' +
      '<label class="field"><span>اسم صاحب المحل</span><input id="sOwner" value="' + esc(s.owner) + '" placeholder="اسمك"></label>' +
      '<div class="grid">' +
        '<label class="field"><span>تليفون (يظهر في الفاتورة)</span><input id="sPhone" value="' + esc(s.phone) + '" inputmode="tel"></label>' +
        '<label class="field"><span>العملة</span><input id="sCurrency" value="' + esc(s.currency) + '"></label>' +
      '</div>' +
      '<button class="btn wide" type="button" id="sSave">حفظ الإعدادات</button>' +
    '</div>' +
    '<div class="card ' + (lic ? '' : 'licence-box') + '">' +
      '<h3 style="margin-top:0">النسخة</h3>' +
      (lic
        ? '<p>النسخة الكاملة مفعّلة ✓</p>'
        : '<p>انت على النسخة التجريبية. باقي <b>' + trialLeft() + '</b> فاتورة من ' + TRIAL_LIMIT + '.</p>' +
          '<label class="field"><span>كود التفعيل</span><input id="sLicense" placeholder="اكتب الكود اللي وصلك"></label>' +
          '<button class="btn gold wide" type="button" id="sActivate">تفعيل النسخة الكاملة</button>' +
          '<p class="hint" style="margin-top:10px">الكود مربوط باسم المحل. لو غيّرت اسم المحل بعد التفعيل، رجّعه زي ما كان أو اطلب كود جديد.</p>') +
    '</div>' +
    '<div class="card">' +
      '<h3 style="margin-top:0">نسخة احتياطية</h3>' +
      '<p class="hint">البيانات محفوظة على الجهاز ده بس. نزّل نسخة احتياطية كل فترة، أو انقلها لجهاز تاني.</p>' +
      '<div class="row wrap">' +
        '<button class="btn" type="button" onclick="exportBackup()">⬇️ تنزيل نسخة</button>' +
        '<button class="btn ghost" type="button" onclick="document.getElementById(\'importFile\').click()">⬆️ استرجاع نسخة</button>' +
      '</div>' +
      '<input id="importFile" type="file" accept="application/json,.json" hidden>' +
    '</div>' +
    '<div class="card">' +
      '<h3 style="margin-top:0">حاجات تانية</h3>' +
      '<p class="hint">' + state.items.length + ' صنف · ' + state.invoices.length + ' فاتورة · بدأ الاستخدام ' + esc(s.createdAt) + '</p>' +
      '<button class="btn danger wide" type="button" onclick="wipeAll()">مسح كل البيانات والبدء من جديد</button>' +
    '</div>' +
    '<p class="hint" style="text-align:center">حساباتي — نسخة ١.٠</p>';

  el('sSave').addEventListener('click', function () {
    s.shopName = el('sShop').value.trim() || 'محلّي';
    s.owner = el('sOwner').value.trim();
    s.phone = el('sPhone').value.trim();
    s.currency = el('sCurrency').value.trim() || 'ج.م';
    save(); el('shopName').textContent = s.shopName; refreshBadge(); toast('تم حفظ الإعدادات');
  });
  var act = el('sActivate');
  if (act) act.addEventListener('click', function () {
    var code = (el('sLicense').value || '').trim().toUpperCase();
    if (code === expectedCode()) { s.license = code; save(); refreshBadge(); renderSettings(); toast('تم تفعيل النسخة الكاملة'); }
    else { toast('الكود مش صح. اتأكد من الكود أو ابعتلنا اسم المحل بالظبط.'); }
  });
  el('importFile').addEventListener('change', function (e) {
    var f = e.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var data = JSON.parse(r.result);
        if (!data.items || !data.invoices) throw new Error('bad');
        if (!confirm('هيتم استبدال البيانات الحالية بالنسخة اللي في الملف. تمام؟')) return;
        state = Object.assign(defaultState(), data);
        save(); el('shopName').textContent = state.settings.shopName; go('home'); toast('تم استرجاع النسخة');
      } catch (err) { toast('الملف مش نسخة احتياطية صحيحة'); }
    };
    r.readAsText(f);
  });
}
function exportBackup() {
  var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hisabat-backup-' + today() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  toast('تم تنزيل النسخة');
}
function wipeAll() {
  if (!confirm('هيتم مسح كل الأصناف والفواتير من الجهاز. متأكد؟')) return;
  if (!confirm('آخر تأكيد: مفيش رجوع بعد المسح إلا لو عندك نسخة احتياطية.')) return;
  state = defaultState(); save(); el('shopName').textContent = state.settings.shopName;
  go('home'); toast('تم المسح');
    }
