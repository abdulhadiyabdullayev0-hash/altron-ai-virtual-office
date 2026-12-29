/* ALTRON AI Virtual Office — UI controller */
(function () {
  "use strict";

  const STORE_KEY = "altron-office-v1";
  const MAX_STORED = 16;
  const SHORT = { manager: "Menejer", content: "Kontent", sales: "Sotuv", bot: "Bot" };
  const STATUS_TEXT = { idle: "bo'sh", working: "ishlayapti", done: "tayyor", error: "xato" };

  const $ = (sel) => document.querySelector(sel);
  const el = {
    dock: $("#dock"),
    sheet: $("#sheet"),
    scrim: $("#scrim"),
    chat: $("#chat"),
    input: $("#input"),
    composer: $("#composer"),
    sendBtn: $("#sendBtn"),
    name: $("#agentName"),
    role: $("#agentRole"),
    desc: $("#agentDesc"),
    status: $("#agentStatus"),
    avatar: $("#avatar"),
    close: $("#closeBtn"),
    pill: $("#aiPill"),
    sound: $("#soundBtn"),
    hint: $("#hint"),
    toast: $("#toast"),
    logList: $("#logList"),
    logState: $("#logState"),
  };

  const state = {
    agents: [],
    byId: {},
    status: {},
    chats: {},
    busy: new Set(),
    active: null,
    sound: true,
  };

  /* ---------------- storage ---------------- */
  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && typeof data.chats === "object") state.chats = data.chats;
      if (data && typeof data.sound === "boolean") state.sound = data.sound;
    } catch (err) {
      /* ignore corrupted storage */
    }
  }

  function saveStore() {
    try {
      const chats = {};
      Object.keys(state.chats).forEach((id) => {
        chats[id] = state.chats[id].slice(-MAX_STORED);
      });
      localStorage.setItem(STORE_KEY, JSON.stringify({ chats, sound: state.sound }));
    } catch (err) {
      /* storage may be full or blocked */
    }
  }

  /* ---------------- audio ---------------- */
  let audioCtx = null;

  function tone(freq, start, dur, type, gainValue) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function playSound(kind) {
    if (!state.sound) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const t0 = audioCtx.currentTime + 0.01;
      if (kind === "done") {
        tone(660, t0, 0.1, "square", 0.06);
        tone(990, t0 + 0.09, 0.12, "square", 0.05);
      } else if (kind === "send") {
        tone(440, t0, 0.06, "square", 0.035);
      } else {
        tone(200, t0, 0.16, "sawtooth", 0.05);
      }
    } catch (err) {
      /* audio is optional */
    }
  }

  /* ---------------- helpers ---------------- */
  let toastTimer = 0;
  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 1900);
  }

  function setStatus(id, status) {
    state.status[id] = status;
    const chip = el.dock.querySelector(`.agent-chip[data-id="${id}"]`);
    if (chip) chip.dataset.state = status;
    if (window.Office) Office.setState(id, status);
    if (state.active === id) updateSheetStatus();
  }

  function updateSheetStatus() {
    const id = state.active;
    if (!id) return;
    const status = state.status[id] || "idle";
    el.status.textContent = STATUS_TEXT[status] || status;
    el.status.className = "status " + status;
    const busy = state.busy.has(id);
    el.sendBtn.disabled = busy;
    el.sendBtn.textContent = busy ? "Ishlayapti..." : "Vazifa berish";
  }

  function updateComposer() {
    if (!state.active) return;
    el.sendBtn.disabled = state.busy.has(state.active);
    el.sendBtn.textContent = el.sendBtn.disabled ? "Ishlayapti..." : "Vazifa berish";
  }

  function autoGrow() {
    el.input.style.height = "auto";
    el.input.style.height = Math.min(el.input.scrollHeight, 104) + "px";
  }

  function scrollChat() {
    el.chat.scrollTop = el.chat.scrollHeight;
  }

  /* ---------------- activity log ---------------- */
  const logEvents = [];

  function pushLog(agentId, text) {
    const meta = state.byId[agentId];
    const stamp = new Date();
    logEvents.unshift({
      text,
      accent: meta ? meta.accent : "#ffc857",
      time: `${String(stamp.getHours()).padStart(2, "0")}:${String(stamp.getMinutes()).padStart(2, "0")}`,
    });
    if (logEvents.length > 3) logEvents.pop();
    renderLog();
  }

  function renderLog() {
    if (!el.logList) return;
    el.logList.innerHTML = "";
    if (!logEvents.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "Hozircha vazifa yo'q — agentni tanlang";
      el.logList.appendChild(empty);
      el.logState.textContent = "4 agent kutmoqda";
      return;
    }
    el.logState.textContent = state.busy.size
      ? `${state.busy.size} agent ishlamoqda`
      : "tayyor";
    logEvents.forEach((event) => {
      const li = document.createElement("li");
      const time = document.createElement("span");
      time.className = "log-time";
      time.textContent = event.time;
      const dot = document.createElement("span");
      dot.className = "log-dot";
      dot.style.background = event.accent;
      const text = document.createElement("span");
      text.className = "log-text";
      text.textContent = event.text;
      li.append(time, dot, text);
      el.logList.appendChild(li);
    });
  }

  /* ---------------- chat rendering ---------------- */
  function renderChat() {
    const id = state.active;
    el.chat.innerHTML = "";
    if (!id) return;
    const messages = state.chats[id] || [];
    messages.forEach((msg) => {
      el.chat.appendChild(buildMessage(msg.role, msg.text, msg.retry || null));
    });
    scrollChat();
  }

  /* AI javobidagi **qalin**, *kursiv* va bullet belgilarini yengil formatlash */
  function renderRich(target, raw) {
    String(raw)
      .split("\n")
      .forEach((line, index) => {
        if (index) target.appendChild(document.createElement("br"));
        const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (heading) {
          const strong = document.createElement("strong");
          strong.textContent = heading[1].replace(/\*\*/g, "");
          target.appendChild(strong);
          return;
        }
        if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
          const hr = document.createElement("span");
          hr.className = "md-hr";
          target.appendChild(hr);
          return;
        }
        let body = line.replace(/^\s*>\s?/, "");
        const bullet = body.match(/^\s*[-*•]\s+/);
        if (bullet) {
          target.appendChild(document.createTextNode("• "));
          body = body.slice(bullet[0].length);
        }
        body.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).forEach((part) => {
          if (!part) return;
          if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
            const strong = document.createElement("strong");
            strong.textContent = part.slice(2, -2);
            target.appendChild(strong);
          } else if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
            const em = document.createElement("em");
            em.textContent = part.slice(1, -1);
            target.appendChild(em);
          } else {
            target.appendChild(document.createTextNode(part.replace(/\*\*|`/g, "")));
          }
        });
      });
  }

  function buildMessage(role, text, retry) {
    const node = document.createElement("div");
    if (role === "user") {
      node.className = "msg user";
      node.textContent = text;
      return node;
    }
    if (role === "error") {
      node.className = "msg error";
      node.textContent = text;
      if (retry) {
        const again = document.createElement("button");
        again.type = "button";
        again.className = "copy retry";
        again.textContent = "Qayta urinish";
        again.addEventListener("click", () => retryTask(retry.agentId, retry.text));
        node.append(document.createElement("br"), again);
      }
      return node;
    }
    if (role === "system") {
      node.className = "msg system";
      node.textContent = text;
      return node;
    }
    node.className = "msg bot";
    const body = document.createElement("span");
    body.className = "msg-text";
    renderRich(body, text);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy";
    copy.textContent = "Nusxalash";
    copy.addEventListener("click", () => copyText(text, copy));
    node.append(body, document.createElement("br"), copy);
    return node;
  }

  function pushMessage(id, role, text, retryText) {
    if (!state.chats[id]) state.chats[id] = [];
    state.chats[id].push({ role, text, retry: retryText ? { agentId: id, text: retryText } : null });
    saveStore();
    if (state.active === id) {
      const typing = el.chat.querySelector(".msg.typing-holder");
      if (typing) typing.remove();
      el.chat.appendChild(buildMessage(role, text, retryText ? { agentId: id, text: retryText } : null));
      scrollChat();
    }
  }

  function showTyping() {
    const holder = document.createElement("div");
    holder.className = "msg bot typing-holder";
    const dots = document.createElement("span");
    dots.className = "typing";
    dots.innerHTML = "<i></i><i></i><i></i>";
    holder.appendChild(dots);
    el.chat.appendChild(holder);
    scrollChat();
  }

  function hideTyping() {
    const typing = el.chat.querySelector(".msg.typing-holder");
    if (typing) typing.remove();
  }

  async function copyText(text, btn) {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }
    if (!ok) {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        area.remove();
      } catch (err) {
        ok = false;
      }
    }
    if (ok) {
      btn.classList.add("copied");
      btn.textContent = "Nusxalandi ✓";
      setTimeout(() => {
        btn.classList.remove("copied");
        btn.textContent = "Nusxalash";
      }, 1600);
    } else {
      toast("Nusxalab bo'lmadi");
    }
  }

  /* ---------------- drawer ---------------- */
  function openAgent(id) {
    const meta = state.byId[id];
    if (!meta) return;
    state.active = id;

    el.sheet.style.setProperty("--sheet-accent", meta.accent);
    el.name.textContent = meta.name;
    el.role.textContent = meta.role;
    el.desc.textContent = meta.description;
    el.input.placeholder = meta.placeholder || "Vazifani yozing...";
    if (window.Office) Office.drawAvatar(el.avatar, id);

    if (!state.chats[id] || !state.chats[id].length) {
      state.chats[id] = [{ role: "assistant", text: meta.greeting }];
      saveStore();
    }

    renderChat();
    updateSheetStatus();
    el.sheet.classList.add("open");
    el.sheet.setAttribute("aria-hidden", "false");
    el.scrim.classList.add("open");
    el.hint.classList.add("hidden");
    if (window.innerWidth > 760) setTimeout(() => el.input.focus(), 340);
  }

  function closeSheet() {
    el.sheet.classList.remove("open");
    el.sheet.setAttribute("aria-hidden", "true");
    el.scrim.classList.remove("open");
    state.active = null;
  }

  /* ---------------- task flow ---------------- */
  function retryTask(agentId, text) {
    if (state.busy.has(agentId)) return;
    if (state.active !== agentId) openAgent(agentId);
    el.input.value = text;
    autoGrow();
    sendTask();
  }

  async function sendTask() {
    const id = state.active;
    if (!id) return;
    const text = el.input.value.trim();
    if (!text || state.busy.has(id)) return;

    const history = (state.chats[id] || [])
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.text }));

    el.input.value = "";
    autoGrow();
    pushMessage(id, "user", text);
    playSound("send");
    pushLog(id, `${state.byId[id].name}: vazifa qabul qilindi`);

    state.busy.add(id);
    setStatus(id, "working");
    updateComposer();
    showTyping();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: id, message: text, history }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const error = new Error(data.detail || `Server xatosi (${res.status})`);
        error.status = res.status;
        throw error;
      }

      hideTyping();
      pushMessage(id, "assistant", data.reply);
      state.busy.delete(id);
      setStatus(id, "done");
      playSound("done");
      pushLog(id, `${state.byId[id].name}: javob tayyor ✓`);
      if (state.active !== id) toast(`${state.byId[id].name}: tayyor ✓`);
      setTimeout(() => {
        if (state.status[id] === "done") setStatus(id, "idle");
      }, 5200);
    } catch (err) {
      hideTyping();
      state.busy.delete(id);
      const busyModel = err.status === 503 || err.status === 429;
      const hint = busyModel
        ? ""
        : "\nInternet yoki API sozlamalarini tekshirib, qayta urinib ko'ring.";
      pushMessage(id, "error", `Xato: ${err.message}${hint}`, text);
      setStatus(id, "error");
      playSound("error");
      pushLog(id, `${state.byId[id].name}: xatolik yuz berdi`);
      setTimeout(() => {
        if (state.status[id] === "error") setStatus(id, "idle");
      }, 4200);
    } finally {
      updateComposer();
    }
  }

  /* ---------------- dock ---------------- */
  function buildDock() {
    el.dock.innerHTML = "";
    state.agents.forEach((meta) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "agent-chip";
      btn.dataset.id = meta.id;
      btn.dataset.state = "idle";
      btn.style.setProperty("--chip-accent", meta.accent);
      btn.setAttribute("aria-label", `${meta.name} — ${meta.role}`);

      const cv = document.createElement("canvas");
      cv.width = 80;
      cv.height = 80;

      const label = document.createElement("span");
      label.className = "chip-name";
      label.textContent = SHORT[meta.id] || meta.name;

      const dot = document.createElement("span");
      dot.className = "dot";

      btn.append(cv, label, dot);
      btn.addEventListener("click", () => openAgent(meta.id));
      el.dock.appendChild(btn);
      if (window.Office) Office.drawAvatar(cv, meta.id);
    });
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    loadStore();
    el.sound.classList.toggle("off", !state.sound);
    el.sound.title = state.sound ? "Ovozni o'chirish" : "Ovozni yoqish";

    try {
      const res = await fetch("/api/agents");
      if (!res.ok) throw new Error("agents");
      const data = await res.json();
      state.agents = data.agents || [];
      state.agents.forEach((meta) => {
        state.byId[meta.id] = meta;
        state.status[meta.id] = "idle";
      });
      el.pill.textContent = data.ai_configured ? `AI · ${data.model}` : "demo rejim";
      el.pill.classList.add(data.ai_configured ? "live" : "demo");
    } catch (err) {
      el.pill.textContent = "oflayn";
      el.pill.classList.add("demo");
    }

    buildDock();
    renderLog();
    if (window.Office) Office.mount(document.getElementById("office"), { onSelect: openAgent });

    el.scrim.addEventListener("click", closeSheet);
    el.close.addEventListener("click", closeSheet);
    el.composer.addEventListener("submit", (ev) => {
      ev.preventDefault();
      sendTask();
    });
    el.input.addEventListener("input", autoGrow);
    el.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && window.innerWidth > 760) {
        ev.preventDefault();
        sendTask();
      }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && state.active) closeSheet();
    });
    const quick = document.getElementById("quick");
    if (quick) {
      quick.addEventListener("click", (ev) => {
        const chip = ev.target.closest(".quick-chip");
        if (!chip) return;
        openAgent(chip.dataset.agent);
        el.input.value = chip.dataset.prompt || "";
        autoGrow();
        setTimeout(() => el.input.focus(), 380);
      });
    }
    el.sound.addEventListener("click", () => {
      state.sound = !state.sound;
      el.sound.classList.toggle("off", !state.sound);
      el.sound.title = state.sound ? "Ovozni o'chirish" : "Ovozni yoqish";
      el.sound.setAttribute("aria-pressed", String(state.sound));
      saveStore();
      if (state.sound) playSound("send");
    });

    setTimeout(() => el.hint.classList.add("hidden"), 9000);

    // deep link: index.html#agent=content
    const deep = location.hash.match(/agent=([a-z]+)/);
    if (deep && state.byId[deep[1]]) setTimeout(() => openAgent(deep[1]), 300);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
