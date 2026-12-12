// The last 130 bytes of the supplied TOPPLER.DAT, decoded from DOS CP866.
const HighScores = (() => {
  const initial = [
    ['aja', 165450], ['janotka', 147500], ['vlad', 140550], ['Леонид', 129800],
    ['bt', 114850], ['m', 104450], ['', 103700], ['Гончаров', 97350],
    ['bt', 90950], ['bt', 76100]
  ];
  const key = 'perestrojka.records.v1';
  let session = initial;
  let persistent = true;
  function read() {
    if (!persistent) return session;
    try {
      const entries = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(entries) && entries.length === 10 && entries.every((entry, i) =>
        Array.isArray(entry) && typeof entry[0] === 'string' && Number.isSafeInteger(entry[1]) &&
        entry[1] >= 0 && (!i || entry[1] <= entries[i - 1][1]))) session = entries;
    } catch { /* Storage is optional for offline play. */ }
    return session;
  }
  function save(name, score) {
    const entries = read();
    if (score <= entries[9][1]) return;
    session = [[name.trim().slice(0, 8), score], ...entries].sort((a, b) => b[1] - a[1]).slice(0, 10);
    try { localStorage.setItem(key, JSON.stringify(session)); } catch { persistent = false; }
  }
  return { read, save };
})();
