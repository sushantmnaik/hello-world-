const GUIDE_STEPS = [
  { step: 1, title: "Understand Your Campus", desc: "Locate your department block, classrooms, labs, and Central Library." },
  { step: 2, title: "Check Your Timetable & Syllabus", desc: "Verify your Section A/B/C classes and core subject codes." },
  { step: 3, title: "Start Coding Foundations", desc: "Practice C / Python basics and complete Week 1 lab exercises." },
  { step: 4, title: "Manage Your Time", desc: "Revise lessons regularly and track internal assessment dates early." },
  { step: 5, title: "Join a Campus Club", desc: "Connect with Coding, Robotics, Cultural, or Sports communities." }
];

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PERIODS = [
  { no: 1, time: "09:00 - 09:55" },
  { no: 2, time: "10:00 - 10:55" },
  { no: 3, time: "11:15 - 12:10" },
  { no: 4, time: "12:15 - 01:10" },
  { no: 5, time: "02:00 - 02:55" },
  { no: 6, time: "03:00 - 03:55" }
];

const state = {
  user: null,
  departments: [],
  faculty: [],
  updates: [],
  clubs: (PortalDB.DEFAULT_CLUBS || []).map((c, idx) => ({
    id: idx + 1,
    name: c[0],
    category: c[1],
    icon: c[2],
    description: c[3],
    coordinator: c[4],
    meeting_schedule: c[5],
    venue: c[6],
    member_count: 0,
    is_member: false
  })),
  contacts: PortalDB.DEFAULT_CONTACTS || [],
  resources: PortalDB.DEFAULT_RESOURCES || [],
  guideProgress: [],
  slots: [],
  updateFilter: "ALL",
  clubFilter: "ALL",
  dayFilter: "ALL",
  adminModeType: null,
  editingRecordId: null
};

function escapeHtml(value) {
  return PortalDB.escapeHtml(value);
}

function linkifyText(value) {
  return PortalDB.linkifyText(value);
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

/* Sidebar & Navigation */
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

function updateActiveNav() {
  const sections = document.querySelectorAll("main section[id]");
  let current = "home";
  sections.forEach((sec) => {
    if (!sec.classList.contains("hidden") && window.scrollY >= sec.offsetTop - 130) {
      current = sec.id;
    }
  });
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("active", link.getAttribute("href") === `#${current}`);
  });
}
window.addEventListener("scroll", updateActiveNav);

/* Turso Config Modal */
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
  await loadPortal();
});

document.getElementById("clearDbOverrideBtn").addEventListener("click", async () => {
  PortalDB.clearRuntimeOverride();
  await syncDbModalFields();
  closeModal("dbModal");
  await loadPortal();
  showToast("Reset to .env / env.js settings.");
});

/* Bootstrap & Rendering */
function redirectToLogin() {
  window.location.replace("login.html");
}

async function loadPortal() {
  const badge = document.getElementById("dbStatusBadge");
  const banner = document.getElementById("tursoSetupBanner");
  badge.classList.remove("warn");
  badge.textContent = "● Connecting Turso...";

  // Always render offline-ready student essentials immediately (Clubs, Emergency Contacts, Administration, Resources)
  renderClubs();
  renderContactsAndResources();
  renderGuideSteps();

  try {
    const boot = await PortalDB.getBootstrap();
    if (!boot.user) {
      redirectToLogin();
      return;
    }

    state.user = boot.user;
    state.departments = boot.departments;
    state.faculty = boot.faculty;
    state.updates = boot.updates;
    state.clubs = boot.clubs;
    state.contacts = boot.contacts;
    state.resources = boot.resources;
    state.guideProgress = boot.guideProgress;

    document.getElementById("statDepts").textContent = boot.counts.departments;
    document.getElementById("statFaculty").textContent = boot.counts.faculty;
    document.getElementById("statClubs").textContent = boot.counts.clubs;
    document.getElementById("statSlots").textContent = boot.counts.timetable_slots;
    badge.textContent = "● Turso Connected";
    banner.classList.add("hidden");

    populateDepartmentSelects();
    renderUserState();
    renderDepartments();
    renderUpdates();
    renderFaculty();
    renderClubs();
    renderContactsAndResources();
    renderGuideSteps();

    if (state.user) {
      document.getElementById("ttDept").value = String(state.user.department_id);
      document.getElementById("ttSem").value = String(Math.min(2, state.user.semester));
      document.getElementById("ttSec").value = state.user.section;
    }
    await loadTimetable();

    if (state.user && state.user.role === "admin") {
      await loadStudentsTable();
    }
  } catch (err) {
    badge.classList.add("warn");
    if (err.code === "MISSING_TOKEN") {
      redirectToLogin();
      return;
    } else {
      badge.textContent = "● Turso: Connection Error";
      banner.classList.remove("hidden");
      showToast(err.message, "error");
    }
  }
}

