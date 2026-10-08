/* ── Floorball Scoreboard ──────────────────────────────────────────────
   Spielfluss: renderController, pushAndRender, Strafen, Perioden, Auszeiten – benötigt: S, BC, push, saveState, pushUndo
────────────────────────────────────────────────────────────────────── */
// Copyright (c) 2026 sakritz — MIT License

/* ─── SPIELFLUSS-AUTOMATIK ─────────────────────────────────────────── */

// Erkennt ob ein benutzerdefiniertes Format aktiv ist (nicht Regelstandard)
function _isCustomFormat() {
  return !(
    (S.maxPeriods === 3 && S.periodSecs === 1200) || // Großfeld 3×20
    (S.maxPeriods === 3 && S.periodSecs === 900)  || // Großfeld Spieltag 3×15
    (S.maxPeriods === 2 && S.periodSecs === 1200)    // Kleinfeld 2×20
  );
}

// Regelkonforme VL-Dauer (§2.3): Kleinfeld 5 Min, sonst 10 Min
function _defaultOtSecs() {
  return (S.maxPeriods === 2 && S.periodSecs === 1200) ? 300 : 600;
}

// Golden Goal: Tor in der Verlängerung beendet das Spiel sofort (§2.3)
function checkGoldenGoal(side) {
  if (S.period <= S.maxPeriods) return false;
  stopClock();
  const winner = side === 'home' ? S.homeName : S.awayName;
  setTimeout(() => {
    ctAlert({
      icon: '🏆',
      title: 'Golden Goal!',
      body: `${winner} gewinnt die Verlängerung! Endstand: ${S.homeScore}:${S.awayScore}`,
    });
  }, 80);
  return true;
}

function periodName(p) {
  if (p > S.maxPeriods) return 'Verlängerung';
  if (S.maxPeriods === 2) return p === 1 ? '1. Halbzeit' : '2. Halbzeit';
  return p === 1 ? '1. Drittel' : p === 2 ? '2. Drittel' : '3. Drittel';
}

function nextPeriodName() {
  const next = S.period + 1;
  if (next > S.maxPeriods) return 'Verlängerung';
  if (S.maxPeriods === 2) return next === 1 ? '1. Halbzeit' : '2. Halbzeit';
  return next === 1 ? '1. Drittel' : next === 2 ? '2. Drittel' : '3. Drittel';
}

function onPeriodEnd() {
  const isOT    = S.period > S.maxPeriods;
  const isLast  = S.period === S.maxPeriods || isOT;
  const pauseMin = Math.round((S.pauseSecs || 600) / 60);
  const isTied  = S.homeScore === S.awayScore;

  if (isOT) {
    // Verlängerung abgelaufen
    if (isTied) {
      // Noch Gleichstand → Penaltyschießen anbieten
      S.shootoutReady = true;
      saveState();
      ctConfirm({
        icon: '🥊',
        title: 'Verlängerung – Penaltyschießen?',
        body: `Verlängerung ohne Tor · Stand ${S.homeScore}:${S.awayScore}. Jetzt Penaltyschießen starten?`,
        okLabel: '▶ Penaltyschießen starten',
        okClass: 'btn-orange',
        onOk: () => { startPenaltyShootout(); },
        onCancel: () => { pushAndRender(); },
      });
      setTimeout(() => {
        const cancel = document.getElementById('ct-confirm-cancel');
        if (cancel) cancel.textContent = 'Manuell steuern';
      }, 0);
    } else {
      // Gewinner in der VL – Spiel beendet
      ctAlert({ icon: '🏁', title: 'Spielende nach Verlängerung', body: `${S.homeName} ${S.homeScore}:${S.awayScore} ${S.awayName}` });
      pushAndRender();
    }
  } else if (isLast) {
    // Letzter regulärer Abschnitt
    if (isTied) {
      // Gleichstand → Verlängerung anbieten (mit Dauerwahl bei Custom-Format)
      const isCustom = _isCustomFormat();
      const defaultOtMin = _defaultOtSecs() / 60;
      ctConfirm({
        icon: '⚖',
        title: 'Gleichstand – Verlängerung?',
        body: `${periodName(S.period)} abgelaufen · Stand ${S.homeScore}:${S.awayScore}. Verlängerung starten?`,
        okLabel: '▶ Verlängerung starten',
        okClass: 'btn-orange',
        input: isCustom ? { label: 'Verlängerungsdauer', value: defaultOtMin, unit: 'Min', min: 1, max: 60 } : null,
        onOk: (duration) => {
          S.otSecs = isCustom ? (parseInt(duration) || defaultOtMin) * 60 : _defaultOtSecs();
          setPeriod(S.maxPeriods + 1, true);
        },
        onCancel: () => { pushAndRender(); },
      });
      setTimeout(() => {
        const cancel = document.getElementById('ct-confirm-cancel');
        if (cancel) cancel.textContent = 'Spiel beendet';
      }, 0);
    } else {
      // Klarer Sieger – einfache Meldung
      ctAlert({ icon: '🏁', title: 'Spielende', body: `${periodName(S.period)} abgelaufen · ${S.homeName} ${S.homeScore}:${S.awayScore} ${S.awayName}` });
      pushAndRender();
    }
  } else {
    // Zwischendrittel / Halbzeit
    const next = nextPeriodName();
    ctConfirm({
      icon: '⏸',
      title: `${periodName(S.period)} beendet`,
      body: `Pause starten? (${pauseMin} Min) Danach geht es mit ${next} weiter.`,
      okLabel: `▶ Pause starten`,
      okClass: 'btn-lime',
      onOk: () => {
        startPause();
        // when pause ends, prompt for next period
        _flowPauseCallback = true;
      },
      onCancel: () => {
        // Skip pause, go straight to next period
        setPeriod(S.period + 1, true);
      },
    });
    setTimeout(() => {
      const cancel = document.getElementById('ct-confirm-cancel');
      if (cancel) cancel.textContent = `→ Direkt zu ${next}`;
    }, 0);
  }
}

// Flag: after pause ends, show "start next period?" prompt
let _flowPauseCallback = false;

function onPauseEnd() {
  if (!_flowPauseCallback) return;
  _flowPauseCallback = false;
  const next = nextPeriodName();
  ctConfirm({
    icon: '▶',
    title: `Weiter mit ${next}?`,
    body: `Die Pause ist abgelaufen. Jetzt ${next} starten?`,
    okLabel: `▶ ${next} starten`,
    okClass: 'btn-lime',
    onOk: () => setPeriod(S.period + 1, true),
    onCancel: () => { /* manual control */ },
  });
  setTimeout(() => {
    const cancel = document.getElementById('ct-confirm-cancel');
    if (cancel) cancel.textContent = 'Manuell steuern';
  }, 0);
}

function nextPeriod() { if (S.period <= S.maxPeriods) setPeriod(S.period + 1); }
function prevPeriod() { if (S.period > 1) setPeriod(S.period - 1); }

// ── Penalties ──

