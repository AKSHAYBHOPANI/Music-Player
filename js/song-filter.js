// Filters the Carvaan song tables as you type. The full list is already in
// the page as text, so search engines and visitors without JavaScript see it.
(function () {
  var input = document.querySelector('[data-song-filter]');
  if (!input) return;
  var count = document.querySelector('[data-song-count]');
  var rows = Array.prototype.slice.call(document.querySelectorAll('[data-song-table] tbody tr'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('.song-group'));
  var texts = rows.map(function (r) { return r.textContent.toLowerCase(); });
  var total = rows.length;
  var timer;

  function apply() {
    var q = input.value.trim().toLowerCase();
    var words = q.split(/\s+/).filter(Boolean);
    var shown = 0;
    rows.forEach(function (row, i) {
      var hit = words.every(function (w) { return texts[i].indexOf(w) !== -1; });
      row.hidden = !hit;
      if (hit) shown++;
    });
    groups.forEach(function (g) {
      g.hidden = !g.querySelector('tbody tr:not([hidden])');
    });
    if (count) count.textContent = q ? shown + ' of ' + total + ' songs' : total + ' songs';
  }

  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(apply, 120);
  });
  var params = new URLSearchParams(location.search);
  if (params.get('q')) { input.value = params.get('q'); apply(); }
})();