function populateDepartmentSelects() {
  const optionsHtml = state.departments
    .map((d) => `<option value="${d.id}">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</option>`)
    .join("");

  const ttDept = document.getElementById("ttDept");
  if (ttDept) {
    const prev = ttDept.value;
    ttDept.innerHTML = optionsHtml;
    if (prev && [...ttDept.options].some((o) => o.value === prev)) {
      ttDept.value = prev;
    }
  }

  const facFilter = document.getElementById("facultyDeptFilter");
  const prevFac = facFilter.value;
  facFilter.innerHTML = `<option value="">All Departments</option>${optionsHtml}`;
  if (prevFac) facFilter.value = prevFac;
}

function renderUserState() {
  const user = state.user;
  if (!user) return;
  const isAdmin = user.role === "admin";
  document.querySelectorAll(".admin-only").forEach((el) => el.classList.toggle("hidden", !isAdmin));

  const topAvatar = document.getElementById("topAvatar");
  const topName = document.getElementById("topUserName");
  const topSub = document.getElementById("topUserSub");
  const authBtn = document.getElementById("authActionBtn");

  const initials = user.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
  topAvatar.textContent = initials || "🎓";
  topName.textContent = user.full_name;
  topSub.textContent = `${user.admission_no} · ${user.department_code}`;
  authBtn.textContent = "Sign Out";
}

function renderDepartments() {
  const grid = document.getElementById("departmentsGrid");
  const isAdmin = state.user && state.user.role === "admin";
  grid.innerHTML = state.departments
    .map(
      (d) => `
      <article class="dept-card" data-dept-id="${d.id}" tabindex="0" role="button">
        <div class="dept-head">
          <span class="dept-icon">${escapeHtml(d.icon)}</span>
          <div style="min-width:0;flex:1">
            <h4>${escapeHtml(d.code)} · ${escapeHtml(d.name)}</h4>
            <small>${escapeHtml(d.building)}</small>
          </div>
          ${isAdmin ? `<button class="edit-mini" data-edit-dept="${d.id}" type="button" title="Edit department">✎</button>` : ""}
        </div>
        <p>${linkifyText(d.description)}</p>
        <div class="dept-meta">
          <span>HOD: ${escapeHtml(d.hod_name)}</span>
          <span>${d.faculty_count} Faculty</span>
        </div>
      </article>`
    )
    .join("");

  if (isAdmin) {
    grid.querySelectorAll("[data-edit-dept]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const dept = state.departments.find((d) => d.id === Number(btn.getAttribute("data-edit-dept")));
        if (dept) openAdminModal("department", dept);
      });
    });
  }

  grid.querySelectorAll(".dept-card").forEach((card) => {
    const activate = () => {
      const deptId = card.getAttribute("data-dept-id");
      document.getElementById("ttDept").value = deptId;
      document.getElementById("facultyDeptFilter").value = deptId;
      loadTimetable();
      renderFaculty();
      document.getElementById("timetable").scrollIntoView({ behavior: "smooth" });
      showToast("Filtered timetable & faculty for selected department.");
    };
    card.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      activate();
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });
}

async function loadTimetable() {
  const deptId = document.getElementById("ttDept").value;
  const sem = document.getElementById("ttSem").value;
  const sec = document.getElementById("ttSec").value;
  if (!deptId) return;

  state.slots = await PortalDB.getTimetable(deptId, sem, sec);
  renderTimetable();
}

function renderTimetable() {
  const container = document.getElementById("timetableContainer");
  const isAdmin = state.user && state.user.role === "admin";
  const visibleDays = state.dayFilter === "ALL" ? DAYS : [state.dayFilter];

  if (!state.slots.length) {
    container.innerHTML = `<div style="padding:24px;text-align:center;color:var(--muted)">No timetable slots found for this Department / Semester / Section yet.</div>`;
    return;
  }

  const slotMap = new Map();
  for (const s of state.slots) {
    slotMap.set(`${s.day_of_week}-${s.period_no}`, s);
  }

  const headCells = PERIODS.map((p) => `<th>P${p.no}<br><small style="font-weight:500;color:var(--muted)">${p.time}</small></th>`).join("");
  const rows = visibleDays
    .map((day) => {
      const cells = PERIODS.map((p) => {
        const slot = slotMap.get(`${day}-${p.no}`);
        if (!slot) return `<td class="slot-cell" style="color:var(--muted)">—</td>`;
        const adminBtns = isAdmin
          ? `<div style="display:flex;align-items:center;gap:2px">
              <button class="edit-mini" data-edit-slot="${slot.id}" title="Edit slot" type="button">✎</button>
              <button class="delete-mini" data-del-slot="${slot.id}" title="Delete slot" type="button">✕</button>
            </div>`
          : "";
        return `
          <td class="slot-cell">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
              <span class="slot-code slot-${escapeHtml(slot.slot_type)}">${escapeHtml(slot.subject_code)} · ${escapeHtml(slot.slot_type)}</span>
              ${adminBtns}
            </div>
            <div class="slot-name">${escapeHtml(slot.subject_name)}</div>
            <div class="slot-sub">Room ${escapeHtml(slot.room)}${slot.faculty_name ? ` · ${escapeHtml(slot.faculty_name)}` : ""}</div>
          </td>`;
      }).join("");
      return `<tr><th>${day}</th>${cells}</tr>`;
    })
    .join("");

  container.innerHTML = `<table><thead><tr><th>Day</th>${headCells}</tr></thead><tbody>${rows}</tbody></table>`;

  if (isAdmin) {
    container.querySelectorAll("[data-edit-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = state.slots.find((s) => s.id === Number(btn.getAttribute("data-edit-slot")));
        if (slot) openAdminModal("slot", slot);
      });
    });
    container.querySelectorAll("[data-del-slot]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await PortalDB.deleteTimetableSlot(btn.getAttribute("data-del-slot"));
        showToast("Timetable slot removed.", "success");
        await loadTimetable();
      });
    });
  }
}