// §603.3: Maximal gleichzeitig GEMESSENE Bankstrafen je Team.
// Großfeld (5 gegen 5): 2 · Kleinfeld (2×20, 3 gegen 3): 1.
// Liest aus einem State-Objekt, damit es auch auf dem Scoreboard
// (das aus dem per BroadcastChannel empfangenen State rendert) stimmt.
function maxPensFor(state) {
  const st = state || S;
  return (st.maxPeriods === 2 && st.periodSecs === 1200) ? 1 : 2;
}

// ids der aktuell GEMESSENEN (laufenden) Bankstrafen eines Teams,
// unter Beachtung des Team-Limits (§603.3): Es laufen nur die `maxActive`
// Strafen mit der kürzesten Restzeit (§603.7); jede weitere wartet
// (Restzeit eingefroren), bis eine laufende endet. Bei Gleichstand
// entscheidet die Reihenfolge der Aussprache (id aufsteigend).
// Persönliche Strafen (§608.1), gepaarte Strafen (§603.9) und noch wartende
// 2+2-Zweitteile belegen keinen Slot und tauchen daher hier nicht auf – eine
// Große Bankstrafe (2+2) zählt damit stets als eine einzige Strafe (§603.7 Satz 2).
function runningPenIds(pens, maxActive) {
  return new Set(
    (pens || [])
      .filter(p => !p.personal && !p.paired && !p.waiting)   // belegen einen Slot
      .sort((a, b) => a.remaining - b.remaining || a.id - b.id) // kürzeste Restzeit zuerst
      .slice(0, maxActive)
      .map(p => p.id)
  );
}

// True, wenn die Strafe wegen des Team-Limits (§603.3) noch wartet –
// also eine reguläre Bankstrafe ist, die (noch) nicht gemessen wird.
// Wird nur fürs Anzeigen/„– –“ gebraucht; 2+2-Zweitteile haben weiterhin
// ihr eigenes `waiting`-Flag; gepaarte Strafen (§603.9) warten nie.
function isQueuedByCap(p, runningIds) {
  return !p.personal && !p.paired && !p.waiting && !runningIds.has(p.id);
}

// Returns only penalties that affect team strength (not personal 10-min),
// gedeckelt auf die je Team gleichzeitig messbaren Strafen (§603.3).
function teamStrengthPens(side) {
  const pens = S[side + 'Penalties'] || [];
  const running = runningPenIds(pens, maxPensFor(S));
  return pens.filter(p => running.has(p.id));
}
function teamStrengthPensS(pens, state) {
  // scoreboard version — filters from array; State liefert die Feldgröße
  const running = runningPenIds(pens || [], maxPensFor(state));
  return (pens || []).filter(p => running.has(p.id));
}

/* ─── STRAFCODES (Spielberichtsbogen SPRGK 2026) ──────────────────────── */
const PENALTY_CODES = [
  { code: '901', name: 'Stockschlag' },              // 605.1
  { code: '902', name: 'Hoher Stock' },               // 605.3
  { code: '904', name: 'Haken' },                     // 607.2 (Große Bankstrafe)
  { code: '905', name: 'Stoßen' },                    // 605.5
  { code: '907', name: 'Unvorsichtiger Körpereinsatz' }, // 605.6
  { code: '907', name: 'Auseinandersetzung provozieren' }, // 605.27
  { code: '908', name: 'Halten' },                    // 605.2
  { code: '909', name: 'Behinderung' },                // 605.10
  { code: '911', name: 'Hoher Fuß' },                 // 605.3
  { code: '913', name: 'Unkorrekter Abstand' },       // 605.12
  { code: '917', name: 'Bodenspiel' },                // 605.13
  { code: '918', name: 'Handspiel' },                 // 605.14
  { code: '920', name: 'Wechselfehler' },             // 605.15
  { code: '922', name: 'Spielverzögerung' },          // 605.19/20
  { code: '923', name: 'Wiederholte Vergehen' },      // 605.17
  { code: '923', name: 'Reklamieren' },               // 605.21
  { code: '923', name: 'Unsportliches Verhalten' },   // 610.1
  { code: '999', name: 'Sonstige Vergehen' },
];

function updatePenReason(side) {
  const reasonEl = document.getElementById('ct-' + side + '-pen-reason');
  if (!reasonEl) return;
  reasonEl.innerHTML = '<option value="">– auswählen –</option>' +
    PENALTY_CODES.map(c =>
      `<option value="${c.code}|${c.name}">${c.code} – ${c.name}</option>`
    ).join('');
}

function addPenalty(side) {
  const num = document.getElementById('ct-' + side + '-pen-num').value || '?';
  const raw = document.getElementById('ct-' + side + '-pen-type').value;
  const now = Date.now();
  pushUndo(`Strafe ${side === 'home' ? S.homeName : S.awayName}`, {
    type: 'penalty', side,
    prevPenalties: JSON.parse(JSON.stringify(S[side + 'Penalties'])),
  });
  let penTypeLabel = '';
  let newPen; // die primäre, spielerzahl-relevante Strafe – Kandidat für §603.9-Paarung

  if (raw === 'double' || raw === 'techMatch' || raw === 'match') {
    // Große Bankstrafe (§606/607): 2 × 2 Min nacheinander
    // Für techMatch/match: Spieler rausgeflogenen, aber jemand sitzt die 2+2
    const id1 = now;
    const id2 = now + 1;
    const isRed = raw === 'techMatch' || raw === 'match';
    const redLabel = raw === 'techMatch' ? 'TECHN.MATCH' : 'MATCH';
    newPen = {
      id: id1, number: num, secs: 120, remaining: 120,
      doubleFirst: true, doubleId: id2,
      redCard: isRed, redCardLabel: isRed ? redLabel : undefined,
      clock: S.clock, period: S.period,
    };
    S[side + 'Penalties'].push(newPen);
    S[side + 'Penalties'].push({
      id: id2, number: num, secs: 120, remaining: 120,
      doubleSecond: true, doubleId: id1, waiting: true,
      redCard: isRed, redCardLabel: isRed ? redLabel : undefined,
      clock: S.clock, period: S.period,
    });
    penTypeLabel = isRed ? `2+2 MIN (${redLabel})` : '2+2 MIN';

  } else if (raw === 'personal10') {
    // Persönliche 10-Min-Strafe (§609):
    // Begleitet von einer einfachen 2-Min-Bankstrafe.
    // Die 2-Min → Unterzahl (normal, erlischt bei Überzahltor).
    // Die 10-Min → persönlich, KEIN Unterzahl (personal=true).
    const id2min  = now;
    const id10min = now + 1;
    newPen = {
      id: id2min, number: num, secs: 120, remaining: 120,
      clock: S.clock, period: S.period,
      // normal 2-min companion — counts for team strength
    };
    S[side + 'Penalties'].push(newPen);
    S[side + 'Penalties'].push({
      id: id10min, number: num, secs: 600, remaining: 600,
      personal: true,  // personal = does NOT count for power play
      clock: S.clock, period: S.period,
    });
    penTypeLabel = '10 MIN (PERS.)';

  } else {
    // Einfache Bankstrafe (2 Min)
    const secs = parseInt(raw);
    newPen = { id: now, number: num, secs, remaining: secs, clock: S.clock, period: S.period };
    S[side + 'Penalties'].push(newPen);
    penTypeLabel = '2 MIN';
  }

  document.getElementById('ct-' + side + '-pen-num').value = '';
  // Strafgrund aus Events-Feld lesen (nur wenn aktiviert)
  let penReason = '';
  if (S.showEventsTab) {
    const rv = document.getElementById('ct-' + side + '-pen-reason')?.value || '';
    if (rv) {
      const [code, name] = rv.split('|');
      penReason = (code && code !== '–') ? `${code} – ${name}` : name;
    }
    // Reset für nächste Strafe
    const reasonEl = document.getElementById('ct-' + side + '-pen-reason');
    if (reasonEl) reasonEl.value = '';
  }
  logEvent('penalty', side, { number: num, penType: penTypeLabel, penReason });
  pushAndRender();
  offerPenaltyPairing(side, newPen);
}

