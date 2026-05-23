// script.js

// ===============================
// Base configuration
// ===============================
const DEFAULT_API_KEY = '';
const DEFAULT_MODEL = "openai/gpt-4o-mini";
const STORAGE_KEYS = {
  conversations: 'chat_conversations_v1',
  settings: 'chat_settings_v1'
};

let runtimeApiKey = '';
let selectedModel = DEFAULT_MODEL;
let selectedPersonality = 'friendly';
let selectedTheme = 'dark';
let currentConversationId = null;

const chatBox = document.getElementById('chat-box');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const regenerateBtn = document.getElementById('regenerate-btn');
const themeToggle = document.getElementById('theme-toggle');
const tabBtns = document.querySelectorAll('.tab-btn');
const chatView = document.getElementById('chat-view');
const historyView = document.getElementById('history-view');
const settingsView = document.getElementById('settings-view');
const historyList = document.getElementById('history-list');
const historyTemplate = document.getElementById('history-item-template');
const sidebarConversations = document.getElementById('sidebar-conversations');
const sidebarItemTemplate = document.getElementById('sidebar-item-template');
const sidebarPanel = document.querySelector('.sidebar-panel');
const panelTitle = document.querySelector('.panel-title');
const panelToggle = document.querySelector('.panel-toggle');
const saveConvoBtn = document.getElementById('save-convo-btn');
const clearBtn = document.getElementById('clear-btn');
const clearHistoryBtn = document.getElementById('clear-history-btn');
const apiKeyInput = document.getElementById('api-key-input');
const modelSelect = document.getElementById('model-select');
const personalitySelect = document.getElementById('personality-select');
const exportBtn = document.getElementById('export-btn');
const viewTitle = document.getElementById('view-title');
const currentConvoTitle = document.getElementById('current-convo-title');
const messageCountLabel = document.getElementById('message-count');

let messages = [createSystemMessage(selectedPersonality)];
let conversations = [];

function createSystemMessage(personality) {
  const prompts = {
    friendly: 'You are a friendly and helpful assistant who answers clearly and cheerfully.',
    creative: 'You are a creative AI assistant that responds with vivid ideas, playful language, and imaginative examples.',
    professional: 'You are a professional advisor who provides accurate, well-structured guidance in a concise tone.'
  };
  return {
    role: 'system',
    content: prompts[personality] || prompts.friendly,
    time: new Date().toISOString()
  };
}

function now() {
  return new Date();
}

function fmtTime(date) {
  const d = new Date(date);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function createMessageElement(message) {
  const element = document.createElement('div');
  element.className = `message ${message.role === 'user' ? 'user' : 'bot'}`;
  element.innerHTML = `<div class="text">${escapeHtml(message.content)}</div><span class="time">${fmtTime(message.time)}</span>`;
  return element;
}

function scrollToBottom() {
  chatBox.scrollTop = chatBox.scrollHeight;
}

function updateMessageCount() {
  const count = messages.filter((m) => m.role !== 'system').length;
  messageCountLabel.textContent = `${count} message${count === 1 ? '' : 's'}`;
}

function renderMessages(list) {
  chatBox.innerHTML = '';
  list.filter((m) => m.role !== 'system').forEach((message) => chatBox.appendChild(createMessageElement(message)));
  scrollToBottom();
  updateMessageCount();
  renderSidebarConversations();
}

function addMessage(message) {
  messages.push(message);
  chatBox.appendChild(createMessageElement(message));
  scrollToBottom();
  updateMessageCount();
  renderSidebarConversations();
}

function showTyping() {
  hideTyping();
  const el = document.createElement('div');
  el.className = 'message bot typing';
  el.id = 'typing-indicator';
  el.innerHTML = `<div class="text">Thinking<span class="dots">...</span></div>`;
  chatBox.appendChild(el);
  scrollToBottom();
}

function showConversationMenu(event, convoId) {
  const existing = document.querySelector('.context-menu');
  if (existing) existing.remove();

  const menu = document.createElement('div');
  menu.className = 'context-menu';

  const renameBtn = document.createElement('button');
  renameBtn.textContent = 'Rename';
  renameBtn.addEventListener('click', () => { renameConversation(convoId); menu.remove(); });
  menu.appendChild(renameBtn);

  const convo = conversations.find(c => c.id === convoId);
  const isArchived = convo ? convo.archived === true : false;
  const archiveBtn = document.createElement('button');
  archiveBtn.textContent = isArchived ? 'Unarchive' : 'Archive';
  archiveBtn.addEventListener('click', () => {
    if (isArchived) restoreConversation(convoId); else archiveConversation(convoId);
    menu.remove();
  });
  menu.appendChild(archiveBtn);

  const delBtn = document.createElement('button');
  delBtn.textContent = 'Delete';
  delBtn.addEventListener('click', () => {
    if (confirm('Delete this conversation permanently?')) {
      if (convoId === 'current') {
        messages = [createSystemMessage(selectedPersonality)];
        currentConversationId = null;
        currentConvoTitle.textContent = 'New Conversation';
        renderMessages(messages);
      } else {
        deleteConversation(convoId);
      }
      menu.remove();
    }
  });
  menu.appendChild(delBtn);

  document.body.appendChild(menu);

  const rect = event.target.getBoundingClientRect();
  const padding = 10;
  menu.style.top = '0px';
  menu.style.left = '0px';
  const menuRect = menu.getBoundingClientRect();
  let top = rect.bottom + window.scrollY + 6;
  let left = rect.left + window.scrollX;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  if (left + menuRect.width + padding > viewportWidth) {
    left = viewportWidth - menuRect.width - padding;
  }
  if (top + menuRect.height + padding > viewportHeight) {
    top = rect.top + window.scrollY - menuRect.height - 6;
  }
  if (top < padding) top = padding;
  if (left < padding) left = padding;

  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;

  const onDocClick = (e) => {
    if (!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener('click', onDocClick);
    }
  };
  setTimeout(() => document.addEventListener('click', onDocClick), 10);
}

function hideTyping() {
  const typing = document.getElementById('typing-indicator');
  if (typing) typing.remove();
}

function loadConversations() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.conversations);
    conversations = raw ? JSON.parse(raw) : [];
  } catch {
    conversations = [];
  }
}