function renderUpdates() {
  const list = document.getElementById("updatesList");
  const isAdmin = state.user && state.user.role === "admin";
  const items = state.updateFilter === "ALL"
    ? state.updates
    : state.updates.filter((u) => u.category === state.updateFilter);

  if (!items.length) {
    list.innerHTML = `<p style="color:var(--muted);font-size:13px">No announcements in this category.</p>`;
    return;
  }

  list.innerHTML = items
    .map(
      (u) => `
      <article class="update-item">
        <div class="update-top">
          <span class="badge">${u.is_pinned ? "📌 " : ""}${escapeHtml(u.category)}${u.department_code ? ` · ${escapeHtml(u.department_code)}` : ""}</span>
          ${isAdmin ? `
            <div style="display:flex;align-items:center;gap:2px">
              <button class="edit-mini" data-edit-update="${u.id}" type="button" title="Edit notice">✎</button>
              <button class="delete-mini" data-del-update="${u.id}" type="button" title="Delete notice">✕</button>
            </div>` : ""}
        </div>
        <h4>${escapeHtml(u.title)}</h4>
        <p>${linkifyText(u.content)}</p>
        <div class="update-meta">
          <span>By ${escapeHtml(u.published_by)}</span>
          <span>${escapeHtml((u.created_at || "").slice(0, 10))}</span>
        </div>
      </article>`
    )
    .join("");

  if (isAdmin) {
    list.querySelectorAll("[data-edit-update]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const notice = state.updates.find((u) => u.id === Number(btn.getAttribute("data-edit-update")));
        if (notice) openAdminModal("update", notice);
      });
    });
    list.querySelectorAll("[data-del-update]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await PortalDB.deleteUpdate(btn.getAttribute("data-del-update"));
        showToast("Notice deleted.", "success");
        await loadPortal();
      });
    });
  }
}

function renderFaculty() {
  const grid = document.getElementById("facultyGrid");
  const deptFilter = document.getElementById("facultyDeptFilter").value;
  const isAdmin = state.user && state.user.role === "admin";
  const items = deptFilter
    ? state.faculty.filter((f) => String(f.department_id) === deptFilter)
    : state.faculty;

  if (!items.length) {
    grid.innerHTML = `<p style="color:var(--muted)">No faculty records match the selected department.</p>`;
    return;
  }

  grid.innerHTML = items
    .map(
      (f) => `
      <article class="faculty-card">
        <div class="faculty-top">
          <div class="faculty-avatar">${escapeHtml(f.avatar_emoji)}</div>
          <div style="min-width:0;flex:1">
            <h4>${escapeHtml(f.full_name)}</h4>
            <small>${escapeHtml(f.designation)} · ${escapeHtml(f.department_code)}</small>
          </div>
          ${isAdmin ? `
            <div style="display:flex;align-items:center;gap:2px">
              <button class="edit-mini" data-edit-faculty="${f.id}" type="button" title="Edit faculty">✎</button>
              <button class="delete-mini" data-del-faculty="${f.id}" type="button" title="Remove faculty">✕</button>
            </div>` : ""}
        </div>
        <div class="faculty-details">
          <div><strong>Subject:</strong> ${escapeHtml(f.subject)}</div>
          <div><strong>Cabin:</strong> ${escapeHtml(f.office)} · ${escapeHtml(f.office_hours)}</div>
          <div><strong>Email:</strong> <a href="mailto:${escapeHtml(f.email)}" style="color:var(--primary)">${escapeHtml(f.email)}</a></div>
          <div><strong>Phone:</strong> ${escapeHtml(f.phone)}</div>
        </div>
      </article>`
    )
    .join("");

  if (isAdmin) {
    grid.querySelectorAll("[data-edit-faculty]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fac = state.faculty.find((f) => f.id === Number(btn.getAttribute("data-edit-faculty")));
        if (fac) openAdminModal("faculty", fac);
      });
    });
    grid.querySelectorAll("[data-del-faculty]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await PortalDB.deleteFaculty(btn.getAttribute("data-del-faculty"));
        showToast("Faculty record removed.", "success");
        await loadPortal();
      });
    });
  }
}

