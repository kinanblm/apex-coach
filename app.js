// Safe storage fallback for restricted preview sandboxes
const memoryStore = {};
const safeStorage = {
  /** @param {string} key */
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
    }
  },
  /** @param {string} key @param {string} val */
  setItem(key, val) {
    const str = String(val);
    try {
      window.localStorage.setItem(key, str);
    } catch {
      memoryStore[key] = str;
    }
  }
};

/** @type {{ role: 'user' | 'bot', text: string }[]} */
const defaultChat = [
  { role: 'bot', text: "Yo! I'm your Apex Coach. Set up your profile first, or tell me what you trained today, what you're doing now, or what's next." }
];

const state = {
  profile: JSON.parse(safeStorage.getItem('apex_profile') || 'null'),
  plan: safeStorage.getItem('apex_plan') || '',
  chat: JSON.parse(safeStorage.getItem('apex_chat') || JSON.stringify(defaultChat)),
  apiKey: safeStorage.getItem('apex_api_key') || ''
};

// Navigation
const navBtns = document.querySelectorAll('.nav-btn');
const tabs = document.querySelectorAll('.tab');

/** @param {string} tabId */
function switchTab(tabId) {
  tabs.forEach(t => t.classList.toggle('active', t.id === tabId));
  navBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
}
navBtns.forEach(btn => btn.addEventListener('click', () => {
  const target = btn.getAttribute('data-tab');
  if (target) switchTab(target);
}));

// Settings Modal
const modal = document.getElementById('settingsModal');
const apiKeyInput = /** @type {HTMLInputElement | null} */ (document.getElementById('apiKeyInput'));
const settingsBtn = document.getElementById('settingsBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const saveKeyBtn = document.getElementById('saveKeyBtn');

if (settingsBtn && modal && apiKeyInput) {
  settingsBtn.onclick = () => {
    apiKeyInput.value = state.apiKey;
    modal.classList.remove('hidden');
  };
}
if (closeModalBtn && modal) {
  closeModalBtn.onclick = () => modal.classList.add('hidden');
}
if (saveKeyBtn && modal && apiKeyInput) {
  saveKeyBtn.onclick = () => {
    state.apiKey = apiKeyInput.value.trim();
    safeStorage.setItem('apex_api_key', state.apiKey);
    modal.classList.add('hidden');
    alert(state.apiKey ? 'API Key saved! Live AI mode is ON.' : 'Key cleared. Demo mode is ON.');
  };
}

// Render saved state
function loadSavedProfile() {
  if (!state.profile) return;
  const ageEl = /** @type {HTMLInputElement | null} */ (document.getElementById('age'));
  const genderEl = /** @type {HTMLSelectElement | null} */ (document.getElementById('gender'));
  const heightEl = /** @type {HTMLInputElement | null} */ (document.getElementById('height'));
  const weightEl = /** @type {HTMLInputElement | null} */ (document.getElementById('weight'));
  const goalEl = /** @type {HTMLSelectElement | null} */ (document.getElementById('goal'));
  const levelEl = /** @type {HTMLSelectElement | null} */ (document.getElementById('level'));
  const healthEl = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('health'));

  if (ageEl) ageEl.value = state.profile.age;
  if (genderEl) genderEl.value = state.profile.gender;
  if (heightEl) heightEl.value = state.profile.height;
  if (weightEl) weightEl.value = state.profile.weight;
  if (goalEl) goalEl.value = state.profile.goal;
  if (levelEl) levelEl.value = state.profile.level;
  if (healthEl) healthEl.value = state.profile.health;
}

function renderPlan() {
  const planEl = document.getElementById('planContent');
  if (!state.plan || !planEl) return;
  planEl.innerHTML = state.plan;
}

function renderChat() {
  const box = document.getElementById('chatBox');
  if (!box) return;
  box.innerHTML = '';
  state.chat.forEach((/** @type {{ role: 'user' | 'bot', text: string }} */ m) => {
    const div = document.createElement('div');
    div.className = `msg ${m.role}`;
    if (m.role === 'bot') {
      div.innerHTML = m.text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    } else {
      div.textContent = m.text;
    }
    box.appendChild(div);
  });
  box.scrollTop = box.scrollHeight;
}

loadSavedProfile();
renderPlan();
renderChat();