function saveConversations() {
  localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(conversations));
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return;
    const settings = JSON.parse(raw);
    runtimeApiKey = settings.apiKey || '';
    selectedModel = settings.model || DEFAULT_MODEL;
    selectedPersonality = settings.personality || 'friendly';
    selectedTheme = settings.theme || 'dark';
  } catch {
    runtimeApiKey = '';
    selectedModel = DEFAULT_MODEL;
    selectedPersonality = 'friendly';
    selectedTheme = 'dark';
  }
}

function saveSettings() {
  const settings = {
    apiKey: runtimeApiKey,
    model: selectedModel,
    personality: selectedPersonality,
    theme: selectedTheme
  };
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
}

function updateSystemMessage() {
  messages[0] = createSystemMessage(selectedPersonality);
}

function applyTheme() {
  if (selectedTheme === 'light') {
    document.body.classList.add('light-mode');
    themeToggle.textContent = '🌙';
    themeToggle.setAttribute('aria-label', 'Switch to dark mode');
  } else {
    document.body.classList.remove('light-mode');
    themeToggle.textContent = '☀️';
    themeToggle.setAttribute('aria-label', 'Switch to light mode');
  }
}

function renderSidebarConversations() {
  if (!sidebarConversations) return;
  sidebarConversations.innerHTML = '';

  const active = {
    title: currentConversationId ? getCurrentConversationTitle() : 'Current Chat',
    preview: messages.filter((m) => m.role === 'user').slice(-1)[0]?.content || 'Start a new conversation',
    id: currentConversationId || 'current'
  };

  const currentItem = sidebarItemTemplate.content.cloneNode(true);
  currentItem.querySelector('.title').textContent = active.title;
  currentItem.querySelector('.preview').textContent = active.preview;
  currentItem.querySelector('.open').addEventListener('click', () => viewTo('chat'));
  sidebarConversations.appendChild(currentItem);

  const sorted = [...conversations].sort((a, b) => new Date(b.updated) - new Date(a.updated));

  sorted.filter(c => !c.archived).forEach((convo) => {
    const row = sidebarItemTemplate.content.cloneNode(true);
    row.querySelector('.title').textContent = convo.title;
    row.querySelector('.preview').textContent = convo.messages.slice(-1)[0]?.content || 'No messages yet';
    row.querySelector('.open').addEventListener('click', () => openConversation(convo.id));
    const moreBtn = row.querySelector('.more');
    if (moreBtn) {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showConversationMenu(e, convo.id);
      });
    }
    sidebarConversations.appendChild(row);
  });

  const archived = sorted.filter(c => c.archived);
  if (archived.length) {
    archived.forEach((convo) => {
      const row = sidebarItemTemplate.content.cloneNode(true);
      row.querySelector('.title').textContent = convo.title + ' (archived)';
      row.querySelector('.preview').textContent = convo.messages.slice(-1)[0]?.content || '';
      row.querySelector('.open').addEventListener('click', () => openConversation(convo.id));
      const moreBtn = row.querySelector('.more');
      if (moreBtn) {
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          showConversationMenu(e, convo.id);
        });
      }
      sidebarConversations.appendChild(row);
    });
  }
}

