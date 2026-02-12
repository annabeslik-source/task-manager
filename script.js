const result = document.getElementById("result");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const loginCard = document.getElementById("loginCard");
const registerCard = document.getElementById("registerCard");
const showRegisterLink = document.getElementById("showRegisterLink");
const showLoginLink = document.getElementById("showLoginLink");

function showLogin() {
  if (!loginCard || !registerCard) return;
  loginCard.classList.remove("is-hidden");
  registerCard.classList.add("is-hidden");
}

function showRegister() {
  if (!loginCard || !registerCard) return;
  registerCard.classList.remove("is-hidden");
  loginCard.classList.add("is-hidden");
}

async function tryAutoLogin(email, password) {
  const res = await fetch("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });

  const data = await res.json();
  if (result) result.textContent = JSON.stringify(data, null, 2);

  if (data.session?.access_token) {
    localStorage.setItem("token", data.session.access_token);
    window.location.href = "/dashboard.html";
    return true;
  }

  return false;
}

if (showRegisterLink) {
  showRegisterLink.addEventListener("click", showRegister);
}

if (showLoginLink) {
  showLoginLink.addEventListener("click", showLogin);
}

if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("regEmail").value;
    const password = document.getElementById("regPassword").value;

    const res = await fetch("/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (result) result.textContent = JSON.stringify(data, null, 2);

    if (!data.error && data.session?.access_token) {
      localStorage.setItem("token", data.session.access_token);
      window.location.href = "/dashboard.html";
      return;
    }

    if (!data.error) {
      const loggedIn = await tryAutoLogin(email, password);
      if (!loggedIn) {
        showLogin();
      }
    }
  });
}

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("loginEmail").value;
    const password = document.getElementById("loginPassword").value;

    const res = await fetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (result) result.textContent = JSON.stringify(data, null, 2);

    if (data.session?.access_token) {
      localStorage.setItem("token", data.session.access_token);
      window.location.href = "/dashboard.html";
    }
  });
}

const taskList = document.getElementById("taskList");
const emptyState = document.getElementById("emptyState");
const logoutBtn = document.getElementById("logoutBtn");
const adminCreateSection = document.getElementById("adminCreateSection");
const createTaskForm = document.getElementById("createTaskForm");
const dashboardResult = document.getElementById("dashboardResult");
const userSummary = document.getElementById("userSummary");
const taskAssignedToSelect = document.getElementById("taskAssignedTo");

function authHeaders() {
  const token = localStorage.getItem("token");
  return token
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { "Content-Type": "application/json" };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderTasks(tasks, role) {
  if (!taskList || !emptyState) return;

  taskList.innerHTML = "";

  if (!tasks.length) {
    emptyState.hidden = false;
    return;
  }

  emptyState.hidden = true;

  for (const task of tasks) {
    const nextStatus = task.status === "done" ? "pending" : "done";
    const buttonClass = nextStatus === "done" ? "btn-primary" : "btn-ghost";
    const buttonText = nextStatus === "done" ? "Mark as Done" : "Mark as Pending";
    const statusClass = task.status === "done" ? "status-done" : "status-pending";
    const statusLabel = task.status === "done" ? "Done" : "Pending";
    const assigneeLabel = task.assigned_email || task.assigned_to || "Unassigned";
    const assigneeMeta = `<p class="task-meta">Assigned to: ${escapeHtml(assigneeLabel)}</p>`;

    const article = document.createElement("article");
    article.className = "task-card";
    article.dataset.id = task.id;
    article.innerHTML = `
      <div class="task-top-row">
        <h2>${escapeHtml(task.title)}</h2>
        <span class="status-badge ${statusClass}">${statusLabel}</span>
      </div>
      <p>${escapeHtml(task.description || "No description")}</p>
      ${assigneeMeta}
      <button type="button" class="btn ${buttonClass}" data-action="toggle-status" data-next-status="${nextStatus}">${buttonText}</button>
    `;

    taskList.appendChild(article);
  }
}

async function readJson(res) {
  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || "Request failed");
  }
  return payload;
}

function showDashboardMessage(message) {
  if (!dashboardResult) return;
  dashboardResult.hidden = false;
  dashboardResult.textContent = message;
}

function renderAssignableUsers(users) {
  if (!taskAssignedToSelect) return;

  taskAssignedToSelect.innerHTML = '<option value="">Select user</option>';

  for (const user of users) {
    const option = document.createElement("option");
    option.value = user.id;
    option.textContent = user.email || user.id;
    taskAssignedToSelect.appendChild(option);
  }
}

async function loadDashboard() {
  if (!taskList) return;

  const token = localStorage.getItem("token");
  if (!token) {
    window.location.href = "/index.html";
    return;
  }

  try {
    const meRes = await fetch("/me", { headers: authHeaders() });
    const me = await readJson(meRes);
    if (userSummary) {
      userSummary.textContent = `${me.email || "Unknown email"} | ${me.role || "user"}`;
    }

    const endpoint = me.role === "admin" ? "/tasks" : "/my-tasks";
    const tasksRes = await fetch(endpoint, { headers: authHeaders() });
    const tasks = await readJson(tasksRes);

    if (adminCreateSection) {
      adminCreateSection.hidden = me.role !== "admin";
    }
    if (me.role === "admin") {
      const usersRes = await fetch("/users", { headers: authHeaders() });
      const users = await readJson(usersRes);
      renderAssignableUsers(users);
    }

    renderTasks(tasks, me.role);

    taskList.dataset.role = me.role;
  } catch (error) {
    showDashboardMessage(error.message);
  }
}

if (taskList) {
  loadDashboard();

  taskList.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action='toggle-status']");
    if (!button) return;

    const card = button.closest("article[data-id]");
    if (!card) return;

    const taskId = card.dataset.id;
    const nextStatus = button.dataset.nextStatus;

    try {
      const res = await fetch(`/tasks/${taskId}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: nextStatus })
      });

      await readJson(res);
      await loadDashboard();
    } catch (error) {
      showDashboardMessage(error.message);
    }
  });
}

if (createTaskForm) {
  createTaskForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = document.getElementById("taskTitle").value.trim();
    const description = document.getElementById("taskDescription").value.trim();
    const assignedTo = document.getElementById("taskAssignedTo").value;

    try {
      const res = await fetch("/tasks", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          title,
          description,
          assigned_to: assignedTo
        })
      });

      await readJson(res);
      createTaskForm.reset();
      await loadDashboard();
    } catch (error) {
      showDashboardMessage(error.message);
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("token");
    window.location.href = "/index.html";
  });
}
