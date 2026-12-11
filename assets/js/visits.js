// 방문자 수 (GoatCounter). 'visit' 은 페이지와 상관없이 한 번만 세는 방문자용 항목이다.
(function () {
  var host = 'https://jinwoo9708.goatcounter.com';
  var gc = document.createElement('script');
  gc.src = 'https://gc.zgo.at/count.js';
  gc.async = true;
  gc.dataset.goatcounter = host + '/count';
  gc.onload = function () { window.goatcounter.count({ path: 'visit', event: true }); };
  document.body.appendChild(gc);

  // 기록이 없으면 404 와 함께 0 이 온다. 403 은 조회 설정이 꺼진 것.
  var read = function (query) {
    return fetch(host + '/counter/' + query).then(function (r) {
      if (!r.ok && r.status !== 404) throw new Error(r.status);
      return r.json();
    }).then(function (d) { return Number(String(d.count).replace(/\D/g, '')); });
  };
  var today = new Date().toISOString().slice(0, 10); // GoatCounter 는 UTC 날짜 기준
  Promise.all([read('visit.json?start=' + today), read('visit.json'), read('TOTAL.json')]).then(function (n) {
    var el = document.getElementById('visits'), f = function (x) { return x.toLocaleString('ko-KR'); };
    // TOTAL 에는 'visit' 항목도 들어 있어서 뺀다
    el.textContent = '오늘 방문 ' + f(n[0]) + ' · 누적 방문 ' + f(n[1]) + ' · 누적 조회 ' + f(Math.max(n[2] - n[1], 0));
    el.hidden = false;
  }).catch(function () {});
})();