function newChat() {
  messages = [createSystemMessage(selectedPersonality)];
  currentConversationId = null;
  currentConvoTitle.textContent = 'New Conversation';
  renderMessages(messages);
  viewTo('chat');
  if (userInput) userInput.focus();
}

function getApiKey() {
  return runtimeApiKey || DEFAULT_API_KEY;
}

function getCurrentConversationTitle() {
  return messages.find((m) => m.role === 'user')?.content.slice(0, 40) || 'New Conversation';
}

function saveCurrentConversation() {
  if (messages.filter((m) => m.role !== 'system').length === 0) {
    alert('Start a conversation before saving.');
    return;
  }

  const payload = {
    id: currentConversationId || `conv_${Date.now()}`,
    title: getCurrentConversationTitle(),
    messages: messages.map((message) => ({ ...message })),
    updated: new Date().toISOString(),
    personality: selectedPersonality,
    model: selectedModel
  };

  // default to not archived when saving
  payload.archived = false;

  const existingIndex = conversations.findIndex((item) => item.id === payload.id);
  if (existingIndex !== -1) {
    conversations[existingIndex] = payload;
  } else {
    conversations.unshift(payload);
  }

  currentConversationId = payload.id;
  currentConvoTitle.textContent = payload.title;
  saveConversations();
  renderHistory();
  renderSidebarConversations();
}

function deleteConversation(id) {
  conversations = conversations.filter((item) => item.id !== id);
  if (currentConversationId === id) {
    currentConversationId = null;
    messages = [createSystemMessage(selectedPersonality)];
    currentConvoTitle.textContent = 'New Conversation';
    renderMessages(messages);
  }
  saveConversations();
  renderHistory();
  renderSidebarConversations();
  renderArchivedList();
}

function archiveConversation(id) {
  const idx = conversations.findIndex(c => c.id === id);
  if (idx === -1) return;
  conversations[idx].archived = true;
  saveConversations();
  renderHistory();
  renderSidebarConversations();
  renderArchivedList();
}

function restoreConversation(id) {
  const idx = conversations.findIndex(c => c.id === id);
  if (idx === -1) return;
  conversations[idx].archived = false;
  saveConversations();
  renderHistory();
  renderSidebarConversations();
  renderArchivedList();
}

function renameConversation(id) {
  const idx = conversations.findIndex(c => c.id === id);
  if (id === 'current') {
    const newTitle = prompt('Rename current conversation:', currentConvoTitle.textContent || 'New Conversation');
    if (newTitle) currentConvoTitle.textContent = newTitle;
    return;
  }
  if (idx === -1) return;
  const newTitle = prompt('Rename conversation:', conversations[idx].title || 'Conversation');
  if (!newTitle) return;
  conversations[idx].title = newTitle;
  conversations[idx].updated = new Date().toISOString();
  saveConversations();
  renderHistory();
  renderSidebarConversations();
  renderArchivedList();
}

function openConversation(id) {
  const convo = conversations.find((item) => item.id === id);
  if (!convo) return;

  currentConversationId = id;
  selectedModel = convo.model || DEFAULT_MODEL;
  selectedPersonality = convo.personality || 'friendly';
  modelSelect.value = selectedModel;
  personalitySelect.value = selectedPersonality;
  updateSystemMessage();
  messages = convo.messages.map((message) => ({ ...message }));
  currentConvoTitle.textContent = convo.title;
  renderMessages(messages);
  viewTo('chat');
}

function renderHistory() {
  historyList.innerHTML = '';
  conversations.filter(c => !c.archived).forEach((convo) => {
    const row = historyTemplate.content.cloneNode(true);
    const item = row.querySelector('.history-item');
    item.querySelector('.title').textContent = convo.title;
    item.querySelector('.time').textContent = new Date(convo.updated).toLocaleString();
    item.querySelector('.open').addEventListener('click', () => openConversation(convo.id));
    item.querySelector('.delete').addEventListener('click', () => {
      if (confirm('Delete this conversation permanently?')) {
        deleteConversation(convo.id);
      }
    });
    historyList.appendChild(item);
  });
}

function renderArchivedList() {
  const container = document.getElementById('archived-list');
  if (!container) return;
  container.innerHTML = '';
  const list = conversations.filter(c => c.archived);
  if (list.length === 0) {
    container.innerHTML = '<div class="settings-note">No archived conversations.</div>';
    return;
  }
  list.forEach((convo) => {
    const el = document.createElement('div');
    el.className = 'archived-item';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = convo.title;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const restoreBtn = document.createElement('button');
    restoreBtn.textContent = 'Restore';
    restoreBtn.addEventListener('click', () => restoreConversation(convo.id));
    const del = document.createElement('button');
    del.textContent = 'Delete';
    del.addEventListener('click', () => { if (confirm('Delete archived conversation?')) deleteConversation(convo.id); });
    actions.appendChild(restoreBtn);
    actions.appendChild(del);
    el.appendChild(title);
    el.appendChild(actions);
    container.appendChild(el);
  });
}

