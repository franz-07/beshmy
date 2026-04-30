const LOCAL_KEY = "beshmy-cloud-v1";
const WINDOW_MINUTES = 30;
const SHUMY_PER_DAY = 2;
const PHOTO_BUCKET = "beshmy-photos";

const local = loadLocal();
let groups = [];
let activeGroupId = local.activeGroupId || null;
let frontStream = null;
let backStream = null;
let isBusy = false;

const els = {
  cloudConfigForm: document.querySelector("#cloudConfigForm"),
  supabaseUrl: document.querySelector("#supabaseUrl"),
  supabaseKey: document.querySelector("#supabaseKey"),
  cloudStatus: document.querySelector("#cloudStatus"),
  createGroupForm: document.querySelector("#createGroupForm"),
  joinGroupForm: document.querySelector("#joinGroupForm"),
  newGroupName: document.querySelector("#newGroupName"),
  creatorName: document.querySelector("#creatorName"),
  joinCode: document.querySelector("#joinCode"),
  joinName: document.querySelector("#joinName"),
  groupList: document.querySelector("#groupList"),
  emptyState: document.querySelector("#emptyState"),
  homeView: document.querySelector("#homeView"),
  groupView: document.querySelector("#groupView"),
  currentTitle: document.querySelector("#currentTitle"),
  groupCodeLabel: document.querySelector("#groupCodeLabel"),
  groupName: document.querySelector("#groupName"),
  windowStatus: document.querySelector("#windowStatus"),
  dailyCount: document.querySelector("#dailyCount"),
  secretSchedule: document.querySelector("#secretSchedule"),
  feed: document.querySelector("#feed"),
  cameraPanel: document.querySelector("#cameraPanel"),
  startCamera: document.querySelector("#startCamera"),
  capturePost: document.querySelector("#capturePost"),
  frontVideo: document.querySelector("#frontVideo"),
  backVideo: document.querySelector("#backVideo"),
  frontCanvas: document.querySelector("#frontCanvas"),
  backCanvas: document.querySelector("#backCanvas"),
  enableNotifications: document.querySelector("#enableNotifications"),
  forceShumy: document.querySelector("#forceShumy"),
  goHome: document.querySelector("#goHome"),
  copyCode: document.querySelector("#copyCode"),
  groupCardTemplate: document.querySelector("#groupCardTemplate"),
};

boot();

async function boot() {
  els.supabaseUrl.value = local.config.url || "";
  els.supabaseKey.value = local.config.key || "";
  render();
  await refreshCloud();
  setInterval(tick, 1000);
  setInterval(refreshCloud, 12000);
}

els.cloudConfigForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  local.config.url = els.supabaseUrl.value.trim().replace(/\/$/, "");
  local.config.key = els.supabaseKey.value.trim();
  saveLocal();
  await refreshCloud();
});

els.createGroupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!cloudReady()) return requireCloud();
  await withBusy(async () => {
    const group = await createGroup(els.newGroupName.value.trim(), els.creatorName.value.trim());
    activeGroupId = group.id;
    local.activeGroupId = activeGroupId;
    saveLocal();
    els.createGroupForm.reset();
    await refreshCloud();
  });
});

els.joinGroupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!cloudReady()) return requireCloud();
  await withBusy(async () => {
    const code = els.joinCode.value.trim().toUpperCase();
    const name = els.joinName.value.trim();
    const group = await findGroupByCode(code);

    if (!group) {
      alert("Codice non trovato. Fatti mandare il codice esatto dal gruppo.");
      return;
    }

    const member = await joinGroup(group.id, name);
    rememberMembership(group.id, member.id, name);
    activeGroupId = group.id;
    local.activeGroupId = activeGroupId;
    saveLocal();
    els.joinGroupForm.reset();
    await refreshCloud();
  });
});

els.enableNotifications.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("Questo browser non supporta le notifiche web.");
    return;
  }

  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    notify("BESHMY pronto", "Quando scatta uno SHUMY di un gruppo, arriva la notifica.");
  }
});

els.forceShumy.addEventListener("click", async () => {
  const group = getActiveGroup();
  if (!group || !cloudReady()) return;
  await withBusy(async () => {
    const now = Date.now();
    group.schedule[0] = {
      id: crypto.randomUUID(),
      startsAt: now,
      endsAt: now + WINDOW_MINUTES * 60 * 1000,
    };
    await updateGroupSchedule(group);
    await refreshCloud();
    tick();
  });
});