function renderClubs() {
  const grid = document.getElementById("clubsGrid");
  const isAdmin = state.user && state.user.role === "admin";
  const items = state.clubFilter === "JOINED"
    ? state.clubs.filter((c) => c.is_member)
    : state.clubs;

  if (!items.length) {
    grid.innerHTML = `<p style="color:var(--muted)">${
      state.clubFilter === "JOINED"
        ? "You haven't joined any clubs yet. Switch to All Clubs to join a community!"
        : "No clubs or communities available yet."
    }</p>`;
    return;
  }

  grid.innerHTML = items
    .map(
      (c) => `
      <article class="club-card">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:26px">${escapeHtml(c.icon)}</span>
          <div style="min-width:0;flex:1">
            <h4>${escapeHtml(c.name)}</h4>
            <small>${escapeHtml(c.category)}</small>
          </div>
          ${isAdmin ? `
            <div style="display:flex;align-items:center;gap:2px">
              <button class="edit-mini" data-edit-club="${c.id}" type="button" title="Edit club">✎</button>
              <button class="delete-mini" data-del-club="${c.id}" type="button" title="Delete club">✕</button>
            </div>` : ""}
        </div>
        <p>${linkifyText(c.description)}</p>
        <p><strong>Schedule:</strong> ${linkifyText(c.meeting_schedule)} · ${linkifyText(c.venue)}</p>
        <p><strong>Coordinator:</strong> ${escapeHtml(c.coordinator)}</p>
        <div class="club-footer">
          <span class="badge">${c.member_count} members</span>
          <button class="btn btn-sm ${c.is_member ? "btn-outline" : "btn-primary"}" data-toggle-club="${c.id}" type="button">
            ${c.is_member ? "✓ Joined (Leave)" : "Join Club"}
          </button>
        </div>
      </article>`
    )
    .join("");

  grid.querySelectorAll("[data-toggle-club]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!state.user) {
        redirectToLogin();
        return;
      }
      try {
        const id = btn.getAttribute("data-toggle-club");
        const res = await PortalDB.toggleClub(id);
        const club = state.clubs.find((c) => c.id === Number(id));
        if (club) {
          club.is_member = res.is_member;
          club.member_count = res.member_count;
        }
        renderClubs();
        showToast(res.is_member ? `Joined ${club?.name || "club"}!` : `Left ${club?.name || "club"}.`, "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  if (isAdmin) {
    grid.querySelectorAll("[data-edit-club]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clubId = Number(btn.getAttribute("data-edit-club"));
        const club = state.clubs.find((c) => c.id === clubId);
        if (club) openAdminModal("club", club);
      });
    });
    grid.querySelectorAll("[data-del-club]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await PortalDB.deleteClub(btn.getAttribute("data-del-club"));
          showToast("Club removed.", "success");
          await loadPortal();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }
}

function renderGuideSteps() {
  const list = document.getElementById("guideStepsList");
  const progressMap = new Map(state.guideProgress.map((g) => [g.step_no, Boolean(g.completed)]));
  const doneCount = GUIDE_STEPS.filter((s) => progressMap.get(s.step)).length;
  const percent = Math.round((doneCount / GUIDE_STEPS.length) * 100);

  document.getElementById("guidePercentBadge").textContent = `${percent}% done`;
  document.getElementById("guideProgressFill").style.width = `${percent}%`;

  list.innerHTML = GUIDE_STEPS.map((s) => {
    const checked = progressMap.get(s.step) || false;
    return `
      <label class="guide-step-row">
        <input type="checkbox" data-guide-step="${s.step}" ${checked ? "checked" : ""}>
        <div>
          <h4>0${s.step}. ${escapeHtml(s.title)}</h4>
          <p>${escapeHtml(s.desc)}</p>
        </div>
      </label>`;
  }).join("");

  list.querySelectorAll("[data-guide-step]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      if (!state.user) {
        cb.checked = false;
        redirectToLogin();
        return;
      }
      const stepNo = Number(cb.getAttribute("data-guide-step"));
      state.guideProgress = await PortalDB.setGuideStep(stepNo, cb.checked);
      renderGuideSteps();
    });
  });
}

