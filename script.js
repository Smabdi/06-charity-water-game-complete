const startBtn = document.getElementById('startBtn');
const mainArea = document.querySelector('.main-area');
const goodjob = document.getElementById('goodjob');
const bucket = document.getElementById('bucket');
const scoreEl = document.getElementById('score');
const timerEl = document.getElementById('timer');
const gameOverScreen = document.getElementById('gameOverScreen');
const restartBtn = document.getElementById('restartBtn');
const resetBtn = document.getElementById('resetBtn');

// Audio assets (place audio files under /audio in the project)
const audioPaths = {
  collect: 'audio/water-droplet-1.mp3',
  miss: 'audio/water-droplet-6.mp3',
  click: 'audio/game-start.mp3',
  win: 'audio/game-win.mp3',
  over: 'audio/game-over.mp3'
};
let collectSound, missSound, clickSound, winSound;
let gameOverSound;
try {
  collectSound = new Audio(audioPaths.collect);
  missSound = new Audio(audioPaths.miss);
  clickSound = new Audio(audioPaths.click);
  winSound = new Audio(audioPaths.win);
  gameOverSound = new Audio(audioPaths.over);
  // gentle default volumes
  [collectSound, missSound, clickSound, winSound, gameOverSound].forEach(s => { if (s) s.volume = 0.6; });
} catch (e) {
  // If files aren't present, fail gracefully
  console.warn('Audio files not loaded:', e);
}

function playSound(sound) {
  if (!sound) return false;
  try { sound.currentTime = 0; void sound.play(); return true; } catch (e) { /* ignore playback errors */ }
  return false;
}

// Web Audio fallback (generates short tones so game has audible feedback even without files)
let audioCtx = null;
function ensureAudioContext() {
  if (audioCtx) return audioCtx;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) {
    console.warn('WebAudio not supported', e);
  }
  return audioCtx;
}

function playGeneratedTone({ freq = 440, type = 'sine', duration = 0.12, gain = 0.12, when = 0 }) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const start = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(start);
  o.stop(start + duration + 0.02);
}

function playGeneratedCollect() { playGeneratedTone({ freq: 880, type: 'sine', duration: 0.12, gain: 0.18 }); }
function playGeneratedMiss() { playGeneratedTone({ freq: 220, type: 'sine', duration: 0.18, gain: 0.16 }); }
function playGeneratedClick() { playGeneratedTone({ freq: 1200, type: 'square', duration: 0.06, gain: 0.08 }); }
function playGeneratedWin() {
  const ctx = ensureAudioContext(); if (!ctx) return;
  // small arpeggio
  playGeneratedTone({ freq: 880, type: 'sine', duration: 0.12, gain: 0.16, when: 0 });
  playGeneratedTone({ freq: 1046.5, type: 'sine', duration: 0.12, gain: 0.14, when: 0.12 });
  playGeneratedTone({ freq: 1318.5, type: 'sine', duration: 0.18, gain: 0.18, when: 0.26 });
}
function playGeneratedLose() { playGeneratedTone({ freq: 160, type: 'sawtooth', duration: 0.35, gain: 0.18 }); }

// Unlock audio on first user gesture (covers more browsers than only the start button)
function unlockAudioOnGesture() {
  function unlock() {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(()=>{});
    }
    // attempt to play a tiny click to unlock audio playback
    const ok = playSound(clickSound);
    if (!ok) playGeneratedClick();
    // remove listeners after first gesture
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  }
  document.addEventListener('pointerdown', unlock, { once: true, passive: true });
  document.addEventListener('keydown', unlock, { once: true });
}

// start the unlock watcher immediately so any initial gesture will enable audio
unlockAudioOnGesture();



// droplet emojis
const GOOD_DROP = '💧';
const BAD_DROP = '🌢';

let gameRunning = false;
let dropInterval;
let timerInterval;
let score = 0;
let timeLeft = 60;
let bucketX = window.innerWidth / 2;
let lastMainWidth = mainArea ? mainArea.offsetWidth : window.innerWidth;
let isTouching = false;
// Difficulty configuration
const DIFFICULTIES = {
  easy: {
    spawnInterval: 1000, // in ms
    fallBase: 4500,
    fallRandom: 2000,
    time: 90,
    winScore: 15
  },
  normal: {
    spawnInterval: 800,
    fallBase: 4000,
    fallRandom: 2000,
    time: 60,
    winScore: 30
  },
  hard: {
    spawnInterval: 600,
    fallBase: 3000,
    fallRandom: 1800,
    time: 45,
    winScore: 40
  }
};
let currentDifficulty = 'normal';
let currentConfig = DIFFICULTIES[currentDifficulty];
const hudEl = document.getElementById('gameHud');
const hudDiff = document.getElementById('hudDifficulty');
const hudTarget = document.getElementById('hudTarget');
// Milestone tracking
const MILESTONES = [
  { score: 10, msg: 'Halfway there!' },
  { score: 20, msg: 'Great progress!' },
  { score: 30, msg: "You're unstoppable!" }
];
let triggeredMilestones = new Set();