els.copyCode.addEventListener("click", async () => {
  const group = getActiveGroup();
  if (!group) return;
  try {
    await navigator.clipboard.writeText(group.code);
    els.copyCode.textContent = "Copiato";
    setTimeout(() => (els.copyCode.textContent = "Copia codice"), 1000);
  } catch {
    alert(`Codice gruppo: ${group.code}`);
  }
});

els.goHome.addEventListener("click", () => {
  activeGroupId = null;
  local.activeGroupId = null;
  saveLocal();
  render();
});

els.startCamera.addEventListener("click", startCamera);
els.capturePost.addEventListener("click", capturePost);

function loadLocal() {
  const saved = localStorage.getItem(LOCAL_KEY);
  if (saved) return JSON.parse(saved);
  return {
    deviceId: crypto.randomUUID(),
    config: { url: "", key: "" },
    memberships: [],
    notifiedSlots: {},
    activeGroupId: null,
  };
}

function saveLocal() {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(local));
}

function cloudReady() {
  return Boolean(local.config.url && local.config.key);
}

function requireCloud() {
  alert("Prima collega Supabase nel box Cloud online.");
}

async function withBusy(task) {
  if (isBusy) return;
  isBusy = true;
  setBusy(true);
  try {
    await task();
  } catch (error) {
    console.error(error);
    alert(error.message || "Qualcosa e andato storto.");
  } finally {
    isBusy = false;
    setBusy(false);
  }
}

function setBusy(value) {
  document.querySelectorAll("button").forEach((button) => {
    if (button.id !== "enableNotifications") button.disabled = value;
  });
  render();
}

async function refreshCloud() {
  if (!cloudReady()) {
    els.cloudStatus.textContent = "Inserisci URL e anon key di Supabase per usare gruppi veri online.";
    groups = [];
    render();
    return;
  }

  try {
    const ids = local.memberships.map((membership) => membership.groupId);
    groups = ids.length ? await loadGroups(ids) : [];
    await Promise.all(groups.map(ensureFreshSchedule));
    els.cloudStatus.textContent = "Cloud collegato. I gruppi sono condivisi online.";
    render();
  } catch (error) {
    console.error(error);
    els.cloudStatus.textContent = "Cloud non raggiungibile: controlla URL, anon key e schema SQL.";
  }
}

async function loadGroups(ids) {
  const idList = ids.join(",");
  const [groupRows, memberRows, postRows] = await Promise.all([
    rest(`groups?select=*&id=in.(${idList})`),
    rest(`members?select=*&group_id=in.(${idList})`),
    rest(`posts?select=*&group_id=in.(${idList})&order=created_at.desc`),
  ]);

  return groupRows.map((row) => normalizeGroup(row, memberRows, postRows));
}

function normalizeGroup(row, memberRows, postRows) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    scheduleDate: row.schedule_date,
    schedule: row.schedule || [],
    members: memberRows.filter((member) => member.group_id === row.id),
    posts: postRows.filter((post) => post.group_id === row.id),
  };
}

async function createGroup(name, memberName) {
  const schedule = createScheduleForToday();
  const [group] = await rest("groups?select=*", {
    method: "POST",
    body: {
      name,
      code: await uniqueCode(),
      schedule_date: todayKey(),
      schedule: schedule,
    },
    prefer: "return=representation",
  });
  const member = await joinGroup(group.id, memberName);
  rememberMembership(group.id, member.id, memberName);
  return group;
}

async function findGroupByCode(code) {
  const rows = await rest(`groups?select=*&code=eq.${encodeURIComponent(code)}`);
  return rows[0] || null;
}

async function joinGroup(groupId, name) {
  const existing = await rest(
    `members?select=*&group_id=eq.${groupId}&device_id=eq.${encodeURIComponent(local.deviceId)}`
  );

  if (existing[0]) return existing[0];

  const [member] = await rest("members?select=*", {
    method: "POST",
    body: {
      group_id: groupId,
      device_id: local.deviceId,
      name,
    },
    prefer: "return=representation",
  });
  return member;
}

