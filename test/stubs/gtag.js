// Test stub for gtag.js: processes dataLayer commands and sends GA4 and
// Google Ads hits with Consent Mode parameters, like the real library.
(function () {
  if (window.__sfGtag) return;
  window.__sfGtag = true;
  var dl = (window.dataLayer = window.dataLayer || []);
  var state = { def: {}, upd: {} };
  var ga = [];
  var aw = [];
  function cur(k) { return state.upd[k] || state.def[k]; }
  function letter(k) {
    var d = state.def[k], u = state.upd[k];
    if (!d && !u) return 'l';
    if (d === 'denied' && !u) return 'p';
    if (d === 'granted' && !u) return 't';
    if (d === 'denied' && u === 'granted') return 'r';
    if (d === 'denied' && u === 'denied') return 'q';
    if (d === 'granted' && u === 'denied') return 'u';
    if (d === 'granted' && u === 'granted') return 'v';
    return u === 'granted' ? 'n' : 'm';
  }
  function consent() {
    var any = Object.keys(state.def).length || Object.keys(state.upd).length;
    if (!any) return {};
    var a = cur('ad_storage') === 'granted' ? '1' : '0';
    var b = cur('analytics_storage') === 'granted' ? '1' : '0';
    return {
      gcs: 'G1' + a + b,
      gcd: '13' + letter('ad_storage') + '3' + letter('analytics_storage') + '3' + letter('ad_user_data') + '3' + letter('ad_personalization') + '1',
    };
  }
  function qs(o) {
    return Object.keys(o)
      .filter(function (k) { return o[k] !== undefined && o[k] !== null; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); })
      .join('&');
  }
  function gaHit(id, en, params) {
    var p = { v: 2, tid: id, en: en, dl: location.href };
    var c = consent();
    p.gcs = c.gcs; p.gcd = c.gcd;
    Object.keys(params || {}).forEach(function (k) {
      if (k === 'send_to') return;
      if (k === 'currency') { p.cu = params[k]; return; }
      p[(typeof params[k] === 'number' ? 'epn.' : 'ep.') + k] = params[k];
    });
    navigator.sendBeacon('https://region1.google-analytics.com/g/collect?' + qs(p));
  }
  function awHit(id, label, params) {
    var num = id.replace('AW-', '');
    var c = consent();
    var p = { label: label, value: params && params.value, currency_code: params && params.currency, gcs: c.gcs, gcd: c.gcd };
    if (label) new Image().src = 'https://www.googleadservices.com/pagead/conversion/' + num + '/?' + qs(p);
    else new Image().src = 'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/' + num + '/?' + qs(p);
    new Image().src = 'https://www.google.com/pagead/1p-' + (label ? 'conversion' : 'user-list') + '/' + num + '/?' + qs(p);
  }
  function linker() {
    var gclid = new URLSearchParams(location.search).get('gclid');
    if (gclid && aw.length && cur('ad_storage') !== 'denied') document.cookie = '_gcl_aw=GCL.' + Date.now() + '.' + gclid + '; path=/';
  }
  function cmd(a) {
    if (!a || typeof a.length !== 'number') return;
    var c = a[0];
    if (c === 'consent') {
      var target = a[1] === 'default' ? state.def : state.upd;
      Object.keys(a[2] || {}).forEach(function (k) { target[k] = a[2][k]; });
    } else if (c === 'config') {
      var id = a[1];
      if (/^G-/.test(id)) {
        if (ga.indexOf(id) < 0 || true) ga.push(id);
        if (!a[2] || a[2].send_page_view !== false) gaHit(id, 'page_view', {});
      } else if (/^AW-/.test(id)) {
        aw.push(id);
        linker();
        awHit(id, null, {});
      }
    } else if (c === 'event') {
      var params = a[2] || {};
      if (params.send_to && /^AW-/.test(params.send_to)) {
        var parts = params.send_to.split('/');
        awHit(parts[0], parts[1], params);
        return;
      }
      ga.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).forEach(function (id) { gaHit(id, a[1], params); });
    }
  }
  for (var i = 0; i < dl.length; i++) cmd(dl[i]);
  var push = dl.push;
  dl.push = function () {
    for (var j = 0; j < arguments.length; j++) cmd(arguments[j]);
    return push.apply(dl, arguments);
  };
})();
