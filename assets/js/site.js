(function () {
  var root = document.documentElement, base = document.body.dataset.base || '';
  var btn = document.getElementById('theme');
  btn.addEventListener('click', function () {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
  });
  var on = document.querySelector('.tabs a.on');
  if (on) on.parentElement.scrollLeft = on.offsetLeft - 20;

  // 검색: 처음 입력할 때 목록을 한 번만 받는다
  var q = document.getElementById('q'), index = null;
  if (q) q.addEventListener('input', function () {
    var word = q.value.trim().toLowerCase(), box = document.getElementById('results'), list = document.getElementById('listing');
    var show = function () {
      var now = q.value.trim().toLowerCase();
      box.hidden = !now; list.hidden = !!now; box.textContent = '';
      if (!now) return;
      var hits = index.filter(function (p) { return (p.t + ' ' + p.d + ' ' + p.g).toLowerCase().indexOf(now) >= 0; });
      if (!hits.length) { box.innerHTML = '<p class="empty">찾는 글이 없습니다.</p>'; return; }
      hits.slice(0, 30).forEach(function (p) {
        var a = document.createElement('a'); a.className = 'card'; a.href = base + p.u; a.style.setProperty('--c', p.k);
        [['span', 'chip', p.c], ['h3', '', p.t], ['p', '', p.d], ['time', '', p.w]].forEach(function (x) {
          var el = document.createElement(x[0]); if (x[1]) el.className = x[1]; el.textContent = x[2]; a.appendChild(el);
        });
        box.appendChild(a);
      });
    };
    if (index) show();
    else if (word) fetch(base + '/search.json').then(function (r) { return r.json(); }).then(function (d) { index = d; show(); });
  });

  var prose = document.querySelector('.post .prose');
  if (!prose) return;
  var heads = prose.querySelectorAll('h1, h2, h3'), toc = document.getElementById('toc');
  if (heads.length >= 3) {
    var ol = toc.querySelector('ol');
    heads.forEach(function (h, i) {
      if (!h.id) h.id = 's' + i;
      var li = document.createElement('li'), a = document.createElement('a');
      li.className = h.tagName.toLowerCase(); a.href = '#' + h.id; a.textContent = h.textContent; li.appendChild(a); ol.appendChild(li);
    });
    toc.hidden = false;
  }
  prose.querySelectorAll('pre').forEach(function (pre) {
    var wrap = document.createElement('div'); wrap.className = 'code'; pre.parentNode.insertBefore(wrap, pre); wrap.appendChild(pre);
    var b = document.createElement('button'); b.type = 'button'; b.textContent = '복사';
    b.addEventListener('click', function () {
      navigator.clipboard.writeText(pre.innerText).then(function () { b.textContent = '복사됨'; setTimeout(function () { b.textContent = '복사'; }, 1500); });
    });
    wrap.appendChild(b);
  });
  prose.querySelectorAll('table').forEach(function (t) {
    var w = document.createElement('div'); w.className = 'scroll'; t.parentNode.insertBefore(w, t); w.appendChild(t);
  });
  var c = document.getElementById('comments'), s = document.createElement('script');
  s.src = 'https://utteranc.es/client.js'; s.async = true; s.crossOrigin = 'anonymous';
  s.setAttribute('repo', c.dataset.repo); s.setAttribute('issue-term', 'pathname'); s.setAttribute('label', '🗨️Comment🗨️');
  s.setAttribute('theme', root.dataset.theme === 'dark' ? 'github-dark' : 'github-light');
  c.appendChild(s);
})();
