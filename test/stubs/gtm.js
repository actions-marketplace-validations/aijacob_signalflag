// Test stub for gtm.js: registers the container and pushes gtm.js.
(function () {
  var id = (document.currentScript && new URL(document.currentScript.src).searchParams.get('id')) || 'GTM-UNKNOWN';
  window.google_tag_manager = window.google_tag_manager || {};
  window.google_tag_manager[id] = { dataLayer: { name: 'dataLayer' } };
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: 'gtm.dom' });
})();