function renderContactsAndResources() {
  const emergencyEl = document.getElementById("emergencyList");
  const adminEl = document.getElementById("adminContactsList");
  const resourcesEl = document.getElementById("resourcesList");
  const isAdmin = state.user && state.user.role === "admin";

  const emergency = state.contacts.filter((c) => c.group_type === "emergency");
  const admin = state.contacts.filter((c) => c.group_type === "administration");

  emergencyEl.innerHTML = emergency.length
    ? emergency
        .map(
          (c) => `
      <div class="contact-row">
        <div style="min-width:0">
          <h4>${escapeHtml(c.icon)} ${escapeHtml(c.title)}</h4>
          <p>${linkifyText([c.subtitle, c.location].filter(Boolean).join(" · "))}</p>
        </div>
        <div class="contact-actions">
          <a class="call-chip emergency" href="tel:${escapeHtml(c.phone.replace(/\s+/g, ""))}">${escapeHtml(c.phone)}</a>
          ${isAdmin && c.id ? `<button class="edit-mini" data-edit-contact="${c.id}" type="button" title="Edit contact">✎</button><button class="delete-mini" data-del-contact="${c.id}" type="button" title="Delete contact">✕</button>` : ""}
        </div>
      </div>`
        )
        .join("")
    : `<p style="color:var(--muted);font-size:13px">No emergency contacts added yet.</p>`;

  adminEl.innerHTML = admin.length
    ? admin
        .map(
          (c) => `
      <div class="contact-row">
        <div style="min-width:0">
          <h4>${escapeHtml(c.icon)} ${escapeHtml(c.title)}</h4>
          <p>${linkifyText([c.subtitle, c.location].filter(Boolean).join(" · "))}</p>
          ${c.email ? `<p><a href="mailto:${escapeHtml(c.email)}" style="color:var(--primary)">${escapeHtml(c.email)}</a></p>` : ""}
        </div>
        <div class="contact-actions">
          <a class="call-chip" href="tel:${escapeHtml(c.phone.replace(/\s+/g, ""))}">${escapeHtml(c.phone)}</a>
          ${isAdmin && c.id ? `<button class="edit-mini" data-edit-contact="${c.id}" type="button" title="Edit office">✎</button><button class="delete-mini" data-del-contact="${c.id}" type="button" title="Delete office">✕</button>` : ""}
        </div>
      </div>`
        )
        .join("")
    : `<p style="color:var(--muted);font-size:13px">No administration offices added yet.</p>`;

  if (isAdmin) {
    document.querySelectorAll("[data-edit-contact]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const contact = state.contacts.find((c) => c.id === Number(btn.getAttribute("data-edit-contact")));
        if (contact) openAdminModal(contact.group_type, contact);
      });
    });
    document.querySelectorAll("[data-del-contact]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await PortalDB.deleteContact(btn.getAttribute("data-del-contact"));
          showToast("Contact removed.", "success");
          await loadPortal();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  resourcesEl.innerHTML = state.resources
    .map(
      (r) => `
      <a class="resource-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">
        <span style="font-size:20px">${escapeHtml(r.icon)}</span>
        <div>
          <strong>${escapeHtml(r.title)} ↗</strong>
          <small>${escapeHtml(r.description)}</small>
        </div>
      </a>`
    )
    .join("");
}

async function loadStudentsTable() {
  const wrap = document.getElementById("studentsTableWrap");
  const students = await PortalDB.listStudents();
  state.adminStudents = students;
  wrap.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Admission No</th>
          <th>Full Name</th>
          <th>Department</th>
          <th>Year / Sem / Sec</th>
          <th>Email</th>
          <th>Role</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${students
          .map(
            (s) => `
          <tr>
            <td><strong>${escapeHtml(s.admission_no)}</strong></td>
            <td>${escapeHtml(s.full_name)}</td>
            <td>${escapeHtml(s.department_code)}</td>
            <td>${escapeHtml(s.academic_year)} · Sem ${s.semester} · Sec ${escapeHtml(s.section)}</td>
            <td>${escapeHtml(s.email)}</td>
            <td><span class="badge">${escapeHtml(s.role)}</span></td>
            <td><button class="edit-mini" data-edit-student="${s.id}" type="button" title="Edit student">✎ Edit</button></td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>`;

  wrap.querySelectorAll("[data-edit-student]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const student = (state.adminStudents || []).find((s) => s.id === Number(btn.getAttribute("data-edit-student")));
      if (student) openAdminModal("student", student);
    });
  });
}

/* Auth Handlers */
async function signOutAndRedirect() {
  await PortalDB.logout();
  redirectToLogin();
}

document.getElementById("authActionBtn").addEventListener("click", () => {
  signOutAndRedirect().catch((err) => showToast(err.message, "error"));
});

document.getElementById("userChip").addEventListener("click", () => {
  window.location.href = "profile.html";
});

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
});

document.querySelectorAll(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.classList.add("hidden");
  });
});

/* Filters */
document.getElementById("loadTimetableBtn").addEventListener("click", () =>
  loadTimetable().catch((e) => showToast(e.message, "error"))
);
["ttDept", "ttSem", "ttSec"].forEach((id) => {
  document.getElementById(id).addEventListener("change", () =>
    loadTimetable().catch((e) => showToast(e.message, "error"))
  );
});

document.getElementById("dayFilterPills").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-day]");
  if (!btn) return;
  state.dayFilter = btn.getAttribute("data-day");
  document.querySelectorAll("#dayFilterPills .pill").forEach((p) => p.classList.toggle("active", p === btn));
  renderTimetable();
});

document.getElementById("updateFilters").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cat]");
  if (!btn) return;
  state.updateFilter = btn.getAttribute("data-cat");
  document.querySelectorAll("#updateFilters .pill").forEach((p) => p.classList.toggle("active", p === btn));
  renderUpdates();
});

document.getElementById("facultyDeptFilter").addEventListener("change", renderFaculty);

document.getElementById("refreshStudentsBtn").addEventListener("click", () =>
  loadStudentsTable().catch((e) => showToast(e.message, "error"))
);

