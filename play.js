(() => {
  'use strict';
  const game = new Perestrojka.Game(DOS_BOARD);
  const byId = id => document.getElementById(id);
  const languageKey = 'perestrojka.language';
  let language = 'ru';
  try { if (localStorage.getItem(languageKey) === 'cs') language = 'cs'; } catch { /* Optional storage. */ }
  let words = Languages[language];
  const legend = byId('legend');
  let reading = null, resumeClips = [], resumeNotes = false;
  const ns = 'http://www.w3.org/2000/svg';
  const waterOption = byId('animate-water');
  const actorOption = byId('animate-actors');
  let animateWater = true;
  let animateActors = true;
  try {
    animateWater = localStorage.getItem('perestrojka.animateWater') !== 'false';
    animateActors = localStorage.getItem('perestrojka.animateActors') !== 'false';
  } catch { /* Optional storage. */ }
  function showMotionSetting(button, enabled, title, on, off) {
    button.textContent = enabled ? on : off;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-pressed', String(enabled));
  }
  function showMotionSettings() {
    showMotionSetting(waterOption, animateWater, words.animateWater, words.wavesOn, words.wavesOff);
    showMotionSetting(actorOption, animateActors, words.animateActors, words.actorsOn, words.actorsOff);
  }
  waterOption.onclick = () => {
    animateWater = !animateWater;
    try { localStorage.setItem('perestrojka.animateWater', String(animateWater)); } catch { /* Optional storage. */ }
    showMotionSettings();
    draw();
  };
  actorOption.onclick = () => {
    animateActors = !animateActors;
    try { localStorage.setItem('perestrojka.animateActors', String(animateActors)); } catch { /* Optional storage. */ }
    // Finish the current hop once when snapping to the destination.
    if (!animateActors && hop) {
      hop.landingAt = Math.min(hop.landingAt, playElapsed);
      landHop();
      hop = null;
    }
    showMotionSettings();
    draw();
  };
  byId('art').innerHTML = ART_DEFS;
  let tiles = [];
  let drawnLevel = 0, drawnGoal = -1;
  const coinId = level => level === 1 ? '#coin' : level === 2 ? '#coin-two' : '#coin-' + level;
  const colours = { zbozi: '#0000ff', devizy: '#ff0055', dan: '#ffaa55', avantura: '#aa0000' };
  function drawBoard() {
    byId('pads').replaceChildren();
    tiles = game.cells.map(({ x, y }, index) => {
      const tile = document.createElementNS(ns, 'g');
      tile.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      tile.innerHTML = '<ellipse fill="none" stroke="#55aaff" stroke-width=".8"/><use href="#leaf"/><use href="#orb"/>';
      byId('pads').append(tile);
      const [ring, leaf, item] = tile.children;
      // Vary the tilt slightly across the pond without drawing from the game's RNG.
      const leafAngle = ((index * 7 + Math.floor(index / game.columns) * 3) % 13) - 6;
      return { ring, leaf, item, leafAngle, wavePhase: x * .019 + y * .013, heave: 0 };
    });
    byId('goal').setAttribute('href', coinId(game.level));
    byId('coins').innerHTML = Array.from({length: game.level - 1}, (_, i) =>
      '<use href="' + coinId(i + 1) + '" x="' + (154 + (game.level - 2 - i) * 4) + '" y="11"/>').join('');
    drawnLevel = game.level;
    drawnGoal = -1;
    byId('level').textContent = game.level;
  }

  let audio, sound = true, hop = null;
  const stepVoices = new Set();
  let scheduledSteps = null;
  const { prelude, voice } = Perestrojka.captureTiming;
  const { waterTiming, waterBeat, enemySinkTiming } = Perestrojka;
  let sceneSource = null, sceneClip = null, soundingScene = null;
  let wall = performance.now(), finishTime = 0, lastPhase, lastLives = -1;
  let pauseAfterLoss = false, lastScore = -1, queuedDirection = null;
  let endStage = null, playElapsed = 0;
  const pollMs = .025087, drawPoseMs = 26977 * .00038821;
  const sampleAt = 300 * pollMs;
  const firstToneAt = sampleAt + 7701 * 1000 / 9322 + 1100 * pollMs + drawPoseMs;
  const secondToneAt = firstToneAt + 60 + 1100 * pollMs + drawPoseMs;
  const regularCycle = secondToneAt + 60 + drawPoseMs;
  const extraWait = 2000 * pollMs + 3400 * .00038821;
  let replayTime = 0, replayCycle = 0, lastReplayCue = -1;
  const lastPoses = new Map();
  const recording = byId('recording');
  // Duration of the bundled title WAV. Keep the title clock running when audio is unavailable.
  const introDuration = 158100 * 1000 / 9322;
  let introElapsed = 0, dismissKey = '';
  const effects = Object.fromEntries(['skok', 'zbozi', 'devizy', 'dan', 'dopadeni', 'konec-hry'].map(name =>
    [name, new Audio('zvuk/' + name + '.wav')]));
  function effect(name) {
    if (!sound || !effects[name]) return;
    const clip = effects[name];
    clip.currentTime = 0;
    clip.play().catch(() => {});
  }
  function stopEffects() {
    stopSteps();
    stopSceneAudio();
    for (const clip of Object.values(effects)) clip.pause();
  }
  function stopSceneAudio() {
    if (sceneSource) { sceneSource.stop(); sceneSource.disconnect(); sceneSource = null; }
    if (sceneClip === 'voice') effects.dopadeni.pause();
    sceneClip = null;
    soundingScene = null;
  }
  function speakerBuffer(duration, frequencyAt) {
    const rate = audio.sampleRate, count = Math.round(duration * rate / 1000);
    const buffer = audio.createBuffer(1, count, rate), data = buffer.getChannelData(0);
    let phase = 0, hz = 0, previous = -1;
    for (let i = 0; i < count; i++) {
      // Average four speaker levels per sample and keep the last divisor for sound(0..18).
      let level = 0;
      for (let sub = 0; sub < 4; sub++) {
        const frequency = frequencyAt((i + sub / 4) * duration / count);
        if (frequency !== previous) {
          if (frequency < 0) { hz = 0; phase = 0; }
          if (frequency > 18) hz = 1193181 / Math.floor(1193181 / frequency);
          previous = frequency;
        }
        phase = (phase + hz / (4 * rate)) % 1;
        if (hz) level += phase < .5 ? 1 : -1;
      }
      data[i] = level * .006 * Math.min(1, i / (.002 * rate), (count - 1 - i) / (.002 * rate));
    }
    return buffer;
  }
  function waterFrequency(scene, t) {
    if (t < scene.landing) return 200;
    const ringTime = t - scene.landing, beat = Math.floor(ringTime / waterBeat);
    const part = ringTime - beat * waterBeat;
    if (part >= waterTiming.sweep || beat >= 3) return -1;
    const i = Math.floor(part * 3450 / waterTiming.sweep);
    return i < 1950 ? 50 + i : (500 + i - 1950) * scene.multipliers[beat];
  }
  function syncSceneAudio() {
    const scene = game.water || game.capture || game.enemySink;
    if (!scene) { if (sceneClip) stopSceneAudio(); return; }
    let elapsed = scene.elapsed;
    let clip = null;
    if (game.enemySink) {
      if (game.time >= scene.scoreAt) {
        clip = 'enemyRipples';
        elapsed = game.time - scene.scoreAt;
      } else if (game.time >= scene.toneAt) {
        clip = 'enemyPrelude';
        elapsed = game.time - scene.toneAt;
      }
    } else if (game.water) {
      if (elapsed < scene.graveAt) clip = 'water';
    } else if (elapsed >= 0 && elapsed < prelude + voice) clip = elapsed < prelude ? 'prelude' : 'voice';
    if (!sound || (sceneClip === clip && soundingScene === scene)) return;
    stopSceneAudio();
    if (clip && clip !== 'voice') {
      if (audio?.state !== 'running') return;
      sceneSource = audio.createBufferSource();
      if (clip === 'enemyPrelude') {
        sceneSource.buffer = speakerBuffer(enemySinkTiming.prelude, t => {
          const i = Math.floor(t * 29850 / enemySinkTiming.prelude);
          return i < 19900 ? 20000 - 2 * (i % 9950) : 100 + 2 * (i - 19900);
        });
      } else if (clip === 'enemyRipples') {
        sceneSource.buffer = speakerBuffer(enemySinkTiming.ripples, t => {
          const i = Math.floor(t * 4000 / enemySinkTiming.ripples);
          return (1000 + i) * scene.multipliers[i < 2000 ? 0 : 1];
        });
      } else if (clip === 'water') sceneSource.buffer = speakerBuffer(scene.graveAt, t => waterFrequency(scene, t));
      else sceneSource.buffer = speakerBuffer(prelude, t => scene.frequencies[Math.floor(t * scene.frequencies.length / prelude)]);
      sceneSource.connect(audio.destination);
      sceneSource.start(0, elapsed / 1000);
    } else if (clip === 'voice') {
      effects.dopadeni.currentTime = (elapsed - prelude) / 1000;
      effects.dopadeni.play().catch(() => {});
    }
    sceneClip = clip;
    soundingScene = scene;
  }
  function stopSteps() {
    for (const osc of stepVoices) { osc.disconnect(); osc.stop(); }
    stepVoices.clear();
    scheduledSteps = null;
  }
  function syncSteps() {
    if (game.phase !== 'playing' || game.sampleRemaining || !sound || audio?.state !== 'running' ||
        scheduledSteps === game.enemyStepTimes) return;
    scheduledSteps = game.enemyStepTimes;
    const now = audio.currentTime;
    const { highMs, lowMs } = Perestrojka.enemyStep;
    for (const step of scheduledSteps) {
      const onset = now + (step - game.time) / 1000;
      const change = onset + highMs / 1000, end = change + lowMs / 1000;
      const start = Math.max(now, onset);
      if (end <= start) continue;
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(start < change ? 800 : 200, start);
      if (start < change) osc.frequency.setValueAtTime(200, change);
      const fade = Math.min(.002, (end - start) / 3);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(.025, start + fade);
      gain.gain.setValueAtTime(.025, end - fade);
      gain.gain.linearRampToValueAtTime(0, end);
      osc.connect(gain).connect(audio.destination);
      stepVoices.add(osc);
      osc.onended = () => { stepVoices.delete(osc); osc.disconnect(); gain.disconnect(); };
      osc.start(start);
      osc.stop(end);
    }
  }
  let introNeedsClick = false;

  function showIntroPrompt(needed) {
    introNeedsClick = needed;
    byId('intro-prompt').hidden = !needed;
    byId('title-screen').setAttribute('aria-label', needed ? words.song : words.name);
    byId('title-screen').disabled = !needed;
    byId('title-screen').title = needed ? words.song : '';
    if (game.phase === 'ready') byId('action').hidden = !needed;
  }
  function playIntro() {
    if (!sound || reading || game.phase !== 'ready' || document.hidden || recording.ended || !recording.paused) return;
    showIntroPrompt(false);
    recording.currentTime = introElapsed / 1000;
    recording.play().catch(error => {
      if (error.name === 'NotAllowedError' && game.phase === 'ready' && sound) showIntroPrompt(true);
    });
  }
  function unlockAudio() {
    if (!sound) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* The game also works without a sound device. */ }
  }
  function note(hz, seconds, delay = 0, endHz = hz) {
    if (!sound || audio?.state !== 'running') return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    const t = audio.currentTime + delay;
    osc.type = 'square';
    osc.frequency.setValueAtTime(hz, t);
    if (endHz !== hz) osc.frequency.linearRampToValueAtTime(endHz, t + seconds);
    gain.gain.setValueAtTime(.035, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + seconds);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + seconds);
  }
  function syncSound() {
    byId('sound').setAttribute('aria-pressed', String(sound));
    byId('sound').setAttribute('aria-label', sound ? words.mute : words.unmute);
    byId('sound').title = byId('sound').getAttribute('aria-label');
    byId('sound-line').setAttribute('d', sound ? 'M16 8q4 4 0 8m3-11q7 7 0 14' : 'm16 9 5 6m0-6-5 6');
  }
  byId('sound').onclick = () => {
    sync();
    sound = !sound;
    recording.muted = !sound;
    if (!sound) stopEffects();
    if (!sound && audio) audio.suspend().catch(() => {});
    if (game.phase === 'ready') {
      if (sound) playIntro();
      else { recording.pause(); showIntroPrompt(false); }
    } else if (sound) unlockAudio();
    syncSound();
  };
  syncSound();
  playIntro();

  const directions = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
  const hopDuration = 135;
  const waveDuration = 510;
  const settleDuration = 540;
  const landedAt = new WeakMap();
  const landingWaves = new Set();
  const surface = byId('water');
  const glints = byId('water-glints');
  const waveLayer = byId('landing-rings');

  function landHop() {
    if (!hop?.landingCell) return;
    const cell = hop.landingCell;
    if (!animateWater || cell !== game.cells[game.player] || cell.life <= 0 || game.water || game.capture) {
      hop.landingCell = null;
      return;
    }
    if (playElapsed < hop.landingAt) return;
    hop.landingCell = null;
    landedAt.set(cell, hop.landingAt);
    const radius = game.drawnRadius(cell, !animateWater);
    for (const delay of [0, 105]) {
      const start = hop.landingAt + delay;
      if (playElapsed >= start + waveDuration) continue;
      const ring = document.createElementNS(ns, 'ellipse');
      ring.setAttribute('cx', cell.x);
      ring.setAttribute('cy', cell.y);
      waveLayer.append(ring);
      landingWaves.add({ ring, radius, start, board: game.cells });
    }
  }

  function drawSurface() {
    // Each pattern wraps at its own tile width. Highlights drift over the longer swells.
    const seconds = animateWater ? playElapsed / 1000 : 0;
    surface.setAttribute('patternTransform', 'translate(' + ((seconds * 8) % 131) + ' ' + (1.9 * Math.sin(seconds * .85)) + ')');
    glints.setAttribute('patternTransform', 'translate(' + ((seconds * 14) % 157) + ' ' + (2.6 * Math.sin(seconds * 1.15)) + ')');
    landHop();
    for (const wave of landingWaves) {
      const t = (playElapsed - wave.start) / waveDuration;
      if (t >= 1 || !animateWater || wave.board !== game.cells || game.water || game.capture) {
        wave.ring.remove();
        landingWaves.delete(wave);
        continue;
      }
      const progress = Math.max(0, t);
      const radius = wave.radius + 1 + 12 * progress * (2 - progress);
      wave.ring.setAttribute('rx', radius);
      wave.ring.setAttribute('ry', radius * .53);
      wave.ring.setAttribute('opacity', .84 * Math.min(1, progress * 12) * (1 - progress));
    }
  }

  function position() {
    const cell = game.cells[game.player];
    const restY = cell.y - 5 + (game.water ? 0 : tiles[game.player]?.heave || 0);
    const [side, front] = directions[game.facing];
    if (!hop || game.water || !hop.smooth || !animateActors) return { x: cell.x, y: restY, side, front, stretch: 0, lift: 0 };
    const age = game.time + game.sampleElapsed - hop.time + (['won', 'cleared'].includes(game.phase) ? finishTime : 0);
    const t = Math.min(1, age / hopDuration);
    const progress = t * t * (3 - 2 * t);
    const arc = Math.sin(Math.PI * t) ** 2;
    const landing = age > hopDuration && age < hopDuration + 90
      ? Math.sin(Math.PI * (age - hopDuration) / 90) ** 2 : 0;
    return {
      x: hop.x + (cell.x - hop.x) * progress,
      y: hop.y + (restY - hop.y) * progress - 11 * arc,
      lift: hop.lift * (1 - progress) + 11 * arc,
      side: hop.side + (side - hop.side) * progress,
      front: hop.front + (front - hop.front) * progress,
      stretch: hop.stretch * (1 - progress) + arc * .17 - landing * .14
    };
  }

  function afterLoss() {
    stopSceneAudio();
    queuedDirection = null;
    if (game.phase === 'over') setEndStage('stats');
    else {
      game.retry();
      hop = null;
      if (pauseAfterLoss) game.pause();
      pauseAfterLoss = false;
    }
  }
  function sync(now = performance.now()) {
    const delta = Math.max(0, now - wall);
    wall = now;
    if (document.hidden || reading) return;
    if (endStage) {
      if (endStage === 'replay') advanceReplay(delta);
      return;
    }
    if (game.phase !== 'ready' && game.phase !== 'paused') playElapsed += delta;
    if (game.phase === 'ready') {
      if (sound && !recording.paused && !recording.error) introElapsed = recording.currentTime * 1000;
      else introElapsed += delta;
      if (recording.ended || introElapsed >= introDuration) showLegend('startup');
    } else if (['playing', 'captured', 'falling', 'cleared'].includes(game.phase)) {
      const changingLevel = game.phase === 'cleared';
      if (changingLevel) finishTime += delta;
      game.advance(delta, moveNow);
      if (changingLevel && game.phase !== 'cleared') {
        hop = null;
        if (pauseAfterLoss && game.phase === 'playing') { game.pause(); pauseAfterLoss = false; }
      }
      if (game.phase === 'captured' || game.phase === 'falling') {
        stopSteps();
        queuedDirection = null;
        syncSceneAudio();
      } else if (game.phase === 'lost' || game.phase === 'over') {
        afterLoss();
      } else if (game.phase === 'playing') {
        syncSceneAudio();
        if (!game.enemySink && !game.sampleRemaining && queuedDirection) {
          const direction = queuedDirection;
          queuedDirection = null;
          moveNow(direction);
        }
      }
    } else if (game.phase === 'won') {
      finishTime += delta;
      if (finishTime >= 300) setEndStage('stats');
    }
    syncSteps();
  }
  function jump(direction) {
    if (reading) return;
    sync();
    if (game.phase !== 'playing') return;
    if (game.enemySink) { queuedDirection ??= direction; return; }
    if (game.sampleRemaining) { queuedDirection = direction; return; }
    moveNow(direction);
  }
  function moveNow(direction) {
    landHop();
    const from = position();
    const lives = game.lives;
    if (!game.move(direction) || game.catchAt !== null) return;
    if (game.sampleRemaining || game.phase !== 'playing') stopSteps();
    const smooth = animateActors;
    hop = { ...from, smooth, time: game.time + game.sampleElapsed, landingAt: playElapsed + (smooth ? hopDuration : 0),
      landingCell: !animateWater || game.water || game.capture ? null : game.cells[game.player] };
    if (game.phase === 'captured') note(200, .00002);
    if (game.pickup) effect(game.pickup);
    if (game.ventureOutcome === 2) note(300, .24, 0, 15999);
    if (game.ventureOutcome === 3) {
      note(20000, .12, 0, 102);
      note(20000, .12, .12, 102);
      note(100, .12, .24, 19998);
    }
    if (game.ventureOutcome === 4) {
      note(800, .02);
      note(200, .04, .02);
    }
    if (game.lives > lives) [200, 1200, 500].forEach((hz, i) => note(hz, .025, i * .025));
    if (game.phase === 'won' || game.phase === 'cleared') {
      finishTime = 0;
      [500, 800, 1300].forEach((hz, i) => note(hz, .1, i / 10));
    } else if (game.phase === 'captured' || game.phase === 'falling') syncSceneAudio();
    else if (!game.pickup) effect('skok');
    draw();
  }
  function primary() {
    if (reading) return;
    sync();
    unlockAudio();
    switch (game.phase) {
      case 'ready': playIntro(); break;
      case 'playing': game.pause(); queuedDirection = null; stopEffects(); break;
      case 'paused': game.resume(); break;
      case 'over':
      case 'won':
        if (endStage === 'stats') setEndStage(game.score > HighScores.read()[9][1] ? 'name' : 'replay');
        else if (endStage === 'records') setEndStage('replay');
        else if (endStage === 'exit') location.reload();
        break;
    }
    draw();
  }

  const phases = {
    ready: ['song'], playing: ['pause'], paused: ['resume', 'pause'],
    cleared: [], captured: [], falling: [], lost: [], over: [], won: []
  };
  function showRecords(list = byId('records')) {
    const entries = HighScores.read();
    list.replaceChildren(...entries.map(([name, score]) => {
      const row = document.createElement('li');
      row.textContent = name.padEnd(8) + '  ' + score;
      return row;
    }));
    return entries;
  }
  const endScreens = {
    stats: ['next', 'records'], name: ['', 'recordName'], records: ['next', 'best'],
    replay: ['', 'condolences'], exit: ['launch', 'over']
  };
  function setEndStage(stage) {
    endStage = stage;
    if (stage === 'name') byId('record-name').value = '';
    if (stage === 'records') showRecords();
    if (stage === 'replay') {
      wall = performance.now();
      replayTime = -drawPoseMs;
      replayCycle = 0;
      lastReplayCue = -1;
      advanceReplay(0);
    }
    hud(true);
    if (stage === 'name') byId('record-name').focus();
    else if (stage === 'stats' || stage === 'records') byId('continue').focus();
  }
  // Offsets from the neutral 38 × 24 DAT sprite: body, eyes x/y, teeth x/y, left and right feet x/y.
  const neutral = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const bureaucratPoses = [neutral, [1, .5, -3, 1, 0, 1, 0, 1, 0], neutral,
    [.5, -1.5, 5, 0, 1, 0, 0, 1, 0], neutral, [-4, 3, 1, 1, 1, -4, -2, -3, 0],
    neutral, [5, -3, 1, -1, 1, 5, 0, 5, -2]];
  function drawBureaucratPose(id, phase, stride = 0, lean = 0) {
    const last = lastPoses.get(id);
    if (last && last.phase === phase && last.stride === stride && last.lean === lean) return;
    lastPoses.set(id, { phase, stride, lean });
    const frame = Math.floor(phase), progress = phase - frame;
    const from = bureaucratPoses[frame], to = bureaucratPoses[(frame + 1) % 8];
    const t = progress * progress * (3 - 2 * progress);
    // Ease the gaze into the gesture first. The torso follows in a shallow arc.
    // The envelope and its slope are both zero at each original DAT pose.
    const arc = 16 * progress ** 2 * (1 - progress) ** 2;
    const gaze = t + .17 * arc;
    const weight = t - .12 * arc;
    const offset = (i, blend = t) => from[i] + (to[i] - from[i]) * blend;
    const turn = arc * (to[1] - from[1]);
    function shift(part, x, y = 0) {
      byId(id + '-' + part).setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    }
    shift('body', offset(0, weight));
    shift('eyes', offset(1, gaze), offset(2, gaze) - .55 * arc);
    shift('teeth', offset(3, weight), offset(4, weight));
    // Pivot at the hips so the two black boot outlines keep their original shape.
    byId(id + '-foot-left').setAttribute('transform',
      'translate(' + offset(5) + ' ' + (offset(6) - 2 * Math.max(0, stride)) + ') rotate(' + (32 * stride) + ' 15 17)');
    byId(id + '-foot-right').setAttribute('transform',
      'translate(' + offset(7) + ' ' + (offset(8) - 2 * Math.max(0, -stride)) + ') rotate(' + (-32 * stride) + ' 22 17)');
    byId(id + '-torso').setAttribute('transform',
      'translate(0 ' + (-2.2 * stride * stride - 1.15 * arc) + ') rotate(' + (lean + 1.5 * turn) + ' 18.5 18)');
  }
  function replayPeriod() {
    return regularCycle + (replayCycle > 0 && replayCycle % 3 === 0 ? extraWait : 0);
  }
  function advanceReplay(delta) {
    replayTime += delta;
    while (replayTime >= replayPeriod()) {
      replayTime -= replayPeriod();
      replayCycle++;
    }
    const beat = replayTime >= secondToneAt ? 2 : replayTime >= firstToneAt ? 1 : 0;
    const nextPoseAt = [firstToneAt, secondToneAt, replayPeriod()][beat];
    // Completing level 25 passes the DOS attempt initializer before it enters the menu.
    const firstPose = game.phase === 'won' ? 0 : game.enemyPoses[0].next;
    const phase = firstPose + 3 * replayCycle + beat;
    const beatStart = [0, firstToneAt, secondToneAt][beat];
    const progress = Math.max(0, (replayTime - beatStart) / (nextPoseAt - beatStart));
    drawBureaucratPose('replay', animateActors ? (phase + progress) % 8 : 0);
    const cueAge = replayTime - [sampleAt, firstToneAt, secondToneAt][beat];
    const cue = 3 * replayCycle + beat;
    if (cueAge < 0 || cue === lastReplayCue) return;
    lastReplayCue = cue;
    if (beat === 0 && cueAge < 7701 * 1000 / 9322) effect('konec-hry');
    if (beat && cueAge < 60) { note(800, .02); note(200, .04, .02); }
  }
  function chooseReplay(again) {
    if (reading || endStage !== 'replay') return;
    stopEffects();
    if (!again) { setEndStage('exit'); return; }
    endStage = null;
    playElapsed = 0;
    wall = performance.now();
    hop = queuedDirection = null;
    pauseAfterLoss = false;
    game.newGame();
    game.start();
    draw();
  }
  byId('replay-yes').onclick = () => chooseReplay(true);
  byId('replay-no').onclick = () => chooseReplay(false);
  function saveRecord(name) {
    if (reading || endStage !== 'name') return;
    HighScores.save(name.replace(/\s/g, '').replace(/[A-Z]/g, c => c.toLowerCase()), game.score);
    setEndStage('records');
  }
  byId('record-form').onsubmit = event => {
    event.preventDefault();
    saveRecord(byId('record-name').value);
  };
  function hud(force = false) {
    const phaseKey = game.phase + (endStage || '');
    if (!force && lastPhase === phaseKey && lastLives === game.lives && lastScore === game.score) return;
    lastPhase = phaseKey;
    lastLives = game.lives;
    lastScore = game.score;
    const [actionKey, titleKey] = endStage ? endScreens[endStage] : phases[game.phase];
    const action = words[actionKey] || '', title = words[titleKey] || '';
    byId('title-screen').hidden = game.phase !== 'ready';
    byId('score').textContent = String(game.score);
    byId('lives').innerHTML = Array.from({ length: Math.max(0, game.lives - 1) }, (_, i) =>
      '<use href="#ally" x="' + (344 + i * 20) + '" y="10"/>'
    ).join('');
    byId('lives').setAttribute('aria-label', words.lives(game.lives));
    byId('action').hidden = !action || !!title || (game.phase === 'ready' && !introNeedsClick);
    byId('action').title = action + (game.phase === 'playing' ? ' (Esc)' : ' (Enter)');
    byId('action').setAttribute('aria-label', action);
    byId('action-glyph').setAttribute('d', game.phase === 'playing' ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'm8 5 11 7-11 7z');
    const overlay = byId('overlay');
    overlay.hidden = !title;
    if (endStage) overlay.dataset.stage = endStage;
    else delete overlay.dataset.stage;
    byId('results').hidden = !endStage;
    byId('statistics').hidden = endStage !== 'stats';
    byId('record-form').hidden = endStage !== 'name';
    byId('records').hidden = endStage !== 'records';
    byId('replay-choice').hidden = endStage !== 'replay';
    byId('continue').hidden = !action;
    if (endStage === 'stats') {
      const secs = Math.floor(playElapsed / 1000);
      const clock = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60]
        .map(n => String(n).padStart(2, '0')).join(':');
      byId('final-score').textContent = words.result(game.level, game.score);
      byId('final-time').textContent = words.duration + ' ' + clock;
      byId('final-stats').textContent = words.stats(game.stats);
    }
    if (title) {
      byId('message').textContent = title;
      byId('continue').textContent = action;
    }
    byId('status').textContent = title || (game.phase === 'lost' ? words.lost : '');
  }

  function draw() {
    drawSurface();
    const fall = game.water;
    const sink = game.enemySink;
    const enemyRipples = sink && game.time >= sink.scoreAt;
    const rings = byId('water-rings');
    const inWater = fall && fall.elapsed >= fall.landing;
    const grave = fall ? fall.elapsed >= fall.graveAt : game.capture && game.capture.elapsed >= prelude + voice;
    rings.setAttribute('visibility', (inWater && !grave) || enemyRipples ? 'visible' : 'hidden');
    if ((inWater && !grave) || enemyRipples) {
      const {x, y} = game.cells[enemyRipples ? sink.index : game.player];
      rings.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      Array.from(rings.children).forEach((ring, i) => {
        const age = enemyRipples ? (i < 2 ? game.time - sink.scoreAt : -1) : fall.elapsed - fall.landing - i * waterBeat;
        ring.style.display = age >= 0 ? '' : 'none';
        ring.setAttribute('opacity', animateWater ? Math.min(1, .6 + Math.max(0, age) / 20) : 1);
      });
    }
    if (drawnLevel !== game.level) drawBoard();
    if (drawnGoal !== game.goal) {
      drawnGoal = game.goal;
      const dest = game.cells[game.goal];
      byId('goal').setAttribute('transform', 'translate(' + dest.x + ' ' + (dest.y - 5) + ')');
      const corner = (game.goal < game.columns ? 0 : 2) + (game.goal % game.columns ? 1 : 0);
      byId('pond').setAttribute('aria-label', words.board(game.level, words.corners[corner]));
    }
    hud();
    game.cells.forEach((cell, index) => {
      const tile = tiles[index];
      const { leaf, ring, item, leafAngle } = tile;
      // The DOS erase is on the working page until 22E1 copies it after the reward.
      const waiting = sink?.index === index && !enemyRipples;
      const aboveWater = waiting || cell.life > 0;
      leaf.parentNode.style.visibility = (grave || inWater) && index === game.player ? 'hidden' : '';
      item.style.display = cell.item && aboveWater ? '' : 'none';
      if (cell.item) item.style.color = colours[cell.item];
      leaf.style.display = aboveWater ? '' : 'none';
      tile.heave = 0;
      if (aboveWater) {
        const radius = waiting ? 10 + Math.floor((game.radius - 8) / cell.maxLife) : game.drawnRadius(cell, !animateWater);
        let tilt = leafAngle;
        if (animateWater) {
          const phase = playElapsed * .00185 - tile.wavePhase;
          const t = (playElapsed - (landedAt.get(cell) ?? -Infinity)) / settleDuration;
          const recoil = t < 1 ? Math.sin(2 * Math.PI * t) * (1 - t) ** 1.5 : 0;
          tile.heave = (3.2 * Math.sin(phase) + 9 * recoil) * radius / game.radius;
          tilt += 4.5 * Math.cos(phase) + 7 * recoil;
        }
        leaf.setAttribute('transform', 'translate(0 ' + tile.heave + ') scale(' + radius / 35 + ') rotate(' + tilt + ')');
        if (cell.item) item.setAttribute('y', tile.heave);
      } else landedAt.delete(cell);
      if (index === game.goal) byId('goal').setAttribute('y', tile.heave);
      const age = (game.time - cell.sank) / 410;
      const visible = sink?.index !== index && cell.life <= 0 && age >= 0 && age < 1 && animateWater;
      ring.style.display = visible ? '' : 'none';
      if (visible) {
        ring.setAttribute('rx', 12 + age * 12);
        ring.setAttribute('ry', 6 + age * 6);
        ring.setAttribute('opacity', (1 - age) * .75);
      }
    });
    game.enemies.forEach((enemy, slot) => {
      const actor = byId('enemies').children[slot];
      actor.setAttribute('visibility', enemy && !(grave && slot === game.capture?.slot) ? 'visible' : 'hidden');
      if (!enemy) return;
      const start = game.cells[enemy.from], end = game.cells[enemy.index];
      const age = game.time - enemy.moved;
      const smooth = animateActors;
      let t = smooth ? Math.max(0, Math.min(1, age / hopDuration)) : Number(age >= 0);
      if (game.capture?.slot === slot) t = 1;
      else if (enemy.turnStart !== undefined && smooth)
        t = Math.min(1, Math.max(0, (game.time - enemy.turnStart) / (enemy.moved - enemy.turnStart)));
      const progress = t * t * (3 - 2 * t);
      const stepping = smooth && enemy.from !== enemy.index && t > 0 && t < 1;
      const swing = stepping ? Math.sin(Math.PI * t) ** 2 : 0;
      const leadingFoot = ((enemy.from % game.columns + Math.floor(enemy.from / game.columns) + slot) % 2) ? 1 : -1;
      actor.setAttribute('transform', 'translate(' + (start.x + (end.x - start.x) * progress) + ' ' + (start.y + (end.y - start.y) * progress) + ')');
      actor.setAttribute('y', -19 + tiles[enemy.from].heave * (1 - progress) + tiles[enemy.index].heave * progress);
      drawBureaucratPose('enemy-' + slot, game.drawnEnemyPose(slot, !smooth || !!game.capture),
        swing * leadingFoot, swing * (Math.sign(end.x - start.x) * 7 + leadingFoot * 2));
    });
    const pos = position();
    const face = Math.min(1, 1 + pos.front);
    const spread = 4 - .7 * Math.abs(pos.side);
    byId('left-eye').setAttribute('transform', 'translate(' + (1.3 * pos.side - spread) + ' -4.8)');
    byId('right-eye').setAttribute('transform', 'translate(' + (1.3 * pos.side + spread) + ' -4.8)');
    byId('muzzle').setAttribute('transform', 'translate(' + (5.5 * pos.side) + ' ' + (-2 + pos.front * 1.8) + ') scale(' + face + ')');
    byId('seam').setAttribute('opacity', 1 - face);
    byId('legs').setAttribute('transform', 'scale(1 ' + (1 + Math.max(0, pos.stretch) * 1.9) + ')');
    const bodyY = pos.y - Math.min(0, pos.stretch) * 8.7; // Keep the soles planted during landing.
    byId('actor').setAttribute('transform', 'translate(' + pos.x + ' ' + bodyY + ') scale(' + 1 / (1 + pos.stretch) + ' ' + (1 + pos.stretch) + ')');
    const attacker = game.enemies[game.catchSlot];
    const covered = attacker?.index === game.player && game.time >= attacker.moved;
    const actorVisibility = inWater || game.capture || covered ? 'hidden' : 'visible';
    byId('actor').setAttribute('visibility', actorVisibility);
    const shadow = byId('actor-shadow');
    shadow.setAttribute('visibility', actorVisibility);
    shadow.setAttribute('transform', 'translate(' + (pos.x + 1.5) + ' ' + (pos.y + pos.lift + 8.3) + ') scale(' + 1 / (1 + pos.lift * .027) + ')');
    shadow.setAttribute('opacity', 1 / (1 + pos.lift * .055));
    byId('grave').setAttribute('visibility', grave ? 'visible' : 'hidden');
    if (grave) {
      const {x, y} = game.cells[game.player];
      byId('grave').setAttribute('transform', 'translate(' + (x + 1) + ' ' + (y + 1) + ')');
    }
  }
  function frame() {
    if (reading) { requestAnimationFrame(frame); return; }
    const previous = game.phase;
    sync();
    if (previous !== game.phase || game.phase === 'playing' || game.phase === 'captured' || game.phase === 'falling' || game.phase === 'cleared' ||
        (!endStage && (game.phase === 'over' || game.phase === 'won'))) draw();
    requestAnimationFrame(frame);
  }
  const arrows = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' };
  const startupKey = key => key.length === 1 ||
    /^(Enter|Escape|Backspace|Arrow(Up|Right|Down|Left)|Home|End|Insert|Delete|PageUp|PageDown|F([1-9]|1[0-2]))$/.test(key);
  document.addEventListener('keyup', event => { if (event.key === dismissKey) dismissKey = ''; });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.repeat && event.key === dismissKey) { event.preventDefault(); return; }
    if (reading === 'startup' && startupKey(event.key)) {
      if (event.target.closest('[data-language]') && ['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      if (!event.repeat) { dismissKey = event.key; closeLegend(); }
      return;
    }
    if (event.key === 'F1') {
      event.preventDefault();
      if (!event.repeat) { if (reading) closeLegend(); else openHelp(); }
      return;
    }
    if (reading) return;
    if (endStage) {
      if (event.target.closest('button') && event.target !== byId('continue') && ['Enter', ' '].includes(event.key)) {
        if (event.repeat) event.preventDefault();
        return;
      }
      if (endStage === 'name' && (event.key === 'Escape' ||
          (event.key === 'Enter' && event.target === byId('record-name')))) {
        event.preventDefault();
        if (!event.repeat) {
          dismissKey = event.key;
          saveRecord(event.key === 'Escape' ? '' : byId('record-name').value);
        }
      } else if (['stats', 'records'].includes(endStage) && startupKey(event.key)) {
        event.preventDefault();
        if (!event.repeat) { dismissKey = event.key; primary(); }
      } else if (endStage === 'replay' && ['1', '0'].includes(event.key)) {
        event.preventDefault();
        if (!event.repeat && effects['konec-hry'].paused) {
          dismissKey = event.key;
          chooseReplay(event.key === '1');
        }
      }
      return;
    }
    if (game.phase === 'over' || game.phase === 'won') return;
    if (event.target.closest('input, form, summary')) return;
    if (game.phase === 'ready' && startupKey(event.key)) {
      if (event.target.closest('button') && ['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      if (introNeedsClick && !event.repeat) playIntro();
      return;
    }
    if (Object.hasOwn(arrows, event.key)) {
      event.preventDefault();
      unlockAudio();
      jump(arrows[event.key]);
    } else if (event.key === 'Escape' && ['playing', 'paused'].includes(game.phase)) {
      event.preventDefault();
      if (!event.repeat) primary();
    } else if (event.key === 'Enter' && !event.target.closest('button')) {
      event.preventDefault();
      if (!event.repeat && game.phase !== 'playing') primary();
    }
  });
  let holdDelay, holdRepeat;
  function stopHold() { clearTimeout(holdDelay); clearInterval(holdRepeat); }
  for (const button of document.querySelectorAll('[data-dir]')) {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (game.phase === 'ready') { if (introNeedsClick) playIntro(); return; }
      stopHold();
      button.setPointerCapture(event.pointerId);
      unlockAudio();
      jump(button.dataset.dir);
      holdDelay = setTimeout(() => { holdRepeat = setInterval(() => jump(button.dataset.dir), 95); }, 400);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, stopHold);
    button.addEventListener('click', event => { if (!event.detail) { unlockAudio(); jump(button.dataset.dir); } });
  }
  function leave() {
    sync();
    game.pause();
    if (game.phase === 'falling' || game.phase === 'captured' || game.phase === 'cleared') pauseAfterLoss = true;
    queuedDirection = null;
    stopEffects();
    stopHold();
    draw();
  }
  window.addEventListener('blur', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { leave(); recording.pause(); }
    else if (game.phase === 'ready') playIntro();
    wall = performance.now();
  });
  byId('title-screen').onclick = playIntro;
  byId('action').onclick = byId('continue').onclick = primary;
  function openHelp() {
    sync();
    showLegend('help');
  }
  recording.addEventListener('ended', () => {
    if (game.phase === 'ready' && !document.hidden) showLegend('startup');
  });
  function showLegend(mode) {
    if (reading) return;
    stopSteps();
    stopSceneAudio();
    stopHold();
    reading = mode;
    legend.dataset.mode = mode;
    byId('legend-close').dataset.text = mode === 'startup' ? 'play' : 'back';
    byId('legend-close').textContent = words[byId('legend-close').dataset.text];
    byId('startup-scores').hidden = mode !== 'startup';
    if (mode === 'startup') {
      recording.pause();
      showIntroPrompt(false);
      showRecords(byId('startup-records'));
    }
    resumeClips = [recording, ...Object.values(effects)].filter(clip => !clip.paused && !clip.ended);
    for (const clip of resumeClips) clip.pause();
    resumeNotes = audio?.state === 'running';
    if (resumeNotes) audio.suspend().catch(() => {});
    legend.showModal();
  }
  byId('help').onclick = openHelp;
  function closeLegend() {
    if (!reading) return;
    legend.close();
    wall = performance.now();
    const startup = reading === 'startup';
    reading = null;
    if (startup) {
      game.start();
      unlockAudio();
    } else if (sound && !document.hidden && game.phase !== 'paused') {
      for (const clip of resumeClips) clip.play().catch(() => {});
      if (resumeNotes) unlockAudio();
    }
    resumeClips = [];
    draw();
  }
  byId('legend-close').onclick = closeLegend;
  legend.addEventListener('cancel', event => { event.preventDefault(); closeLegend(); });
  function applyLanguage() {
    words = Languages[language];
    document.documentElement.lang = language;
    document.title = words.name;
    document.querySelector('main').setAttribute('aria-label', words.name);
    for (const node of document.querySelectorAll('[data-text]')) node.textContent = words[node.dataset.text];
    for (const button of document.querySelectorAll('[data-language]')) {
      button.lang = language === 'ru' ? 'cs' : 'ru';
      button.textContent = language === 'ru' ? 'Čeština' : 'Русский';
    }
    byId('help').title = words.help + ' (F1)';
    document.querySelector('.dpad').setAttribute('aria-label', words.directions);
    for (const node of document.querySelectorAll('[data-dir]')) node.setAttribute('aria-label', words[node.dataset.dir]);
    showIntroPrompt(introNeedsClick);
    showMotionSettings();
    syncSound();
    drawnGoal = -1;
    hud(true);
    draw();
  }
  for (const button of document.querySelectorAll('[data-language]')) button.onclick = () => {
    language = language === 'ru' ? 'cs' : 'ru';
    try { localStorage.setItem(languageKey, language); } catch { /* Keep this session's selection. */ }
    applyLanguage();
  };
  applyLanguage();
  requestAnimationFrame(frame);
})();
