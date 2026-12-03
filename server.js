const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createDatabase, hashPassword, verifyPassword } = require("./db/database");

const ROOT_DIR = __dirname;
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const VALID_YEARS = new Set(["First Year", "Second Year", "Third Year", "Fourth Year"]);
const VALID_SECTIONS = new Set(["A", "B", "C"]);
const VALID_DAYS = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
const VALID_SLOT_TYPES = new Set(["Lecture", "Lab", "Tutorial", "Activity"]);
const VALID_UPDATE_CATS = new Set(["Academic", "Students", "Events", "Exams"]);
const VALID_PRIORITIES = new Set(["Low", "Medium", "High"]);

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  res.end(body);
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(Object.assign(new Error("Request body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function sanitizeStudent(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

function getAuthenticatedUser(db, req) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = bearer || cookies.portal_session;
  if (!token) return null;

  const session = db.prepare(
    `SELECT s.token, s.expires_at, st.*, d.code AS department_code, d.name AS department_name
     FROM sessions s
     JOIN students st ON st.id = s.student_id
     JOIN departments d ON d.id = st.department_id
     WHERE s.token = ?`
  ).get(token);

  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }

  const { token: _t, expires_at: _e, ...student } = session;
  return { token, student: sanitizeStudent(student) };
}

function createSession(db, studentId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (token, student_id, expires_at) VALUES (?, ?, ?)").run(
    token,
    studentId,
    expiresAt
  );
  return {
    token,
    cookie: `portal_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 60 * 60}`
  };
}

function createApp(dbPath) {
  const db = createDatabase(dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = url.pathname;
      const method = req.method || "GET";

      if (pathname.startsWith("/api/")) {
        await handleApi(db, req, res, url, pathname, method);
        return;
      }

      serveStatic(pathname, res);
    } catch (err) {
      const status = err.statusCode || 500;
      sendJson(res, status, { error: err.message || "Internal server error" });
    }
  });

  server.on("close", () => {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
  });

  return { server, db };
}