function rememberMembership(groupId, memberId, name) {
  const current = local.memberships.find((membership) => membership.groupId === groupId);
  if (current) {
    current.memberId = memberId;
    current.name = name;
  } else {
    local.memberships.unshift({ groupId, memberId, name });
  }
}

async function uniqueCode() {
  let code = makeCode();
  while (await findGroupByCode(code)) code = makeCode();
  return code;
}

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "B";
  while (code.length < 7) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function todayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createScheduleForToday() {
  const day = new Date();
  day.setHours(8, 0, 0, 0);
  const start = day.getTime();
  const end = start + 13 * 60 * 60 * 1000;
  const times = [];

  while (times.length < SHUMY_PER_DAY) {
    const candidate = start + Math.floor(Math.random() * (end - start));
    const farEnough = times.every((time) => Math.abs(time - candidate) > 4 * 60 * 60 * 1000);
    if (farEnough) times.push(candidate);
  }

  return times.sort().map((startsAt) => ({
    id: crypto.randomUUID(),
    startsAt,
    endsAt: startsAt + WINDOW_MINUTES * 60 * 1000,
  }));
}

async function ensureFreshSchedule(group) {
  if (group.scheduleDate === todayKey() && group.schedule.length === SHUMY_PER_DAY) return;
  group.scheduleDate = todayKey();
  group.schedule = createScheduleForToday();
  await updateGroupSchedule(group);
}

async function updateGroupSchedule(group) {
  await rest(`groups?id=eq.${group.id}`, {
    method: "PATCH",
    body: {
      schedule_date: todayKey(),
      schedule: group.schedule,
    },
  });
}

function render() {
  renderGroupList();
  const group = getActiveGroup();

  if (!group) {
    els.homeView.classList.remove("hidden");
    els.groupView.classList.add("hidden");
    els.copyCode.disabled = true;
    els.currentTitle.textContent = "Home";
    return;
  }

  els.homeView.classList.add("hidden");
  els.groupView.classList.remove("hidden");
  els.copyCode.disabled = false;
  els.currentTitle.textContent = group.name;
  els.groupCodeLabel.textContent = `Codice ${group.code} - ${group.members.length} partecipanti`;
  els.groupName.textContent = group.name;
  renderStatus(group);
  renderFeed(group);
}

function renderGroupList() {
  els.groupList.innerHTML = "";
  els.emptyState.classList.toggle("hidden", groups.length > 0);

  groups.forEach((group) => {
    const card = els.groupCardTemplate.content.firstElementChild.cloneNode(true);
    card.querySelector("h3").textContent = group.name;
    card.querySelector("p").textContent = `${group.code} - ${group.members.length} amici`;
    card.querySelector("button").addEventListener("click", () => {
      activeGroupId = group.id;
      local.activeGroupId = activeGroupId;
      saveLocal();
      render();
    });
    els.groupList.append(card);
  });
}

function renderStatus(group) {
  const active = activeSlot(group);
  const membership = getMembership(group.id);
  const alreadyPosted =
    active && group.posts.some((post) => post.slot_id === active.id && post.member_id === membership?.memberId);
  const postedToday = group.posts.filter((post) => group.schedule.some((slot) => slot.id === post.slot_id)).length;

  els.dailyCount.textContent = `${postedToday}/${SHUMY_PER_DAY * Math.max(group.members.length, 1)} post`;
  els.windowStatus.classList.toggle("live", Boolean(active));
  els.cameraPanel.classList.toggle("locked", !active || alreadyPosted);
  els.capturePost.disabled = !active || alreadyPosted || isBusy;
  els.startCamera.disabled = !active || alreadyPosted || isBusy;

  if (active && !alreadyPosted) {
    els.windowStatus.textContent = `${minutesLeft(active.endsAt)} min per postare`;
    els.secretSchedule.textContent = "SHUMY scattato";
  } else if (active && alreadyPosted) {
    els.windowStatus.textContent = "Hai gia postato";
    els.secretSchedule.textContent = "Aspetta il prossimo";
  } else {
    els.windowStatus.textContent = "In attesa";
    els.secretSchedule.textContent = "Arriva solo con notifica";
  }
}