// start game
function startGame() {
  startBtn.style.opacity = '0';
  startBtn.style.transform = 'scale(0.8)';

  setTimeout(() => {
    startBtn.style.display = 'none';
    console.log('Game started!');
    gameRunning = true;
    score = 0;
    // reset milestone tracking
    triggeredMilestones.clear();
    // read difficulty selection before starting (so milestone uses selected difficulty)
    const menu = document.getElementById('difficultyMenu');
    if (menu) {
      const selected = menu.querySelector('input[name="difficulty"]:checked');
      currentDifficulty = selected ? selected.value : currentDifficulty;
      currentConfig = DIFFICULTIES[currentDifficulty] || currentConfig;
    }
    // compute halfway milestone rounded up based on the chosen difficulty
    const halfway = Math.ceil(currentConfig.winScore / 2);
    // replace first milestone with the computed halfway message
    MILESTONES[0] = { score: halfway, msg: `Halfway there! (${halfway})` };
    timeLeft = currentConfig.time;
    scoreEl.textContent = score;
    timerEl.textContent = timeLeft;
    gameOverScreen.classList.add('hidden');
    resetBtn.classList.remove('hidden');
  // hide difficulty menu once playing
  const diffForm = document.getElementById('difficultyMenu');
  if (diffForm) diffForm.classList.remove('open');

    // update and show HUD
    if (hudEl) {
      hudDiff.textContent = `Difficulty: ${currentDifficulty.charAt(0).toUpperCase() + currentDifficulty.slice(1)}`;
      hudTarget.textContent = `Win target: ${currentConfig.winScore}`;
      hudEl.style.display = 'block';
      hudEl.setAttribute('aria-hidden', 'false');
    }

  // play the game start sound right when drops/timer begin
  if (!playSound(clickSound)) playGeneratedClick();
  startDroplets();
  startTimer();
    moveBucket();
  }, 300);
}

// Start button toggles difficulty menu; if menu is open, it starts the game
function toggleMenuOrStart() {
  const diffForm = document.getElementById('difficultyMenu');
  if (!diffForm) {
    startGame();
    return;
  }
  const isOpen = diffForm.classList.contains('open');
  if (!isOpen) {
    diffForm.classList.add('open');
    startBtn.setAttribute('aria-expanded', 'true');
  } else {
    // close menu and start
    diffForm.classList.remove('open');
    startBtn.setAttribute('aria-expanded', 'false');
    startGame();
  }
}

// droplet spawner
function startDroplets() {
  clearInterval(dropInterval);
  dropInterval = setInterval(createDroplet, currentConfig.spawnInterval);
}

// create droplets
function createDroplet() {
  if (!gameRunning) return;
  const drop = document.createElement('div');
  drop.classList.add('droplet');

  const isGood = Math.random() > 0.45;
  drop.textContent = isGood ? GOOD_DROP : BAD_DROP;
  drop.classList.add(isGood ? 'good' : 'bad');

  // place droplet using percentage so it scales with container width
  const mainWidth = mainArea.offsetWidth;
  const dropX = Math.random() * (mainWidth - 40);
  const percentLeft = (dropX / mainWidth) * 100;
  drop.style.left = `${percentLeft}%`;
  drop.style.top = `14vh`;
  mainArea.appendChild(drop);

  const fallDuration = currentConfig.fallBase + Math.random() * currentConfig.fallRandom;
  drop.style.transition = `top ${fallDuration}ms linear`;
  requestAnimationFrame(() => {
    drop.style.top = `${mainArea.offsetHeight + 30}px`;
  });

  const checkCollision = setInterval(() => {
    if (!gameRunning) {
      clearInterval(checkCollision);
      return;
    }
    const dropRect = drop.getBoundingClientRect();
    const bucketRect = bucket.getBoundingClientRect();

    if (
      dropRect.bottom >= bucketRect.top &&
      dropRect.top <= bucketRect.bottom &&
      dropRect.left <= bucketRect.right &&
      dropRect.right >= bucketRect.left
    ) {
      if (drop.classList.contains('good')) {
        // Add collection animation + sound
        drop.classList.add('collecting');
  if (!playSound(collectSound)) playGeneratedCollect();
        score++;
        scoreEl.textContent = score;
        // Check milestones
        MILESTONES.forEach(m => {
          if (score === m.score && score <= currentConfig.winScore && !triggeredMilestones.has(m.score)) {
            triggeredMilestones.add(m.score);
            showGoodJob(m.msg, 1200);
          }
        });
        // default popup if no milestone
        if (!triggeredMilestones.has(score)) showGoodJob();
        // Remove drop after animation completes
        setTimeout(() => drop.remove(), 400);
      } else if (drop.classList.contains('bad')) {
        // Add collection animation for bad drops
        drop.classList.add('collecting');
  if (!playSound(missSound)) playGeneratedMiss();
        if (score > 0) {
          score--;
          scoreEl.textContent = score;
          // Remove drop after animation completes
          setTimeout(() => drop.remove(), 400);
        } else {
          endGame(false);
        }
      } else {
        endGame(false);
      }

      if (score === currentConfig.winScore) {
        celebrateWin();
        // pass true to indicate a win so the overlay can change text
        endGame(true);
      }
      
      clearInterval(checkCollision);
    }

    // remove if hits ground
    if (dropRect.top > mainArea.offsetHeight + 100) {
  // Add miss animation when drop hits ground + play sound
  drop.classList.add('missing');
  if (!playSound(missSound)) playGeneratedMiss();
      // Remove drop after animation completes
      setTimeout(() => drop.remove(), 600);
      clearInterval(checkCollision);
    }
  }, 50);

  setTimeout(() => {
      // Only remove if not already being animated
      if (!drop.classList.contains('collecting') && !drop.classList.contains('missing')) {
    drop.remove();
      }
    clearInterval(checkCollision);
  }, fallDuration);
}

