// ========== State ==========
let state = {
  currentSessionId: null,
  providers: [],
  models: [],
  selectedModel: { provider: null, model: null },
  loading: false,
  messages: [],
};

// ========== DOM refs ==========
const $ = (id) => document.getElementById(id);
const connectBadge = $('connectBadge');
const connectText = $('connectText');
const modelSelect = $('modelSelect');
const reasoningToggle = $('reasoningToggle');
const effortSelect = $('effortSelect');
const effortSection = $('effortSection');
const messagesArea = $('messagesArea');
const messageInput = $('messageInput');
const sendBtn = $('sendBtn');
const sessionsContainer = $('sessionsContainer');

// ========== Init ==========
document.addEventListener('DOMContentLoaded', async () => {
  await healthCheck();
  await loadProviders();
  await loadSessions();
  loadSavedApiKey();

  // Auto-refresh health every 30s
  setInterval(healthCheck, 30000);

  // Enable send btn when input has text
  messageInput.addEventListener('input', () => {
    sendBtn.disabled = !messageInput.value.trim();
  });

  // Show/hide effort selector when reasoning toggled
  reasoningToggle.addEventListener('change', () => {
    effortSection.style.display = reasoningToggle.checked ? 'block' : 'none';
  });
});

// ========== Health Check ==========
async function healthCheck() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (data.connected) {
      connectBadge.className = 'connect-badge connected';
      connectText.textContent = 'Connected';
    } else {
      connectBadge.className = 'connect-badge';
      connectText.textContent = 'Disconnected';
    }
  } catch {
    connectBadge.className = 'connect-badge';
    connectText.textContent = 'Offline';
  }
}

// ========== Providers / Models ==========
async function loadProviders() {
  try {
    const res = await fetch('/api/providers', {
      headers: apiHeaders(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.providers = data.providers || [];

    // Populate model select
    modelSelect.innerHTML = '<option value="">Select a model...</option>';

    for (const provider of state.providers) {
      const models = provider.models || {};
      const modelEntries = Object.entries(models);

      if (modelEntries.length === 0) continue;

      // Create optgroup for each provider
      const group = document.createElement('optgroup');
      group.label = provider.name;

      for (const [modelId, model] of modelEntries) {
        const opt = document.createElement('option');
        opt.value = `${provider.id}:${modelId}`;
        opt.textContent = `${model.name} (${formatContext(model.limit?.context)})`;
        group.appendChild(opt);
      }

      modelSelect.appendChild(group);
    }

    // Auto-select default model
    if (data.default) {
      const defaultVal = `${data.default.provider}:${data.default.model}`;
      if (modelSelect.querySelector(`option[value="${defaultVal}"]`)) {
        modelSelect.value = defaultVal;
      }
    }
  } catch (err) {
    console.warn('Could not load providers:', err.message);
    modelSelect.innerHTML = '<option value="">OpenCode offline — no models</option>';
  }
}

function formatContext(ctx) {
  if (!ctx) return '';
  if (ctx >= 1000000) return `${(ctx / 1000000).toFixed(1)}M`;
  if (ctx >= 1000) return `${(ctx / 1000).toFixed(0)}K`;
  return `${ctx}`;
}

// ========== Sessions ==========
async function loadSessions() {
  try {
    const res = await fetch('/api/sessions', {
      headers: apiHeaders(),
    });
    if (!res.ok) return;
    const sessions = await res.json();

    if (!sessions || sessions.length === 0) {
      sessionsContainer.innerHTML = `
        <div class="session-item" style="color:var(--text-muted);font-size:12px;padding:12px 10px;">
          No sessions yet
        </div>`;
      return;
    }

    sessionsContainer.innerHTML = '';
    for (const session of sessions) {
      const div = document.createElement('div');
      div.className = 'session-item';
      if (session.id === state.currentSessionId) {
        div.classList.add('active');
      }
      div.innerHTML = `
        <span class="icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </span>
        <span class="name">${escapeHtml(session.title || session.id)}</span>
      `;
      div.onclick = () => switchSession(session.id);
      sessionsContainer.appendChild(div);
    }
  } catch {
    // Silently fail
  }
}

async function switchSession(sessionId) {
  state.currentSessionId = sessionId;
  state.messages = [];
  messagesArea.innerHTML = '';

  try {
    const res = await fetch(`/api/sessions/${sessionId}/messages`, {
      headers: apiHeaders(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const messages = await res.json();

    if (!messages || messages.length === 0) {
      messagesArea.innerHTML = `
        <div class="welcome-screen" style="justify-content:flex-start;padding-top:40px">
          <h2>Continue Session</h2>
          <p>Send a message to continue this conversation.</p>
        </div>`;
    } else {
      for (const msg of messages) {
        const role = msg.info?.role === 'user' ? 'user' : 'assistant';
        const text = (msg.parts || [])
          .filter(p => p.type === 'text')
          .map(p => p.text || '')
          .join('\n');
        if (text) {
          appendMessage(role, text);
        }
      }
    }
  } catch {
    messagesArea.innerHTML = `
      <div class="welcome-screen" style="justify-content:flex-start;padding-top:40px">
        <h2>Continue Session</h2>
        <p>Could not load messages. Send a message to continue.</p>
      </div>`;
  }

  loadSessions();
}

// ========== Chat ==========
async function sendMessage() {
  const text = messageInput.value.trim();
  if (!text || state.loading) return;

  // Get selected model
  const modelVal = modelSelect.value;
  if (!modelVal) {
    appendMessage('assistant', 'Please select a model first from the sidebar.');
    return;
  }

  const [providerId, modelId] = modelVal.split(':');

  // Add user message to UI
  appendMessage('user', text);
  messageInput.value = '';
  sendBtn.disabled = true;
  autoResize(messageInput);

  // Show loading
  state.loading = true;
  const loadingEl = showLoading();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        ...apiHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: text,
        sessionId: state.currentSessionId || undefined,
        providerId,
        modelId,
        reasoning: reasoningToggle.checked || undefined,
        reasoningEffort: reasoningToggle.checked ? effortSelect.value || undefined : undefined,
      }),
    });

    loadingEl.remove();

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      appendMessage('assistant', `Error: ${err.message || res.statusText}`);
      state.loading = false;
      return;
    }

    const data = await res.json();

    // Store session ID
    if (data.sessionId) {
      state.currentSessionId = data.sessionId;
      loadSessions();
    }

    // Extract response text
    let responseText = '';
    if (data.response?.parts) {
      responseText = data.response.parts
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
    } else if (data.response?.info) {
      responseText = JSON.stringify(data.response.info, null, 2);
    }

    appendMessage('assistant', responseText || 'No response received.');
  } catch (err) {
    loadingEl.remove();
    appendMessage('assistant', `Connection error: ${err.message}`);
  } finally {
    state.loading = false;
  }
}