/* Global Live Search */
const searchInput = document.getElementById("globalSearch");
const searchResults = document.getElementById("searchResults");
let searchTimer = null;

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const q = searchInput.value.trim();
  if (!q) {
    searchResults.classList.add("hidden");
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const results = await PortalDB.search(q);
      if (!results.length) {
        searchResults.innerHTML = `<div class="search-item"><small>No matching records found for "${escapeHtml(q)}"</small></div>`;
      } else {
        searchResults.innerHTML = results
          .map(
            (r) => `
            <div class="search-item" data-target="${escapeHtml(r.target)}">
              <span>${escapeHtml(r.icon)}</span>
              <div>
                <strong>${escapeHtml(r.title)}</strong>
                <small>${escapeHtml(r.subtitle)}</small>
              </div>
              <span class="search-type">${escapeHtml(r.type)}</span>
            </div>`
          )
          .join("");
        searchResults.querySelectorAll(".search-item[data-target]").forEach((el) => {
          el.addEventListener("click", () => {
            const target = document.querySelector(el.getAttribute("data-target"));
            if (target) target.scrollIntoView({ behavior: "smooth" });
            searchResults.classList.add("hidden");
          });
        });
      }
      searchResults.classList.remove("hidden");
    } catch {
      searchResults.classList.add("hidden");
    }
  }, 180);
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) {
    searchResults.classList.add("hidden");
  }
});

searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    searchInput.value = "";
    searchResults.classList.add("hidden");
  }
});

/* Admin Create / Edit Modals */
function selectOptions(items, selectedVal, labelFn, valueFn) {
  return items
    .map((item) => {
      const val = String(valueFn(item));
      const sel = val === String(selectedVal ?? "") ? " selected" : "";
      return `<option value="${escapeHtml(val)}"${sel}>${escapeHtml(labelFn(item))}</option>`;
    })
    .join("");
}

