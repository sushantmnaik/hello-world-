const DEFAULT_DEPARTMENTS = [
  { id: 1, code: "CSE", name: "Computer Science Engineering" },
  { id: 2, code: "AIML", name: "AIML" },
  { id: 3, code: "IOT", name: "IOT" },
  { id: 4, code: "ECE", name: "Electronics and Communication" },
  { id: 5, code: "ISE", name: "Information Science" },
  { id: 6, code: "ME", name: "Mechanical Engineering" },
  { id: 7, code: "CE", name: "Civil Engineering" }
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function initTheme() {
  const saved = localStorage.getItem("portal_theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);
  document.getElementById("themeToggle").textContent = saved === "dark" ? "☀️" : "🌙";
}

document.getElementById("themeToggle").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("portal_theme", next);
  document.getElementById("themeToggle").textContent = next === "dark" ? "☀️" : "🌙";
});

function setAuthTab(mode) {
  const target = mode === "register" ? "register" : "login";
  document.querySelectorAll("[data-auth-tab]").forEach((t) => {
    t.classList.toggle("active", t.getAttribute("data-auth-tab") === target);
  });
  document.getElementById("loginForm").classList.toggle("hidden", target !== "login");
  document.getElementById("registerForm").classList.toggle("hidden", target !== "register");
}

document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
  tab.addEventListener("click", () => setAuthTab(tab.getAttribute("data-auth-tab")));
});

document.querySelectorAll("[data-toggle-pass]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.getAttribute("data-toggle-pass"));
    if (!input) return;
    const isPassword = input.type === "password";
    input.type = isPassword ? "text" : "password";
    btn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
  });
});

function populateDepartments(departments) {
  const select = document.getElementById("regDept");
  const list = departments && departments.length ? departments : DEFAULT_DEPARTMENTS;
  select.innerHTML = list
    .map((d) => `<option value="${d.id}">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</option>`)
    .join("");
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
});

document.querySelectorAll(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.classList.add("hidden");
  });
});

async function syncDbModalFields() {
  const cfg = await PortalDB.resolveConfig();
  document.getElementById("dbUrlInput").value = cfg.url || PortalDB.DEFAULT_LIBSQL_URL;
  document.getElementById("dbTokenInput").value = cfg.token || "";
}

document.getElementById("dbStatusBadge").addEventListener("click", async () => {
  await syncDbModalFields();
  openModal("dbModal");
});

document.getElementById("openDbModalBtn").addEventListener("click", async () => {
  await syncDbModalFields();
  openModal("dbModal");
});

document.getElementById("dbConfigForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  PortalDB.setRuntimeOverride(
    document.getElementById("dbUrlInput").value,
    document.getElementById("dbTokenInput").value
  );
  closeModal("dbModal");
  await initAuthPage();
});

document.getElementById("clearDbOverrideBtn").addEventListener("click", async () => {
  PortalDB.clearRuntimeOverride();
  await syncDbModalFields();
  closeModal("dbModal");
  await initAuthPage();
  showToast("Reset to .env / env.js settings.");
});

function redirectToPortal() {
  window.location.replace("index.html");
}

async function initAuthPage() {
  const badge = document.getElementById("dbStatusBadge");
  const banner = document.getElementById("tursoSetupBanner");
  badge.classList.remove("warn");
  badge.textContent = "● Connecting Turso...";

  populateDepartments(DEFAULT_DEPARTMENTS);

  try {
    const boot = await PortalDB.getBootstrap();
    if (boot.user) {
      redirectToPortal();
      return;
    }
    populateDepartments(boot.departments);
    badge.textContent = "● Turso Connected";
    banner.classList.add("hidden");
  } catch (err) {
    badge.classList.add("warn");
    if (err.code === "MISSING_TOKEN") {
      badge.textContent = "● Turso: Token Needed";
      banner.classList.remove("hidden");
    } else {
      badge.textContent = "● Turso: Connection Error";
      banner.classList.remove("hidden");
      showToast(err.message, "error");
    }
  }
}

async function signInWithCredentials(admissionNo, password) {
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Signing in...";
  try {
    await PortalDB.login(admissionNo, password);
    redirectToPortal();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Sign In →";
    throw err;
  }
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await signInWithCredentials(
      document.getElementById("loginAdmission").value,
      document.getElementById("loginPassword").value
    );
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("demoStudentBtn").addEventListener("click", () => {
  signInWithCredentials("RRCE2026CSE001", "student123").catch((err) => showToast(err.message, "error"));
});

document.getElementById("demoAdminBtn").addEventListener("click", () => {
  signInWithCredentials("ADMIN001", "admin123").catch((err) => showToast(err.message, "error"));
});

document.getElementById("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("regPassword").value;
  const confirm = document.getElementById("regConfirmPassword").value;
  if (password !== confirm) {
    showToast("Passwords do not match.", "error");
    return;
  }

  const btn = document.getElementById("registerSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Creating account...";

  try {
    await PortalDB.register({
      admission_no: document.getElementById("regAdmission").value,
      full_name: document.getElementById("regName").value,
      email: document.getElementById("regEmail").value,
      phone: document.getElementById("regPhone").value,
      department_id: Number(document.getElementById("regDept").value),
      academic_year: document.getElementById("regYear").value,
      semester: Number(document.getElementById("regSem").value),
      section: document.getElementById("regSec").value,
      password
    });
    redirectToPortal();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Create Account & Continue →";
    showToast(err.message, "error");
  }
});

initTheme();
const params = new URLSearchParams(window.location.search);
if (params.get("mode") === "register" || window.location.hash === "#register") {
  setAuthTab("register");
}
initAuthPage();
