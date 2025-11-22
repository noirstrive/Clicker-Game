/* ---------- CONFIG & IMAGE PATHS ---------- */
const CONFIG = {
  baseCycleSeconds: 10 * 60, // 10 minutes per stage
  stages: 3,
  images: [
    "dirtblock1.png",
    "dirtblock2.png",
    "/dirtblock3.png"
  ],
  saveKey: "clicker_v1_save"
};

/* ---------- GAME STATE ---------- */
let state = {
  timeLeft: CONFIG.baseCycleSeconds, // seconds until next stage
  stage: 1,
  balance: 0,
  clickPower: 1,         // seconds removed per click
  pointsPerFullCycle: 10, // base points when full 3-stage cycle completes
  passivePerMinute: 0,   // points per minute passive
  timeReduction: 0,      // reduce seconds per cycle
  upgrades: {}           // bought upgrades map
};

/* ---------- SHOP DEFINITION (advanced) ---------- */
const SHOP_ITEMS = [
  {
    id: "click_power_2",
    title: "Click Power +1",
    desc: "Each click removes +1 extra second (stackable)",
    cost: 20,
    category: "Click",
    apply: () => { state.clickPower += 1; }
  },
  {
    id: "speed_small",
    title: "Speed: -30s",
    desc: "Reduces each 10min cycle by 30 seconds",
    cost: 40,
    category: "Speed",
    apply: () => { state.timeReduction += 30; }
  },
  {
    id: "passive_minute",
    title: "Passive +1/min",
    desc: "Gain +1 point per minute passively",
    cost: 60,
    category: "Passive",
    apply: () => { state.passivePerMinute += 1; }
  },
  {
    id: "points_boost",
    title: "Cycle Reward +5",
    desc: "Increase points given after full 3-stage cycle by +5",
    cost: 120,
    category: "Growth",
    apply: () => { state.pointsPerFullCycle += 5; }
  }
];

/* ---------- DOM REFERENCES ---------- */
const timerEl = document.getElementById("timer");
const progressEl = document.getElementById("progress");
const blockImg = document.getElementById("block-img");
const balanceEl = document.getElementById("balance");
const cycleInfoEl = document.getElementById("cycleInfo");
const shopGrid = document.getElementById("shopGrid");
const resetBtn = document.getElementById("resetSave");

/* ---------- SAVE / LOAD ---------- */
function saveState() {
  try {
    localStorage.setItem(CONFIG.saveKey, JSON.stringify(state));
  } catch (e) { console.warn("Save failed:", e); }
}
function loadState() {
  try {
    const saved = localStorage.getItem(CONFIG.saveKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      // shallow merge to keep new fields safe
      state = Object.assign(state, parsed);
    }
  } catch (e) { console.warn("Load failed:", e); }
}

/* ---------- UI UPDATES ---------- */
function updateTimerDisplay() {
  let minutes = Math.floor(state.timeLeft / 60);
  let seconds = state.timeLeft % 60;
  timerEl.textContent = `${minutes}:${String(seconds).padStart(2,"0")}`;
  // progress percent relative to configured cycle (with timeReduction)
  const effectiveCycle = Math.max(30, CONFIG.baseCycleSeconds - state.timeReduction);
  const elapsed = effectiveCycle - state.timeLeft;
  const percent = Math.max(0, Math.min(100, (elapsed / effectiveCycle) * 100));
  progressEl.style.width = percent + "%";
  // update small texts
  balanceEl.textContent = "Balance: " + Math.floor(state.balance);
  cycleInfoEl.textContent = `Stage: ${state.stage} / ${CONFIG.stages}`;
}

function setStageImage(idx) {
  const src = CONFIG.images[Math.max(0, Math.min(CONFIG.images.length-1, idx-1))];
  blockImg.src = src;
}

/* ---------- STAGE / CYCLE LOGIC ---------- */
function nextStage() {
  state.stage++;
  if (state.stage > CONFIG.stages) {
    // full cycle complete -> award points
    state.balance += state.pointsPerFullCycle;
    state.stage = 1;
  }
  // animate image change
  setStageImage(state.stage);
  blockImg.classList.remove("stage-change");
  // force reflow to restart animation
  void blockImg.offsetWidth;
  blockImg.classList.add("stage-change");

  // after stage change, recompute timeLeft for next stage:
  const effectiveCycle = Math.max(30, CONFIG.baseCycleSeconds - state.timeReduction);
  state.timeLeft = effectiveCycle;
  updateTimerDisplay();
  saveState();
}

