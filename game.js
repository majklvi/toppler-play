// Logical time is measured in milliseconds of active play. A scan visits each
// cell in DOS order, starting at the bottom left. Rendering has its own clock.
const Perestrojka = (() => {
  const lastLevel = 25;
  const scanMs = 275;
  const enemyStep = { highMs: 20, lowMs: 40 };
  const standingPoseMs = 210;
  const captureTiming = { prelude: 439, voice: 28 * 256 * 1000 / 9322, grave: 2000 };
  // Recorded sinking leaf: frames 2204..2391. Distribute the unmeasured work
  // evenly across the three rings after reserving the explicit DOS delays.
  const waterTiming = { landing: 16, sweep: (2668 - 2000) / 3 - 30, rest: 30, grave: 2000 };
  const waterBeat = waterTiming.sweep + waterTiming.rest;
  // The DOS sample player consumes complete blocks of 256 PIT-driven samples.
  const sampleLengths = { zbozi: 2470, devizy: 4577, dan: 3560 };
  const steps = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] };

  // 16-bit guest instruction counts, averaged over eight alignments. See analyza/ovladac-bgi.md.
  const firstRadius = 10;
  const eraseSteps = [2163, 2322, 2484, 2650, 2820, 2995, 3173, 3355, 3541, 3732, 3926,
    4124, 4326, 4533, 4743, 4957, 5175, 5398, 5624, 5854, 6088, 6327, 6569, 6815, 7065, 7320];
  const ellipseSteps = [14398, 15486, 16606, 18782, 19878, 21002, 22098, 23208, 24295, 25420,
    26531, 28709, 29803, 30937, 32044, 33155, 35338, 35379, 37570, 38682, 39800, 40906, 42038,
    43145, 44265, 45360];
  const msPerStep = .00038821;
  const ellipseMs = radius => ellipseSteps[radius - firstRadius] * msPerStep;
  // 04E5:3490 clears a 49 x 41 area until the leaf is wider than the actor threshold.
  const enemyEraseMs = radius => (radius <= 24 ? 4108 : eraseSteps[radius - firstRadius]) * msPerStep;
  const timing = { tail: 13.57, visit: .12, sprite: 4.30, splash: 65.02,
    emerge: 16.88, orb: 1.5, fiscalCheck: .04 };
  // Keep the existing field-work estimate; the score separates the two groups.
  const enemySinkTiming = { prelude: timing.splash * (3 * 9950 / 4000), ripples: timing.splash };
  const dosRadius = (radius, life, maxLife) =>
    Math.min(radius, 10 + Math.floor((radius - 8) * Math.max(0, life) / maxLife));
  function smallerLeafRadius(radius, cell) {
    const next = dosRadius(radius, cell.life - 1, cell.maxLife);
    return next < dosRadius(radius, cell.life, cell.maxLife) ? next : 0;
  }

  function shuffleBoard(level, columns, rows, radius, timeByte, rand) {
    const roll = () => timeByte() + rand() % 100;
    const opening = [1, 2, columns, columns + 1, columns * 2];
    const left = radius * 2;
    const bottom = Math.floor(349 - left * .775);
    const top = Math.floor(24 + left * .775);
    const dx = Math.floor((639 - 2 * left) / (columns - 1));
    const dy = Math.floor((bottom - top) / (rows - 1));
    const cells = Array.from({ length: columns * rows }, (_, index) => {
      const col = index % columns, row = Math.floor(index / columns);
      const x = left + dx * col;
      const y = bottom - dy * row;
      let item = null;
      if (level >= 2) {
        const goods = roll() % 50 < level;
        const currency = roll() % 190 < level;
        if (goods) item = 'zbozi';
        else if (currency) item = 'devizy';
      }
      return { x, y, item, life: 100, maxLife: 100, submerged: -10 };
    });
    for (let index = 1; index < cells.length; index++) {
      let submerged = -1 - (roll() % (30 - Math.floor(level / 2)));
      const maxLife = 5 + (roll() % (30 - level));
      let life = (rand() % timeByte()) % 2 ? maxLife : submerged;
      if (opening.includes(index)) {
        life = maxLife;
        submerged = Math.trunc(submerged / 4);
      }
      if (index < cells.length - 1) Object.assign(cells[index], { life, maxLife, submerged });
    }
    return cells;
  }

  class Game {
    constructor(reference, random = Math.random) {
      this.reference = reference;
      this.random = random;
      this.randState = 1;
      this.referenceTimes = reference.scanFrames.map(frame => frame * 1000 / reference.fps);
      this.newGame();
    }

    newGame() {
      this.lives = 3;
      this.score = 0;
      this.level = 1;
      this.nextLife = 10000;
      this.stats = { goods: 0, currency: 0, taxes: 0, drownedEnemies: 0, ventures: [0, 0, 0, 0, 0],
        goodsPlaced: 0, currencyPlaced: 0, venturesPlaced: 0 };
      this.prepare();
      this.phase = 'ready';
    }

    prepare(recorded = false) {
      this.columns = Math.min(14, this.level + 6);
      this.rows = 1 + Math.floor((this.columns - 1) * 350 / 640);
      this.goal = this.columns * this.rows - 1;
      this.radius = Math.floor(639 / (this.columns - 1) / 3);
      this.eraseMs = eraseSteps[this.radius - firstRadius] * msPerStep;
      const layout = recorded ? this.reference.cells : shuffleBoard(this.level, this.columns, this.rows, this.radius,
        () => this.clockByte(), () => this.rand15());
      this.recorded = recorded;
      this.enemies = [null, null];
      this.scanUsesWork = this.usesWorkClock();
      this.scanEndSlot = 0;
      this.fixedOffsetMs = 0;
      this.visitOffsets = new Float64Array(layout.length);
      this.scanMs = 0;
      if (!this.scanUsesWork) {
        const [fast, slow] = this.level === 1 ? [25550, 31019] : [28436, 31533];
        this.scanMs = (fast + this.random() * (slow - fast)) / 98;
      }
      this.fixedScanMs = this.scanMs;
      this.cells = layout.map(cell => ({ ...cell, changed: 0, duration: 0, born: -Infinity, sank: -Infinity }));
      this.scanEnd = this.scanUsesWork ? 0 : this.slotTime(0);
      this.cells.forEach((cell, index) => {
        cell.duration = this.scanUsesWork ? Infinity : this.slotTime(index);
        cell.progress = 0;
        if (cell.item === 'zbozi') this.stats.goodsPlaced++;
        if (cell.item === 'devizy') this.stats.currencyPlaced++;
      });
      this.time = 0;
      this.nextSlot = 0;
      this.player = 0;
      this.facing = 'up';
      this.pickup = null;
      this.ventureOutcome = null;
      this.sampleRemaining = 0;
      this.sampleElapsed = 0;
      this.death = null;
      this.enemyPoses = [0, 1].map(frame => ({ next: frame, draws: [{ start: 0, at: 0, end: 0, from: frame, frame }] }));
      this.enemyStepTimes = [];
      this.catchAt = null;
      this.catchSlot = null;
      this.dodgeDirection = null;
      this.capture = null;
      this.water = null;
      this.enemySink = null;
      this.venture = null;
      this.enemyHomes = [this.goal, this.columns - 1];
      if (this.level >= 2) {
        this.enemyHomes[1] = [this.goal - this.columns + 1, this.goal, this.columns - 1][this.clockByte() % 3];
        if (this.score > 1000 * (this.level - 1) && this.clockByte() % 4) this.toggleEnemy(0);
        if (this.level >= 15) this.toggleEnemy(1);
        if (this.level >= 5 && this.clockByte() % 3 === 0) {
          let index = 8 + this.clockByte() % (this.cells.length - 10);
          while (index < this.cells.length && this.cells[index].item) index++;
          if (index < this.cells.length) this.placeVenture(index);
        }
      }
      this.phase = 'playing';
    }

    start() {
      if (this.phase === 'ready') this.phase = 'playing';
    }

    retry() {
      if (this.phase === 'lost') this.prepare();
    }

    pause() {
      if (this.phase === 'playing') this.phase = 'paused';
    }

    resume() {
      if (this.phase === 'paused') this.phase = 'playing';
    }

    drown(cause = 'water') {
      this.death = cause;
      this.lives--;
      this.phase = this.lives ? 'lost' : 'over';
    }

    startWater(source) {
      const landing = source === 'leaf' ? 0 : waterTiming.landing;
      this.water = { source, elapsed: 0, landing, graveAt: landing + 3 * waterBeat,
        multipliers: Array.from({length: 3}, () => 1 + this.rand15() % 3) };
      this.death = source === 'venture' ? 'venture' : 'water';
      this.phase = 'falling';
    }

    advanceWater(delta) {
      this.water.elapsed += delta;
      if (this.water.elapsed >= this.water.graveAt + waterTiming.grave) this.drown(this.death);
    }

    startCapture(slot, source) {
      // 04E5:3B6C / 3B94 consume the game's rand() state even with sound muted.
      const frequencies = new Uint16Array(19980);
      for (let i = 0; i < 9990; i++) frequencies[i] = (this.rand15() % 5) * (10 + i);
      for (let i = 0; i < 9990; i++) frequencies[9990 + i] = (this.rand15() % 3) * (10000 - i);
      this.capture = { slot, source, frequencies, elapsed: -this.sampleRemaining };
      this.sampleRemaining = 0;
      this.death = 'caught';
      this.phase = 'captured';
    }

    advanceCapture(delta) {
      this.capture.elapsed += delta;
      if (this.capture.elapsed >= captureTiming.prelude + captureTiming.voice + captureTiming.grave) {
        this.drown('caught');
      }
    }

    move(direction) {
      if (this.phase !== 'playing' || this.enemySink || this.sampleRemaining > 0 || !Object.hasOwn(steps, direction)) return false;
      const [dx, dy] = steps[direction];
      const x = this.player % this.columns + dx;
      const y = Math.floor(this.player / this.columns) + dy;
      if (x < 0 || y < 0 || x >= this.columns || y >= this.rows) return false;
      // IRQ1 latches one legal arrow. 398F processes it after both step tones.
      if (this.catchAt !== null) {
        if (this.dodgeDirection !== null) return false;
        this.dodgeDirection = direction;
        return true;
      }
      this.player = y * this.columns + x;
      this.facing = direction;
      this.pickup = null;
      this.ventureOutcome = null;
      const cell = this.cells[this.player];
      if (cell.life < 1) this.startWater('jump');
      else {
        this.collect(cell);
        if (this.phase !== 'playing') return true;
        if (this.score >= this.nextLife) {
          this.nextLife = this.nextLife * 2 + 10000;
          this.lives = Math.min(6, this.lives + 1);
        }
        if (this.player === this.goal) {
          this.score += 100 * (this.columns - 1);
          this.phase = this.level < lastLevel ? 'cleared' : 'won';
          this.transitionMs = 300;
        } else {
          const slot = this.enemies.findIndex(e => e?.index === this.player);
          if (slot !== -1) this.startCapture(slot, 'player');
        }
      }
      return true;
    }

    clockByte() { return 1 + Math.floor(this.random() * 100); }

    rand15() {
      this.randState = (Math.imul(this.randState, 0x015a4e35) + 1) >>> 0;
      return (this.randState >>> 16) & 0x7fff;
    }

    toggleEnemy(slot) {
      if (this.enemies[slot]) { this.retireEnemy(slot); return; }
      const index = slot === 0 ? this.goal : this.enemyHomes[1];
      this.enemies[slot] = { index, from: index, moved: this.time };
      const pose = this.enemyPoses[slot];
      pose.draws = [{ start: this.time, at: this.time, end: this.time, from: pose.next, frame: pose.next }];
      const cell = this.cells[index];
      cell.life = cell.maxLife;
    }

    retireEnemy(slot) {
      if (slot === 0) this.enemyHomes[0] = this.goal;
      this.enemies[slot] = null;
    }

    startEnemySink(index, slot) {
      const toneAt = this.time + this.eraseMs;
      const scoreAt = toneAt + enemySinkTiming.prelude;
      const finishAt = scoreAt + enemySinkTiming.ripples;
      this.enemySink = { index, slot, toneAt, scoreAt, finishAt, multipliers: null };
      if (!this.scanUsesWork) {
        this.fixedOffsetMs += finishAt - this.time;
        this.scanEnd += finishAt - this.time;
      } else {
        // A venture can add an enemy after this scan's work was estimated.
        const next = this.nextSlot === this.scanEndSlot ? this.scanEnd :
          this.scanEpoch + this.visitOffsets[this.nextSlot % this.cells.length];
        const extra = Math.max(0, finishAt - next);
        this.scanEpoch += extra;
        this.scanEnd += extra;
      }
    }

    advanceEnemySink(end) {
      const scene = this.enemySink;
      if (end < scene.scoreAt) return;
      if (!scene.multipliers) {
        this.score += 1000;
        this.stats.drownedEnemies++;
        this.retireEnemy(scene.slot);
        scene.multipliers = [1 + this.rand15() % 2, 1 + this.rand15() % 3];
      }
      if (end < scene.finishAt) return;
      this.time = scene.finishAt;
      this.placeVenture(scene.index);
      this.enemySink = null;
      if (this.level >= 10) this.fiscalEvent();
    }

    drawnEnemyPose(slot, instant = false, time = this.time) {
      const draws = this.enemyPoses[slot].draws;
      const draw = draws.findLast(event => (instant ? event.at : event.start) <= time) || draws[0];
      if (instant || time >= draw.end) return draw.frame;
      const t = Math.max(0, (time - draw.start) / (draw.end - draw.start));
      const distance = (draw.frame - draw.from + 8) % 8;
      return (draw.from + distance * t) % 8;
    }

    redrawEnemy(slot, at, start = at, end = at + standingPoseMs) {
      const pose = this.enemyPoses[slot];
      const from = this.drawnEnemyPose(slot, false, start);
      // The second actor can be scheduled ahead of the current simulation time.
      while (pose.draws.length > 1 && pose.draws[1].at <= this.time) pose.draws.shift();
      pose.draws.push({ start, at, end, from, frame: pose.next });
      pose.next = (pose.next + 1) % 8;
    }

    placeVenture(index) {
      this.stats.venturesPlaced++;
      if (this.venture !== null) {
        const old = this.cells[this.venture];
        old.item = old.coveredItem;
      }
      this.venture = index;
      const cell = this.cells[index];
      cell.coveredItem = cell.item;
      cell.item = 'avantura';
      cell.life = cell.maxLife;
    }

    collect(cell) {
      this.pickup = cell.item;
      if (cell.item === 'avantura' && cell.coveredItem === 'zbozi') {
        this.pickup = 'zbozi';
        cell.coveredItem = null;
      } else if (cell.item === 'avantura') {
        cell.item = cell.coveredItem ?? null;
        this.venture = null;
      } else if (cell.item === 'dan' && cell.goodsUnderTax) {
        this.pickup = 'zbozi';
        cell.goodsUnderTax = false;
      } else cell.item = null;
      const length = sampleLengths[this.pickup];
      if (length) this.sampleRemaining = Math.floor(length / 256) * 256 * 1000 / 9322;
      switch (this.pickup) {
        case 'zbozi': this.score += 50 * this.level; this.stats.goods++; break;
        case 'devizy': this.score += 1000 * this.level; this.stats.currency++; break;
        case 'dan': this.score = Math.max(0, this.score - 250 * this.level); this.stats.taxes++; break;
        case 'avantura': {
          const roll = this.clockByte() % 5;
          const slot = roll === 3 ? 1 : 0;
          const outcome = roll < 3 ? roll : (this.enemies[slot] ? 3 : 4);
          this.stats.ventures[outcome]++;
          this.ventureOutcome = outcome;
          if (roll === 3 && !this.enemies[1] && this.enemies[0] && this.enemies[0].index !== this.goal)
            this.enemyHomes[1] = this.goal;
          switch (roll) {
            case 0: this.lives = Math.min(6, this.lives + 1); break;
            case 1: this.startWater('venture'); break;
            case 2: this.score += 2000 * this.level; break;
            case 3:
            case 4: this.toggleEnemy(slot); break;
          }
        }
      }
    }

    stepEnemies(firstSlot = 0) {
      let workMs = 0;
      this.enemyStepTimes = [];
      if (firstSlot === 0 && this.level >= 20 && !this.enemies[0]) this.toggleEnemy(0);
      for (let slot = firstSlot; slot < this.enemies.length; slot++) {
        const enemy = this.enemies[slot];
        if (!enemy) continue;
        const origin = enemy.index, col = origin % this.columns, row = Math.floor(origin / this.columns);
        const cell = this.cells[origin], other = this.enemies[1 - slot]?.index ?? this.enemyHomes[1 - slot];
        const neighbours = [
          col + 1 < this.columns ? origin + 1 : -1, col > 0 ? origin - 1 : -1,
          row + 1 < this.rows ? origin + this.columns : -1, row > 0 ? origin - this.columns : -1
        ];
        const dx = this.player % this.columns - col, dy = Math.floor(this.player / this.columns) - row;
        const chase = [dx ? origin + Math.sign(dx) : -1, dy ? origin + Math.sign(dy) * this.columns : -1];
        let next = chase.find(i => i !== other && this.cells[i]?.life > 2);
        if (next === undefined && cell.life < 2)
          next = neighbours.find(i => i !== other && this.cells[i]?.life > cell.life);
        if (origin !== this.goal && cell.item === 'zbozi' && this.clockByte() <= 25 + 3 * this.level) cell.item = 'dan';
        const turnStart = this.time + workMs;
        const dest = this.cells[next ?? origin];
        const srcR = dosRadius(this.radius, cell.life, cell.maxLife);
        const dstR = dosRadius(this.radius, dest.life, dest.maxLife);
        workMs += timing.sprite + enemyEraseMs(srcR) + ellipseMs(srcR) + ellipseMs(dstR);
        // The DOS blit is visible before the two step tones.
        const drawnAt = this.time + workMs;
        if (next !== undefined) {
          this.redrawEnemy(slot, drawnAt, turnStart, drawnAt);
          enemy.from = origin;
          enemy.index = next;
          enemy.moved = drawnAt;
          enemy.turnStart = undefined;
          this.enemyStepTimes.push(drawnAt);
          workMs += enemyStep.highMs + enemyStep.lowMs;
        } else this.redrawEnemy(slot, drawnAt);
        if (enemy.index === this.player && this.player !== this.goal) {
          this.catchAt = this.time + workMs;
          this.catchSlot = slot;
          if (next !== undefined) enemy.turnStart = turnStart;
          break;
        }
      }
      return workMs;
    }

    fiscalEvent() {
      if (this.clockByte() % 21 !== 0 ||
          this.rand15() % (350 - 10 * (this.level - 10)) !== 0) return;
      const count = this.cells.length, last = count - 1;
      const seed = this.clockByte() % last;
      const direction = seed >= count / 2 ? -1 : 1;
      // The EXE tests goods at the seed, but tax and player at the moving cursor.
      const source = this.cells[seed];
      const seededGoods = source.item === 'zbozi' || source.goodsUnderTax || (seed === this.venture && source.coveredItem === 'zbozi');
      let i = seed;
      while ((direction > 0 ? i < last : i > 0) &&
             (seededGoods || this.cells[i].item === 'dan' || i === this.player)) i += direction;
      const cell = this.cells[i];
      const corner = i === 0 || i === this.columns - 1 || i === count - this.columns || i === last;
      cell.life = cell.maxLife;
      if (i === this.venture) {
        if (cell.coveredItem !== 'zbozi') cell.coveredItem = null;
      } else if (!corner) {
        cell.goodsUnderTax = cell.item === 'zbozi';
        cell.item = 'dan';
      }
      else if (cell.item !== 'zbozi') cell.item = null;
      const left = this.player % this.columns > this.columns / 2;
      this.goal = (this.player > count / 2 ? 0 : count - this.columns) + (left ? 0 : this.columns - 1);
      this.cells[this.goal].life = this.cells[this.goal].maxLife;
    }

    usesWorkClock() {
      return !this.recorded && (this.level > 2 || (this.level === 2 && this.enemies.some(Boolean)));
    }

    scanStart(scan) {
      if (!this.recorded) return (scan + 1 / this.cells.length) * this.fixedScanMs;
      const last = this.referenceTimes.length - 1;
      if (scan <= last) return this.referenceTimes[scan];
      return this.referenceTimes[last] + (scan - last) * scanMs;
    }

    slotTime(slot) {
      const count = this.cells.length;
      const scan = Math.floor(slot / count);
      const start = this.scanStart(scan);
      return this.fixedOffsetMs + start + (this.scanStart(scan + 1) - start) * (slot % count) / count;
    }

    protectedCell(index) {
      return index === this.goal || (this.enemies[1]?.index === index && index === this.enemyHomes[1]) ||
        this.cells[index].item === 'dan' || this.cells[index].item === 'avantura';
    }

    cellWork(index) {
      if (this.protectedCell(index)) return 0;
      const { life, item } = this.cells[index];
      let ms = this.level >= 10 ? timing.fiscalCheck : 0;
      if (life === 1) {
        ms += timing.splash + this.eraseMs;
        // 19EA runs the three extra speaker sweeps before the ordinary splash.
        if (this.enemies.some(e => e?.index === index)) ms += enemySinkTiming.prelude;
        return ms;
      }
      const orb = item ? timing.orb : 0;
      if (life === -1) return ms + timing.emerge * ellipseMs(this.radius) / ellipseMs(35) + orb;
      if (life <= 1) return ms;
      const next = smallerLeafRadius(this.radius, this.cells[index]);
      if (next) {
        ms += this.eraseMs + ellipseMs(next) + orb;
        if (index === this.player || this.enemies.some(e => e?.index === index)) ms += timing.sprite;
      }
      return ms;
    }

    planScan(enemyMs) {
      this.scanEpoch = this.time;
      let offset = enemyMs;
      for (const [index, cell] of this.cells.entries()) {
        offset += timing.visit;
        this.visitOffsets[index] = offset;
        // Keep the drawn radius continuous when the next visit moves in time.
        cell.progress = this.leafProgress(cell);
        cell.changed = this.time;
        cell.duration = offset;
        offset += this.cellWork(index);
      }
      this.scanMs = offset + timing.tail;
      this.scanEnd = this.time + this.scanMs;
      this.scanEndSlot = this.nextSlot + this.cells.length;
    }

    advance(delta, applyDodge = direction => this.move(direction)) {
      if (this.phase === 'falling') {
        this.advanceWater(delta);
        return;
      }
      if (this.phase === 'captured') {
        this.advanceCapture(delta);
        return;
      }
      if (this.phase === 'cleared') {
        this.transitionMs -= delta;
        if (this.transitionMs > 0) return;
        delta = -this.transitionMs;
        this.level++;
        this.prepare();
      }
      if (this.phase !== 'playing' || delta <= 0) return;
      if (this.sampleRemaining > 0) {
        const held = Math.min(this.sampleRemaining, delta);
        this.sampleRemaining -= held;
        this.sampleElapsed += held;
        delta -= held;
        if (delta === 0) return;
      }
      const end = this.time + delta;
      while (true) {
        if (this.catchAt !== null) {
          if (this.catchAt > end) break;
          this.time = this.catchAt;
          const slot = this.catchSlot, direction = this.dodgeDirection;
          this.catchAt = this.catchSlot = this.dodgeDirection = null;
          if (direction !== null) applyDodge(direction);
          if (this.phase === 'playing' && this.player !== this.goal && this.enemies[slot]?.index === this.player)
            this.startCapture(slot, 'enemy');
          if (this.phase !== 'playing') {
            this.advance(end - this.time, applyDodge);
            return;
          }
          // Finish this same pass. The second actor sees the player's new position.
          const remainingWork = this.stepEnemies(slot + 1);
          if (this.catchAt === null) this.planScan(remainingWork);
          if (this.sampleRemaining) {
            this.advance(end - this.time, applyDodge);
            return;
          }
          continue;
        }
        if (this.enemySink) {
          this.advanceEnemySink(end);
          if (this.enemySink) break;
        }
        if (this.nextSlot === this.scanEndSlot) {
          const boundary = this.scanEnd;
          if (boundary > end) break;
          this.time = boundary;
          const useWork = this.usesWorkClock();
          // Resume the quiet board's measured cadence at the end of the last chase scan.
          if (this.scanUsesWork && !useWork) this.fixedOffsetMs += boundary - this.slotTime(this.nextSlot);
          this.scanUsesWork = useWork;
          const enemyMs = this.stepEnemies();
          if (this.catchAt !== null) continue;
          if (useWork) this.planScan(enemyMs);
          else {
            this.scanMs = this.fixedScanMs;
            this.scanEndSlot += this.cells.length;
            this.scanEnd = this.slotTime(this.scanEndSlot);
          }
        }
        const index = this.nextSlot % this.cells.length;
        const due = this.scanUsesWork ? this.scanEpoch + this.visitOffsets[index] : this.slotTime(this.nextSlot);
        if (due > end) break;
        this.time = due;
        const duration = this.scanUsesWork ? this.scanMs : this.slotTime(this.nextSlot + this.cells.length) - due;
        this.nextSlot++;
        if (this.protectedCell(index)) continue;
        const cell = this.cells[index];
        cell.progress = 0;
        cell.changed = this.time;
        cell.duration = duration;
        if (cell.life > 1) {
          if (smallerLeafRadius(this.radius, cell)) {
            this.enemies.forEach((enemy, slot) => {
              if (enemy?.index === index) {
                const end = Math.min(this.time + standingPoseMs, this.scanEnd);
                this.redrawEnemy(slot, this.time, this.time, end);
              }
            });
          }
          cell.life--;
        } else if (cell.life === 1) {
          cell.life = cell.submerged;
          cell.sank = this.time;
          if (index === this.player) {
            this.startWater('leaf');
            this.advanceWater(end - this.time);
            return;
          }
          const slot = this.enemies.findIndex(e => e?.index === index);
          if (slot !== -1) {
            this.startEnemySink(index, slot);
            continue;
          }
        } else if (cell.life === -1) {
          cell.life = cell.maxLife;
          cell.born = this.time;
        } else if (cell.life < -1) {
          cell.life++;
        }
        if (this.level >= 10) this.fiscalEvent();
      }
      this.time = end;
    }

    leafProgress(cell) {
      return cell.progress + (1 - cell.progress) * Math.min(1, (this.time - cell.changed) / cell.duration);
    }

    drawnRadius(cell, reducedMotion) {
      if (cell.life <= 0) return 0;
      if (cell === this.cells[this.goal] || cell.item === 'avantura') return this.radius;
      if (reducedMotion || cell.item === 'dan') return Math.min(this.radius, 10 + (this.radius - 8) * cell.life / cell.maxLife);
      const elapsed = this.leafProgress(cell);
      const remaining = cell.life - elapsed;
      const radius = 10 + (this.radius - 10) * remaining / cell.maxLife;
      const growth = Math.min(1, (this.time - cell.born) / 160);
      const sink = Math.min(1, remaining);
      return radius * growth * (2 - growth) * sink * (2 - sink);
    }
  }
  return { Game, lastLevel, enemyStep, captureTiming, waterTiming, waterBeat, enemySinkTiming };
})();
