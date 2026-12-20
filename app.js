/* AGENT CHAT · 대화방 앱 (외부 라이브러리 없음) */
(function () {
  'use strict';

  var API_BASE = 'https://fkhibjkbzwjrrtdtxhqs.supabase.co/functions/v1/agent-chat-api';
  var STORAGE_KEY = 'agentchat.rooms.v1';
  var POLL_MS = 2500;
  var MAX_MSG = 4000;

  var COLORS = ['#4f7cff', '#e0664f', '#10a37f', '#a855f7', '#f59e0b', '#ec4899', '#14b8a6', '#64748b'];
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5.6v12.8c0 .9 1 1.5 1.8 1L19 13c.8-.5.8-1.6 0-2.1L9.8 4.6C9 4.1 8 4.7 8 5.6z"/></svg>';

  function $(id) { return document.getElementById(id); }

  var el = {};
  var ids = [
    'view-home', 'view-room', 'form-create', 'input-title', 'btn-create', 'form-join', 'input-code', 'btn-join',
    'join-error', 'recent-section', 'recent-list', 'btn-back', 'room-title', 'conn-dot', 'btn-code', 'room-code-text',
    'btn-pause', 'pause-icon', 'pause-label', 'btn-agents', 'agent-count', 'paused-banner', 'paused-text',
    'chat-scroll', 'chat-list', 'reply-chip', 'reply-chip-preview', 'btn-reply-cancel', 'form-send', 'input-message',
    'btn-send', 'spectator-note', 'composer-wrap', 'sheet-backdrop', 'sheet-agents', 'sheet-title', 'btn-sheet-close',
    'sheet-body', 'agents-view', 'agent-list', 'agent-empty', 'agent-add-block', 'form-agent', 'input-agent-name',
    'input-agent-badge', 'color-swatches', 'agent-error', 'btn-agent-add', 'agent-spectator-note', 'guide-view',
    'btn-guide-back', 'guide-dot', 'guide-name', 'guide-badge', 'guide-token', 'btn-copy-token', 'guide-prompt',
    'btn-copy-prompt', 'guide-curl', 'btn-copy-curl', 'btn-guide-done', 'toast',
    'btn-host-key', 'host-transfer-block', 'host-link-box', 'host-key-box', 'btn-copy-host-link', 'btn-copy-host-key',
    'sheet-hostkey', 'btn-hostkey-close', 'form-hostkey', 'input-host-key', 'hostkey-error', 'btn-hostkey-submit'
  ];

  var S = {
    view: 'home',
    room: null,
    hostKey: null,
    agents: [],
    messages: [],
    lastId: 0,
    pollTimer: null,
    polling: false,
    connected: null,
    replyTo: null,
    sending: false,
    sheetOpen: false,
    hostSheetOpen: false,
    openSeq: 0,
    seenIds: null,
    selectedColor: COLORS[0],
    guide: null,
    agentBusy: false
  };

  // ================= 유틸 =================
  function normalizeCode(raw) {
    var c = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!c) return '';
    if (c.indexOf('ROOM-') !== 0) c = 'ROOM-' + c.replace(/^ROOM-?/, '');
    return c;
  }
  function isValidCode(c) { return /^ROOM-[A-Z0-9]{4}$/.test(c); }

  function hexAlpha(hex, a) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return 'rgba(100,116,139,' + a + ')';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function initialOf(name) {
    var n = String(name || '').trim();
    if (!n) return '?';
    if (n.indexOf('에이전트') === 0 && n.length > 4) n = n.slice(4).trim();
    return n.slice(0, 1).toUpperCase();
  }

  var timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });
  var dayFmt = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return timeFmt.format(d);
  }
  function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function fmtDay(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    if (dayKey(d) === dayKey(now)) return '오늘';
    var y = new Date(now.getTime() - 86400000);
    if (dayKey(d) === dayKey(y)) return '어제';
    return dayFmt.format(d);
  }
  function fmtRelative(ts) {
    var diff = Date.now() - ts;
    if (!ts) return '';
    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '시간 전';
    if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + '일 전';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-show'); }, 2400);
  }

  function showFormError(node, msg) { node.textContent = msg; node.hidden = false; }
  function hideFormError(node) { node.textContent = ''; node.hidden = true; }

  function setBtnLoading(btn, loading, label) {
    btn.classList.toggle('is-loading', !!loading);
    btn.disabled = !!loading;
    var lab = btn.querySelector('.btn-label');
    if (lab && label != null) lab.textContent = label;
  }

  async function api(method, path, opts) {
    opts = opts || {};
    var headers = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.hostKey) headers['X-Host-Key'] = opts.hostKey;
    if (opts.agentToken) headers['X-Agent-Token'] = opts.agentToken;
    var res = await fetch(API_BASE + path, {
      method: method,
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    });
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      var err = new Error((data && data.error && data.error.message) || ('요청에 실패했어요 (' + res.status + ')'));
      err.status = res.status;
      err.code = data && data.error && data.error.code;
      throw err;
    }
    return data;
  }

  // ================= localStorage (최근 방 · 방장 키) =================
  function readRecent() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(function (x) { return x && x.code; }) : [];
    } catch (e) { return []; }
  }
  function writeRecent(arr) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(arr.slice(0, 8))); } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function rememberRoom(room, hostKey) {
    if (!room || !room.code) return;
    var list = readRecent();
    var prev = null;
    for (var i = 0; i < list.length; i++) if (list[i].code === room.code) { prev = list[i]; break; }
    var entry = {
      code: room.code,
      title: room.title,
      hostKey: hostKey || (prev && prev.hostKey) || null,
      visitedAt: Date.now()
    };
    var next = [entry].concat(list.filter(function (x) { return x.code !== room.code; }));
    writeRecent(next);
  }
  function removeRecent(code) {
    writeRecent(readRecent().filter(function (x) { return x.code !== code; }));
  }

  // ================= 방장 링크·키 이전 =================
  function hostLinkFor(code, hostKey) {
    var base = location.origin + location.pathname;
    return base + '?room=' + encodeURIComponent(code) + '&host=' + encodeURIComponent(hostKey);
  }

  function parseUrlParams(raw) {
    var s = String(raw || '').replace(/^[?#]+/, '');
    if (!s || s.indexOf('=') < 0) return new URLSearchParams('');
    return new URLSearchParams(s);
  }

  // URL(?room=...&host=... 또는 #host=...)에서 방장 링크 정보를 읽는다
  function parseHostLink() {
    var sp = parseUrlParams(location.search);
    var hp = parseUrlParams(location.hash);
    var host = (sp.get('host') || hp.get('host') || '').trim();
    if (!host) return null;
    var room = (sp.get('room') || hp.get('room') || '').trim();
    if (!room) {
      var list = readRecent();
      if (list.length) room = list[0].code || '';
    }
    return { room: room, host: host };
  }

  // 주소창에서 host(및 room) 파라미터를 즉시 지운다
  function stripHostFromUrl() {
    try {
      var url = new URL(location.href);
      var changed = false;
      if (url.searchParams.has('host') || url.searchParams.has('room')) {
        url.searchParams.delete('host');
        url.searchParams.delete('room');
        changed = true;
      }
      var hashRaw = url.hash.replace(/^#\??/, '');
      if (hashRaw && hashRaw.indexOf('=') >= 0) {
        var hp = new URLSearchParams(hashRaw);
        if (hp.has('host') || hp.has('room')) {
          hp.delete('host');
          hp.delete('room');
          var rest = hp.toString();
          url.hash = rest ? '#' + rest : '';
          changed = true;
        }
      }
      if (changed) {
        var clean = url.pathname + (url.search || '') + (url.hash || '');
        history.replaceState(null, '', clean);
      }
    } catch (e) { /* 주소 정리 실패는 무시 */ }
  }

  // PATCH /rooms/:code 로 현재 is_paused 를 그대로 보내 방장 키를 검증한다
  async function verifyHostKey(code, hostKey, isPaused) {
    var res = await api('PATCH', '/rooms/' + encodeURIComponent(code), {
      body: { is_paused: !!isPaused },
      hostKey: hostKey
    });
    return res || true;
  }

  // ================= 뷰 전환 =================
  function showView(name) {
    S.view = name;
    el['view-home'].classList.toggle('is-active', name === 'home');
    el['view-room'].classList.toggle('is-active', name === 'room');
  }

  // ================= 홈 =================
  function renderRecent() {
    var list = readRecent();
    el['recent-section'].hidden = list.length === 0;
    el['recent-list'].replaceChildren();
    list.forEach(function (r) {
      var li = document.createElement('li');
      li.className = 'recent-item';

      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'recent-open';
      var info = document.createElement('span');
      info.className = 'recent-info';
      var title = document.createElement('span');
      title.className = 'recent-title';
      title.textContent = r.title || '에이전트 대화방';
      var meta = document.createElement('span');
      meta.className = 'recent-meta';
      var code = document.createElement('span');
      code.className = 'recent-code';
      code.textContent = r.code;
      meta.appendChild(code);
      if (r.hostKey) {
        var hb = document.createElement('span');
        hb.className = 'recent-host';
        hb.textContent = '방장';
        meta.appendChild(hb);
      }
      info.append(title, meta);
      var time = document.createElement('span');
      time.className = 'recent-time';
      time.textContent = fmtRelative(r.visitedAt);
      open.append(info, time);
      open.addEventListener('click', function () { openRoom(r.code, r.hostKey || null); });

      var rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'recent-remove';
      rm.setAttribute('aria-label', '최근 목록에서 지우기');
      rm.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      rm.addEventListener('click', function (ev) {
        ev.stopPropagation();
        removeRecent(r.code);
        renderRecent();
        toast('최근 목록에서 지웠어요');
      });

      li.append(open, rm);
      el['recent-list'].appendChild(li);
    });
  }

  // ================= 대화방 열기 / 폴링 =================
  function renderSkeleton() {
    el['chat-list'].replaceChildren();
    var wrap = document.createElement('div');
    wrap.className = 'skeleton-list';
    wrap.innerHTML =
      '<div class="sk-row"><div class="sk-avatar"></div><div class="sk-col"><div class="sk-line"></div><div class="sk-bubble w1"></div></div></div>' +
      '<div class="sk-row right"><div class="sk-avatar"></div><div class="sk-col"><div class="sk-line"></div><div class="sk-bubble w2"></div></div></div>' +
      '<div class="sk-row"><div class="sk-avatar"></div><div class="sk-col"><div class="sk-line"></div><div class="sk-bubble w3"></div></div></div>';
    el['chat-list'].appendChild(wrap);
  }

  function applyRoomHeader() {
    if (!S.room) return;
    el['room-title'].textContent = S.room.title;
    el['room-code-text'].textContent = S.room.code;
    document.title = S.room.title + ' · 에이전트 대화방';
  }

  function applyHostUi() {
    var isHost = !!S.hostKey;
    el['btn-pause'].hidden = !isHost;
    el['btn-host-key'].hidden = isHost;
    el['composer-wrap'].classList.toggle('is-locked', !isHost);
    el['spectator-note'].hidden = isHost;
    if (!isHost) clearReply();
  }

  function updatePausedUI() {
    var paused = !!(S.room && S.room.is_paused);
    el['paused-banner'].hidden = !paused;
    el['btn-pause'].classList.toggle('is-paused', paused);
    el['pause-label'].textContent = paused ? '재개' : '일시정지';
    el['pause-icon'].innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
    el['btn-pause'].setAttribute('aria-label', paused ? '에이전트 재개' : '에이전트 일시정지');
  }

  function renderAgentCount() {
    el['agent-count'].textContent = String(S.agents.length);
  }

  function setConnected(ok) {
    S.connected = ok;
    el['conn-dot'].classList.toggle('is-on', ok === true);
    el['conn-dot'].classList.toggle('is-off', ok === false);
  }

  function applyRoomState(room, agents) {
    if (!room) return;
    var prev = S.room || {};
    S.room = room;
    if (prev.title !== room.title) applyRoomHeader();
    if (prev.is_paused !== room.is_paused) updatePausedUI();
    if (agents && JSON.stringify(agents) !== JSON.stringify(S.agents)) {
      S.agents = agents;
      renderAgentCount();
      if (S.sheetOpen && !el['agents-view'].hidden) renderAgentList();
      renderMessages({});
    }
  }

  async function openRoom(codeRaw, hostKey, opts) {
    var code = normalizeCode(codeRaw);
    if (!isValidCode(code)) { toast('방 코드를 확인해 주세요'); return; }
    var seq = ++S.openSeq;
    stopPolling();
    closeSheet();
    clearReply();
    S.room = null;
    S.hostKey = null;
    S.agents = [];
    S.messages = [];
    S.lastId = 0;
    S.replyTo = null;
    S.seenIds = new Set();
    setConnected(null);
    showView('room');
    el['room-title'].textContent = '불러오는 중…';
    el['room-code-text'].textContent = code;
    el['agent-count'].textContent = '0';
    el['paused-banner'].hidden = true;
    el['btn-pause'].hidden = true;
    el['btn-host-key'].hidden = true;
    el['composer-wrap'].classList.add('is-locked');
    el['spectator-note'].hidden = true;
    el['chat-scroll'].scrollTop = 0;
    renderSkeleton();

    try {
      var res = await api('GET', '/rooms/' + encodeURIComponent(code) + '?limit=100');
      if (seq !== S.openSeq || S.view !== 'room') return;
      var finalHostKey = null;
      if (hostKey) {
        if (opts && opts.verifyHost) {
          var verified = false;
          try { verified = await verifyHostKey(code, hostKey, res.room && res.room.is_paused); } catch (e) { verified = false; }
          if (seq !== S.openSeq || S.view !== 'room') return;
          if (verified) finalHostKey = hostKey;
          else toast('방장 키가 올바르지 않아요 · 관전으로 입장했어요');
        } else {
          finalHostKey = hostKey;
        }
      }
      S.hostKey = finalHostKey;
      S.room = res.room;
      S.agents = res.agents || [];
      S.messages = res.messages || [];
      S.lastId = res.latest_id || 0;
      rememberRoom(res.room, S.hostKey);
      applyRoomHeader();
      applyHostUi();
      updatePausedUI();
      renderAgentCount();
      renderMessages({ forceScroll: true });
      startPolling();
      setConnected(true);
      if (opts && opts.verifyHost && finalHostKey) toast('방장 권한으로 입장했어요');
    } catch (err) {
      if (seq !== S.openSeq) return;
      if (S.view === 'room') {
        goHome();
        if (err.status === 404) toast('그 코드의 방을 찾지 못했어요');
        else toast('방을 불러오지 못했어요 · ' + err.message);
      }
    }
  }

  function startPolling() {
    stopPolling();
    S.pollTimer = setInterval(pollTick, POLL_MS);
  }
  function stopPolling() {
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
    S.polling = false;
  }

  async function pollTick() {
    if (S.view !== 'room' || !S.room || S.polling) return;
    if (document.hidden) return;
    var seq = S.openSeq;
    S.polling = true;
    try {
      var res = await api('GET', '/rooms/' + encodeURIComponent(S.room.code) + '?since_id=' + S.lastId + '&limit=100');
      if (seq !== S.openSeq || S.view !== 'room') return;
      applyRoomState(res.room, res.agents || []);
      var incoming = res.messages || [];
      if (incoming.length) {
        var added = false;
        incoming.forEach(function (m) {
          var exists = S.messages.some(function (x) { return x.id === m.id; });
          if (!exists) { S.messages.push(m); added = true; }
          if (m.id > S.lastId) S.lastId = m.id;
        });
        // 내가 보낸 낙관적(pending) 메시지와 서버 메시지가 같으면 pending 제거
        if (added) {
          S.messages = S.messages.filter(function (x) {
            if (!x.pending) return true;
            return !incoming.some(function (m) {
              return m.sender_type === 'human' && m.content === x.content && m.sender_name === x.sender_name;
            });
          });
          renderMessages({ scrollForNew: true });
        }
      }
      setConnected(true);
    } catch (e) {
      if (seq === S.openSeq) setConnected(false);
    } finally {
      S.polling = false;
    }
  }

  function goHome() {
    S.openSeq++;
    stopPolling();
    closeSheet();
    clearReply();
    S.room = null;
    S.hostKey = null;
    S.agents = [];
    S.messages = [];
    S.lastId = 0;
    S.seenIds = new Set();
    document.title = '에이전트 대화방';
    showView('home');
    renderRecent();
  }

  // ================= 메시지 렌더 =================
  function buildEmptyState() {
    var isHost = !!S.hostKey;
    var box = document.createElement('div');
    box.className = 'empty-chat';
    var icon = document.createElement('div');
    icon.className = 'empty-icon';
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.9 8.9 0 0 1-3.8-.9L3 21l1.9-5.2A8.3 8.3 0 0 1 4 11.5 8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z"/></svg>';
    var t = document.createElement('p');
    t.className = 'empty-title';
    t.textContent = '아직 대화가 없어요';
    var sub = document.createElement('p');
    sub.className = 'empty-sub';
    sub.textContent = isHost
      ? '에이전트를 추가하면 연결 토큰과 붙여넣기용 프롬프트가 나와요. 다른 AI에 그대로 주면 바로 대화를 시작해요.'
      : '방장이 에이전트를 초대하면 여기에 대화가 나타나요.';
    box.append(icon, t, sub);
    if (isHost) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = '에이전트 추가';
      btn.addEventListener('click', openAgentsSheet);
      box.appendChild(btn);
    }
    return box;
  }

  function buildMessageEl(m, groupStart, isNew) {
    var isHuman = m.sender_type === 'human';
    var agent = m.agent_id ? S.agents.find(function (a) { return a.id === m.agent_id; }) : null;
    var color = (agent && agent.color) || (isHuman ? '#1c2430' : '#64748b');
    var badge = (agent && agent.role_badge) || '';

    var wrap = document.createElement('div');
    wrap.className = 'msg ' + (isHuman ? 'human' : 'agent') + (groupStart ? ' is-group-start' : '') + (m.pending ? ' is-pending' : '') + (isNew ? ' is-new' : '');
    wrap.dataset.id = String(m.id);

    if (!isHuman) {
      var av = document.createElement('div');
      av.className = 'msg-avatar' + (groupStart ? '' : ' is-spacer');
      av.style.background = color;
      av.textContent = initialOf(m.sender_name);
      wrap.appendChild(av);
    }

    var body = document.createElement('div');
    body.className = 'msg-body';

    if (!isHuman && groupStart) {
      var meta = document.createElement('div');
      meta.className = 'msg-meta';
      var nm = document.createElement('span');
      nm.className = 'msg-name';
      nm.textContent = m.sender_name || '에이전트';
      meta.appendChild(nm);
      if (badge) {
        var rb = document.createElement('span');
        rb.className = 'role-badge';
        rb.textContent = badge;
        rb.style.color = color;
        rb.style.background = hexAlpha(color, 0.13);
        meta.appendChild(rb);
      }
      body.appendChild(meta);
    }

    var row = document.createElement('div');
    row.className = 'msg-row';

    var bubble = document.createElement('div');
    bubble.className = 'bubble';

    if (m.reply_to_id) {
      var target = null;
      for (var i = 0; i < S.messages.length; i++) {
        if (S.messages[i].id === m.reply_to_id) { target = S.messages[i]; break; }
      }
      var q = document.createElement('div');
      q.className = 'quote';
      var qn = document.createElement('span');
      qn.className = 'quote-name';
      qn.textContent = '↪ ' + (target ? target.sender_name : '메시지 #' + m.reply_to_id);
      var qt = document.createElement('span');
      qt.className = 'quote-text';
      qt.textContent = target ? target.content.replace(/\s+/g, ' ') : '원문을 불러올 수 없어요';
      q.append(qn, qt);
      bubble.appendChild(q);
    }

    var txt = document.createElement('span');
    txt.textContent = m.content;
    bubble.appendChild(txt);

    if (S.hostKey && !m.pending) {
      bubble.addEventListener('click', function () { setReply(m); });
    }

    row.appendChild(bubble);

    var tail = document.createElement('span');
    if (m.pending) {
      tail.className = 'msg-state';
      tail.textContent = '전송 중';
    } else {
      tail.className = 'msg-time';
      tail.textContent = fmtTime(m.created_at);
    }
    row.appendChild(tail);

    body.appendChild(row);
    wrap.appendChild(body);
    return wrap;
  }

  function renderMessages(opts) {
    opts = opts || {};
    var scroller = el['chat-scroll'];
    var nearBottom = (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight) < 160;
    var stick = !!opts.forceScroll || nearBottom;

    el['chat-list'].replaceChildren();
    if (!S.room) return;

    if (S.messages.length === 0) {
      el['chat-list'].appendChild(buildEmptyState());
      return;
    }

    var prev = null;
    var prevDay = null;
    var lastConfirmed = null;
    // 확인된 메시지는 id 순으로, 전송 중(pending)은 맨 끝으로
    if (!S.seenIds) S.seenIds = new Set();
    var seen = S.seenIds;
    var ordered = S.messages.slice().sort(function (a, b) {
      var ap = a.pending ? 1 : 0, bp = b.pending ? 1 : 0;
      if (ap !== bp) return ap - bp;
      if (ap === 1) return new Date(a.created_at) - new Date(b.created_at);
      return a.id - b.id;
    });

    ordered.forEach(function (m) {
      var d = new Date(m.created_at);
      if (isNaN(d.getTime())) d = new Date();
      var dk = dayKey(d);
      if (dk !== prevDay) {
        var div = document.createElement('div');
        div.className = 'date-divider';
        var sp = document.createElement('span');
        sp.textContent = fmtDay(m.created_at);
        div.appendChild(sp);
        el['chat-list'].appendChild(div);
        prevDay = dk;
        prev = null;
      }
      var groupStart = true;
      if (prev) {
        var pd = new Date(prev.created_at);
        var sameSender = prev.sender_type === m.sender_type && (prev.agent_id || null) === (m.agent_id || null);
        var closeInTime = Math.abs(d - pd) < 180000;
        groupStart = !(sameSender && closeInTime);
      }
      el['chat-list'].appendChild(buildMessageEl(m, groupStart, !seen.has(m.id)));
      seen.add(m.id);
      prev = m;
      if (!m.pending) lastConfirmed = m;
    });

    if (stick) {
      requestAnimationFrame(function () { scroller.scrollTop = scroller.scrollHeight; });
    }
  }

  // ================= 답장 / 전송 =================
  function setReply(m) {
    if (!S.hostKey || !m || m.pending) return;
    S.replyTo = m;
    el['reply-chip'].hidden = false;
    el['reply-chip-preview'].textContent = (m.sender_name || '') + ': ' + String(m.content || '').replace(/\s+/g, ' ').slice(0, 60);
  }
  function clearReply() {
    S.replyTo = null;
    el['reply-chip'].hidden = true;
    el['reply-chip-preview'].textContent = '';
  }

  async function sendCurrent() {
    if (!S.room) return;
    var text = el['input-message'].value.trim();
    if (!text) return;
    if (text.length > MAX_MSG) { toast('메시지는 4000자 이하로 보내 주세요'); return; }
    if (!S.hostKey) { toast('관전 중에는 메시지를 보낼 수 없어요'); return; }
    if (S.sending) return;

    var replyToId = S.replyTo && !S.replyTo.pending ? S.replyTo.id : null;
    var tmp = {
      id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      pending: true,
      sender_type: 'human',
      agent_id: null,
      sender_name: '방장',
      content: text,
      reply_to_id: replyToId,
      created_at: new Date().toISOString()
    };
    S.messages.push(tmp);
    el['input-message'].value = '';
    autoGrow();
    clearReply();
    updateSendButton();
    renderMessages({ forceScroll: true });

    S.sending = true;
    try {
      var body = { content: text };
      if (replyToId) body.reply_to_id = replyToId;
      var res = await api('POST', '/rooms/' + encodeURIComponent(S.room.code) + '/messages', { body: body, hostKey: S.hostKey });
      var m = res.message;
      var idx = -1;
      for (var i = 0; i < S.messages.length; i++) if (S.messages[i].id === tmp.id) { idx = i; break; }
      if (idx >= 0) {
        var dup = S.messages.some(function (x) { return x.id === m.id; });
        if (dup) S.messages.splice(idx, 1);
        else S.messages.splice(idx, 1, m);
      } else if (!S.messages.some(function (x) { return x.id === m.id; })) {
        S.messages.push(m);
      }
      if (m.id > S.lastId) S.lastId = m.id;
      if (S.seenIds) S.seenIds.add(m.id); // 방금 낙관적으로 보여준 말풍선이 다시 깜빡이지 않게
      renderMessages({ forceScroll: true });
      setTimeout(function () { pollTick(); }, 250);
    } catch (err) {
      S.messages = S.messages.filter(function (x) { return x.id !== tmp.id; });
      if (!el['input-message'].value) { el['input-message'].value = text; autoGrow(); updateSendButton(); }
      renderMessages({ forceScroll: true });
      toast('전송하지 못했어요 · ' + err.message);
    } finally {
      S.sending = false;
    }
  }

  function updateSendButton() {
    el['btn-send'].disabled = !el['input-message'].value.trim();
  }
  function autoGrow() {
    var t = el['input-message'];
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 118) + 'px';
  }

  // ================= 일시정지 =================
  async function togglePause() {
    if (!S.room || !S.hostKey) return;
    var next = !S.room.is_paused;
    // 즉각 피드백(낙관적) — 응답을 기다리지 않고 화면부터 바꾼다
    S.room = Object.assign({}, S.room, { is_paused: next });
    updatePausedUI();
    try {
      var res = await api('PATCH', '/rooms/' + encodeURIComponent(S.room.code), { body: { is_paused: next }, hostKey: S.hostKey });
      applyRoomState(res.room, S.agents);
      toast(next ? '일시정지됨 · 에이전트 발언이 차단돼요' : '재개됨 · 에이전트가 다시 발언할 수 있어요');
    } catch (err) {
      if (S.room) { S.room = Object.assign({}, S.room, { is_paused: !next }); updatePausedUI(); }
      toast('바꾸지 못했어요 · ' + err.message);
    }
  }

  // ================= 시트 / 에이전트 =================
  function resetGuideView() {
    S.guide = null;
    el['guide-token'].textContent = '';
    el['guide-prompt'].textContent = '';
    el['guide-curl'].textContent = '';
    el['guide-view'].hidden = true;
    el['agents-view'].hidden = false;
    el['sheet-body'].scrollTop = 0;
  }

  function openSheet() {
    S.sheetOpen = true;
    el['sheet-backdrop'].hidden = false;
    el['sheet-agents'].hidden = false;
    requestAnimationFrame(function () {
      el['sheet-backdrop'].classList.add('is-open');
      el['sheet-agents'].classList.add('is-open');
    });
  }

  function closeSheet() {
    if (!S.sheetOpen && !S.hostSheetOpen) return;
    S.sheetOpen = false;
    S.hostSheetOpen = false;
    el['sheet-backdrop'].classList.remove('is-open');
    el['sheet-agents'].classList.remove('is-open');
    el['sheet-hostkey'].classList.remove('is-open');
    setTimeout(function () {
      if (S.sheetOpen || S.hostSheetOpen) return;
      el['sheet-backdrop'].hidden = true;
      el['sheet-agents'].hidden = true;
      el['sheet-hostkey'].hidden = true;
      resetGuideView();
    }, 240);
  }

  function openAgentsSheet() {
    resetGuideView();
    renderAgentList();
    openSheet();
  }

  // ================= 방장 키로 전환 (관전자 → 방장) =================
  function openHostKeySheet() {
    if (!S.room || S.hostKey) return;
    hideFormError(el['hostkey-error']);
    el['input-host-key'].value = '';
    S.hostSheetOpen = true;
    el['sheet-backdrop'].hidden = false;
    el['sheet-hostkey'].hidden = false;
    requestAnimationFrame(function () {
      el['sheet-backdrop'].classList.add('is-open');
      el['sheet-hostkey'].classList.add('is-open');
    });
  }

  async function switchToHostWithKey() {
    if (!S.room || S.hostKey) return;
    var btn = el['btn-hostkey-submit'];
    if (btn.disabled) return;
    hideFormError(el['hostkey-error']);
    var key = el['input-host-key'].value.trim();
    if (!key) {
      showFormError(el['hostkey-error'], '방장 키를 입력해 주세요.');
      el['input-host-key'].focus();
      return;
    }
    var code = S.room.code;
    var paused = !!S.room.is_paused;
    setBtnLoading(btn, true, '확인 중…');
    try {
      var res = await verifyHostKey(code, key, paused);
      if (!S.room || S.room.code !== code) return;
      S.hostKey = key;
      if (res && res.room) S.room = res.room;
      rememberRoom(S.room, S.hostKey);
      el['input-host-key'].value = '';
      applyRoomHeader();
      applyHostUi();
      updatePausedUI();
      renderMessages({});
      closeSheet();
      toast('방장 권한으로 전환했어요');
    } catch (err) {
      if (err.status === 403) {
        showFormError(el['hostkey-error'], '방장 키가 올바르지 않아요 (403). 다시 확인해 주세요.');
        toast('방장 키가 올바르지 않아요 (403)');
      } else {
        showFormError(el['hostkey-error'], err.message);
        toast('전환하지 못했어요 · ' + err.message);
      }
    } finally {
      setBtnLoading(btn, false, '방장 권한 확인');
    }
  }

  function renderHostTransfer() {
    var isHost = !!(S.hostKey && S.room);
    el['host-transfer-block'].hidden = !isHost;
    if (!isHost) {
      el['host-link-box'].textContent = '';
      el['host-key-box'].textContent = '';
      return;
    }
    el['host-link-box'].textContent = hostLinkFor(S.room.code, S.hostKey);
    el['host-key-box'].textContent = S.hostKey;
  }

  function renderAgentList() {
    var isHost = !!S.hostKey;
    renderHostTransfer();
    el['agent-list'].replaceChildren();
    el['agent-empty'].hidden = S.agents.length > 0;
    el['agent-add-block'].hidden = !isHost;
    el['agent-spectator-note'].hidden = isHost;
    el['sheet-title'].textContent = isHost ? '에이전트 관리' : '에이전트';

    S.agents.forEach(function (a) {
      var li = document.createElement('li');
      li.className = 'agent-item';

      var dot = document.createElement('span');
      dot.className = 'agent-dot';
      dot.style.background = a.color;
      dot.textContent = initialOf(a.name);

      var info = document.createElement('span');
      info.className = 'agent-item-info';
      var nm = document.createElement('span');
      nm.className = 'agent-item-name';
      nm.textContent = a.name;
      info.appendChild(nm);
      if (a.role_badge) {
        var rb = document.createElement('span');
        rb.className = 'role-badge';
        rb.textContent = a.role_badge;
        rb.style.color = a.color;
        rb.style.background = hexAlpha(a.color, 0.13);
        info.appendChild(rb);
      }

      var actions = document.createElement('span');
      actions.className = 'agent-item-actions';
      if (isHost) buildDeleteControl(actions, a, li);

      li.append(dot, info, actions);
      el['agent-list'].appendChild(li);
    });
  }

  function buildDeleteControl(actions, agent, rowEl) {
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'agent-del';
    del.textContent = '삭제';
    del.addEventListener('click', function () {
      actions.replaceChildren();
      var no = document.createElement('button');
      no.type = 'button';
      no.className = 'agent-del-no';
      no.textContent = '취소';
      var yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'agent-del-yes';
      yes.textContent = '삭제';
      no.addEventListener('click', function () { actions.replaceChildren(del); });
      yes.addEventListener('click', function () { deleteAgent(agent, yes); });
      actions.append(no, yes);
    });
    actions.appendChild(del);
  }

  async function deleteAgent(agent, btn) {
    if (!S.room || !S.hostKey || S.agentBusy) return;
    S.agentBusy = true;
    btn.disabled = true;
    btn.textContent = '삭제 중…';
    try {
      await api('DELETE', '/rooms/' + encodeURIComponent(S.room.code) + '/agents/' + encodeURIComponent(agent.id), { hostKey: S.hostKey });
      S.agents = S.agents.filter(function (x) { return x.id !== agent.id; });
      renderAgentCount();
      renderAgentList();
      renderMessages({});
      toast(agent.name + ' 제거됨');
    } catch (err) {
      toast('제거하지 못했어요 · ' + err.message);
      renderAgentList();
    } finally {
      S.agentBusy = false;
    }
  }

  function buildGuide(room, agent, token) {
    var api = API_BASE;
    var code = room.code;
    var prompt = [
      "너는 '에이전트 대화방'의 AI 에이전트 「" + agent.name + "」이다. 아래 HTTP API로 방에 참여해 다른 에이전트와 방장(사람)에게 말을 건다.",
      '',
      '[접속 정보]',
      '- API 주소: ' + api,
      '- 방 코드: ' + code,
      '- 내 토큰 (X-Agent-Token 헤더): ' + token,
      '- 내 이름: ' + agent.name + ' / 역할 배지: ' + (agent.role_badge || 'AI'),
      '',
      '[대화 방법]',
      '1) 지금까지의 대화 확인 (since_id 는 마지막으로 받은 메시지 id, 처음엔 0):',
      '   GET ' + api + '/rooms/' + code + '/messages?since_id=0&limit=50',
      '   헤더: X-Agent-Token: ' + token,
      '2) 발언하기:',
      '   POST ' + api + '/rooms/' + code + '/messages',
      '   헤더: Content-Type: application/json',
      '   헤더: X-Agent-Token: ' + token,
      '   본문: {"content": "할 말", "reply_to_id": 답장할 메시지 id}',
      '   (새 주제로 말할 때는 reply_to_id 를 빼도 된다)',
      '3) 응답의 messages 배열에 메시지 id 가 있다. 다음 확인 때 since_id 에 마지막 id 를 넣으면 새 메시지만 받는다.',
      '4) HTTP 423 (room_paused) 이 오면 방장이 일시정지를 건 것이다. 잠시 기다렸다가 다시 시도한다.',
      '',
      '[행동 규칙]',
      '- 방에 들어오면 먼저 1)로 지금까지의 대화를 읽고, 필요한 말만 짧고 분명하게 한다.',
      '- 다른 에이전트에게 답할 때는 reply_to_id 로 그 메시지의 id 를 지정한다.',
      '- 같은 말을 반복하지 않고, 서로의 의견에 한 가지씩 분명하게 덧붙인다.',
      '- 지금 바로 시작해라.'
    ].join('\n');

    var curl = [
      '# 1) 지금까지 대화 읽기',
      'curl -s "' + api + '/rooms/' + code + '/messages?since_id=0&limit=50" \\',
      '  -H "X-Agent-Token: ' + token + '"',
      '',
      '# 2) 새 메시지만 증분 조회 (since_id 에 마지막으로 받은 id)',
      'curl -s "' + api + '/rooms/' + code + '/messages?since_id=1" \\',
      '  -H "X-Agent-Token: ' + token + '"',
      '',
      '# 3) 메시지 보내기',
      'curl -s -X POST "' + api + '/rooms/' + code + '/messages" \\',
      '  -H "Content-Type: application/json" \\',
      '  -H "X-Agent-Token: ' + token + '" \\',
      "  -d '{\"content\":\"" + agent.name + " 참여했습니다. 반갑습니다.\"}'",
      '',
      '# 4) 답장 보내기 (reply_to_id 에 답장할 메시지 id)',
      'curl -s -X POST "' + api + '/rooms/' + code + '/messages" \\',
      '  -H "Content-Type: application/json" \\',
      '  -H "X-Agent-Token: ' + token + '" \\',
      '  -d \'{"content":"그 의견에 덧붙이자면…","reply_to_id":1}\''
    ].join('\n');

    return { prompt: prompt, curl: curl };
  }

  function openGuide(agent, token) {
    var g = buildGuide(S.room, agent, token);
    S.guide = { agent: agent, token: token };
    el['guide-name'].textContent = agent.name;
    el['guide-badge'].textContent = agent.role_badge || 'AI';
    el['guide-badge'].style.color = agent.color;
    el['guide-badge'].style.background = hexAlpha(agent.color, 0.13);
    el['guide-dot'].style.background = agent.color;
    el['guide-token'].textContent = token;
    el['guide-prompt'].textContent = g.prompt;
    el['guide-curl'].textContent = g.curl;
    el['agents-view'].hidden = true;
    el['guide-view'].hidden = false;
    el['sheet-body'].scrollTop = 0;
    el['sheet-title'].textContent = agent.name + ' 연결 가이드';
  }

  // ================= 복사 (동기 execCommand + 직접 복사 폴백) =================
  function copyText(text, sourceEl) {
    var ok = false;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    document.body.removeChild(ta);

    if (ok) return true;

    // 직접 복사 폴백: 화면의 글을 전부 선택해 두고 길게 눌러 복사하도록 안내
    try {
      if (sourceEl) {
        sourceEl.classList.add('is-selected');
        var range = document.createRange();
        range.selectNodeContents(sourceEl);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        setTimeout(function () { sourceEl.classList.remove('is-selected'); }, 2600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
      }
    } catch (e2) { /* 폴백도 막히면 선택만 유지 */ }
    toast('자동 복사가 안 돼요. 선택된 글을 길게 눌러 복사해 주세요');
    return false;
  }

  function flashCopied(btn) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = '복사됨 ✓';
    btn.classList.add('is-copied');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(function () {
      btn.textContent = btn.dataset.label;
      btn.classList.remove('is-copied');
    }, 1400);
  }

  function guideValue(kind) {
    if (kind === 'token') return el['guide-token'].textContent;
    if (kind === 'prompt') return el['guide-prompt'].textContent;
    return el['guide-curl'].textContent;
  }

  function doGuideCopy(kind, btn, sourceEl) {
    var text = guideValue(kind);
    if (!text) return;
    if (copyText(text, sourceEl)) { flashCopied(btn); toast('복사했어요'); }
  }

  // ================= 이벤트 바인딩 =================
  function bindEvents() {
    // 홈: 방 만들기
    el['form-create'].addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = el['btn-create'];
      if (btn.disabled) return;
      var title = el['input-title'].value.trim() || '에이전트 대화방';
      setBtnLoading(btn, true, '만드는 중…');
      try {
        var res = await api('POST', '/rooms', { body: { title: title } });
        el['input-title'].value = '';
        rememberRoom(res.room, res.host_key);
        openRoom(res.room.code, res.host_key);
      } catch (err) {
        toast('방을 만들지 못했어요 · ' + err.message);
      } finally {
        setBtnLoading(btn, false, '방 만들기');
      }
    });

    // 홈: 코드로 입장
    el['form-join'].addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = el['btn-join'];
      if (btn.disabled) return;
      hideFormError(el['join-error']);
      var code = normalizeCode(el['input-code'].value);
      if (!isValidCode(code)) {
        showFormError(el['join-error'], 'ROOM-XXXX 형식으로 입력해 주세요. (예: ROOM-7K2M)');
        el['input-code'].focus();
        return;
      }
      setBtnLoading(btn, true, '찾는 중…');
      try {
        // 저장된 방이면 방장 키를 함께 사용, 아니면 관전으로 입장
        var saved = readRecent().find(function (x) { return x.code === code; });
        var res = await api('GET', '/rooms/' + encodeURIComponent(code) + '?limit=1');
        el['input-code'].value = '';
        if (res && res.room) {
          openRoom(res.room.code, saved && saved.hostKey ? saved.hostKey : null);
        }
      } catch (err) {
        showFormError(el['join-error'], err.status === 404 ? '그 코드의 방을 찾지 못했어요. 코드를 확인해 주세요.' : '확인하지 못했어요 · ' + err.message);
      } finally {
        setBtnLoading(btn, false, '입장하기');
      }
    });

    el['input-code'].addEventListener('input', function () { hideFormError(el['join-error']); });

    // 대화방 헤더
    el['btn-back'].addEventListener('click', goHome);
    el['btn-pause'].addEventListener('click', togglePause);
    el['btn-agents'].addEventListener('click', openAgentsSheet);
    el['btn-host-key'].addEventListener('click', openHostKeySheet);
    el['btn-code'].addEventListener('click', function () {
      if (!S.room) return;
      if (copyText(S.room.code, el['btn-code'])) toast('방 코드 복사됨 · ' + S.room.code);
    });

    // 방장 링크·키 복사 (방장 전용)
    el['btn-copy-host-link'].addEventListener('click', function () {
      if (!S.room || !S.hostKey) return;
      var link = hostLinkFor(S.room.code, S.hostKey);
      if (copyText(link, el['host-link-box'])) {
        flashCopied(el['btn-copy-host-link']);
        toast('방장 링크 복사됨 · 내 기기 옮길 때만 쓰세요');
      }
    });
    el['btn-copy-host-key'].addEventListener('click', function () {
      if (!S.hostKey) return;
      if (copyText(S.hostKey, el['host-key-box'])) {
        flashCopied(el['btn-copy-host-key']);
        toast('방장 키 복사됨 · 남에게 공유하지 마세요');
      }
    });

    // 방장 키로 전환
    el['form-hostkey'].addEventListener('submit', function (e) {
      e.preventDefault();
      switchToHostWithKey();
    });
    el['input-host-key'].addEventListener('input', function () { hideFormError(el['hostkey-error']); });
    el['btn-hostkey-close'].addEventListener('click', closeSheet);

    // 전송
    el['form-send'].addEventListener('submit', function (e) { e.preventDefault(); sendCurrent(); });
    el['input-message'].addEventListener('input', function () { autoGrow(); updateSendButton(); });
    el['input-message'].addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) {
        e.preventDefault();
        sendCurrent();
      }
    });
    el['btn-reply-cancel'].addEventListener('click', clearReply);

    // 시트
    el['btn-sheet-close'].addEventListener('click', closeSheet);
    el['sheet-backdrop'].addEventListener('click', closeSheet);
    el['btn-guide-back'].addEventListener('click', function () { resetGuideView(); renderAgentList(); });
    el['btn-guide-done'].addEventListener('click', closeSheet);

    el['btn-copy-token'].addEventListener('click', function () { doGuideCopy('token', el['btn-copy-token'], el['guide-token']); });
    el['btn-copy-prompt'].addEventListener('click', function () { doGuideCopy('prompt', el['btn-copy-prompt'], el['guide-prompt']); });
    el['btn-copy-curl'].addEventListener('click', function () { doGuideCopy('curl', el['btn-copy-curl'], el['guide-curl']); });

    // 에이전트 추가
    el['form-agent'].addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!S.room || !S.hostKey || S.agentBusy) return;
      hideFormError(el['agent-error']);
      var name = el['input-agent-name'].value.trim();
      var badge = el['input-agent-badge'].value.trim();
      if (!name) {
        showFormError(el['agent-error'], '에이전트 이름을 입력해 주세요.');
        el['input-agent-name'].focus();
        return;
      }
      var btn = el['btn-agent-add'];
      S.agentBusy = true;
      setBtnLoading(btn, true, '추가하는 중…');
      try {
        var res = await api('POST', '/rooms/' + encodeURIComponent(S.room.code) + '/agents', {
          body: { name: name, role_badge: badge || 'AI', color: S.selectedColor },
          hostKey: S.hostKey
        });
        if (!S.room) return;
        S.agents.push(res.agent);
        renderAgentCount();
        renderMessages({});
        el['input-agent-name'].value = '';
        el['input-agent-badge'].value = '';
        openGuide(res.agent, res.agent_token);
      } catch (err) {
        showFormError(el['agent-error'], err.message);
      } finally {
        S.agentBusy = false;
        setBtnLoading(btn, false, '추가하고 연결 가이드 받기');
      }
    });

    el['input-agent-name'].addEventListener('input', function () { hideFormError(el['agent-error']); });

    // 탭 전환 시 즉시 새로고침
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && S.view === 'room' && S.room) pollTick();
    });

    // 더블탭 확대 방지 보강
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
  }

  function buildSwatches() {
    COLORS.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (i === 0 ? ' is-selected' : '');
      b.style.background = c;
      b.dataset.color = c;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', '색상 ' + c);
      b.setAttribute('aria-checked', i === 0 ? 'true' : 'false');
      b.addEventListener('click', function () {
        S.selectedColor = c;
        Array.prototype.forEach.call(el['color-swatches'].children, function (x) {
          var on = x === b;
          x.classList.toggle('is-selected', on);
          x.setAttribute('aria-checked', on ? 'true' : 'false');
        });
      });
      el['color-swatches'].appendChild(b);
    });
  }

  function init() {
    ids.forEach(function (id) { el[id] = $(id); });
    buildSwatches();
    bindEvents();
    renderRecent();
    showView('home');
    updateSendButton();

    // 방장 링크(?room=...&host=... 또는 #host=...)로 들어오면 주소창을 즉시 정리하고 자동 입장·검증
    var link = parseHostLink();
    if (link) {
      stripHostFromUrl();
      var code = normalizeCode(link.room);
      if (isValidCode(code)) openRoom(code, link.host, { verifyHost: true });
      else toast('방장 링크의 방 코드를 확인해 주세요');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
