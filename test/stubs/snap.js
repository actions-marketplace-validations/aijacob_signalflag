// Test stub for the Snap Pixel.
(function () {
  var pid = null;
  function call(a) {
    if (a[0] === 'init') pid = a[1];
    if (a[0] === 'track') fetch('https://tr.snapchat.com/p', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'pid=' + pid + '&ev=' + a[1] });
  }
  var q = (window.snaptr && window.snaptr.queue) || [];
  window.snaptr = function () { call(Array.prototype.slice.call(arguments)); };
  q.forEach(function (a) { call(Array.prototype.slice.call(a)); });
})();
