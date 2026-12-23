/* The music player: playlist, shuffle, repeat, seeking, volume, swipes and keys. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id), L = window.PLAYLIST, songs = L.songs, audio = $("audio");
  const info = s => (window.SONGDATA || {})[s.file] || {};
  const mmss = s => { s = Math.max(0, Math.round(s || 0)); return (s / 60 | 0) + ":" + String(s % 60).padStart(2, "0"); };

  // ---- pixel icons
  const ICONS = {
    play:    ["...........", "..##.......", "..####.....", "..######...", "..########.", "..#########", "..########.", "..######...", "..####.....", "..##.......", "..........."],
    pause:   ["...........", ".###...###.", ".###...###.", ".###...###.", ".###...###.", ".###...###.", ".###...###.", ".###...###.", ".###...###.", ".###...###.", "..........."],
    prev:    ["...........", ".##......#.", ".##....###.", ".##..#####.", ".##.######.", ".#########.", ".##.######.", ".##..#####.", ".##....###.", ".##......#.", "..........."],
    next:    ["...........", ".#......##.", ".###....##.", ".#####..##.", ".######.##.", ".#########.", ".######.##.", ".#####..##.", ".###....##.", ".#......##.", "..........."],
    shuffle: ["........#..", "###.....##.", "####..#####", "...#.######", "....#...##.", "....#...#..", "....#...#..", "...#.#..##.", "####..#####", "###...#####", "........##."],
    repeat:  [".......#...", ".......##..", "..########.", ".#.....##..", ".#.....#...", ".#.......#.", "...#.....#.", "..##.....#.", ".########..", "..##.......", "...#......."],
    list:    ["...........", "##.########", "##.########", "...........", "...........", "##.########", "##.########", "...........", "##.########", "##.########", "..........."],
    vol:     ["....#....#.", "...##.....#", "..###..#..#", "#####...#.#", "#####...#.#", "#####...#.#", "#####...#.#", "#####...#.#", "..###..#..#", "...##.....#", "....#....#."],
    mute:    ["....#......", "...##......", "..###......", "#####.#...#", "#####..#.#.", "#####...#..", "#####..#.#.", "#####.#...#", "..###......", "...##......", "....#......"],
    close:   ["...........", ".##.....##.", ".###...###.", "..###.###..", "...#####...", "....###....", "...#####...", "..###.###..", ".###...###.", ".##.....##.", "..........."]
  };
  const icon = n => { let p = ""; ICONS[n].forEach((r, y) => { for (const m of r.matchAll(/#+/g)) p += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; }); return `<svg viewBox="0 0 11 11" aria-hidden="true"><path d="${p}"/></svg>`; };
  const setIcon = (el, n) => { if (el.dataset.now !== n) { el.dataset.now = n; el.innerHTML = icon(n); } };
  document.querySelectorAll("[data-icon]").forEach(e => setIcon(e, e.dataset.icon));

  // ---- playlist
  document.title = L.title; $("home-title").textContent = $("title").textContent = L.title; $("desc").textContent = L.description || "";
  const total = songs.reduce((a, s) => a + (info(s).dur || 0), 0);
  $("meta").textContent = `${songs.length} songs, ${Math.round(total / 60)} min`;
  const rows = songs.map((s, i) => {
    const li = document.createElement("li"), b = document.createElement("button"); b.className = "song";
    b.innerHTML = `<span class="n"><span class="num">${i + 1}</span><span class="eq"><i></i><i></i><i></i><i></i></span>${icon("play")}</span><span><b></b><small></small></span><time>${info(s).dur ? mmss(info(s).dur) : ""}</time>`;
    b.querySelector("b").textContent = s.title; b.querySelector("small").textContent = s.artist;
    b.addEventListener("click", () => i === cur && started ? toggle() : pick(i));
    li.append(b); $("list").append(li);
    return { b, bars: [...b.querySelectorAll(".eq i")], hover: b.querySelector("svg") };
  });

  // ---- playing
  let cur = 0, started = false, shuffle = false, repeat = 0, queue = [], past = [], seeking = false, vol = .8, muted = false, hold = null;
  try { const v = localStorage.getItem("vol"); if (v !== null && isFinite(+v)) vol = +v; } catch (e) {}

  const refill = () => { queue = songs.map((_, i) => i).filter(i => i !== cur); for (let i = queue.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[queue[i], queue[j]] = [queue[j], queue[i]]; } };
  function load(i) {
    cur = i; const s = songs[i], d = info(s).dur; audio.src = "songs/" + encodeURIComponent(s.file);
    Scene.load(s.file, s.label, d); applyVol(); hold = null;
    $("now-title").textContent = s.title; $("now-artist").textContent = s.artist; $("t1").textContent = mmss(d); position(0);
    rows.forEach((r, k) => { r.b.classList.toggle("on", k === i); k === i ? r.b.setAttribute("aria-current", "true") : r.b.removeAttribute("aria-current"); });
    if ("mediaSession" in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: L.title });
  }
  function start() { started = true; Scene.rec.started = true; const p = audio.play(); if (p) p.catch(e => { if (e.name !== "AbortError") { if (e.name !== "NotAllowedError") missing(); sync(); } }); }
  function pick(i) { if (i !== cur) past.push(cur); queue = queue.filter(q => q !== i); load(i); start(); }
  function toggle() { audio.paused ? start() : audio.pause(); }
  function next(auto) {
    if (auto && repeat === 2) { audio.currentTime = 0; return start(); }
    let n;
    if (shuffle) { if (!queue.length) { if (auto && !repeat) return finish(); refill(); } n = queue.shift(); }
    else { n = cur + 1; if (n >= songs.length) { if (auto && !repeat) return finish(); n = 0; } }
    past.push(cur); const go = auto || !audio.paused || started; load(n); if (go) start();
  }
  function finish() { load(shuffle ? cur : 0); started = false; Scene.rec.started = false; if (shuffle) refill(); sync(); }
  function prev() {
    if (audio.currentTime > 3 || (!past.length && cur === 0)) { audio.currentTime = 0; return; }
    const n = shuffle && past.length ? past.pop() : Math.max(0, cur - 1); if (shuffle) queue.unshift(cur); load(n); if (started) start();
  }
  function setShuffle() { shuffle = !shuffle; if (shuffle) refill(); past = []; for (const id of ["shuffle", "shuffle2"]) { $(id).classList.toggle("on", shuffle); $(id).setAttribute("aria-pressed", shuffle); } }
  function setRepeat() {
    repeat = (repeat + 1) % 3; const b = $("repeat"); b.classList.toggle("on", repeat > 0); b.setAttribute("aria-label", "Repeat: " + ["off", "playlist", "this song"][repeat]);
    b.innerHTML = icon("repeat"); if (repeat === 2) b.firstChild.insertAdjacentHTML("beforeend", '<path d="M5 4h1v3h-1zM4 5h1v1h-1z"/>');
  }
  function applyVol() { audio.volume = Math.min(1, vol * vol * (info(songs[cur]).gain || 1)); audio.muted = muted; $("vol").value = muted ? 0 : vol * 100; $("vol").style.setProperty("--v", (muted ? 0 : vol * 100) + "%"); setIcon($("mute"), muted || !vol ? "mute" : "vol"); $("mute").setAttribute("aria-label", muted ? "Unmute" : "Mute"); }
  const length = () => isFinite(audio.duration) && audio.duration ? audio.duration : info(songs[cur]).dur || 0;
  function position(t) { const d = length(), f = d ? Math.min(1, t / d) : 0; $("t0").textContent = mmss(t); $("pos").value = f * 1000; $("pos").style.setProperty("--v", f * 100 + "%"); $("pos").setAttribute("aria-valuetext", mmss(t) + " of " + mmss(d)); }
  function sync() { const on = !audio.paused; Scene.rec.playing = on; for (const id of ["play", "play2"]) { setIcon($(id), on ? "pause" : "play"); $(id).setAttribute("aria-label", on ? "Pause" : "Play"); } document.querySelectorAll(".song .n svg").forEach((s, i) => { const want = i === cur && on ? "pause" : "play"; if (s.dataset.i !== want) { s.dataset.i = want; s.innerHTML = icon(want).replace(/<\/?svg[^>]*>/g, ""); } }); }
  let toastT; function toast(m) { $("toast").textContent = m; $("toast").classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("show"), 7000); }
  const missing = () => toast("Can't find this song. Unzip the whole folder first, and keep the songs folder next to this page.");

  audio.addEventListener("play", sync); audio.addEventListener("pause", sync);
  audio.addEventListener("ended", () => next(true));
  audio.addEventListener("error", () => { if (started) missing(); sync(); });
  audio.addEventListener("loadedmetadata", () => { $("t1").textContent = mmss(audio.duration); Scene.rec.dur = audio.duration; });

  $("play").onclick = $("play2").onclick = toggle; $("next").onclick = () => next(false); $("prev").onclick = prev;
  $("shuffle").onclick = $("shuffle2").onclick = setShuffle; $("repeat").onclick = setRepeat;
  $("mute").onclick = () => { muted = !muted; if (!muted && !vol) vol = .5; applyVol(); };
  $("vol").oninput = e => { vol = e.target.value / 100; muted = false; applyVol(); try { localStorage.setItem("vol", vol); } catch (x) {} };
  $("pos").oninput = e => { seeking = true; position(e.target.value / 1000 * length()); };
  $("pos").onchange = e => { audio.currentTime = e.target.value / 1000 * length(); seeking = false; };

  // the four little bars follow the actual loudness of the song that's playing
  let shown = [1, 1, 1, 1];
  setInterval(() => {
    const t = audio.currentTime || 0; if (!seeking) position(t);
    if (!document.body.classList.contains("open")) return;
    rows[cur].bars.forEach((b, i) => { const lv = audio.paused ? 0 : Math.max(0, Math.min(1, (Scene.level(t - [.1, 0, .3, .2][i]) - .15) * (1.05 + .25 * Math.sin(t * (5 + i * 2.3) + i * 2)))); const want = 1 + Math.round(lv * 4); shown[i] += Math.sign(want - shown[i]); b.style.height = shown[i] * 4 + "px"; });
  }, 80);
  (function tick() { requestAnimationFrame(tick); Scene.rec.time = seeking ? $("pos").value / 1000 * length() : audio.currentTime || 0; })();

  // ---- opening the playlist
  function open(v) { document.body.classList.toggle("open", v); $("panel").inert = !v; $("open").setAttribute("aria-expanded", v); if (v) rows[cur].b.scrollIntoView({ block: "nearest" }), $("scroll").scrollTop = 0; else if ($("panel").contains(document.activeElement)) $("open").focus(); }
  const isOpen = () => document.body.classList.contains("open");
  $("open").onclick = () => open(!isOpen()); $("close").onclick = () => { open(false); $("open").focus(); };

  // ---- changing landscape: arrows, swipe, trackpad, keys
  $("left").onclick = () => Scene.turn(-1); $("right").onclick = () => Scene.turn(1);
  const stage = $("stage"); let down = null;
  stage.addEventListener("pointerdown", e => { if (!e.target.closest("button")) down = { x: e.clientX, y: e.clientY }; });
  stage.addEventListener("pointermove", e => { if (e.pointerType === "mouse") $("art").style.cursor = Scene.over(e.clientX, e.clientY) ? "pointer" : ""; if (down && Math.abs(e.clientX - down.x) > 46 && Math.abs(e.clientX - down.x) > Math.abs(e.clientY - down.y) * 1.3) { Scene.turn(e.clientX < down.x ? 1 : -1); down = null; } });
  addEventListener("pointerup", e => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && Scene.over(down.x, down.y)) toggle(); down = null; });
  addEventListener("pointercancel", () => down = null);
  let wx = 0, wt = 0, wlock = 0;
  stage.addEventListener("wheel", e => { e.preventDefault(); const n = performance.now(); if (n < wlock) { wlock = Math.max(wlock, n + 120); return; } if (n - wt > 200) wx = 0; wt = n; wx += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0; if (Math.abs(wx) > 70) { Scene.turn(wx > 0 ? 1 : -1); wx = 0; wlock = n + 700; } }, { passive: false });
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input")) return;
    if (e.key === " " && !e.target.matches("button")) { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowLeft") Scene.turn(-1); else if (e.key === "ArrowRight") Scene.turn(1);
    else if (e.key === "Escape" && isOpen()) open(false);
  });
  if ("mediaSession" in navigator) for (const [a, f] of [["play", start], ["pause", () => audio.pause()], ["nexttrack", () => next(false)], ["previoustrack", prev]]) try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {}

  load(0); sync();
})();