// §603.9: Sucht beim Gegner eine laufende, noch ungepaarte Strafe gleicher Art
// (Dauer + große/kleine Bankstrafe) beim selben Stand der Spieluhr – das ist die
// Definition von „gleiche Unterbrechung", die die App fassen kann. Persönliche
// und wartende Strafen (inkl. 2+2-Zweitteil) sind nie Kandidaten.
function findPairCandidate(side, pen) {
  const oppSide = side === 'home' ? 'away' : 'home';
  const oppPens = S[oppSide + 'Penalties'] || [];
  return oppPens.find(p =>
    !p.personal && !p.paired && !p.waiting &&
    p.secs === pen.secs && !!p.doubleFirst === !!pen.doubleFirst &&
    p.clock === pen.clock && p.period === pen.period
  );
}

// §603.9: Gleichzeitige, gleichwertige Bankstrafen beider Teams (selber
// Stand der Spieluhr) werden auf Wunsch gepaart – sie zählen dann wie
// persönliche Strafen (keine Unterzahl, erlöschen nicht durch Tor), stehen
// aber weiterhin im Spielbericht. Manuelle Bestätigung, damit Grenzfälle
// (z.B. zufällig gleiche Sekunde, aber keine echte gemeinsame Unterbrechung)
// nicht automatisch falsch gekoppelt werden.
function offerPenaltyPairing(side, newPen) {
  const oppSide = side === 'home' ? 'away' : 'home';
  const candidate = findPairCandidate(side, newPen);
  if (!candidate) return;
  const oppName = oppSide === 'home' ? S.homeName : S.awayName;
  ctConfirm({
    icon: '⚭',
    title: 'Strafen koppeln?',
    body: `${oppName} hat eine gleichwertige Strafe beim selben Stand der Spieluhr (§603.9). Als gepaarte Strafen behandeln – keine Unterzahl, kein Erlöschen bei Tor?`,
    okLabel: 'Koppeln',
    okClass: 'btn-orange',
    onOk: () => {
      pushUndo('Strafen gekoppelt', {
        type: 'pairPenalties',
        prevHomePenalties: JSON.parse(JSON.stringify(S.homePenalties)),
        prevAwayPenalties: JSON.parse(JSON.stringify(S.awayPenalties)),
      });
      newPen.paired = true; newPen.pairedWith = candidate.id;
      candidate.paired = true; candidate.pairedWith = newPen.id;
      pushAndRender();
    },
  });
}

function removePenalty(side, id) {
  const pens = S[side + 'Penalties'];
  const removed = pens.find(p => p.id === id);
  const oppSide = side === 'home' ? 'away' : 'home';
  // Wird eine gepaarte Strafe entfernt, muss die Partner-Strafe (anderes Team)
  // wieder entkoppelt werden – dafür braucht der Undo-Patch beide Teams.
  const affectsOpp = !!(removed && removed.paired && removed.pairedWith != null);

  pushUndo(`Strafe entfernt ${side === 'home' ? S.homeName : S.awayName}`, affectsOpp ? {
    type: 'pairPenalties',
    prevHomePenalties: JSON.parse(JSON.stringify(S.homePenalties)),
    prevAwayPenalties: JSON.parse(JSON.stringify(S.awayPenalties)),
  } : {
    type: 'penalty', side,
    prevPenalties: JSON.parse(JSON.stringify(S[side + 'Penalties'])),
  });

  if (affectsOpp) {
    S[oppSide + 'Penalties'] = S[oppSide + 'Penalties'].map(p =>
      p.id === removed.pairedWith ? { ...p, paired: false, pairedWith: undefined } : p);
  }

  // If removing a doubleFirst, activate its waiting second part immediately
  if (removed && removed.doubleFirst) {
    S[side + 'Penalties'] = pens
      .filter(p => p.id !== id)
      .map(p => (p.doubleSecond && p.doubleId === removed.id)
        ? { ...p, waiting: false }
        : p);
  } else {
    S[side + 'Penalties'] = pens.filter(p => p.id !== id);
  }
  pushAndRender();
}

// Bestätigungsdialog vor dem manuellen Löschen einer Strafe (✕ in der Strafenliste).
// checkPowerPlayPenalty() ruft removePenalty() weiterhin direkt auf – dort gibt es
// schon einen eigenen Bestätigungsdialog, ein zweiter wäre doppelt gemoppelt.
function removePenaltyWithDialog(side, id) {
  const pens = S[side + 'Penalties'] || [];
  const p = pens.find(x => x.id === id);
  const teamName = side === 'home' ? S.homeName : S.awayName;
  const label = p ? `#${p.number} · ${teamName}` : teamName;
  ctConfirm({
    icon: '✕',
    title: 'Strafe entfernen?',
    body: `${label} wird aus der Strafenliste entfernt.`,
    okLabel: 'Entfernen',
    onOk: () => removePenalty(side, id),
  });
}

function tickPenalties() {
  const maxActive = maxPensFor(S);
  ['home','away'].forEach(side => {
    const pens = S[side + 'Penalties'];
    // §603.3/§603.7: Nur die `maxActive` Bankstrafen mit der kürzesten Restzeit werden gemessen.
    const running = runningPenIds(pens, maxActive);
    // Find which double-first penalties just expired this tick
    const expiredDoubleFirstIds = new Set();

    const ticked = pens.map(p => {
      if (p.waiting) return p;                 // 2+2-Zweitteil: wartet auf ersten Teil
      // Persönliche und gepaarte Strafen (§608.1/§603.9) laufen immer; reguläre
      // nur, wenn sie gemessen werden – über dem Team-Limit warten sie und ticken nicht.
      if (!p.personal && !p.paired && !running.has(p.id)) return p;
      return { ...p, remaining: p.remaining - 1 };
    });

    // Find expired double-first entries
    ticked.forEach(p => {
      if (p.doubleFirst && p.remaining <= 0) expiredDoubleFirstIds.add(p.doubleId);
    });

    // Activate waiting second parts whose first just expired
    const activated = ticked.map(p => {
      if (p.doubleSecond && expiredDoubleFirstIds.has(p.id)) {
        return { ...p, waiting: false };
      }
      return p;
    });

    S[side + 'Penalties'] = activated.filter(p => p.remaining > 0);
  });
}