// ========== UI helpers ==========
function appendMessage(role, content) {
  // Remove welcome screen if present
  const welcome = messagesArea.querySelector('.welcome-screen');
  if (welcome) welcome.remove();

  const div = document.createElement('div');
  div.className = `message ${role}`;

  const avatar = role === 'user' ? 'U' : 'A';
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  div.innerHTML = `
    <div class="message-avatar">${avatar}</div>
    <div class="message-body">
      <div class="content">${escapeHtml(content)}</div>
      <div class="timestamp">${time}</div>
    </div>
  `;

  messagesArea.appendChild(div);
  scrollToBottom();
}

function showLoading() {
  const div = document.createElement('div');
  div.className = 'loading-indicator';
  div.innerHTML = `
    <div class="loading-dots">
      <span></span><span></span><span></span>
    </div>
    <span>Thinking...</span>
  `;
  messagesArea.appendChild(div);
  scrollToBottom();
  return div;
}

function scrollToBottom() {
  setTimeout(() => {
    messagesArea.scrollTop = messagesArea.scrollHeight;
  }, 50);
}

// ========== Input helpers ==========
function handleInputKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
}

// ========== Page switching ==========
function showPage(page) {
  document.getElementById('chatPage').style.display = page === 'chat' ? 'flex' : 'none';
  document.getElementById('settingsPage').style.display = page === 'settings' ? 'flex' : 'none';

  document.getElementById('chatNavBtn')?.classList.toggle('active', page === 'chat');
  document.getElementById('settingsNavBtn')?.classList.toggle('active', page === 'settings');
}

// ========== Settings ==========
function saveApiKey() {
  const input = document.getElementById('apiKeyInput');
  const status = document.getElementById('apiKeyStatus');
  const key = input.value.trim();

  if (!key) {
    localStorage.removeItem('opencode_api_key');
    status.className = 'settings-status';
    status.textContent = 'API key removed. Requests will not be authenticated.';
    return;
  }

  localStorage.setItem('opencode_api_key', key);
  status.className = 'settings-status saved';
  status.textContent = 'API key saved.';

  // Re-fetch providers with new key
  loadProviders();
  loadSessions();
}

function loadSavedApiKey() {
  const saved = localStorage.getItem('opencode_api_key');
  const input = document.getElementById('apiKeyInput');
  const status = document.getElementById('apiKeyStatus');

  if (saved) {
    input.value = saved;
    status.className = 'settings-status saved';
    status.textContent = 'API key is set.';
  } else {
    status.className = 'settings-status';
    status.textContent = 'No API key set. Requests may be rejected.';
  }
}

// ========== Utils ==========
function apiHeaders() {
  const key = localStorage.getItem('opencode_api_key');
  return key ? { 'X-API-Key': key } : {};
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
