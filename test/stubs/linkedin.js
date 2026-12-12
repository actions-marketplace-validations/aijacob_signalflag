// Test stub for the LinkedIn Insight Tag.
(function () {
  var pid = window._linkedin_partner_id;
  function hit(extra) {
    new Image().src = 'https://px.ads.linkedin.com/collect/?pid=' + pid + '&fmt=gif&url=' + encodeURIComponent(location.href) + (extra || '');
  }
  window.lintrk = function (cmd, data) { if (cmd === 'track') hit('&conversionId=' + data.conversion_id); };
  hit('');
})();
