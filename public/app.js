const $ = (id) => document.getElementById(id);
const state = { token: localStorage.getItem("cc_token"), user: null };

function setMessage(id, message, isError = true) {
  const el = $(id);
  el.textContent = message || "";
  el.style.color = isError ? "#c04444" : "#21845b";
}

function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  return fetch(path, { ...options, headers }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Something went wrong.");
    return data;
  });
}

function showAuth() {
  $("auth-view").classList.remove("hidden");
  $("dashboard-view").classList.add("hidden");
  $("nav-user").innerHTML = "";
}

function showDashboard() {
  $("auth-view").classList.add("hidden");
  $("dashboard-view").classList.remove("hidden");
  $("nav-user").innerHTML = `<span>${escapeHtml(state.user.name)} · ${escapeHtml(state.user.role)}</span><button class="danger" id="logout-button">Logout</button>`;
  $("logout-button").addEventListener("click", logout);

  $("welcome-title").textContent = `Hello, ${state.user.name}`;
  $("welcome-subtitle").textContent = state.user.role === "admin"
    ? "Manage campus events and view student registrations."
    : "Find events and register for the ones you love.";
  $("role-pill").textContent = state.user.role;

  const isAdmin = state.user.role === "admin";
  $("admin-panel").classList.toggle("hidden", !isAdmin);
  $("admin-registrations-panel").classList.toggle("hidden", !isAdmin);
  $("my-registrations-panel").classList.toggle("hidden", isAdmin);
  loadEvents();
  if (isAdmin) loadAllRegistrations();
  else loadMyRegistrations();
}

function logout() {
  localStorage.removeItem("cc_token");
  state.token = null;
  state.user = null;
  showAuth();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

$("show-login").addEventListener("click", () => {
  $("login-form").classList.remove("hidden");
  $("register-form").classList.add("hidden");
  $("show-login").classList.add("active");
  $("show-register").classList.remove("active");
  setMessage("auth-message", "");
});
$("show-register").addEventListener("click", () => {
  $("register-form").classList.remove("hidden");
  $("login-form").classList.add("hidden");
  $("show-register").classList.add("active");
  $("show-login").classList.remove("active");
  setMessage("auth-message", "");
});

$("register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const data = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("register-name").value,
        email: $("register-email").value,
        password: $("register-password").value
      })
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem("cc_token", state.token);
    showDashboard();
  } catch (error) {
    setMessage("auth-message", error.message);
  }
});

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: $("login-email").value,
        password: $("login-password").value
      })
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem("cc_token", state.token);
    setMessage("auth-message", "");
    showDashboard();
  } catch (error) {
    setMessage("auth-message", error.message);
  }
});

async function loadEvents() {
  try {
    const { events } = await api("/api/events");
    const container = $("events-list");
    if (!events.length) {
      container.innerHTML = `<div class="panel"><p class="muted">No events have been added yet.</p>${state.user.role === "admin" ? "<p>Create your first event using the form above.</p>" : "<p>Please check again later for new campus events.</p>"}</div>`;
      return;
    }
    container.innerHTML = events.map((event) => {
      const date = new Date(event.date).toLocaleDateString();
      const adminActions = state.user.role === "admin"
        ? `<button class="danger delete-event" data-id="${event._id}">Delete</button>`
        : `<button class="primary register-event" data-id="${event._id}">Register</button>`;
      return `<article class="event-card">
        <h3>${escapeHtml(event.title)}</h3>
        <div class="event-meta">📅 ${escapeHtml(date)} · 📍 ${escapeHtml(event.venue)}</div>
        <p>${escapeHtml(event.description || "No description provided.")}</p>
        <div class="event-actions">${adminActions}</div>
      </article>`;
    }).join("");

    document.querySelectorAll(".register-event").forEach((button) => {
      button.addEventListener("click", () => registerForEvent(button.dataset.id));
    });
    document.querySelectorAll(".delete-event").forEach((button) => {
      button.addEventListener("click", () => deleteEvent(button.dataset.id));
    });
  } catch (error) {
    setMessage("dashboard-message", error.message);
  }
}

$("event-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/events", {
      method: "POST",
      body: JSON.stringify({
        title: $("event-title").value,
        description: $("event-description").value,
        date: $("event-date").value,
        venue: $("event-venue").value
      })
    });
    $("event-form").reset();
    setMessage("event-message", "Event created successfully.", false);
    loadEvents();
  } catch (error) {
    setMessage("event-message", error.message);
  }
});

async function registerForEvent(id) {
  try {
    const data = await api(`/api/events/${id}/register`, { method: "POST" });
    setMessage("dashboard-message", data.message, false);
    loadMyRegistrations();
  } catch (error) {
    setMessage("dashboard-message", error.message);
  }
}

async function deleteEvent(id) {
  if (!confirm("Delete this event and its registrations?")) return;
  try {
    await api(`/api/events/${id}`, { method: "DELETE" });
    loadEvents();
    loadAllRegistrations();
  } catch (error) {
    setMessage("dashboard-message", error.message);
  }
}

async function loadMyRegistrations() {
  try {
    const { registrations } = await api("/api/registrations/mine");
    $("my-registrations-list").innerHTML = registrations.length
      ? registrations.map((r) => `<div class="registration-item">${escapeHtml(r.event?.title || "Event removed")} · ${r.event?.date ? new Date(r.event.date).toLocaleDateString() : ""}</div>`).join("")
      : `<p class="muted">You have not registered for any event yet.</p>`;
  } catch (error) {
    setMessage("dashboard-message", error.message);
  }
}

async function loadAllRegistrations() {
  try {
    const { registrations } = await api("/api/registrations");
    $("registrations-list").innerHTML = registrations.length
      ? registrations.map((r) => `<div class="registration-item"><strong>${escapeHtml(r.student?.name || "Student")}</strong> (${escapeHtml(r.student?.email || "")}) registered for <strong>${escapeHtml(r.event?.title || "Event")}</strong></div>`).join("")
      : `<p class="muted">No student registrations yet.</p>`;
  } catch (error) {
    setMessage("dashboard-message", error.message);
  }
}

async function init() {
  if (!state.token) return showAuth();
  try {
    const data = await api("/api/auth/me");
    state.user = data.user;
    showDashboard();
  } catch {
    logout();
  }
}
init();