// ── Timeout – runs independently from the game clock ──
let toTimer = null;
let pauseTimer = null;

function startTimeout(side) {
  if (S[side + 'ToUsed'] || S.activeTimeout) return;
  pushUndo(`Auszeit ${side === 'home' ? S.homeName : S.awayName}`, {
    type: 'timeout', side,
    prevToUsed: S[side + 'ToUsed'],
    prevActiveTimeout: S.activeTimeout,
  });
  S[side + 'ToUsed'] = true;
  const clockWasRunning = !!S.running;
  if (clockWasRunning) stopClock();                          // Spieluhr anhalten
  S.activeTimeout = { team: side, remaining: 30 };
  logEvent('timeout', side, { team: side });
  clearInterval(toTimer);
  toTimer = setInterval(() => {
    if (S.activeTimeout) {
      S.activeTimeout.remaining--;
      if (S.activeTimeout.remaining <= 0) {
        S.activeTimeout = null;
        clearInterval(toTimer); toTimer = null;
        if (S.timeoutBuzzerEnabled) playBuzzerShort();
      }
    } else {
      clearInterval(toTimer); toTimer = null;
    }
    pushAndRender();
  }, 1000);
  pushAndRender();
}

function endTimeout() {
  S.activeTimeout = null;
  clearInterval(toTimer); toTimer = null;
  S.pause = null;
  clearInterval(pauseTimer); pauseTimer = null;
  pushAndRender();
}

function startPause() {
  if (S.pause) return;
  const duration = S.pauseSecs || 600;
  S.pause = { remaining: duration, duration };
  clearInterval(pauseTimer);
  pauseTimer = setInterval(() => {
    if (S.pause) {
      S.pause.remaining--;
      if (S.pause.remaining <= 0) {
        S.pause = null;
        clearInterval(pauseTimer); pauseTimer = null;
        if (S.pauseBuzzerEnabled) playBuzzerShort();
        pushAndRender();
        onPauseEnd();
        return;
      }
    } else {
      clearInterval(pauseTimer); pauseTimer = null;
    }
    pushAndRender();
  }, 1000);
  pushAndRender();
}

function endPause() {
  S.pause = null;
  clearInterval(pauseTimer); pauseTimer = null;
  pushAndRender();
}

function resetTO(side) {
  const teamName = side === 'home' ? S.homeName : S.awayName;
  ctConfirm({
    icon: '↺',
    title: 'Auszeit zurücksetzen?',
    body: `${teamName} bekommt die verbrauchte Auszeit wieder freigegeben.`,
    okLabel: 'Zurücksetzen',
    okClass: 'btn-orange',
    onOk: () => {
      S[side + 'ToUsed'] = false;
      pushAndRender();
    },
  });
}

// no longer called from clock tick but kept for safety
function tickTimeout() {}

// ── Reset ──
function resetGame() {
  ctConfirm({
    icon: '🔄',
    title: 'Spiel zurücksetzen?',
    body: 'Tore, Spielzeit, Strafen und Auszeiten werden auf Null zurückgesetzt. Teamnamen und Farben bleiben erhalten.',
    okLabel: 'Zurücksetzen',
    onOk: () => {
      stopClock();
      S.homeScore = 0; S.awayScore = 0;
      S.clock = S.periodSecs;
      S.period = 1;
      S.homePenalties = []; S.awayPenalties = [];
      S.homeToUsed = false; S.awayToUsed = false;
      S.activeTimeout = null;
      S.gameStarted = false;
      S.shootoutReady = false;
      S.otSecs = null;
      clearInterval(toTimer); toTimer = null;
      S.pause = null;
      clearInterval(pauseTimer); pauseTimer = null;
      document.getElementById('ct-set-min').value = 20;
      document.getElementById('ct-set-sec').value = 0;
      buildPeriodPills();
      pushAndRender();
    },
  });
}

function clearSavedState() {
  try { localStorage.removeItem(LS_KEY); } catch(e) {}
}

function endGame() {
  ctConfirm({
    icon: '⏹',
    title: 'Spiel beenden?',
    body: 'Der gespeicherte Spielstand wird gelöscht und der Setup-Dialog für ein neues Spiel geöffnet.',
    okLabel: 'Spiel beenden',
    onOk: () => {
      // Sicherung dieses Spiels archivieren, bevor das nächste sie überschreibt
      // (siehe electron/main.js archiveExistingBackup()).
      if (window.gameStateBackup) window.gameStateBackup.archive().catch(() => {});

      if (ctCountdownTimer) { clearInterval(ctCountdownTimer); ctCountdownTimer = null; }
      stopClock();
      clearInterval(toTimer);   toTimer   = null;
      clearInterval(pauseTimer); pauseTimer = null;

      // S vollständig auf Standardwerte zurücksetzen, damit saveState()
      // keinen alten Spielstand zurückschreibt wenn startBlankGame() aufgerufen wird
      S.homeName = 'HEIMTEAM'; S.awayName = 'GASTTEAM';
      S.homeLogo = null;        S.awayLogo = null;
      S.homeAccent = '#c8ff00'; S.awayAccent = '#22c55e';
      S.homeJersey = '#0d2e0d'; S.awayJersey = '#0a1a0a';
      S.homeScore = 0;          S.awayScore = 0;
      S.clock = 1200;           S.running = false;
      S.period = 1;             S.maxPeriods = 3;
      S.periodSecs = 1200;      S.pauseSecs = 600;
      S.homePenalties = [];     S.awayPenalties = [];
      S.homeToUsed = false;     S.awayToUsed = false;
      S.activeTimeout = null;   S.pause = null;
      S.gameStarted = false;    S.pendingGoal = null;
      S.events = [];            S.penaltyShootout = null;
      S.leagueName = null;      S.kickoffTime = null;
      S.shootoutReady = false;  S.otSecs = null;
      clockMs = 1200 * 1000;
      _undoStack = [];

      try { localStorage.removeItem(LS_KEY); } catch(e) {}
      initController(true);
      showStartScreen();
    },
  });
}

