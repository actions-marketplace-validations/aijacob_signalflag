// Test stub for the Meta Pixel library. Sends the same beacon shape as the
// real fbevents.js, to the same endpoint, which tests intercept.
(function () {
  var fbq = window.fbq;
  var ids = [];
  var revoked = false;
  var held = [];
  function qs(o) {
    return Object.keys(o)
      .filter(function (k) { return o[k] !== undefined && o[k] !== null; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); })
      .join('&');
  }
  var fbclid = new URLSearchParams(location.search).get('fbclid');
  if (fbclid) document.cookie = '_fbc=fb.1.' + Date.now() + '.' + fbclid + '; path=/';
  if (document.cookie.indexOf('_fbp=') < 0) document.cookie = '_fbp=fb.1.' + Date.now() + '.123; path=/';
  function send(ev, data, opts) {
    ids.forEach(function (id) {
      var p = { id: id, ev: ev, dl: location.href, eid: opts && opts.eventID, ts: Date.now() + '' + Math.random() };
      Object.keys(data || {}).forEach(function (k) { p['cd[' + k + ']'] = data[k]; });
      new Image().src = 'https://www.facebook.com/tr/?' + qs(p);
    });
  }
  function call(args) {
    var m = args[0];
    if (m === 'init') {
      if (ids.indexOf(String(args[1])) < 0) {
        ids.push(String(args[1]));
        var s = document.createElement('script');
        s.src = 'https://connect.facebook.net/signals/config/' + args[1] + '?v=2.9.0';
        document.head.appendChild(s);
      }
    } else if (m === 'consent') {
      revoked = args[1] === 'revoke';
      if (!revoked) { held.forEach(call); held = []; }
    } else if (m === 'track' || m === 'trackCustom') {
      if (revoked) { held.push(args); return; }
      send(args[1], args[2], args[3]);
    }
  }
  fbq.callMethod = function () { call(Array.prototype.slice.call(arguments)); };
  (fbq.queue || []).forEach(function (a) { call(Array.prototype.slice.call(a)); });
  fbq.queue = [];
})();