function openAdminModal(type, record = null) {
  state.adminModeType = type;
  state.editingRecordId = record && record.id ? record.id : null;
  const isEdit = Boolean(state.editingRecordId);
  const titleEl = document.getElementById("adminModalTitle");
  const form = document.getElementById("adminForm");

  const deptOpts = (selectedId) =>
    selectOptions(state.departments, selectedId, (d) => `${d.code} — ${d.name}`, (d) => d.id);
  const facOpts = (selectedId) =>
    `<option value="">Unassigned</option>` +
    selectOptions(state.faculty, selectedId, (f) => f.full_name, (f) => f.id);

  if (type === "update") {
    titleEl.textContent = isEdit ? "✏️ Edit Campus Notice" : "📢 Post Campus Notice";
    const cats = ["Academic", "Students", "Events", "Exams"];
    form.innerHTML = `
      <div class="field"><label>Category</label><select name="category">${selectOptions(cats, record?.category || "Academic", (c) => c, (c) => c)}</select></div>
      <div class="field"><label>Department (Optional)</label><select name="department_id"><option value="">All Campus</option>${deptOpts(record?.department_id)}</select></div>
      <div class="field"><label>Title</label><input name="title" value="${escapeHtml(record?.title || "")}" required></div>
      <div class="field"><label>Message</label><textarea name="content" rows="3" required>${escapeHtml(record?.content || "")}</textarea></div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px"><input type="checkbox" name="is_pinned"${record?.is_pinned ? " checked" : ""}> Pin notice to top</label>
      <button class="btn btn-primary btn-full" type="submit">${isEdit ? "Save Changes" : "Publish Notice"}</button>`;
  } else if (type === "department") {
    titleEl.textContent = isEdit ? "✏️ Edit Department" : "🏛️ Add Department";
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>Code</label><input name="code" value="${escapeHtml(record?.code || "")}" placeholder="AIML" required></div>
        <div class="field"><label>Icon Emoji</label><input name="icon" value="${escapeHtml(record?.icon || "🏛️")}" required></div>
        <div class="field field-full"><label>Department Name</label><input name="name" value="${escapeHtml(record?.name || "")}" required></div>
        <div class="field"><label>HOD Name</label><input name="hod_name" value="${escapeHtml(record?.hod_name || "")}" required></div>
        <div class="field"><label>Building</label><input name="building" value="${escapeHtml(record?.building || "")}" placeholder="Block B · 2nd Floor" required></div>
        <div class="field"><label>Intake</label><input name="intake" type="number" value="${escapeHtml(record?.intake ?? 60)}" min="10" required></div>
        <div class="field field-full"><label>Description</label><textarea name="description" rows="2" required>${escapeHtml(record?.description || "")}</textarea></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">${isEdit ? "Save Changes" : "Save Department"}</button>`;
  } else if (type === "faculty") {
    titleEl.textContent = isEdit ? "✏️ Edit Faculty Member" : "👨‍🏫 Add Faculty Member";
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>Department</label><select name="department_id">${deptOpts(record?.department_id)}</select></div>
        <div class="field"><label>Full Name</label><input name="full_name" value="${escapeHtml(record?.full_name || "")}" required></div>
        <div class="field"><label>Designation</label><input name="designation" value="${escapeHtml(record?.designation || "")}" placeholder="Assistant Professor" required></div>
        <div class="field"><label>Subject</label><input name="subject" value="${escapeHtml(record?.subject || "")}" required></div>
        <div class="field"><label>Email</label><input name="email" type="email" value="${escapeHtml(record?.email || "")}" required></div>
        <div class="field"><label>Phone</label><input name="phone" value="${escapeHtml(record?.phone || "")}" required></div>
        <div class="field"><label>Office</label><input name="office" value="${escapeHtml(record?.office || "")}" placeholder="A-205" required></div>
        <div class="field"><label>Office Hours</label><input name="office_hours" value="${escapeHtml(record?.office_hours || "")}" placeholder="Mon-Fri 2-4 PM" required></div>
        <div class="field field-full"><label>Avatar Emoji</label><input name="avatar_emoji" value="${escapeHtml(record?.avatar_emoji || "👨‍🏫")}" required></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">${isEdit ? "Save Changes" : "Add Faculty"}</button>`;
  } else if (type === "slot") {
    titleEl.textContent = isEdit ? "✏️ Edit Timetable Slot" : "🗓️ Add or Update Timetable Slot";
    const curDept = record?.department_id || document.getElementById("ttDept").value;
    const curSem = record?.semester || document.getElementById("ttSem").value;
    const curSec = record?.section || document.getElementById("ttSec").value;
    const slotTypes = ["Lecture", "Lab", "Tutorial", "Activity"];
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>Department</label><select name="department_id">${deptOpts(curDept)}</select></div>
        <div class="field"><label>Semester</label><select name="semester">${selectOptions([1, 2, 3, 4, 5, 6, 7, 8], curSem, (s) => `Semester ${s}`, (s) => s)}</select></div>
        <div class="field"><label>Section</label><select name="section">${selectOptions(["A", "B", "C"], curSec, (s) => `Section ${s}`, (s) => s)}</select></div>
        <div class="field"><label>Day</label><select name="day_of_week">${selectOptions(DAYS, record?.day_of_week || "Monday", (d) => d, (d) => d)}</select></div>
        <div class="field"><label>Period</label><select name="period_no">${selectOptions(PERIODS, record?.period_no || 1, (p) => `P${p.no} (${p.time})`, (p) => p.no)}</select></div>
        <div class="field"><label>Type</label><select name="slot_type">${selectOptions(slotTypes, record?.slot_type || "Lecture", (t) => t, (t) => t)}</select></div>
        <div class="field"><label>Subject Code</label><input name="subject_code" value="${escapeHtml(record?.subject_code || "")}" placeholder="24CSE13" required></div>
        <div class="field"><label>Subject Name</label><input name="subject_name" value="${escapeHtml(record?.subject_name || "")}" required></div>
        <div class="field"><label>Room</label><input name="room" value="${escapeHtml(record?.room || "")}" placeholder="A-101" required></div>
        <div class="field"><label>Faculty</label><select name="faculty_id">${facOpts(record?.faculty_id)}</select></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">Save Timetable Slot</button>`;
  } else if (type === "club") {
    titleEl.textContent = isEdit ? "✏️ Edit Club / Student Community" : "🤝 Create Club / Student Community";
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>Club / Community Name</label><input name="name" value="${escapeHtml(record?.name || "")}" placeholder="e.g. Open Source Guild" required></div>
        <div class="field"><label>Icon Emoji</label><input name="icon" value="${escapeHtml(record?.icon || "🚀")}" required></div>
        <div class="field"><label>Category</label><input name="category" value="${escapeHtml(record?.category || "")}" placeholder="Technology / Arts / Sports" required></div>
        <div class="field"><label>Coordinator</label><input name="coordinator" value="${escapeHtml(record?.coordinator || "")}" placeholder="Prof. / Student Lead" required></div>
        <div class="field"><label>Meeting Schedule</label><input name="meeting_schedule" value="${escapeHtml(record?.meeting_schedule || "")}" placeholder="Fridays · 4:00 PM" required></div>
        <div class="field"><label>Venue</label><input name="venue" value="${escapeHtml(record?.venue || "")}" placeholder="Auditorium / Lab 2" required></div>
        <div class="field field-full"><label>Description</label><textarea name="description" rows="2" placeholder="What members will learn and build..." required>${escapeHtml(record?.description || "")}</textarea></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">${isEdit ? "Save Changes" : "Create Club / Community"}</button>`;
  } else if (type === "emergency" || type === "administration") {
    const isAdminOffice = type === "administration";
    titleEl.textContent = isEdit
      ? (isAdminOffice ? "✏️ Edit Administration Office" : "✏️ Edit Emergency Contact")
      : (isAdminOffice ? "🏢 Add Administration Office" : "🚨 Add Emergency Contact");
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>${isAdminOffice ? "Office Name" : "Helpline Title"}</label><input name="title" value="${escapeHtml(record?.title || "")}" placeholder="${isAdminOffice ? "Placement Cell" : "Fire Station"}" required></div>
        <div class="field"><label>Icon Emoji</label><input name="icon" value="${escapeHtml(record?.icon || (isAdminOffice ? "🏢" : "🚨"))}" required></div>
        <div class="field field-full"><label>Services / Details</label><input name="subtitle" value="${escapeHtml(record?.subtitle || "")}" placeholder="${isAdminOffice ? "Internships & campus drives (9 AM - 4 PM)" : "24/7 emergency response"}" required></div>
        <div class="field"><label>Phone Number</label><input name="phone" value="${escapeHtml(record?.phone || "")}" placeholder="${isAdminOffice ? "+91 80 2843 7150" : "112"}" required></div>
        <div class="field"><label>Location</label><input name="location" value="${escapeHtml(record?.location || "")}" placeholder="${isAdminOffice ? "Admin Block · 2nd Floor" : "Main Gate"}"></div>
        <div class="field field-full"><label>Email (Optional)</label><input name="email" type="email" value="${escapeHtml(record?.email || "")}" placeholder="office@rrce.edu.in"></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">${isEdit ? "Save Changes" : "Save Contact"}</button>`;
  } else if (type === "student" && record) {
    titleEl.textContent = `✏️ Edit Student (${record.admission_no})`;
    const years = ["First Year", "Second Year", "Third Year", "Fourth Year"];
    const roles = ["student", "admin"];
    form.innerHTML = `
      <div class="form-grid">
        <div class="field"><label>Full Name</label><input name="full_name" value="${escapeHtml(record.full_name)}" required></div>
        <div class="field"><label>Email</label><input name="email" type="email" value="${escapeHtml(record.email)}" required></div>
        <div class="field"><label>Phone</label><input name="phone" value="${escapeHtml(record.phone || "")}"></div>
        <div class="field"><label>Department</label><select name="department_id">${deptOpts(record.department_id)}</select></div>
        <div class="field"><label>Academic Year</label><select name="academic_year">${selectOptions(years, record.academic_year, (y) => y, (y) => y)}</select></div>
        <div class="field"><label>Semester</label><select name="semester">${selectOptions([1, 2, 3, 4, 5, 6, 7, 8], record.semester, (s) => `Semester ${s}`, (s) => s)}</select></div>
        <div class="field"><label>Section</label><select name="section">${selectOptions(["A", "B", "C"], record.section, (s) => `Section ${s}`, (s) => s)}</select></div>
        <div class="field"><label>Role</label><select name="role">${selectOptions(roles, record.role, (r) => r, (r) => r)}</select></div>
      </div>
      <button class="btn btn-primary btn-full" type="submit">Save Student Record</button>`;
  }

  openModal("adminModal");
}