// Lädt eine gespeicherte Spieltag-Vorlage (Electron-Menü "Datei → Vorlage
// laden", electron/preload.js window.gamePresets.onLoad) und startet damit
// sofort ein neues Spiel. Live-Felder wie bei endGame() zurückgesetzt, aber
// ohne zum Startbildschirm zurückzukehren – die Vorlage liefert bereits eine
// vollständige Konfiguration.
function loadGamePreset(config) {
  // Sicherung des bisherigen Spiels archivieren, bevor die Vorlage es überschreibt
  // (siehe electron/main.js archiveExistingBackup()).
  if (window.gameStateBackup) window.gameStateBackup.archive().catch(() => {});

  if (ctCountdownTimer) { clearInterval(ctCountdownTimer); ctCountdownTimer = null; }
  stopClock();
  clearInterval(toTimer);   toTimer   = null;
  clearInterval(pauseTimer); pauseTimer = null;

  S.homeScore = 0;          S.awayScore = 0;
  S.running = false;
  S.period = 1;
  S.homePenalties = [];     S.awayPenalties = [];
  S.homeToUsed = false;     S.awayToUsed = false;
  S.activeTimeout = null;   S.pause = null;
  S.gameStarted = false;    S.pendingGoal = null;
  S.events = [];            S.penaltyShootout = null;
  S.shootoutReady = false;  S.otSecs = null;
  _undoStack = [];

  Object.assign(S, config); // homeName/awayName/Logos/Farben/Format/Liga/Anpfiff aus der Vorlage
  S.clock = S.periodSecs;
  clockMs = S.clock * 1000;

  hideStartScreen();
  initController(true);
  applyControllerColors();
  buildPeriodPills();
  pushAndRender();
}

// Sicherheitsabfrage, falls gerade schon ein Spiel läuft (§ nicht regelbezogen,
// nur UI-Schutz vor versehentlichem Überschreiben).
function loadGamePresetWithConfirm(config) {
  if (S.gameStarted) {
    ctConfirm({
      icon: '⚠',
      title: 'Laufendes Spiel überschreiben?',
      body: 'Eine gespeicherte Vorlage wird geladen, das aktuelle Spiel geht verloren.',
      okLabel: 'Überschreiben',
      onOk: () => loadGamePreset(config),
    });
  } else {
    loadGamePreset(config);
  }
}

// Stellt die automatische Hintergrund-Sicherung wieder her (Electron-Menü
// "Datei → Spielstand aus Sicherung wiederherstellen", electron/preload.js
// window.gameStateBackup.onRestore) – Notfall-Weg, falls die normale
// localStorage-Persistenz versagt hat (siehe js/persistence.js).
function restoreStateFromBackupWithConfirm(serialized) {
  let saved;
  try { saved = JSON.parse(serialized); } catch(e) { return; }
  const minAgo  = saved._savedAt ? Math.round((Date.now() - saved._savedAt) / 60000) : null;
  const ageText = minAgo != null ? `vor ${minAgo} Min. gesichert` : 'Zeitpunkt unbekannt';
  ctConfirm({
    icon: '🛟',
    title: 'Spielstand aus Sicherung wiederherstellen?',
    body: `Stand ${saved.homeScore ?? 0}:${saved.awayScore ?? 0} · ${ageText}. Der aktuelle Spielstand geht dabei verloren.`,
    okLabel: 'Wiederherstellen',
    okClass: 'btn-orange',
    onOk: () => {
      if (ctCountdownTimer) { clearInterval(ctCountdownTimer); ctCountdownTimer = null; }
      stopClock();
      clearInterval(toTimer);   toTimer   = null;
      clearInterval(pauseTimer); pauseTimer = null;
      _undoStack = [];
      if (!restoreFromSnapshotString(serialized)) return;
      hideStartScreen();
      initController(true);
    },
  });
}

// ── PiP Preview ──
let pipOpen = false;

function pipScaleIframe() {
  const pip     = document.getElementById('ct-pip');
  const wrap    = document.getElementById('ct-pip-frame-wrap');
  const iframe  = document.getElementById('ct-pip-iframe');
  if (!pip || !wrap || !iframe) return;
  const w = pip.offsetWidth;
  const h = pip.offsetHeight - 22; // subtract titlebar
  const scale = Math.min(w / 1280, h / 720);
  iframe.style.transform = `scale(${scale})`;
}

function togglePip() {
  pipOpen = !pipOpen;
  const pip = document.getElementById('ct-pip');
  const btn = document.getElementById('ct-pip-btn');
  pip.style.display     = pipOpen ? 'block' : 'none';
  btn.style.background  = pipOpen ? 'rgba(200,255,0,.12)' : 'rgba(255,255,255,.04)';
  btn.style.borderColor = pipOpen ? 'rgba(200,255,0,.4)'  : 'rgba(255,255,255,.15)';
  btn.style.color       = pipOpen ? 'var(--lime)' : 'var(--muted2)';

  if (pipOpen) {
    const iframe = document.getElementById('ct-pip-iframe');
    pipScaleIframe();
    if (!iframe.getAttribute('data-loaded')) {
      iframe.src = location.pathname + '?view=scoreboard';
      iframe.onload = () => { push(); iframe.setAttribute('data-loaded','1'); iframe.onload = null; };
    } else {
      push();
    }
  }
}

// Drag (titlebar) + Resize (corner handle)
(function() {
  function initPipInteraction() {
    const pip      = document.getElementById('ct-pip');
    const titlebar = document.getElementById('ct-pip-titlebar');
    const resizeHd = document.getElementById('ct-pip-resize');
    if (!pip || !titlebar || !resizeHd) return;

    // Convert bottom/right to top/left so we can move freely
    function anchorToTopLeft() {
      const r = pip.getBoundingClientRect();
      pip.style.right  = 'auto';
      pip.style.bottom = 'auto';
      pip.style.left   = r.left + 'px';
      pip.style.top    = r.top  + 'px';
    }

    // ── DRAG ──
    titlebar.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON') return;
      anchorToTopLeft();
      const startX = e.clientX - pip.offsetLeft;
      const startY = e.clientY - pip.offsetTop;
      titlebar.style.cursor = 'grabbing';
      function onMove(e) {
        pip.style.left = (e.clientX - startX) + 'px';
        pip.style.top  = (e.clientY - startY) + 'px';
      }
      function onUp() {
        titlebar.style.cursor = 'grab';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      e.preventDefault();
    });

    // ── RESIZE ──
    resizeHd.addEventListener('mousedown', e => {
      anchorToTopLeft();
      const startX = e.clientX, startY = e.clientY;
      const startW = pip.offsetWidth, startH = pip.offsetHeight;
      function onMove(e) {
        const newW = Math.max(280, startW + e.clientX - startX);
        const newH = Math.max(180, startH + e.clientY - startY);
        pip.style.width  = newW + 'px';
        pip.style.height = newH + 'px';
        pipScaleIframe();
      }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      e.preventDefault();
    });
  }

  // Init after DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPipInteraction);
  } else {
    initPipInteraction();
  }
})();

// renderPip is now a no-op – the iframe handles itself via BroadcastChannel
function renderPip(s) {}


// ── Open Scoreboard ──
function openScoreboard() {
  const sb = window.open(location.pathname + '?view=scoreboard', 'floorball_sb',
    'width=1280,height=720,menubar=no,toolbar=no,location=no');
  // Push state once loaded
  setTimeout(() => push(), 800);
}

