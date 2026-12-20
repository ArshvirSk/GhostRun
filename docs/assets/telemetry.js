(function () {
  'use strict';

  var ENDPOINT = 'https://jgpbxsvgpewjvauozrzq.supabase.co/functions/v1/public-telemetry';

  function fetchTelemetry(query) {
    return fetch(ENDPOINT + '?' + query, { mode: 'cors' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
  }

  function animateValue(el, endVal, suffix) {
    if (!el || !Number.isFinite(endVal)) return;
    var start = 0;
    var duration = 900;
    var t0 = performance.now();
    function step(now) {
      var p = Math.min(1, (now - t0) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      var curr = Math.round(start + (endVal - start) * eased);
      el.textContent = curr.toLocaleString() + (suffix || '');
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  window.GhostRunTelemetry = {
    ENDPOINT: ENDPOINT,
    getStats: function () {
      return fetchTelemetry('view=stats');
    },
    getLeaderboards: function (season, mode) {
      var qs = 'view=leaderboards';
      if (season) qs += '&season=' + encodeURIComponent(season);
      if (mode && mode !== 'all') qs += '&mode=' + encodeURIComponent(mode);
      return fetchTelemetry(qs);
    },
    getTvSpectator: function (code) {
      return fetchTelemetry('view=tv&code=' + encodeURIComponent(code || ''));
    },
    animateValue: animateValue,
  };
})();