document.getElementById("clubFilters").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-club-filter]");
  if (!btn) return;
  state.clubFilter = btn.getAttribute("data-club-filter");
  document.querySelectorAll("#clubFilters .pill").forEach((p) => p.classList.toggle("active", p === btn));
  renderClubs();
});

document.getElementById("addUpdateBtn").addEventListener("click", () => openAdminModal("update"));
document.getElementById("addDeptBtn").addEventListener("click", () => openAdminModal("department"));
document.getElementById("addFacultyBtn").addEventListener("click", () => openAdminModal("faculty"));
document.getElementById("addSlotBtn").addEventListener("click", () => openAdminModal("slot"));
document.getElementById("addClubBtn").addEventListener("click", () => openAdminModal("club"));
document.getElementById("addEmergencyBtn").addEventListener("click", () => openAdminModal("emergency"));
document.getElementById("addAdminOfficeBtn").addEventListener("click", () => openAdminModal("administration"));

document.getElementById("adminForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = Object.fromEntries(fd.entries());
  try {
    const editId = state.editingRecordId;
    if (state.adminModeType === "update") {
      const updatePayload = {
        ...payload,
        department_id: payload.department_id ? Number(payload.department_id) : null,
        is_pinned: fd.get("is_pinned") === "on"
      };
      if (editId) {
        await PortalDB.updateUpdate(editId, updatePayload);
      } else {
        await PortalDB.createUpdate(updatePayload);
      }
    } else if (state.adminModeType === "department") {
      const deptPayload = { ...payload, intake: Number(payload.intake) };
      if (editId) {
        await PortalDB.updateDepartment(editId, deptPayload);
      } else {
        await PortalDB.createDepartment(deptPayload);
      }
    } else if (state.adminModeType === "faculty") {
      const facPayload = { ...payload, department_id: Number(payload.department_id) };
      if (editId) {
        await PortalDB.updateFaculty(editId, facPayload);
      } else {
        await PortalDB.createFaculty(facPayload);
      }
    } else if (state.adminModeType === "slot") {
      const periodNo = Number(payload.period_no);
      const timeSlot = PERIODS.find((p) => p.no === periodNo)?.time || "09:00 - 09:55";
      await PortalDB.upsertTimetableSlot({
        ...payload,
        department_id: Number(payload.department_id),
        semester: Number(payload.semester),
        period_no: periodNo,
        time_slot: timeSlot,
        faculty_id: payload.faculty_id ? Number(payload.faculty_id) : null
      });
    } else if (state.adminModeType === "club") {
      if (editId) {
        await PortalDB.updateClub(editId, payload);
      } else {
        await PortalDB.createClub(payload);
      }
    } else if (state.adminModeType === "emergency" || state.adminModeType === "administration") {
      const contactPayload = { ...payload, group_type: state.adminModeType };
      if (editId) {
        await PortalDB.updateContact(editId, contactPayload);
      } else {
        await PortalDB.createContact(contactPayload);
      }
    } else if (state.adminModeType === "student" && editId) {
      await PortalDB.updateStudentByAdmin(editId, payload);
    }
    state.editingRecordId = null;
    closeModal("adminModal");
    await loadPortal();
    showToast("Turso database updated successfully!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
});

initTheme();
loadPortal();