// Call Gemini API if key is set
/** @param {string} prompt */
async function askGemini(prompt) {
  const cleanKey = state.apiKey.trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(cleanKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response received.';
}

// Generate Plan
const profileForm = document.getElementById('profileForm');
if (profileForm) {
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const age = /** @type {HTMLInputElement} */ (document.getElementById('age')).value;
    const gender = /** @type {HTMLSelectElement} */ (document.getElementById('gender')).value;
    const height = /** @type {HTMLInputElement} */ (document.getElementById('height')).value;
    const weight = /** @type {HTMLInputElement} */ (document.getElementById('weight')).value;
    const goal = /** @type {HTMLSelectElement} */ (document.getElementById('goal')).value;
    const level = /** @type {HTMLSelectElement} */ (document.getElementById('level')).value;
    const healthRaw = /** @type {HTMLTextAreaElement} */ (document.getElementById('health')).value.trim();

    const profile = {
      age,
      gender,
      height,
      weight,
      goal,
      level,
      health: healthRaw || 'None'
    };
    state.profile = profile;
    safeStorage.setItem('apex_profile', JSON.stringify(profile));

    const btn = /** @type {HTMLButtonElement | null} */ (document.getElementById('generateBtn'));
    if (btn) {
      btn.textContent = 'Building your plan...';
      btn.disabled = true;
    }

    try {
      let htmlPlan = '';
      if (state.apiKey) {
        const prompt = `You are a direct, practical personal coach for any sport (gym, martial arts, yoga, calisthenics, running, etc.).
User profile: Age ${profile.age}, ${profile.gender}, ${profile.height}cm, ${profile.weight}kg, Goal: ${profile.goal}, Level: ${profile.level}, Health/Injuries: ${profile.health}.
Respond ONLY in clean HTML using <div class="plan-block"><h3>Title</h3><p>or <ul><li>...</p></div> blocks (add class "warn" to the Things to Avoid block).
Include exactly 4 blocks:
1. Best Sport Match
2. Things to Avoid (Safety)
3. Consistent Diet Blueprint
4. Weekly Program (Sunday through Saturday)`;
        const aiText = await askGemini(prompt);
        htmlPlan = aiText.replace(/```html|```/g, '').trim();
      } else {
        htmlPlan = `
          <div class="plan-block">
            <h3>🏆 Best Sport Match (Demo Mode)</h3>
            <p>Based on your goal (<strong>${profile.goal}</strong>) and stats (${profile.height}cm / ${profile.weight}kg), a mix of <strong>Strength Training + Conditioning</strong> fits best. Add your Gemini API key in ⚙️ to unlock custom AI picks.</p>
          </div>
          <div class="plan-block warn">
            <h3>⚠️ Things to Avoid</h3>
            <p>Account for: <strong>${profile.health}</strong>. Avoid ego lifting, skipping warm-ups, or pushing through sharp joint pain.</p>
          </div>
          <div class="plan-block">
            <h3>🥗 Consistent Diet Blueprint</h3>
            <ul>
              <li>High protein every meal (eggs, chicken, fish, yogurt, lentils).</li>
              <li>Carbs around training (rice, oats, potatoes, fruit).</li>
              <li>2.5L–3L water daily + 7–8 hours sleep.</li>
            </ul>
          </div>
          <div class="plan-block">
            <h3>📅 Weekly Program (Sun – Sat)</h3>
            <ul>
              <li><strong>Sunday:</strong> Upper Body Strength + Core</li>
              <li><strong>Monday:</strong> Conditioning / Martial Arts / Cardio</li>
              <li><strong>Tuesday:</strong> Lower Body & Mobility</li>
              <li><strong>Wednesday:</strong> Active Recovery / Yoga / Stretching</li>
              <li><strong>Thursday:</strong> Push / Pull Compound Session</li>
              <li><strong>Friday:</strong> Explosive Power / Bag Work or Sprints</li>
              <li><strong>Saturday:</strong> Full Rest & Meal Prep</li>
            </ul>
          </div>`;
      }

      state.plan = htmlPlan;
      safeStorage.setItem('apex_plan', htmlPlan);
      renderPlan();
      switchTab('tab-plan');
    } catch (err) {
      alert(`API Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (btn) {
        btn.textContent = 'Generate My Plan';
        btn.disabled = false;
      }
    }
  });
}

// Chat with Coach
const chatForm = document.getElementById('chatForm');
if (chatForm) {
  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('chatInput'));
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    state.chat.push({ role: 'user', text });
    safeStorage.setItem('apex_chat', JSON.stringify(state.chat));
    renderChat();
    input.value = '';

    let reply = '';
    try {
      if (state.apiKey) {
        const profileCtx = state.profile
          ? `User: ${state.profile.age}yo ${state.profile.gender}, ${state.profile.height}cm, ${state.profile.weight}kg, Goal: ${state.profile.goal}, Level: ${state.profile.level}, Health: ${state.profile.health}.`
          : 'No profile saved yet.';
        reply = await askGemini(`You are a sharp, supportive, direct sports & training coach. ${profileCtx}\nUser says: "${text}"\nGive practical feedback on what they did, are doing, or plan to do next. Keep it concise.`);
      } else {
        reply = `Solid check-in! (Demo mode) Right now I heard: "${text}". Stay hydrated, keep form strict, and add your free Gemini API key in ⚙️ so I can give you real personalized coaching.`;
      }
    } catch (err) {
      reply = `API Error: ${err instanceof Error ? err.message : String(err)}`;
    }

    state.chat.push({ role: 'bot', text: reply });
    safeStorage.setItem('apex_chat', JSON.stringify(state.chat));
    renderChat();
  });
}