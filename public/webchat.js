/**
 * OmniFlow WebChat Widget v3.2
 * Features: CORS fix, dedup by ID, offline message, pre-chat form, typing, history, sound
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
  var welcomeMessage = config.welcomeMessage || "";
  var preChatEnabled = config.preChatEnabled !== false;
  var offlineMessage = config.offlineMessage || "";
  var anonKey = config.anonKey || "";
  // Formulário antes do chat: campos "off" | "optional" | "required" e textos próprios
  function omfEsc(v) { return String(v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var fieldMode = function (v, def) { return v === "off" || v === "optional" || v === "required" ? v : def; };
  var preChatEmail = fieldMode(config.preChatEmail, "optional");
  var preChatPhone = fieldMode(config.preChatPhone, "off");
  var headerTitle = omfEsc(config.headerTitle || "Suporte");
  var preChatTitle = omfEsc(config.preChatTitle || "Olá! \uD83D\uDC4B");
  var preChatText = omfEsc(config.preChatText || "Preencha seus dados para iniciar o atendimento");

  if (!apiUrl || !tenantId) {
    console.error("OmniFlow WebChat: apiUrl and tenantId are required");
    return;
  }

  /* ============================
     SESSION & STATE
  ============================ */
  // Origem: parâmetros de campanha (UTM, gclid, fbclid) da primeira página com eles, guardados por 30 dias
  var originKey = "omniflow_origin";
  var origin = null;
  try {
    var qs = new URLSearchParams(window.location.search);
    var found = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"].forEach(function (k) {
      if (qs.get(k)) found[k] = qs.get(k).slice(0, 150);
    });
    var saved = JSON.parse(localStorage.getItem(originKey) || "null");
    if (saved && saved.at && Date.now() - saved.at > 30 * 86400000) saved = null;
    if (Object.keys(found).length && !saved) {
      found.page_url = (window.location.origin + window.location.pathname).slice(0, 300);
      saved = { at: Date.now(), params: found };
      localStorage.setItem(originKey, JSON.stringify(saved));
    }
    origin = saved ? saved.params : null;
  } catch (e) { origin = null; }

  var sessionId = localStorage.getItem("omniflow_session_id");
  if (!sessionId) {
    sessionId = "webchat_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
    localStorage.setItem("omniflow_session_id", sessionId);
  }

  var storageKey = "omniflow_" + tenantId + "_" + sessionId;
  var isOpen = false;
  var unreadCount = 0;
  var pollTimer = null;
  var typingTimer = null;
  var hasIdentified = !!localStorage.getItem(storageKey + "_identified");
  var renderedIds = {};
  var lastMessageCount = 0;
  var msgIdCounter = 0;

  /* ============================
     FETCH HELPER (CORS fix)
  ============================ */
  function apiFetch(url, options) {
    var headers = Object.assign({
      "Content-Type": "application/json",
    }, options && options.headers || {});

    // Always include apikey for Supabase CORS
    if (anonKey) {
      headers["apikey"] = anonKey;
    }

    return fetch(url, Object.assign({}, options, { headers: headers }));
  }

  /* ============================
     STYLES
  ============================ */
  var css = document.createElement("style");
  css.textContent = "\n\
#omf-wc{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;position:fixed;z-index:999999;" + (position === "bottom-left" ? "left:16px;" : "right:16px;") + "bottom:16px;}\n\
#omf-bubble{width:64px;height:64px;border-radius:50%;background:" + themeColor + ";color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.25);position:relative;transition:transform .3s ease,box-shadow .3s ease;font-size:26px;}\n\
#omf-bubble:hover{transform:scale(1.12);box-shadow:0 8px 32px rgba(0,0,0,.3);}\n\
#omf-badge{position:absolute;top:-6px;right:-6px;background:#ef4444;color:#fff;font-size:11px;min-width:22px;height:22px;border-radius:11px;display:none;align-items:center;justify-content:center;padding:0 6px;font-weight:600;}\n\
#omf-win{display:none;width:400px;max-width:calc(100vw - 32px);height:600px;max-height:calc(100vh - 100px);background:#fff;border-radius:20px;box-shadow:0 12px 48px rgba(0,0,0,.22);overflow:hidden;flex-direction:column;position:absolute;bottom:80px;" + (position === "bottom-left" ? "left:0;" : "right:0;") + "animation:omfSlideUp .3s ease;}\n\
@media(max-width:480px){#omf-wc{right:12px;bottom:12px;left:auto;}#omf-bubble{width:60px;height:60px;font-size:24px;}#omf-win{width:calc(100vw - 24px);height:calc(100vh - 90px);max-height:calc(100vh - 90px);bottom:76px;right:-4px;border-radius:16px;}}\n\
@keyframes omfSlideUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}\n\
#omf-win.open{display:flex;}\n\
#omf-hdr{background:" + themeColor + ";color:#fff;padding:16px 18px;display:flex;justify-content:space-between;align-items:center;}\n\
#omf-hdr h3{margin:0;font-size:16px;font-weight:600;}\n\
#omf-hdr p{margin:3px 0 0;font-size:12px;opacity:.85;}\n\
#omf-close{background:none;border:none;color:#fff;font-size:22px;cursor:pointer;padding:0 4px;opacity:.8;}\n\
#omf-close:hover{opacity:1;}\n\
#omf-msgs{flex:1;overflow-y:auto;padding:16px;background:#f8f9fa;}\n\
.omf-m{margin-bottom:10px;max-width:85%;animation:omfFadeIn .2s ease;}\n\
@keyframes omfFadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}\n\
.omf-m.v{margin-left:auto;}\n\
.omf-m.a{margin-right:auto;}\n\
.omf-mc{padding:10px 14px;border-radius:14px;word-wrap:break-word;font-size:14px;line-height:1.5;}\n\
.v .omf-mc{background:" + themeColor + ";color:#fff;border-bottom-right-radius:4px;}\n\
.a .omf-mc{background:#fff;color:#1f2937;box-shadow:0 1px 3px rgba(0,0,0,.1);border-bottom-left-radius:4px;}\n\
.omf-mt{font-size:10px;color:#9ca3af;margin-top:3px;}\n\
.v .omf-mt{text-align:right;}\n\
#omf-typing{display:none;margin-bottom:10px;max-width:85%;}\n\
#omf-typing .omf-mc{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.1);padding:12px 18px;display:flex;gap:4px;align-items:center;border-bottom-left-radius:4px;border-radius:14px;}\n\
.omf-dot{width:7px;height:7px;background:#9ca3af;border-radius:50%;animation:omfBounce 1.4s infinite ease-in-out both;}\n\
.omf-dot:nth-child(1){animation-delay:-.32s;}\n\
.omf-dot:nth-child(2){animation-delay:-.16s;}\n\
@keyframes omfBounce{0%,80%,100%{transform:scale(0)}40%{transform:scale(1)}}\n\
#omf-typing .omf-tn{font-size:10px;color:#9ca3af;margin-left:6px;}\n\
#omf-inp{display:flex;padding:12px 14px;border-top:1px solid #e5e7eb;gap:8px;background:#fff;}\n\
#omf-inp textarea{flex:1;border:1px solid #d1d5db;border-radius:22px;padding:10px 16px;resize:none;max-height:80px;font-size:14px;font-family:inherit;outline:none;transition:border .2s;}\n\
#omf-inp textarea:focus{border-color:" + themeColor + ";}\n\
#omf-send{background:" + themeColor + ";border:none;width:40px;height:40px;border-radius:50%;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:transform .2s;flex-shrink:0;}\n\
#omf-send:hover{transform:scale(1.1);}\n\
#omf-send:active{transform:scale(.95);}\n\
#omf-prechat{padding:24px;display:flex;flex-direction:column;gap:14px;flex:1;justify-content:center;}\n\
#omf-prechat h4{margin:0;font-size:18px;font-weight:600;color:#1f2937;text-align:center;}\n\
#omf-prechat p{margin:0;font-size:14px;color:#6b7280;text-align:center;}\n\
#omf-prechat input{border:1px solid #d1d5db;border-radius:12px;padding:12px 16px;font-size:14px;font-family:inherit;outline:none;transition:border .2s;}\n\
#omf-prechat input:focus{border-color:" + themeColor + ";}\n\
#omf-prechat button{background:" + themeColor + ";color:#fff;border:none;border-radius:12px;padding:14px;font-size:15px;font-weight:600;cursor:pointer;transition:opacity .2s;}\n\
#omf-prechat button:hover{opacity:.9;}\n\
";
  document.head.appendChild(css);

  /* ============================
     HTML
  ============================ */
  var el = document.createElement("div");
  el.id = "omf-wc";
  el.innerHTML = '\
<div id="omf-win">\
  <div id="omf-hdr"><div><h3>\uD83D\uDCAC ' + headerTitle + '</h3><p>Online agora</p></div><button id="omf-close">\u2715</button></div>\
  <div id="omf-prechat">\
    <h4>' + preChatTitle + '</h4>\
    <p>' + preChatText + '</p>\
    <input id="omf-name" placeholder="Seu nome *" />\
    ' + (preChatEmail !== "off" ? '<input id="omf-email" placeholder="Seu e-mail' + (preChatEmail === "required" ? " *" : "") + '" type="email" />' : '') + '\
    ' + (preChatPhone !== "off" ? '<input id="omf-phone" placeholder="Seu WhatsApp com DDD' + (preChatPhone === "required" ? " *" : "") + '" type="tel" />' : '') + '\
    <p id="omf-privacy" style="font-size:12px">Ao iniciar, você concorda que seus dados sejam usados para este atendimento.' + (config.privacyPolicyUrl ? ' <a href="' + String(config.privacyPolicyUrl).replace(/"/g, "") + '" target="_blank" rel="noopener">Política de Privacidade</a>' : '') + '</p>\
    <button id="omf-start">Iniciar Conversa</button>\
  </div>\
  <div id="omf-msgs" style="display:none"></div>\
  <div id="omf-typing"><div class="omf-mc"><span class="omf-dot"></span><span class="omf-dot"></span><span class="omf-dot"></span><span class="omf-tn"></span></div></div>\
  <div id="omf-inp" style="display:none"><textarea id="omf-ta" placeholder="Digite sua mensagem..." rows="1"></textarea><button id="omf-send">\u27A4</button></div>\
</div>\
<div id="omf-bubble">\uD83D\uDCAC<span id="omf-badge">0</span></div>';
  document.body.appendChild(el);

  var bubble = document.getElementById("omf-bubble");
  var win = document.getElementById("omf-win");
  var closeBtn = document.getElementById("omf-close");
  var msgsEl = document.getElementById("omf-msgs");
  var ta = document.getElementById("omf-ta");
  var sendBtn = document.getElementById("omf-send");
  var badge = document.getElementById("omf-badge");
  var preChatEl = document.getElementById("omf-prechat");
  var inpEl = document.getElementById("omf-inp");
  var typingEl = document.getElementById("omf-typing");
  var startBtn = document.getElementById("omf-start");
  var nameInput = document.getElementById("omf-name");
  var emailInput = document.getElementById("omf-email");
  var phoneInput = document.getElementById("omf-phone");

  /* ============================
     OPEN / CLOSE
  ============================ */
  function openChat() {
    isOpen = true;
    win.classList.add("open");
    unreadCount = 0;
    updateBadge();
    if (hasIdentified || !preChatEnabled) {
      showChatUI();
      loadHistory();
    }
  }

  function closeChat() {
    isOpen = false;
    win.classList.remove("open");
  }

  function showChatUI() {
    preChatEl.style.display = "none";
    msgsEl.style.display = "block";
    inpEl.style.display = "flex";
    startPolling();
  }

  bubble.onclick = function () { isOpen ? closeChat() : openChat(); };
  closeBtn.onclick = closeChat;

  /* ============================
     PRE-CHAT FORM
  ============================ */
  startBtn.onclick = function () {
    var name = nameInput.value.trim();
    var email = emailInput ? emailInput.value.trim() : "";
    var phone = phoneInput ? phoneInput.value.replace(/\D+/g, "") : "";
    var bad = false;
    if (!name) { nameInput.style.borderColor = "#ef4444"; bad = true; }
    if (emailInput && (preChatEmail === "required" || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { emailInput.style.borderColor = "#ef4444"; bad = true; }
    if (phoneInput && (preChatPhone === "required" || phone) && (phone.length < 10 || phone.length > 15)) { phoneInput.style.borderColor = "#ef4444"; bad = true; }
    if (bad) return;
    hasIdentified = true;
    localStorage.setItem(storageKey + "_identified", "1");

    apiFetch(apiUrl, {
      method: "POST",
      body: JSON.stringify({
        type: "contact",
        sessionId: sessionId,
        tenantId: tenantId,
        visitorName: name,
        visitorEmail: email || null,
        visitorPhone: phone ? (phone.length <= 11 ? "55" + phone : phone) : null,
        // O aviso de privacidade estava à vista quando o visitante clicou em Iniciar
        privacyNoticeShown: true,
      }),
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (res.channelConfig && res.channelConfig.privacyNotice) {
        addMessage(res.channelConfig.privacyNotice, false, "Sistema", null, "privacy_" + Date.now());
      }
      if (res.channelConfig && res.channelConfig.welcomeMessage) {
        addMessage(res.channelConfig.welcomeMessage, false, "Sistema", null, "welcome_" + Date.now());
      }
    }).catch(function () {});

    showChatUI();
  };

  if (hasIdentified || !preChatEnabled) {
    preChatEl.style.display = "none";
  }

  /* ============================
     MESSAGES (dedup by unique ID)
  ============================ */
  function addMessage(content, isVisitor, agentName, time, msgId) {
    // Use msgId for dedup; fallback to generated key
    var key = msgId || ("local_" + (++msgIdCounter) + "_" + Date.now());
    if (renderedIds[key]) return;
    renderedIds[key] = true;

    var div = document.createElement("div");
    div.className = "omf-m " + (isVisitor ? "v" : "a");

    var t = time ? new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    div.innerHTML = '<div class="omf-mc">' + escapeHtml(content) + "</div>" +
      '<div class="omf-mt">' + (!isVisitor && showAgentName && agentName ? agentName + " \u2022 " : "") + t + "</div>";

    msgsEl.appendChild(div);
    msgsEl.scrollTop = msgsEl.scrollHeight;

    if (!isVisitor && !isOpen) {
      unreadCount++;
      updateBadge();
      playNotificationSound();
    }
  }

  function sendMessage() {
    var content = ta.value.trim();
    if (!content) return;

    var localId = "sent_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6);
    addMessage(content, true, null, null, localId);
    ta.value = "";
    ta.style.height = "auto";

    apiFetch(apiUrl, {
      method: "POST",
      body: JSON.stringify({
        type: "message",
        content: content,
        sessionId: sessionId,
        tenantId: tenantId,
        origin: origin,
      }),
    }).then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.replies && res.replies.length > 0) {
          res.replies.forEach(function (r, idx) {
            addMessage(r, false, "Sistema", null, "reply_" + Date.now() + "_" + idx);
          });
        } else if (res.reply) {
          addMessage(res.reply, false, res.agentName || "Sistema", null, "reply_" + Date.now());
        }
      })
      .catch(function (err) { console.error("WebChat send error:", err); });
  }

  sendBtn.onclick = sendMessage;
  ta.onkeypress = function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  ta.oninput = function () {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 80) + "px";
  };

  /* ============================
     POLLING (messages + typing)
  ============================ */
  function startPolling() {
    if (pollTimer) return;
    pollMessages();
    pollTimer = setInterval(pollMessages, 3000);
    pollTyping();
    typingTimer = setInterval(pollTyping, 2500);
  }

  function pollMessages() {
    apiFetch(apiUrl + "?sessionId=" + encodeURIComponent(sessionId) + "&tenantId=" + encodeURIComponent(tenantId), {
      method: "GET",
    }).then(function (r) { return r.json(); })
      .then(function (res) {
        var msgs = res.messages || [];
        if (msgs.length > lastMessageCount) {
          msgs.forEach(function (m) {
            // Use server-provided id for dedup
            addMessage(m.content, m.isVisitor, m.agentName, m.time, m.id || null);
          });
          lastMessageCount = msgs.length;
        }
      })
      .catch(function () {});
  }

  function pollTyping() {
    apiFetch(apiUrl + "?sessionId=" + encodeURIComponent(sessionId) + "&tenantId=" + encodeURIComponent(tenantId) + "&action=typing", {
      method: "GET",
    }).then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.typing) {
          typingEl.style.display = "block";
          var tn = typingEl.querySelector(".omf-tn");
          if (tn) tn.textContent = (res.agentName || "Atendente") + " digitando...";
          msgsEl.scrollTop = msgsEl.scrollHeight;
        } else {
          typingEl.style.display = "none";
        }
      })
      .catch(function () {});
  }

  function loadHistory() {
    apiFetch(apiUrl + "?sessionId=" + encodeURIComponent(sessionId) + "&tenantId=" + encodeURIComponent(tenantId), {
      method: "GET",
    }).then(function (r) { return r.json(); })
      .then(function (res) {
        var msgs = res.messages || [];
        lastMessageCount = msgs.length;
        msgs.forEach(function (m) {
          addMessage(m.content, m.isVisitor, m.agentName, m.time, m.id || null);
        });
      })
      .catch(function () {});
  }

  /* ============================
     UTILS
  ============================ */
  function updateBadge() {
    if (unreadCount > 0) {
      badge.style.display = "flex";
      badge.textContent = unreadCount > 9 ? "9+" : unreadCount;
    } else {
      badge.style.display = "none";
    }
  }

  function escapeHtml(text) {
    var d = document.createElement("div");
    d.textContent = text;
    return d.innerHTML;
  }

  function playNotificationSound() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 800;
      gain.gain.value = 0.1;
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch (e) {}
  }

  /* ============================
     OFFLINE HANDLER
  ============================ */
  window.addEventListener("beforeunload", function () {
    if (hasIdentified) {
      navigator.sendBeacon(apiUrl, JSON.stringify({
        type: "offline",
        sessionId: sessionId,
        tenantId: tenantId,
      }));
    }
  });

  if (autoOpen) openChat();
})();
