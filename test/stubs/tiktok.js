// Test stub for the TikTok pixel library.
(function () {
  var ttq = window.ttq;
  var codes = [];
  function send(event, props, opts) {
    codes.forEach(function (code) {
      fetch('https://analytics.tiktok.com/api/v2/pixel', {
        method: 'POST',
        body: JSON.stringify({ event: event, event_id: opts && opts.event_id, context: { pixel: { code: code }, page: { url: location.href } }, properties: props || {} }),
      });
    });
  }
  ttq.load = function (code) { if (codes.indexOf(code) < 0) codes.push(code); };
  ttq.page = function () { send('Pageview', {}); };
  ttq.track = function (e, p, o) { send(e, p, o); };
  (ttq._q || []).forEach(function (a) { ttq[a[0]].apply(ttq, a.slice(1)); });
})();