// bucket movement
function moveBucket() {
  bucket.style.left = `${bucketX - bucket.offsetWidth / 2}px`;
}

window.addEventListener('mousemove', (e) => {
  if (!gameRunning) return;
  bucketX = e.clientX;
  moveBucket();
});

// Keyboard controls: left/right arrows to move bucket, Space/Enter to start or restart
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') {
    bucketX = Math.max(0, bucketX - 30);
    moveBucket();
  } else if (e.key === 'ArrowRight') {
    bucketX = Math.min(window.innerWidth, bucketX + 30);
    moveBucket();
  } else if ((e.key === ' ' || e.key === 'Enter') && !gameRunning) {
    // start or restart
    startGame();
  }
});

// Touch controls: allow dragging the bucket on touch devices
window.addEventListener('touchstart', (e) => {
  if (!gameRunning) return;
  isTouching = true;
  const touch = e.touches[0];
  bucketX = touch.clientX;
  moveBucket();
});

window.addEventListener('touchmove', (e) => {
  if (!gameRunning || !isTouching) return;
  const touch = e.touches[0];
  bucketX = touch.clientX;
  moveBucket();
});

window.addEventListener('touchend', () => {
  isTouching = false;
});

// Handle window resize: convert existing droplet positions to percentages and scale bucket
window.addEventListener('resize', () => {
  const newWidth = mainArea.offsetWidth;
  const prevWidth = lastMainWidth || newWidth;

  // adjust bucketX proportionally to avoid jumps
  const widthRatio = newWidth / prevWidth;
  bucketX = bucketX * widthRatio;
  moveBucket();

  // update droplets: if droplets were positioned with pixels, convert to percent;
  // if they already have percent strings, re-normalize them to the new width
  document.querySelectorAll('.droplet').forEach((drop) => {
    const leftValue = drop.style.left || '';
    if (leftValue.endsWith('%')) {
      // read percent, leave as percent (keeps same relative position)
      // but ensure it's recomputed to remain valid
      const pct = parseFloat(leftValue);
      // clamp
      const clamped = Math.max(0, Math.min(100, pct));
      drop.style.left = `${clamped}%`;
    } else if (leftValue.endsWith('px')) {
      // convert pixel value to percent of new width
      const px = parseFloat(leftValue);
      const pct = (px / prevWidth) * 100;
      drop.style.left = `${pct}%`;
    } else {
      // fallback: compute from bounding rect
      const rect = drop.getBoundingClientRect();
      const mainRect = mainArea.getBoundingClientRect();
      const px = rect.left - mainRect.left;
      const pct = (px / newWidth) * 100;
      drop.style.left = `${Math.max(0, Math.min(100, pct))}%`;
    }
  });

  lastMainWidth = newWidth;
});

// timer
function startTimer() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!gameRunning) return;
    timeLeft--;
    timerEl.textContent = timeLeft;
    // announce timer change for screen readers
    timerEl.setAttribute('aria-live', 'polite');
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