function renderFeed(group) {
  els.feed.innerHTML = "";

  if (!group.posts.length) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "Qui compariranno le doppie foto del gruppo, come una chat.";
    els.feed.append(notice);
    return;
  }

  group.posts.forEach((post) => {
    const article = document.createElement("article");
    article.className = "post";
    article.innerHTML = `
      <div class="post-header">
        <strong>${escapeHtml(post.author)}</strong>
        <span>${new Date(post.created_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</span>
      </div>
      <div class="photo-pair">
        <img alt="Foto retro" src="${post.back_photo_url}">
        <img alt="Selfie frontale" src="${post.front_photo_url}">
      </div>
    `;
    els.feed.append(article);
  });
}

function tick() {
  groups.forEach((group) => {
    const active = activeSlot(group);
    if (!active) return;

    const key = `${group.id}:${active.id}`;
    if (!local.notifiedSlots[key]) {
      local.notifiedSlots[key] = true;
      saveLocal();
      notify(`SHUMY in ${group.name}!`, "Hai 30 minuti per fare fronte + retro.");
    }
  });
  render();
}

function getActiveGroup() {
  return groups.find((group) => group.id === activeGroupId) || null;
}

function getMembership(groupId) {
  return local.memberships.find((membership) => membership.groupId === groupId) || null;
}

function activeSlot(group) {
  const now = Date.now();
  return group.schedule.find((slot) => now >= Number(slot.startsAt) && now <= Number(slot.endsAt));
}

function minutesLeft(time) {
  return Math.max(0, Math.ceil((Number(time) - Date.now()) / 60000));
}

function notify(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    drawFallback(els.frontCanvas, "FRONT");
    drawFallback(els.backCanvas, "BACK");
    return;
  }

  try {
    frontStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    els.frontVideo.srcObject = frontStream;
  } catch {
    drawFallback(els.frontCanvas, "FRONT");
  }

  try {
    backStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    els.backVideo.srcObject = backStream;
  } catch {
    drawFallback(els.backCanvas, "BACK");
  }
}

async function capturePost() {
  const group = getActiveGroup();
  const active = group && activeSlot(group);
  const membership = group && getMembership(group.id);
  if (!group || !active || !membership) return;

  await withBusy(async () => {
    const frontPhoto = captureImage(els.frontVideo, els.frontCanvas, "FRONT");
    const backPhoto = captureImage(els.backVideo, els.backCanvas, "BACK");
    const prefix = `${group.id}/${active.id}/${membership.memberId}-${Date.now()}`;
    const [frontUrl, backUrl] = await Promise.all([
      uploadPhoto(`${prefix}-front.jpg`, frontPhoto),
      uploadPhoto(`${prefix}-back.jpg`, backPhoto),
    ]);

    await rest("posts?select=*", {
      method: "POST",
      body: {
        group_id: group.id,
        member_id: membership.memberId,
        slot_id: active.id,
        author: membership.name,
        front_photo_url: frontUrl,
        back_photo_url: backUrl,
      },
      prefer: "return=representation",
    });

    await refreshCloud();
  });
}

function captureImage(video, canvas, label) {
  const ctx = canvas.getContext("2d");
  canvas.width = 900;
  canvas.height = 1125;

  if (video.srcObject && video.videoWidth) {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  } else {
    drawFallback(canvas, label);
  }

  return canvas.toDataURL("image/jpeg", 0.84);
}

function drawFallback(canvas, label) {
  const ctx = canvas.getContext("2d");
  canvas.width = 900;
  canvas.height = 1125;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, label === "FRONT" ? "#ff4f64" : "#35d0a5");
  gradient.addColorStop(1, "#101114");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = "900 96px system-ui";
  ctx.fillText(label, 64, 160);
  ctx.font = "700 36px system-ui";
  ctx.fillText("Camera demo BESHMY", 64, 230);
  canvas.style.display = "block";
}

async function uploadPhoto(path, dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const response = await fetch(`${local.config.url}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: "POST",
    headers: {
      apikey: local.config.key,
      Authorization: `Bearer ${local.config.key}`,
      "Content-Type": "image/jpeg",
      "x-upsert": "false",
    },
    body: blob,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Upload foto fallito.");
  }

  return `${local.config.url}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
}

async function rest(path, options = {}) {
  const headers = {
    apikey: local.config.key,
    Authorization: `Bearer ${local.config.key}`,
    "Content-Type": "application/json",
  };

  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${local.config.url}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Supabase error ${response.status}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[char];
  });
}