/* ---------- TIMER LOOP ---------- */
let lastPassiveTick = Date.now();
function tickEverySecond() {
  // normal countdown
  state.timeLeft--;
  if (state.timeLeft < 0) {
    nextStage();
  }
  // passive income (per second ~ per minute rate)
  const now = Date.now();
  if (now - lastPassiveTick >= 1000) {
    // passive per minute -> per second fraction
    state.balance += (state.passivePerMinute / 60);
    lastPassiveTick = now;
  }
  updateTimerDisplay();
  saveState();
}

/* ---------- CLICK HANDLING ---------- */
blockImg.addEventListener("click", () => {
  // remove seconds equal to clickPower
  state.timeLeft = Math.max(0, state.timeLeft - state.clickPower);
  // immediate UI update
  updateTimerDisplay();
  saveState();
});

/* ---------- SHOP RENDER & BUY ---------- */
function renderShop() {
  shopGrid.innerHTML = "";
  SHOP_ITEMS.forEach(item => {
    const card = document.createElement("div");
    card.className = "shop-card";
    const meta = document.createElement("div");
    meta.className = "shop-meta";
    meta.innerHTML = `<div class="shop-title">${item.title}</div>
                      <div class="shop-desc">${item.desc}</div>`;
    const right = document.createElement("div");
    right.className = "shop-right";
    const cost = document.createElement("div");
    cost.textContent = `${item.cost} pts`;
    const btn = document.createElement("button");
    btn.className = "btn-buy";
    btn.textContent = "Buy";
    btn.onclick = () => buyItem(item);
    right.appendChild(cost);
    right.appendChild(btn);

    card.appendChild(meta);
    card.appendChild(right);
    shopGrid.appendChild(card);

    // hover / locked state support
    if (state.upgrades[item.id]) {
      btn.textContent = "Owned";
      btn.disabled = true;
      btn.style.opacity = 0.7;
    }
  });
  refreshShopButtons();
}

function refreshShopButtons() {
  // disable buy buttons if not enough funds
  document.querySelectorAll(".shop-card").forEach((card, idx) => {
    const item = SHOP_ITEMS[idx];
    const btn = card.querySelector(".btn-buy");
    if (state.upgrades[item.id]) {
      btn.disabled = true;
      btn.textContent = "Owned";
    } else if (state.balance < item.cost) {
      btn.disabled = true;
    } else {
      btn.disabled = false;
    }
  });
}

function buyItem(item) {
  if (state.balance < item.cost) return;
  state.balance -= item.cost;
  // apply upgrade and mark owned (for simplicity items are one-time)
  item.apply();
  state.upgrades[item.id] = true;
  renderShop();
  updateTimerDisplay();
  saveState();
}

/* ---------- RESET SAVE ---------- */
resetBtn.addEventListener("click", () => {
  if (!confirm("Reset save and upgrades?")) return;
  localStorage.removeItem(CONFIG.saveKey);
  // reset to defaults and reload page
  location.reload();
});

/* ---------- INIT ---------- */
function init() {
  loadState();
  // ensure state fields exist
  state.timeLeft = state.timeLeft ?? CONFIG.baseCycleSeconds;
  state.stage = state.stage ?? 1;
  state.balance = state.balance ?? 0;

  // compute effective cycle to clamp timeLeft if needed
  const effectiveCycle = Math.max(30, CONFIG.baseCycleSeconds - state.timeReduction);
  if (state.timeLeft > effectiveCycle) state.timeLeft = effectiveCycle;

  setStageImage(state.stage);
  updateTimerDisplay();
  renderShop();

  // start interval timer
  setInterval(tickEverySecond, 1000);

  // save every second (redundant but safe)
  setInterval(saveState, 1000);

  // refresh shop buttons occasionally (e.g., after passive income)
  setInterval(refreshShopButtons, 1500);
}

init();