// ── Render controller UI ──
// ── Tab switching ──
function toggleCard(id) {
  document.getElementById(id).classList.toggle('collapsed');
}

function togglePenCard(side) {
  const card = document.getElementById('card-' + side + '-pen');
  const isCollapsed = card.classList.toggle('collapsed');
  const addBtn = document.getElementById('ct-' + side + '-pen-add-btn');
  // show + button only when open
  addBtn.style.display = isCollapsed ? 'none' : 'flex';
  // close form when collapsing
  if (isCollapsed) {
    const form = document.getElementById('ct-' + side + '-pen-form');
    form.classList.remove('open');
    addBtn.querySelector('span').textContent = '+';
  }
}

function togglePenAdd(side) {
  const form = document.getElementById('ct-' + side + '-pen-form');
  const btn  = document.getElementById('ct-' + side + '-pen-add-btn');
  const open = form.classList.toggle('open');
  btn.textContent = open ? '× Schließen' : '+ Strafe hinzufügen';
  if (open) {
    setTimeout(() => document.getElementById('ct-' + side + '-pen-num').focus(), 50);
    // Strafgrund-Row zeigen/verstecken und Optionen befüllen
    const reasonRow = document.getElementById('ct-' + side + '-pen-reason-row');
    if (reasonRow) {
      reasonRow.style.display = S.showEventsTab ? '' : 'none';
      if (S.showEventsTab) updatePenReason(side);
    }
  }
}

function addPenaltyAndClose(side) {
  addPenalty(side);
  const form = document.getElementById('ct-' + side + '-pen-form');
  const btn  = document.getElementById('ct-' + side + '-pen-add-btn');
  form.classList.remove('open');
  btn.textContent = '+ Strafe hinzufügen';
}

function switchTab(tab) {
  const allTabs = ['admin','teams','strafen','auszeiten','settings','danger','events','musik'];
  const tabArea = document.getElementById('ct-tab-area');

  // Find currently active tab
  const currentActive = allTabs.find(t => {
    const btn = document.getElementById('tab-btn-' + t);
    return btn && btn.classList.contains('active');
  });

  // Toggle: clicking active tab closes it; unknown tab names do nothing
  const isKnownTab = allTabs.includes(tab);
  const opening = isKnownTab && currentActive !== tab;

  allTabs.forEach(t => {
    const btn  = document.getElementById('tab-btn-' + t);
    const pane = document.getElementById('tab-' + t);
    const isTarget = t === tab && opening;
    if (btn)  btn.classList.toggle('active', isTarget);
    if (pane) pane.classList.toggle('active', isTarget);
  });

  if (tabArea) tabArea.classList.toggle('tab-open', opening);
  if (opening && tab === 'events') renderEvents();
}