// end game
function endGame() {
  // default: loss unless win flag passed
  const wasWin = arguments[0] === true;
  if (!gameRunning && !wasWin) return;
  gameRunning = false;
  clearInterval(dropInterval);
  clearInterval(timerInterval);

  // remove all droplets
  document.querySelectorAll('.droplet').forEach((d) => d.remove());


  // show overlay (either Game Over or You Win)
  const title = gameOverScreen.querySelector('h2');
  if (wasWin) {
    title.textContent = 'You Win';
    if (!playSound(winSound)) playGeneratedWin();
  } else {
    title.textContent = 'Game Over';
    // play the dedicated game over sound
    if (!playSound(gameOverSound)) playGeneratedLose();
  }
  resetBtn.classList.add('hidden');
  gameOverScreen.classList.remove('hidden');
  gameOverScreen.style.display = 'block';
  // focus the restart button for keyboard users
  restartBtn.focus();
  // hide HUD
  if (hudEl) {
    hudEl.style.display = 'none';
    hudEl.setAttribute('aria-hidden', 'true');
  }
}

// restart game
function restartGame() {
  clearInterval(dropInterval);
  clearInterval(timerInterval);

  // reset values
  score = 0;
  // reset time to the currently selected difficulty default but do not start timer
  const menu = document.getElementById('difficultyMenu');
  if (menu) {
    const selected = menu.querySelector('input[name="difficulty"]:checked');
    currentDifficulty = selected ? selected.value : currentDifficulty;
    currentConfig = DIFFICULTIES[currentDifficulty] || currentConfig;
  }
  timeLeft = currentConfig.time;
  scoreEl.textContent = score;
  timerEl.textContent = timeLeft;

  // clear droplets
  document.querySelectorAll('.droplet').forEach((d) => d.remove());

  // hide game over screen
  resetBtn.classList.remove('hidden');
  gameOverScreen.classList.add('hidden');
  gameOverScreen.style.display = 'none';
  // show difficulty menu again so player can choose new level and show start button
  const diffForm = document.getElementById('difficultyMenu');
  if (diffForm) diffForm.style.display = '';
  if (startBtn) {
    startBtn.style.display = '';
    startBtn.style.opacity = '1';
    startBtn.style.transform = 'scale(1)';
  }
  // hide HUD until new game starts
  if (hudEl) {
    hudEl.style.display = 'none';
    hudEl.setAttribute('aria-hidden', 'true');
  }
  // set gameRunning false and don't start droplets/timers: idle state until user presses Start
  gameRunning = false;
}

function resetGame() {
  if (!gameRunning) return; // only works mid-game
  clearInterval(dropInterval);
  clearInterval(timerInterval);

  // reset values instantly
  score = 0;
  timeLeft = 60;
  scoreEl.textContent = score;
  timerEl.textContent = timeLeft;

  // remove all droplets
  document.querySelectorAll('.droplet').forEach((d) => d.remove());

  // restart fresh round
  startDroplets();
  startTimer();
}


// wire toggle handler for start
// Ensure audio context is resumed on user gesture but do NOT play the start sound here
startBtn.addEventListener('click', (e) => {
  // ensure audio context exists and is resumed on user gesture
  const ctx = ensureAudioContext(); if (ctx && ctx.state === 'suspended') { ctx.resume().catch(()=>{}); }
  toggleMenuOrStart(e);
});
restartBtn.addEventListener('click', (e) => { const ok = playSound(clickSound); if (!ok) playGeneratedClick(); restartGame(e); });
resetBtn.addEventListener('click', (e) => { const ok = playSound(clickSound); if (!ok) playGeneratedClick(); resetGame(e); });

// Make focusable for keyboard users
startBtn.setAttribute('tabindex', '0');
restartBtn.setAttribute('tabindex', '0');
resetBtn.setAttribute('tabindex', '0');
mainArea.setAttribute('tabindex', '0');


// popup animation
function showGoodJob(message = 'Good job!', duration = 800) {
  goodjob.textContent = message;
  goodjob.classList.remove('hidden');
  void goodjob.offsetWidth;
  goodjob.classList.add('pop');

  setTimeout(() => {
    goodjob.classList.remove('pop');
    setTimeout(() => {
      goodjob.classList.add('hidden');
      // restore default text
      goodjob.textContent = 'Good job!';
    }, 250);
  }, duration);
}

// Levelup
function celebrateWin() {
  // Launch confetti bursts for a short time
  const duration = 2000; // 2 seconds
  const end = Date.now() + duration;

  (function frame() {
    confetti({
      particleCount: 5,
      angle: 60,
      spread: 55,
      origin: { x: 0 },
      colors: ['#FFC907', '#4FCB53', '#2E9DF7', '#FF902A', '#F5402C']
    });
    confetti({
      particleCount: 5,
      angle: 120,
      spread: 55,
      origin: { x: 1 },
      colors: ['#FFC907', '#4FCB53', '#2E9DF7', '#FF902A', '#F5402C']
    });

    if (Date.now() < end) {
      requestAnimationFrame(frame);
    }
  })();
}
