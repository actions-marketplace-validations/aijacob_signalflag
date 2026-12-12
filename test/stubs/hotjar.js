// Test stub for Hotjar.
(function () {
  var id = window._hjSettings && window._hjSettings.hjid;
  fetch('https://in.hotjar.com/api/v2/client/sites/' + id + '/visit-data?sv=6', { method: 'POST', body: '{}' });
})();