function renderController() {
  const s = S;
  const fmt = t => { const m=Math.floor(t/60),sc=t%60; return `${m}:${String(sc).padStart(2,'0')}`; };
  const fmtClock = t => {
    const disp = S.ctrlCountUp ? (S.periodSecs - t) : t;
    const d = Math.max(0, disp);
    return `${Math.floor(d/60)}:${String(d%60).padStart(2,'0')}`;
  };

  // Clock in control bar
  const clockStr = fmtClock(s.clock);
  const barClock = document.getElementById('ct-bar-clock');
  barClock.textContent = clockStr;
  barClock.className = 'ct-bar-clock ' + (s.running ? 'running' : 'stopped');

  // Toggle btn
  const tb = document.getElementById('ct-toggle-btn');
  tb.innerHTML = (s.running ? '◼ STOPPEN' : '▶ STARTEN') + '<span class="ct-toggle-hint">(Leertaste)</span>';
  tb.className = 'ct-bar-toggle ' + (s.running ? 'stop' : 'start');

  // Period chip
  const pnames3 = ['1. DRITTEL','2. DRITTEL','3. DRITTEL','VERLÄNGERUNG'];
  const pnames2 = ['1. HALBZEIT','2. HALBZEIT','VERLÄNGERUNG'];
  const pnames  = s.maxPeriods === 3 ? pnames3 : pnames2;
  document.getElementById('ct-period-chip').textContent = pnames[s.period-1] || 'ENDE';

  // Scores + team names in bar
  document.getElementById('ct-home-score').textContent = s.homeScore;
  document.getElementById('ct-away-score').textContent = s.awayScore;
  document.getElementById('ct-bar-home-name').textContent = s.homeName;
  document.getElementById('ct-bar-away-name').textContent = s.awayName;

  // Bar color accents
  document.getElementById('ct-home-score').style.color = s.homeAccent || 'var(--lime)';
  document.getElementById('ct-away-score').style.color = s.awayAccent || 'var(--cyan)';
  document.getElementById('ct-bar-home-name').style.color = s.homeAccent || 'var(--lime)';
  document.getElementById('ct-bar-away-name').style.color = s.awayAccent || 'var(--cyan)';

  // Penalty indicators in bar – kürzeste laufende Strafe groß, zweite darunter kleiner
  ['home','away'].forEach(side => {
    const el1 = document.getElementById('ct-' + side + '-pen-count');
    const el2 = document.getElementById('ct-' + side + '-pen-count2');
    const pens = s[side + 'Penalties'] || [];
    const running = runningPenIds(pens, maxPensFor(s));
    const ticking = pens.filter(p => !p.waiting && !isQueuedByCap(p, running))
      .sort((a, b) => a.remaining - b.remaining || a.id - b.id);
    // Ohne laufende Strafe (nur wartende): kürzeste Restzeit anzeigen wie bisher
    const list = ticking.length ? ticking : [...pens].sort((a, b) => a.remaining - b.remaining);
    const txt = p => `${Math.floor(p.remaining/60)}:${String(p.remaining%60).padStart(2,'0')}`;
    const show = (el, p, label, blink) => {
      if (!el) return;
      if (!p) { el.style.display = 'none'; el.classList.remove('blink'); return; }
      el.textContent = label;
      el.style.display = 'block';
      el.classList.toggle('blink', blink);
    };
    const home = side === 'home';
    const lbl = p => home ? `● STRAFE ${txt(p)}` : `STRAFE ${txt(p)} ●`;
    const lbl2 = p => home ? `● ${txt(p)}` : `${txt(p)} ●`;
    const blink = p => !!p && ticking.includes(p) && p.remaining <= 10;
    show(el1, list[0], list[0] ? lbl(list[0]) : '', blink(list[0]));
    show(el2, list[1], list[1] ? lbl2(list[1]) : '', blink(list[1]));
  });

  // Timeout indicators in bar
  document.getElementById('ct-home-to-running').style.display =
    (s.activeTimeout && s.activeTimeout.team === 'home') ? 'block' : 'none';
  document.getElementById('ct-away-to-running').style.display =
    (s.activeTimeout && s.activeTimeout.team === 'away') ? 'block' : 'none';

  // Timeouts
  ['home','away'].forEach(side => {
    const used = s[side + 'ToUsed'];
    const badge = document.getElementById('ct-' + side + '-to-badge');
    const btn   = document.getElementById('ct-' + side + '-to-btn');
    badge.textContent = used ? '1× VERBRAUCHT' : '1× VERFÜGBAR';
    badge.className = 'timeout-badge ' + (used ? 'used' : 'avail');
    btn.disabled = used || !!s.activeTimeout;
    btn.style.opacity = (used || !!s.activeTimeout) ? '.4' : '1';
  });

  // Active timeout box (tab card - hide, now shown in control bar)
  const toCard = document.getElementById('ct-to-active-card');
  if (toCard) toCard.style.display = 'none';

  // Secondary clock in control bar (pause or timeout)
  const secClock = document.getElementById('ct-secondary-clock');
  const secLabel = document.getElementById('ct-secondary-label');
  const secTime  = document.getElementById('ct-secondary-time');
  if (secClock && secLabel && secTime) {
    if (s.activeTimeout) {
      secClock.style.display = 'flex';
      const toTeamName = s.activeTimeout.team === 'home' ? s.homeName : s.awayName;
      secLabel.textContent = `AUSZEIT · ${toTeamName}`;
      secLabel.style.color = 'var(--orange)';
      secTime.style.color  = 'var(--orange)';
      secTime.textContent  = fmt(s.activeTimeout.remaining);
    } else if (s.pause) {
      secClock.style.display = 'flex';
      secLabel.textContent = 'PAUSE';
      secLabel.style.color = 'var(--purple, #b44fff)';
      secTime.style.color  = 'var(--purple, #b44fff)';
      secTime.textContent  = fmt(s.pause.remaining);
    } else {
      secClock.style.display = 'none';
    }
  }

  // Dir toggle sync
  updateDirToggles();

  // Buzzer toggle sync
  const bt = document.getElementById('ct-buzzer-toggle');
  const bk = document.getElementById('ct-buzzer-knob');
  const bl = document.getElementById('ct-buzzer-label');
  if (bt) {
    bt.style.background = s.buzzerEnabled ? 'var(--lime)' : '';
    bk.style.left = s.buzzerEnabled ? '22px' : '2px';
    bl.textContent = s.buzzerEnabled ? 'AN' : 'AUS';
  }
  _updateBuzzerToggleUI('ct-pause-buzzer',   s.pauseBuzzerEnabled   !== false);
  _updateBuzzerToggleUI('ct-timeout-buzzer', s.timeoutBuzzerEnabled !== false);
  renderBuzzerSoundPicker();
  syncMusicToggleUI();

  // Penalty lists + count badges in header
  renderPenList('home', s.homePenalties, fmt);
  renderPenList('away', s.awayPenalties, fmt);
  ['home','away'].forEach(side => {
    const badge = document.getElementById('ct-' + side + '-pen-count-badge');
    if (!badge) return;
    const count = s[side + 'Penalties'].length;
    if (count) {
      badge.textContent = count + ' AKTIV';
      badge.style.display = 'inline';
    } else {
      badge.style.display = 'none';
    }
  });

  // Penalty shootout controller state
  const psActive = s.penaltyShootout && s.penaltyShootout.active;
  if (psActive) renderPenaltyShootoutCtrl();

  // PS-Card nur sichtbar wenn PS aktiv
  const psCard = document.getElementById('ct-ps-card');
  if (psCard) psCard.style.display = psActive ? '' : 'none';

  // Flow-Knoten im Spielabschnitt-Card: Zustände live aktualisieren
  const inOT = s.period > s.maxPeriods;
  // Perioden-Knoten
  for (let i = 1; i <= s.maxPeriods; i++) {
    const el = document.getElementById('ct-flow-p-' + i);
    if (!el) continue;
    const past    = inOT || i < s.period;
    const current = !inOT && i === s.period;
    el.style.background  = current ? 'var(--lime)' : past ? 'rgba(255,255,255,.09)' : 'transparent';
    el.style.color       = current ? '#0a0a0a' : past ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.45)';
    el.style.borderColor = current ? 'var(--lime)' : 'rgba(255,255,255,.12)';
  }
  // Pause-Knoten
  for (let j = 1; j < s.maxPeriods; j++) {
    const el = document.getElementById('ct-flow-pause-' + j);
    if (!el) continue;
    const running = !!s.pause;
    el.disabled = running;
    el.style.background  = running ? 'rgba(180,79,255,.14)' : 'transparent';
    el.style.color       = running ? 'var(--purple,#b44fff)' : 'rgba(255,255,255,.4)';
    el.style.borderColor = running ? 'rgba(180,79,255,.35)' : 'rgba(255,255,255,.12)';
  }
  // VL-Knoten
  const vlNode = document.getElementById('ct-flow-vl');
  if (vlNode) {
    vlNode.disabled = inOT;
    vlNode.style.background  = inOT ? 'rgba(255,140,0,.14)' : 'transparent';
    vlNode.style.color       = inOT ? 'var(--orange)' : 'rgba(255,255,255,.4)';
    vlNode.style.borderColor = inOT ? 'rgba(255,140,0,.35)' : 'rgba(255,255,255,.12)';
  }
  // PS-Knoten
  const psNode = document.getElementById('ct-flow-ps');
  if (psNode) {
    psNode.disabled = psActive;
    psNode.style.background  = psActive ? 'rgba(255,140,0,.14)' : 'transparent';
    psNode.style.color       = psActive ? 'var(--orange)' : 'rgba(255,255,255,.4)';
    psNode.style.borderColor = psActive ? 'rgba(255,140,0,.35)' : 'rgba(255,255,255,.12)';
  }
  // Legende: konfigurierte Zeiten
  const flowLegend = document.getElementById('ct-flow-legend');
  if (flowLegend) {
    const pMin   = Math.round(s.periodSecs / 60);
    const pausMin = Math.round((s.pauseSecs || 600) / 60);
    const otMin  = Math.round((s.otSecs || _defaultOtSecs()) / 60);
    const pLabel = s.maxPeriods === 3 ? 'Drittel' : 'HZ';
    flowLegend.textContent = `${s.maxPeriods} × ${pMin} Min  ·  Pause ${pausMin} Min  ·  VL ${otMin} Min`;
  }

  // Smart auto-collapse in Spiel tab (only on first render, not on every tick)
  if (!renderController._collapseInitDone) {
    renderController._collapseInitDone = true;
    setCardCollapsed('ct-admin-setup-card', s.gameStarted);
    if (psActive) setCardCollapsed('ct-ps-card', false);
  }

  // Mobile-Ansicht (Logos, Perioden-Segmente, Uhr-Label) synchron halten
  if (typeof renderMobileBars === 'function') renderMobileBars(s);
}

