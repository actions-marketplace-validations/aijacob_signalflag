// Test stub for Yandex Metrika.
(function () {
  function call(a) {
    var id = a[0];
    if (a[1] === 'init') new Image().src = 'https://mc.yandex.ru/watch/' + id + '?page-url=' + encodeURIComponent(location.href) + '&browser-info=pv:1:ti:1';
    if (a[1] === 'reachGoal') new Image().src = 'https://mc.yandex.ru/watch/' + id + '?page-url=' + encodeURIComponent('goal://' + location.host + '/' + a[2]) + '&browser-info=ar:1:ti:1';
  }
  var q = (window.ym && window.ym.a) || [];
  window.ym = function () { call(Array.prototype.slice.call(arguments)); };
  q.forEach(function (a) { call(Array.prototype.slice.call(a)); });
})();