function serveStatic(pathname, res) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const safePath = path.resolve(ROOT_DIR, `.${requested}`);
  if (!safePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  if (!fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }

  const ext = path.extname(safePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(safePath).pipe(res);
}

async function handleApi(db, req, res, url, pathname, method) {
  const auth = getAuthenticatedUser(db, req);
  const currentUser = auth ? auth.student : null;

  const requireAuth = () => {
    if (!currentUser) {
      throw Object.assign(new Error("Please sign in to perform this action."), { statusCode: 401 });
    }
    return currentUser;
  };

  const requireAdmin = () => {
    const user = requireAuth();
    if (user.role !== "admin") {
      throw Object.assign(new Error("Administrator privileges required."), { statusCode: 403 });
    }
    return user;
  };

  if (method === "GET" && pathname === "/api/health") {
    const counts = db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM departments) AS departments,
        (SELECT COUNT(*) FROM students) AS students,
        (SELECT COUNT(*) FROM faculty) AS faculty,
        (SELECT COUNT(*) FROM timetable_slots) AS timetable_slots,
        (SELECT COUNT(*) FROM clubs) AS clubs,
        (SELECT COUNT(*) FROM updates) AS updates`
    ).get();
    return sendJson(res, 200, { ok: true, database: "sqlite", counts });
  }

  if (method === "GET" && pathname === "/api/bootstrap") {
    const departments = db.prepare(
      `SELECT d.*,
        (SELECT COUNT(*) FROM faculty f WHERE f.department_id = d.id) AS faculty_count,
        (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id AND s.role = 'student') AS student_count
       FROM departments d ORDER BY d.id ASC`
    ).all();

    const faculty = db.prepare(
      `SELECT f.*, d.code AS department_code, d.name AS department_name
       FROM faculty f
       JOIN departments d ON d.id = f.department_id
       ORDER BY d.id ASC, f.id ASC`
    ).all();

    const updates = db.prepare(
      `SELECT u.*, d.code AS department_code, d.name AS department_name
       FROM updates u
       LEFT JOIN departments d ON d.id = u.department_id
       ORDER BY u.is_pinned DESC, u.created_at DESC, u.id DESC`
    ).all();

    const userId = currentUser ? currentUser.id : -1;
    const clubs = db.prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM club_memberships cm WHERE cm.club_id = c.id) AS member_count,
        EXISTS(SELECT 1 FROM club_memberships cm WHERE cm.club_id = c.id AND cm.student_id = ?) AS is_member
       FROM clubs c ORDER BY c.id ASC`
    ).all(userId);

    const contacts = db.prepare("SELECT * FROM contacts ORDER BY id ASC").all();
    const resources = db.prepare("SELECT * FROM resources ORDER BY id ASC").all();

    const tasks = currentUser
      ? db.prepare("SELECT * FROM study_tasks WHERE student_id = ? ORDER BY is_completed ASC, id DESC").all(currentUser.id)
      : [];

    const guideProgress = currentUser
      ? db.prepare("SELECT step_no, completed FROM guide_progress WHERE student_id = ? ORDER BY step_no ASC").all(currentUser.id)
      : [];

    return sendJson(res, 200, {
      user: currentUser,
      departments,
      faculty,
      updates,
      clubs: clubs.map((c) => ({ ...c, is_member: Boolean(c.is_member) })),
      contacts,
      resources,
      tasks,
      guideProgress
    });
  }

  if (method === "POST" && pathname === "/api/auth/login") {
    const body = await readJsonBody(req);
    const admissionNo = String(body.admission_no || "").trim().toUpperCase();
    const password = String(body.password || "");
    if (!admissionNo || !password) {
      return sendJson(res, 400, { error: "Admission number and password are required." });
    }

    const student = db.prepare(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st
       JOIN departments d ON d.id = st.department_id
       WHERE UPPER(st.admission_no) = ?`
    ).get(admissionNo);

    if (!student || !verifyPassword(password, student.password_hash)) {
      return sendJson(res, 401, { error: "Invalid admission number or password." });
    }

    const session = createSession(db, student.id);
    return sendJson(
      res,
      200,
      { user: sanitizeStudent(student), token: session.token },
      { "Set-Cookie": session.cookie }
    );
  }

  if (method === "POST" && pathname === "/api/auth/register") {
    const body = await readJsonBody(req);
    const admissionNo = String(body.admission_no || "").trim().toUpperCase();
    const fullName = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const departmentId = Number(body.department_id);
    const academicYear = String(body.academic_year || "First Year").trim();
    const semester = Number(body.semester || 1);
    const section = String(body.section || "A").trim().toUpperCase();
    const phone = String(body.phone || "").trim();
    const password = String(body.password || "");

    if (!admissionNo || !fullName || !email || !Number.isInteger(departmentId)) {
      return sendJson(res, 400, { error: "Admission number, full name, email, and department are required." });
    }
    if (!VALID_YEARS.has(academicYear)) {
      return sendJson(res, 400, { error: "Invalid academic year." });
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      return sendJson(res, 400, { error: "Semester must be between 1 and 8." });
    }
    if (!VALID_SECTIONS.has(section)) {
      return sendJson(res, 400, { error: "Section must be A, B, or C." });
    }
    if (password.length < 6) {
      return sendJson(res, 400, { error: "Password must be at least 6 characters long." });
    }

    const dept = db.prepare("SELECT id FROM departments WHERE id = ?").get(departmentId);
    if (!dept) {
      return sendJson(res, 400, { error: "Selected department does not exist." });
    }

    const existing = db.prepare(
      "SELECT id FROM students WHERE UPPER(admission_no) = ? OR LOWER(email) = ?"
    ).get(admissionNo, email);
    if (existing) {
      return sendJson(res, 409, { error: "A student with this admission number or email already exists." });
    }

    const info = db.prepare(
      `INSERT INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, phone, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(admissionNo, fullName, email, departmentId, academicYear, semester, section, phone, hashPassword(password));

    const newId = Number(info.lastInsertRowid);
    const initGuide = db.prepare("INSERT INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, 0)");
    for (let s = 1; s <= 5; s++) initGuide.run(newId, s);

    const created = db.prepare(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st
       JOIN departments d ON d.id = st.department_id
       WHERE st.id = ?`
    ).get(newId);

    const session = createSession(db, newId);
    return sendJson(
      res,
      201,
      { user: sanitizeStudent(created), token: session.token },
      { "Set-Cookie": session.cookie }
    );
  }

  if (method === "POST" && pathname === "/api/auth/logout") {
    if (auth) {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(auth.token);
    }
    return sendJson(
      res,
      200,
      { ok: true },
      { "Set-Cookie": "portal_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" }
    );
  }

  if (method === "GET" && pathname === "/api/profile") {
    const user = requireAuth();
    return sendJson(res, 200, { user });
  }

  if (method === "PUT" && pathname === "/api/profile") {
    const user = requireAuth();
    const body = await readJsonBody(req);
    const fullName = String(body.full_name ?? user.full_name).trim();
    const email = String(body.email ?? user.email).trim().toLowerCase();
    const departmentId = Number(body.department_id ?? user.department_id);
    const academicYear = String(body.academic_year ?? user.academic_year).trim();
    const semester = Number(body.semester ?? user.semester);
    const section = String(body.section ?? user.section).trim().toUpperCase();
    const phone = String(body.phone ?? user.phone).trim();

    if (!fullName || !email || !VALID_YEARS.has(academicYear) || !VALID_SECTIONS.has(section)) {
      return sendJson(res, 400, { error: "Invalid profile details provided." });
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      return sendJson(res, 400, { error: "Semester must be between 1 and 8." });
    }
    const dept = db.prepare("SELECT id FROM departments WHERE id = ?").get(departmentId);
    if (!dept) {
      return sendJson(res, 400, { error: "Selected department does not exist." });
    }
    const emailClash = db.prepare("SELECT id FROM students WHERE LOWER(email) = ? AND id != ?").get(email, user.id);
    if (emailClash) {
      return sendJson(res, 409, { error: "Email is already used by another account." });
    }

    db.prepare(
      `UPDATE students
       SET full_name = ?, email = ?, department_id = ?, academic_year = ?, semester = ?, section = ?, phone = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, email, departmentId, academicYear, semester, section, phone, user.id);

    const updated = db.prepare(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st JOIN departments d ON d.id = st.department_id WHERE st.id = ?`
    ).get(user.id);

    return sendJson(res, 200, { user: sanitizeStudent(updated) });
  }

  if (method === "POST" && pathname === "/api/auth/change-password") {
    const user = requireAuth();
    const body = await readJsonBody(req);
    const currentPassword = String(body.current_password || "");
    const newPassword = String(body.new_password || "");

    if (!currentPassword || newPassword.length < 6) {
      return sendJson(res, 400, { error: "Current password and a new password (min 6 chars) are required." });
    }

    const row = db.prepare("SELECT password_hash FROM students WHERE id = ?").get(user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return sendJson(res, 401, { error: "Current password is incorrect." });
    }

    db.prepare("UPDATE students SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      hashPassword(newPassword),
      user.id
    );
    return sendJson(res, 200, { ok: true, message: "Password updated successfully." });
  }

  if (method === "GET" && pathname === "/api/departments") {
    const departments = db.prepare(
      `SELECT d.*,
        (SELECT COUNT(*) FROM faculty f WHERE f.department_id = d.id) AS faculty_count,
        (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id AND s.role = 'student') AS student_count
       FROM departments d ORDER BY d.id ASC`
    ).all();
    return sendJson(res, 200, { departments });
  }

  if (method === "POST" && pathname === "/api/departments") {
    requireAdmin();
    const body = await readJsonBody(req);
    const code = String(body.code || "").trim().toUpperCase();
    const name = String(body.name || "").trim();
    const icon = String(body.icon || "🏛️").trim();
    const hodName = String(body.hod_name || "").trim();
    const building = String(body.building || "").trim();
    const intake = Number(body.intake || 60);
    const description = String(body.description || "").trim();

    if (!code || !name || !hodName || !building || !description || intake <= 0) {
      return sendJson(res, 400, { error: "All department fields are required." });
    }

    const exists = db.prepare("SELECT id FROM departments WHERE UPPER(code) = ? OR LOWER(name) = ?").get(code, name.toLowerCase());
    if (exists) {
      return sendJson(res, 409, { error: "Department code or name already exists." });
    }

    const info = db.prepare(
      `INSERT INTO departments (code, name, icon, hod_name, building, intake, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(code, name, icon, hodName, building, intake, description);

    const created = db.prepare("SELECT * FROM departments WHERE id = ?").get(Number(info.lastInsertRowid));
    return sendJson(res, 201, { department: created });
  }

  if (method === "GET" && pathname === "/api/timetables") {
    const departmentId = Number(url.searchParams.get("department_id"));
    const semester = Number(url.searchParams.get("semester") || 1);
    const section = String(url.searchParams.get("section") || "A").trim().toUpperCase();

    if (!Number.isInteger(departmentId) || !Number.isInteger(semester) || !VALID_SECTIONS.has(section)) {
      return sendJson(res, 400, { error: "Valid department_id, semester, and section are required." });
    }

    const slots = db.prepare(
      `SELECT t.*, f.full_name AS faculty_name, d.code AS department_code, d.name AS department_name
       FROM timetable_slots t
       JOIN departments d ON d.id = t.department_id
       LEFT JOIN faculty f ON f.id = t.faculty_id
       WHERE t.department_id = ? AND t.semester = ? AND t.section = ?
       ORDER BY
         CASE t.day_of_week
           WHEN 'Monday' THEN 1
           WHEN 'Tuesday' THEN 2
           WHEN 'Wednesday' THEN 3
           WHEN 'Thursday' THEN 4
           WHEN 'Friday' THEN 5
           WHEN 'Saturday' THEN 6
         END,
         t.period_no ASC`
    ).all(departmentId, semester, section);

    return sendJson(res, 200, { slots });
  }

  if (method === "POST" && pathname === "/api/timetables") {
    requireAdmin();
    const body = await readJsonBody(req);
    const departmentId = Number(body.department_id);
    const semester = Number(body.semester);
    const section = String(body.section || "").trim().toUpperCase();
    const dayOfWeek = String(body.day_of_week || "").trim();
    const periodNo = Number(body.period_no);
    const timeSlot = String(body.time_slot || "").trim();
    const subjectCode = String(body.subject_code || "").trim().toUpperCase();
    const subjectName = String(body.subject_name || "").trim();
    const facultyId = body.faculty_id ? Number(body.faculty_id) : null;
    const room = String(body.room || "").trim();
    const slotType = String(body.slot_type || "Lecture").trim();

    if (
      !Number.isInteger(departmentId) ||
      !Number.isInteger(semester) ||
      !VALID_SECTIONS.has(section) ||
      !VALID_DAYS.has(dayOfWeek) ||
      !Number.isInteger(periodNo) ||
      periodNo < 1 ||
      periodNo > 6 ||
      !timeSlot ||
      !subjectCode ||
      !subjectName ||
      !room ||
      !VALID_SLOT_TYPES.has(slotType)
    ) {
      return sendJson(res, 400, { error: "Invalid timetable slot data." });
    }

    db.prepare(
      `INSERT INTO timetable_slots
       (department_id, semester, section, day_of_week, period_no, time_slot, subject_code, subject_name, faculty_id, room, slot_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(department_id, semester, section, day_of_week, period_no)
       DO UPDATE SET
         time_slot = excluded.time_slot,
         subject_code = excluded.subject_code,
         subject_name = excluded.subject_name,
         faculty_id = excluded.faculty_id,
         room = excluded.room,
         slot_type = excluded.slot_type`
    ).run(departmentId, semester, section, dayOfWeek, periodNo, timeSlot, subjectCode, subjectName, facultyId, room, slotType);

    const saved = db.prepare(
      `SELECT t.*, f.full_name AS faculty_name
       FROM timetable_slots t LEFT JOIN faculty f ON f.id = t.faculty_id
       WHERE t.department_id = ? AND t.semester = ? AND t.section = ? AND t.day_of_week = ? AND t.period_no = ?`
    ).get(departmentId, semester, section, dayOfWeek, periodNo);

    return sendJson(res, 201, { slot: saved });
  }

  if (method === "DELETE" && pathname.startsWith("/api/timetables/")) {
    requireAdmin();
    const id = Number(pathname.split("/").pop());
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: "Invalid slot ID." });
    const info = db.prepare("DELETE FROM timetable_slots WHERE id = ?").run(id);
    if (info.changes === 0) return sendJson(res, 404, { error: "Slot not found." });
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && pathname === "/api/faculty") {
    const deptId = url.searchParams.get("department_id");
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    let sql = `SELECT f.*, d.code AS department_code, d.name AS department_name
               FROM faculty f JOIN departments d ON d.id = f.department_id WHERE 1=1`;
    const params = [];
    if (deptId) {
      sql += " AND f.department_id = ?";
      params.push(Number(deptId));
    }
    if (q) {
      sql += " AND (LOWER(f.full_name) LIKE ? OR LOWER(f.subject) LIKE ? OR LOWER(d.name) LIKE ?)";
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    sql += " ORDER BY d.id ASC, f.id ASC";
    return sendJson(res, 200, { faculty: db.prepare(sql).all(...params) });
  }

  if (method === "POST" && pathname === "/api/faculty") {
    requireAdmin();
    const body = await readJsonBody(req);
    const departmentId = Number(body.department_id);
    const fullName = String(body.full_name || "").trim();
    const designation = String(body.designation || "").trim();
    const subject = String(body.subject || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const office = String(body.office || "").trim();
    const officeHours = String(body.office_hours || "").trim();
    const avatarEmoji = String(body.avatar_emoji || "👨‍🏫").trim();

    if (!Number.isInteger(departmentId) || !fullName || !designation || !subject || !email || !phone || !office || !officeHours) {
      return sendJson(res, 400, { error: "All faculty fields are required." });
    }
    const clash = db.prepare("SELECT id FROM faculty WHERE LOWER(email) = ?").get(email);
    if (clash) return sendJson(res, 409, { error: "A faculty member with this email already exists." });

    const info = db.prepare(
      `INSERT INTO faculty (department_id, full_name, designation, subject, email, phone, office, office_hours, avatar_emoji)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(departmentId, fullName, designation, subject, email, phone, office, officeHours, avatarEmoji);

    const created = db.prepare(
      `SELECT f.*, d.code AS department_code, d.name AS department_name
       FROM faculty f JOIN departments d ON d.id = f.department_id WHERE f.id = ?`
    ).get(Number(info.lastInsertRowid));
    return sendJson(res, 201, { faculty: created });
  }

  if (method === "DELETE" && pathname.startsWith("/api/faculty/")) {
    requireAdmin();
    const id = Number(pathname.split("/").pop());
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: "Invalid faculty ID." });
    const info = db.prepare("DELETE FROM faculty WHERE id = ?").run(id);
    if (info.changes === 0) return sendJson(res, 404, { error: "Faculty member not found." });
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && pathname === "/api/updates") {
    const category = url.searchParams.get("category");
    let sql = `SELECT u.*, d.code AS department_code, d.name AS department_name
               FROM updates u LEFT JOIN departments d ON d.id = u.department_id WHERE 1=1`;
    const params = [];
    if (category && VALID_UPDATE_CATS.has(category)) {
      sql += " AND u.category = ?";
      params.push(category);
    }
    sql += " ORDER BY u.is_pinned DESC, u.created_at DESC, u.id DESC";
    return sendJson(res, 200, { updates: db.prepare(sql).all(...params) });
  }

  if (method === "POST" && pathname === "/api/updates") {
    const user = requireAdmin();
    const body = await readJsonBody(req);
    const category = String(body.category || "Academic").trim();
    const title = String(body.title || "").trim();
    const content = String(body.content || "").trim();
    const departmentId = body.department_id ? Number(body.department_id) : null;
    const isPinned = body.is_pinned ? 1 : 0;

    if (!VALID_UPDATE_CATS.has(category) || !title || !content) {
      return sendJson(res, 400, { error: "Valid category, title, and content are required." });
    }

    const info = db.prepare(
      `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(category, title, content, departmentId, isPinned, user.full_name);

    const created = db.prepare(
      `SELECT u.*, d.code AS department_code, d.name AS department_name
       FROM updates u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`
    ).get(Number(info.lastInsertRowid));
    return sendJson(res, 201, { update: created });
  }

  if (method === "DELETE" && pathname.startsWith("/api/updates/")) {
    requireAdmin();
    const id = Number(pathname.split("/").pop());
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: "Invalid update ID." });
    const info = db.prepare("DELETE FROM updates WHERE id = ?").run(id);
    if (info.changes === 0) return sendJson(res, 404, { error: "Update not found." });
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && pathname === "/api/clubs") {
    const userId = currentUser ? currentUser.id : -1;
    const clubs = db.prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM club_memberships cm WHERE cm.club_id = c.id) AS member_count,
        EXISTS(SELECT 1 FROM club_memberships cm WHERE cm.club_id = c.id AND cm.student_id = ?) AS is_member
       FROM clubs c ORDER BY c.id ASC`
    ).all(userId);
    return sendJson(res, 200, { clubs: clubs.map((c) => ({ ...c, is_member: Boolean(c.is_member) })) });
  }

  if (method === "POST" && /^\/api\/clubs\/\d+\/toggle$/.test(pathname)) {
    const user = requireAuth();
    const clubId = Number(pathname.split("/")[3]);
    const club = db.prepare("SELECT id FROM clubs WHERE id = ?").get(clubId);
    if (!club) return sendJson(res, 404, { error: "Club not found." });

    const existing = db.prepare("SELECT 1 FROM club_memberships WHERE student_id = ? AND club_id = ?").get(user.id, clubId);
    let joined;
    if (existing) {
      db.prepare("DELETE FROM club_memberships WHERE student_id = ? AND club_id = ?").run(user.id, clubId);
      joined = false;
    } else {
      db.prepare("INSERT INTO club_memberships (student_id, club_id) VALUES (?, ?)").run(user.id, clubId);
      joined = true;
    }

    const { member_count } = db.prepare("SELECT COUNT(*) AS member_count FROM club_memberships WHERE club_id = ?").get(clubId);
    return sendJson(res, 200, { club_id: clubId, is_member: joined, member_count });
  }

  if (method === "GET" && pathname === "/api/tasks") {
    const user = requireAuth();
    const tasks = db.prepare("SELECT * FROM study_tasks WHERE student_id = ? ORDER BY is_completed ASC, id DESC").all(user.id);
    return sendJson(res, 200, { tasks });
  }

  if (method === "POST" && pathname === "/api/tasks") {
    const user = requireAuth();
    const body = await readJsonBody(req);
    const title = String(body.title || "").trim();
    const subject = String(body.subject || "General").trim();
    const dueDate = String(body.due_date || "").trim();
    const priority = String(body.priority || "Medium").trim();

    if (!title || !VALID_PRIORITIES.has(priority)) {
      return sendJson(res, 400, { error: "Task title and valid priority (Low, Medium, High) are required." });
    }

    const info = db.prepare(
      `INSERT INTO study_tasks (student_id, title, subject, due_date, priority)
       VALUES (?, ?, ?, ?, ?)`
    ).run(user.id, title, subject, dueDate, priority);

    const task = db.prepare("SELECT * FROM study_tasks WHERE id = ?").get(Number(info.lastInsertRowid));
    return sendJson(res, 201, { task });
  }

  if (method === "PATCH" && pathname.startsWith("/api/tasks/")) {
    const user = requireAuth();
    const id = Number(pathname.split("/").pop());
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: "Invalid task ID." });

    const existing = db.prepare("SELECT * FROM study_tasks WHERE id = ? AND student_id = ?").get(id, user.id);
    if (!existing) return sendJson(res, 404, { error: "Task not found." });

    const body = await readJsonBody(req);
    const isCompleted = body.is_completed !== undefined ? (body.is_completed ? 1 : 0) : existing.is_completed;
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!title) return sendJson(res, 400, { error: "Task title cannot be empty." });

    db.prepare("UPDATE study_tasks SET title = ?, is_completed = ? WHERE id = ? AND student_id = ?").run(
      title,
      isCompleted,
      id,
      user.id
    );
    const task = db.prepare("SELECT * FROM study_tasks WHERE id = ?").get(id);
    return sendJson(res, 200, { task });
  }

  if (method === "DELETE" && pathname.startsWith("/api/tasks/")) {
    const user = requireAuth();
    const id = Number(pathname.split("/").pop());
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: "Invalid task ID." });
    const info = db.prepare("DELETE FROM study_tasks WHERE id = ? AND student_id = ?").run(id, user.id);
    if (info.changes === 0) return sendJson(res, 404, { error: "Task not found." });
    return sendJson(res, 200, { ok: true });
  }

  if (method === "POST" && pathname === "/api/guide-progress") {
    const user = requireAuth();
    const body = await readJsonBody(req);
    const stepNo = Number(body.step_no);
    const completed = body.completed ? 1 : 0;
    if (!Number.isInteger(stepNo) || stepNo < 1 || stepNo > 5) {
      return sendJson(res, 400, { error: "Step number must be between 1 and 5." });
    }
    db.prepare(
      `INSERT INTO guide_progress (student_id, step_no, completed, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(student_id, step_no)
       DO UPDATE SET completed = excluded.completed, updated_at = datetime('now')`
    ).run(user.id, stepNo, completed);

    const guideProgress = db.prepare("SELECT step_no, completed FROM guide_progress WHERE student_id = ? ORDER BY step_no ASC").all(user.id);
    return sendJson(res, 200, { guideProgress });
  }

  if (method === "GET" && pathname === "/api/students") {
    requireAdmin();
    const students = db.prepare(
      `SELECT st.id, st.admission_no, st.full_name, st.email, st.department_id, d.code AS department_code, d.name AS department_name,
              st.academic_year, st.semester, st.section, st.phone, st.role, st.created_at
       FROM students st
       JOIN departments d ON d.id = st.department_id
       ORDER BY st.id DESC`
    ).all();
    return sendJson(res, 200, { students });
  }

  if (method === "GET" && pathname === "/api/search") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    if (!q) return sendJson(res, 200, { results: [] });
    const like = `%${q}%`;

    const depts = db.prepare("SELECT id, code, name, building, icon FROM departments WHERE LOWER(name) LIKE ? OR LOWER(code) LIKE ? OR LOWER(description) LIKE ? LIMIT 5").all(like, like, like)
      .map((r) => ({ type: "Department", title: `${r.code} — ${r.name}`, subtitle: r.building, target: "#departments", icon: r.icon }));

    const fac = db.prepare(
      `SELECT f.full_name, f.subject, f.office, f.avatar_emoji, d.code
       FROM faculty f JOIN departments d ON d.id = f.department_id
       WHERE LOWER(f.full_name) LIKE ? OR LOWER(f.subject) LIKE ? OR LOWER(d.code) LIKE ? LIMIT 6`
    ).all(like, like, like)
      .map((r) => ({ type: "Faculty", title: r.full_name, subtitle: `${r.subject} · ${r.code} (${r.office})`, target: "#faculty", icon: r.avatar_emoji }));

    const upd = db.prepare("SELECT title, category, content FROM updates WHERE LOWER(title) LIKE ? OR LOWER(content) LIKE ? LIMIT 5").all(like, like)
      .map((r) => ({ type: "Update", title: r.title, subtitle: `${r.category} · ${r.content.slice(0, 60)}`, target: "#updates", icon: "📢" }));

    const clb = db.prepare("SELECT name, category, venue, icon FROM clubs WHERE LOWER(name) LIKE ? OR LOWER(description) LIKE ? LIMIT 5").all(like, like)
      .map((r) => ({ type: "Club", title: r.name, subtitle: `${r.category} · ${r.venue}`, target: "#clubs", icon: r.icon }));

    const con = db.prepare("SELECT title, phone, group_type, icon FROM contacts WHERE LOWER(title) LIKE ? OR LOWER(subtitle) LIKE ? OR phone LIKE ? LIMIT 5").all(like, like, like)
      .map((r) => ({ type: r.group_type === "emergency" ? "Emergency" : "Administration", title: r.title, subtitle: r.phone, target: r.group_type === "emergency" ? "#emergency" : "#administration", icon: r.icon }));

    return sendJson(res, 200, { results: [...depts, ...fac, ...upd, ...clb, ...con] });
  }

  return sendJson(res, 404, { error: "API route not found." });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const { server } = createApp();
  server.listen(port, () => {
    console.log(`Freshman Guide | Student Portal running at http://localhost:${port}`);
  });
}

module.exports = { createApp };