function renderPenList(side, pens, fmt) {
  const c = document.getElementById('ct-' + side + '-pen-list');
  const typeLabel = (secs, p) => { if (p&&p.redCardLabel) return p.redCardLabel+' 2+2'; if (p&&p.doubleFirst) return '2+2 MIN (1)'; if (p&&p.doubleSecond) return '2+2 MIN (2)'; if (p&&p.waiting) return '2+2 MIN (2)'; if (p&&p.personal) return '10 MIN PERS.'; return secs<=120?'2 MIN':'10 MIN'; };

  // §603.3/§603.7: Welche Strafen werden tatsächlich gemessen? Der Rest wartet.
  const running = runningPenIds(pens, maxPensFor(S));
  const isWaiting = p => p.waiting || isQueuedByCap(p, running);
  const timeText = p => isWaiting(p) ? '– –' : fmt(p.remaining);
  const badgeText = p => typeLabel(p.secs, p) + (isQueuedByCap(p, running) ? ' · WARTET' : '') + (p.paired ? ' · GEPAART' : '');

  if (!pens.length) {
    c.innerHTML = '<div class="empty-msg">Keine aktiven Strafen</div>';
    return;
  }

  // index existing rendered items by id
  const existing = {};
  c.querySelectorAll('.penalty-item[data-id]').forEach(el => {
    existing[el.dataset.id] = el;
  });
  const currentIds = new Set(pens.map(p => String(p.id)));

  // remove stale entries
  Object.keys(existing).forEach(id => { if (!currentIds.has(id)) existing[id].remove(); });

  // remove empty-msg if present
  const emptyEl = c.querySelector('.empty-msg');
  if (emptyEl) emptyEl.remove();

  // update or create
  pens.forEach(p => {
    const idStr = String(p.id);
    if (existing[idStr]) {
      // only update the time + badge — no DOM rebuild, no animation re-trigger
      const el = existing[idStr];
      el.querySelector('.pen-time').textContent = timeText(p);
      const badge = el.querySelector('.pen-badge');
      if (badge) badge.textContent = badgeText(p);
      el.classList.toggle('pen-waiting', isWaiting(p));
    } else {
      const d = document.createElement('div');
      d.className = 'penalty-item' + (isWaiting(p) ? ' pen-waiting' : '');
      d.dataset.id = idStr;
      d.innerHTML = `
        <div class="pen-num">#${p.number}</div>
        <div class="pen-time">${timeText(p)}</div>
        <div class="pen-badge">${badgeText(p)}</div>
        <div class="pen-del" onclick="removePenaltyWithDialog('${side}',${p.id})">\u2715</div>
      `;
      c.appendChild(d);
    }
  });
}

function startPauseWithDialog() {
  if (S.pause) return;
  const pauseMin = Math.round((S.pauseSecs || 600) / 60);
  ctConfirm({
    icon: '⏸',
    title: 'Pause starten?',
    body: `${pauseMin}-minütige Pause starten?`,
    okLabel: '▶ Pause starten',
    okClass: 'btn-lime',
    onOk: () => { startPause(); _flowPauseCallback = false; },
  });
}

function startPenaltyShootoutWithDialog() {
  if (S.penaltyShootout && S.penaltyShootout.active) return;
  ctConfirm({
    icon: '🥊',
    title: 'Penaltyschießen starten?',
    body: 'Startet das Penaltyschießen im Presentation Mode. Erste Runde: 5 verschiedene Feldspieler. Bei Gleichstand danach: beliebiger Feldspieler, auch mehrfach.',
    okLabel: '▶ Starten',
    okClass: 'btn-orange',
    onOk: () => startPenaltyShootout(),
  });
}

function pushAndRender() {
  push();
  saveState();
  renderController();
  renderPip(S);
}

// ── Styled confirm modal ──
function ctConfirm({ icon = '⚠', title, body = '', okLabel = 'Bestätigen', okClass = 'btn-danger', onOk, onCancel, input = null } = {}) {
  const modal     = document.getElementById('ct-confirm-modal');
  const iconEl    = document.getElementById('ct-confirm-icon');
  const titleEl   = document.getElementById('ct-confirm-title');
  const bodyEl    = document.getElementById('ct-confirm-body');
  const okBtn     = document.getElementById('ct-confirm-ok');
  const cancelBtn = document.getElementById('ct-confirm-cancel');
  const inputRow  = document.getElementById('ct-confirm-input-row');
  const inputEl   = document.getElementById('ct-confirm-input');
  const inputLbl  = document.getElementById('ct-confirm-input-label');
  const inputUnit = document.getElementById('ct-confirm-input-unit');

  iconEl.textContent  = icon;
  titleEl.textContent = title;
  bodyEl.textContent  = body;
  okBtn.textContent   = okLabel;
  okBtn.className     = `btn ${okClass}`;
  okBtn.style.flex    = '1';

  // Optional input field
  if (inputRow) {
    if (input) {
      if (inputLbl)  inputLbl.textContent  = input.label || '';
      if (inputUnit) inputUnit.textContent = input.unit  || 'Min';
      if (inputEl) {
        inputEl.value = input.value ?? 10;
        inputEl.min   = String(input.min ?? 1);
        inputEl.max   = String(input.max ?? 60);
      }
      inputRow.style.display = '';
      setTimeout(() => inputEl && inputEl.focus(), 80);
    } else {
      inputRow.style.display = 'none';
    }
  }

  modal.classList.add('open');

  const close = () => {
    modal.classList.remove('open');
    if (inputRow) inputRow.style.display = 'none';
    okBtn.removeEventListener('click', handleOk);
    cancelBtn.removeEventListener('click', handleCancel);
    modal.removeEventListener('click', handleBackdrop);
  };
  const handleOk      = () => { const val = (input && inputEl) ? inputEl.value : undefined; close(); onOk?.(val); };
  const handleCancel  = () => { close(); onCancel?.(); };
  const handleBackdrop = e => { if (e.target === modal) handleCancel(); };

  okBtn.addEventListener('click', handleOk);
  cancelBtn.addEventListener('click', handleCancel);
  modal.addEventListener('click', handleBackdrop);
}

function ctAlert({ icon = '✓', title, body = '' } = {}) {
  const modal   = document.getElementById('ct-confirm-modal');
  const iconEl  = document.getElementById('ct-confirm-icon');
  const titleEl = document.getElementById('ct-confirm-title');
  const bodyEl  = document.getElementById('ct-confirm-body');
  const okBtn   = document.getElementById('ct-confirm-ok');
  const cancelBtn = document.getElementById('ct-confirm-cancel');

  iconEl.textContent  = icon;
  titleEl.textContent = title;
  bodyEl.textContent  = body;
  okBtn.textContent   = 'OK';
  okBtn.className     = 'btn btn-lime';
  okBtn.style.flex    = '1';
  cancelBtn.style.display = 'none';

  modal.classList.add('open');

  const close = () => {
    modal.classList.remove('open');
    cancelBtn.style.display = '';
    okBtn.removeEventListener('click', close);
    modal.removeEventListener('click', handleBackdrop);
  };
  const handleBackdrop = e => { if (e.target === modal) close(); };
  okBtn.addEventListener('click', close);
  modal.addEventListener('click', handleBackdrop);
}