function exportHistory() {
  const data = JSON.stringify(conversations, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'conversations.json';
  a.click();
  URL.revokeObjectURL(url);
}

function viewTo(tabName) {
  tabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabName));
  chatView.classList.toggle('hidden', tabName !== 'chat');
  historyView.classList.toggle('hidden', tabName !== 'history');
  settingsView.classList.toggle('hidden', tabName !== 'settings');
  viewTitle.textContent = tabName.charAt(0).toUpperCase() + tabName.slice(1);
}

function toggleControls(disabled) {
  sendBtn.disabled = disabled;
  userInput.disabled = disabled;
  regenerateBtn.disabled = disabled || messages.filter((m) => m.role === 'assistant').length === 0;
}

async function generateAssistantReply() {
  showTyping();
  toggleControls(true);

  const model = selectedModel;
  const apiKey = runtimeApiKey.trim() || DEFAULT_API_KEY;
  let assistantText = 'I could not connect to the assistant. Check your API key and network settings.';

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ model, messages })
    });
    const result = await response.json();
    assistantText = result.choices?.[0]?.message?.content || result.error?.message || assistantText;
  } catch (error) {
    console.error(error);
    assistantText = '⚠️ Error contacting OpenRouter API.';
  }

  hideTyping();
  const assistantMessage = { role: 'assistant', content: assistantText, time: now().toISOString() };
  addMessage(assistantMessage);
  toggleControls(false);
}

function sendMessage() {
  const text = userInput.value.trim();
  if (!text) return;

  const userMessage = { role: 'user', content: text, time: now().toISOString() };
  addMessage(userMessage);
  userInput.value = '';
  generateAssistantReply();
}

function regenerateLastReply() {
  const assistantMessages = messages.filter((m) => m.role === 'assistant');
  if (assistantMessages.length === 0) return;

  const lastAssistant = assistantMessages[assistantMessages.length - 1];
  messages = messages.filter((m) => !(m.role === 'assistant' && m.time === lastAssistant.time));
  renderMessages(messages);
  generateAssistantReply();
}

loadSettings();
updateSystemMessage();
loadConversations();
renderHistory();
renderArchivedList();
renderMessages(messages);

tabBtns.forEach((btn) => btn.addEventListener('click', () => {
  if (btn.dataset.tab === 'chat') {
    newChat();
  } else {
    viewTo(btn.dataset.tab);
  }
}));

// Conversations heading: open history view when clicked; use the small toggle to collapse/expand
if (panelTitle) {
  panelTitle.addEventListener('click', () => {
    if (sidebarPanel) sidebarPanel.classList.remove('collapsed');
    viewTo('history');
  });
}

if (panelToggle) {
  panelToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sidebarPanel) sidebarPanel.classList.toggle('collapsed');
  });
}

sendBtn.addEventListener('click', sendMessage);
userInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') sendMessage();
});

themeToggle.addEventListener('click', () => {
  selectedTheme = selectedTheme === 'dark' ? 'light' : 'dark';
  applyTheme();
  saveSettings();
});

regenerateBtn.addEventListener('click', regenerateLastReply);

saveConvoBtn.addEventListener('click', saveCurrentConversation);
clearBtn.addEventListener('click', () => {
  if (confirm('Clear the current chat?')) {
    messages = [createSystemMessage(selectedPersonality)];
    currentConversationId = null;
    currentConvoTitle.textContent = 'New Conversation';
    renderMessages(messages);
  }
});
clearHistoryBtn.addEventListener('click', () => {
  if (confirm('Clear all saved conversations?')) {
    conversations = [];
    saveConversations();
    renderHistory();
  }
});
exportBtn.addEventListener('click', exportHistory);

apiKeyInput.value = runtimeApiKey;
apiKeyInput.addEventListener('change', () => {
  runtimeApiKey = apiKeyInput.value.trim();
  saveSettings();
});

modelSelect.value = selectedModel;
modelSelect.addEventListener('change', () => {
  selectedModel = modelSelect.value;
  saveSettings();
});

personalitySelect.value = selectedPersonality;
personalitySelect.addEventListener('change', () => {
  selectedPersonality = personalitySelect.value;
  updateSystemMessage();
  saveSettings();
});

toggleControls(false);
applyTheme();
updateMessageCount();
