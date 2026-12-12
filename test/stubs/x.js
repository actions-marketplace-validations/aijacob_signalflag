// Test stub for the X pixel (uwt.js). Reports to both hosts like the real one.
(function () {
  function call(a) {
    if (a[0] === 'config') {
      var q = 'txn_id=' + a[1] + '&p_id=Twitter&events=' + encodeURIComponent('[["pageview",{}]]');
      new Image().src = 'https://analytics.twitter.com/i/adsct?' + q;
      new Image().src = 'https://t.co/i/adsct?' + q;
    }
  }
  var q = (window.twq && window.twq.queue) || [];
  window.twq = function () { call(Array.prototype.slice.call(arguments)); };
  q.forEach(function (a) { call(Array.prototype.slice.call(a)); });
})();
