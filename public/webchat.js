/**
 * OmniFlow WebChat Widget v2.0
 */
(function () {
  "use strict";

  var config = window.omniflowConfig || {};
  var apiUrl = config.apiUrl || "";
  var tenantId = config.tenantId || "";
  var themeColor = config.themeColor || "#8B5CF6";
  var position = config.position || "bottom-right";
  var showAgentName = config.showAgentName !== false;
  var autoOpen = config.autoOpen === true;

  if (!apiUrl || !tenantId) {
    console.error("OmniFlow WebChat: apiUrl and tenantId are required");
    return;
  }

  /* ============================
     SESSION
  ============================ */

  var sessionId = localStorage.getItem("omniflow_session_id");

  if (!sessionId) {
    sessionId =
      "webchat_" +
      Date.now() +
      "_" +
      Math.random().toString(36).substr(2, 9);
    localStorage.setItem("omniflow_session_id", sessionId);
  }

  var messages = [];
  var isOpen = autoOpen;
  var unreadCount = 0;
  var ticketId = null;
  var ticketStorageKey =
    "omniflow_ticket_id_" + tenantId + "_" + sessionId;
  var messageStorageKey =
    "omniflow_messages_" + tenantId + "_" + sessionId;
  var pollInterval = null;
  var serverMessagesCache = {};

  /* ============================
     STYLES
  ============================ */

  var styles = document.createElement("style");
  styles.textContent = `
    #omniflow-webchat-container {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      position: fixed;
      z-index: 999999;
      ${position === "bottom-left" ? "left:20px;" : "right:20px;"}
      bottom: 20px;
    }

    #omniflow-webchat-bubble {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: ${themeColor};
      color: white;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 4px 20px rgba(0,0,0,0.2);
      position: relative;
      transition: transform .3s;
    }

    #omniflow-webchat-bubble:hover {
      transform: scale(1.1);
    }

    #omniflow-webchat-badge {
      position:absolute;
      top:-5px;
      right:-5px;
      background:#ef4444;
      color:white;
      font-size:12px;
      width:22px;
      height:22px;
      border-radius:50%;
      display:none;
      align-items:center;
      justify-content:center;
    }

    #omniflow-webchat-window {
      display:none;
      width:380px;
      max-width:calc(100vw - 40px);
      height:550px;
      max-height:calc(100vh - 100px);
      background:white;
      border-radius:16px;
      box-shadow:0 10px 40px rgba(0,0,0,0.2);
      overflow:hidden;
      flex-direction:column;
      position:absolute;
      bottom:80px;
      ${position === "bottom-left" ? "left:0;" : "right:0;"}
    }

    #omniflow-webchat-window.open {
      display:flex;
    }

    #omniflow-webchat-header {
      background:${themeColor};
      color:white;
      padding:16px;
      display:flex;
      justify-content:space-between;
      align-items:center;
    }

    #omniflow-webchat-messages {
      flex:1;
      overflow-y:auto;
      padding:16px;
      background:#f8f9fa;
    }

    .omniflow-message {
      margin-bottom:12px;
      max-width:85%;
    }

    .omniflow-message.visitor { margin-left:auto; }
    .omniflow-message.agent { margin-right:auto; }

    .omniflow-message-content {
      padding:10px 14px;
      border-radius:12px;
      word-wrap:break-word;
    }

    .visitor .omniflow-message-content {
      background:${themeColor};
      color:white;
    }

    .agent .omniflow-message-content {
      background:white;
      color:#1f2937;
      box-shadow:0 1px 3px rgba(0,0,0,.1);
    }

    .omniflow-message-meta {
      font-size:11px;
      color:#9ca3af;
      margin-top:4px;
    }

    #omniflow-webchat-input {
      display:flex;
      padding:12px;
      border-top:1px solid #e5e7eb;
      gap:10px;
      background:white;
    }

    #omniflow-webchat-input textarea {
      flex:1;
      border:1px solid #d1d5db;
      border-radius:20px;
      padding:10px 16px;
      resize:none;
      max-height:100px;
    }

    #omniflow-webchat-input button {
      background:${themeColor};
      border:none;
      width:40px;
      height:40px;
      border-radius:50%;
      color:white;
      cursor:pointer;
    }
  `;
  document.head.appendChild(styles);

  /* ============================
     HTML
  ============================ */

  var container = document.createElement("div");
  container.id = "omniflow-webchat-container";
  container.innerHTML = `
    <div id="omniflow-webchat-window">
      <div id="omniflow-webchat-header">
        <strong>💬 Suporte</strong>
        <button id="omniflow-webchat-close">✕</button>
      </div>
      <div id="omniflow-webchat-messages"></div>
      <div id="omniflow-webchat-input">
        <textarea id="omniflow-message-input" placeholder="Digite sua mensagem..."></textarea>
        <button id="omniflow-send-btn">➤</button>
      </div>
    </div>
    <div id="omniflow-webchat-bubble">
      💬
      <span id="omniflow-webchat-badge">0</span>
    </div>
  `;
  document.body.appendChild(container);

  var bubble = document.getElementById("omniflow-webchat-bubble");
  var chatWindow = document.getElementById("omniflow-webchat-window");
  var closeBtn = document.getElementById("omniflow-webchat-close");
  var messagesContainer = document.getElementById("omniflow-webchat-messages");
  var messageInput = document.getElementById("omniflow-message-input");
  var sendBtn = document.getElementById("omniflow-send-btn");
  var badge = document.getElementById("omniflow-webchat-badge");

  function openChat() {
    isOpen = true;
    chatWindow.classList.add("open");
    unreadCount = 0;
    updateBadge();
  }

  function closeChat() {
    isOpen = false;
    chatWindow.classList.remove("open");
  }

  bubble.addEventListener("click", function () {
    isOpen ? closeChat() : openChat();
  });

  closeBtn.addEventListener("click", closeChat);
  sendBtn.addEventListener("click", sendMessage);

  messageInput.addEventListener("keypress", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  function addMessage(content, isVisitor, agentName) {
    var key =
      Date.now() +
      "|" +
      (isVisitor ? "v" : "a") +
      "|" +
      content;

    if (serverMessagesCache[key]) return;
    serverMessagesCache[key] = true;

    var div = document.createElement("div");
    div.className =
      "omniflow-message " + (isVisitor ? "visitor" : "agent");

    div.innerHTML = `
      <div class="omniflow-message-content">${escapeHtml(content)}</div>
      <div class="omniflow-message-meta">
        ${
          !isVisitor && showAgentName && agentName
            ? agentName + " • "
            : ""
        }${new Date().toLocaleTimeString()}
      </div>
    `;

    messagesContainer.appendChild(div);
    messagesContainer.scrollTop =
      messagesContainer.scrollHeight;

    messages.push({
      content: content,
      isVisitor: isVisitor,
      agentName: agentName || null,
      timestamp: Date.now(),
    });

    localStorage.setItem(
      messageStorageKey,
      JSON.stringify(messages.slice(-50))
    );
  }

  function sendMessage() {
    var content = messageInput.value.trim();
    if (!content) return;

    addMessage(content, true);
    messageInput.value = "";

    fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "message",
        content: content,
        sessionId: sessionId,
        tenantId: tenantId,
      }),
    })
      .then(function (res) {
        return res.json();
      })
      .then(function (result) {
        if (result.reply) {
          addMessage(
            result.reply,
            false,
            result.agentName || "Sistema"
          );
        }
      })
      .catch(function (err) {
        console.error(err);
      });
  }

  function updateBadge() {
    if (unreadCount > 0) {
      badge.style.display = "flex";
      badge.textContent =
        unreadCount > 9 ? "9+" : unreadCount;
    } else {
      badge.style.display = "none";
    }
  }

  function escapeHtml(text) {
    var div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  if (autoOpen) openChat();
})();