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
  setTimeout(() => toast.remove(), 3400);
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function redirectToLogin() {
  window.location.replace("login.html");
}

/* Theme */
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

/* Sidebar */
const sidebar = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebarBackdrop");
const menuBtn = document.getElementById("menuButton");

function setSidebarOpen(open) {
  sidebar.classList.toggle("open", open);
  backdrop.classList.toggle("open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
}

menuBtn.addEventListener("click", () => setSidebarOpen(!sidebar.classList.contains("open")));
backdrop.addEventListener("click", () => setSidebarOpen(false));
document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => setSidebarOpen(false));
});

/* Modals */
document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
});

document.querySelectorAll(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.classList.add("hidden");
  });
});

document.getElementById("openPasswordModalBtn").addEventListener("click", () => openModal("passwordModal"));
document.getElementById("secChangePassBtn").addEventListener("click", () => openModal("passwordModal"));

async function syncDbModalFields() {
  const cfg = await PortalDB.resolveConfig();
  document.getElementById("dbUrlInput").value = cfg.url || PortalDB.DEFAULT_LIBSQL_URL;
  document.getElementById("dbTokenInput").value = cfg.token || "";
}

document.getElementById("dbStatusBadge").addEventListener("click", async () => {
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
  await loadProfilePage();
});

document.getElementById("clearDbOverrideBtn").addEventListener("click", async () => {
  PortalDB.clearRuntimeOverride();
  await syncDbModalFields();
  closeModal("dbModal");
  await loadProfilePage();
  showToast("Reset to .env / env.js settings.");
});

/* Load & Render Profile */
function renderProfile(user, departments, clubs, guideProgress) {
  const isAdmin = user.role === "admin";
  const initials = user.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  document.getElementById("topAvatar").textContent = initials || "🎓";
  document.getElementById("topUserName").textContent = user.full_name;
  document.getElementById("topUserSub").textContent = `${user.admission_no} · ${user.department_code}`;
  document.getElementById("profileHeroTitle").innerHTML = `Welcome, <em>${escapeHtml(user.full_name)}</em>`;
  document.getElementById("profileHeroSub").textContent = `${user.admission_no} · ${user.department_name} · ${user.academic_year}`;

  const joinedClubs = clubs.filter((c) => c.is_member);
  const doneSteps = guideProgress.filter((g) => Boolean(g.completed)).length;
  document.getElementById("summaryDept").textContent = user.department_code;
  document.getElementById("summarySem").textContent = `Sem ${user.semester} · ${user.section}`;
  document.getElementById("summaryClubs").textContent = String(joinedClubs.length);
  document.getElementById("summaryGuide").textContent = `${Math.round((doneSteps / 5) * 100)}%`;

  const roleBadge = document.getElementById("roleBadge");
  roleBadge.classList.remove("hidden");
  roleBadge.textContent = isAdmin ? "Campus Admin" : `Sem ${user.semester} · Sec ${user.section}`;
  document.getElementById("profileHeaderSub").textContent = `Signed in as ${user.admission_no} (${user.department_name})`;

  const deptSelect = document.getElementById("profDept");
  deptSelect.innerHTML = departments
    .map((d) => `<option value="${d.id}">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</option>`)
    .join("");

  document.getElementById("profAdmission").value = user.admission_no;
  document.getElementById("profName").value = user.full_name;
  document.getElementById("profEmail").value = user.email;
  document.getElementById("profPhone").value = user.phone || "";
  deptSelect.value = String(user.department_id);
  document.getElementById("profYear").value = user.academic_year;
  document.getElementById("profSem").value = String(user.semester);
  document.getElementById("profSection").value = user.section;
  document.getElementById("profCollege").value = user.college;

  const myClubsList = document.getElementById("myClubsList");
  myClubsList.innerHTML = joinedClubs.length
    ? joinedClubs
        .map(
          (c) => `
          <div class="contact-row">
            <div>
              <h4>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</h4>
              <p>${escapeHtml(c.meeting_schedule)} · ${escapeHtml(c.venue)}</p>
            </div>
            <span class="badge">Joined</span>
          </div>`
        )
        .join("")
    : `<p style="color:var(--muted);font-size:13px">You haven't joined any clubs yet. Visit <a href="index.html#clubs" style="color:var(--primary)">Clubs &amp; Groups</a> to join!</p>`;
}

async function loadProfilePage() {
  const badge = document.getElementById("dbStatusBadge");
  badge.classList.remove("warn");
  badge.textContent = "● Connecting Turso...";

  try {
    const boot = await PortalDB.getBootstrap();
    if (!boot.user) {
      redirectToLogin();
      return;
    }
    badge.textContent = "● Turso Connected";
    renderProfile(boot.user, boot.departments, boot.clubs, boot.guideProgress);
  } catch (err) {
    badge.classList.add("warn");
    if (err.code === "MISSING_TOKEN") {
      redirectToLogin();
      return;
    }
    badge.textContent = "● Turso: Connection Error";
    showToast(err.message, "error");
  }
}

document.getElementById("profileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await PortalDB.updateProfile({
      full_name: document.getElementById("profName").value,
      email: document.getElementById("profEmail").value,
      phone: document.getElementById("profPhone").value,
      department_id: Number(document.getElementById("profDept").value),
      academic_year: document.getElementById("profYear").value,
      semester: Number(document.getElementById("profSem").value),
      section: document.getElementById("profSection").value
    });
    await loadProfilePage();
    showToast("Student profile saved to Turso!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("passwordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const currentPassword = document.getElementById("currentPassword").value;
  const newPassword = document.getElementById("newPassword").value;
  const confirmPassword = document.getElementById("confirmPassword").value;
  if (newPassword !== confirmPassword) {
    showToast("New passwords do not match.", "error");
    return;
  }
  try {
    await PortalDB.changePassword(currentPassword, newPassword);
    e.target.reset();
    closeModal("passwordModal");
    showToast("Password updated successfully!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function signOutAndRedirect() {
  await PortalDB.logout();
  redirectToLogin();
}

document.getElementById("authActionBtn").addEventListener("click", () => {
  signOutAndRedirect().catch((err) => showToast(err.message, "error"));
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  signOutAndRedirect().catch((err) => showToast(err.message, "error"));
});

initTheme();
loadProfilePage();
