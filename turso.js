(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PortalDB = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_LIBSQL_URL = "libsql://fr-sushantmnaik.aws-ap-south-1.turso.io";
  const SESSION_STORAGE_KEY = "rrce_portal_session_token";
  const OVERRIDE_URL_KEY = "rrce_turso_url";
  const OVERRIDE_TOKEN_KEY = "rrce_turso_token";

  const SCHEMA_STATEMENTS = [
    `CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      icon TEXT NOT NULL DEFAULT '🏛️',
      hod_name TEXT NOT NULL,
      building TEXT NOT NULL,
      intake INTEGER NOT NULL DEFAULT 60 CHECK (intake > 0),
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      academic_year TEXT NOT NULL CHECK (academic_year IN ('First Year', 'Second Year', 'Third Year', 'Fourth Year')),
      semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
      section TEXT NOT NULL CHECK (section IN ('A', 'B', 'C')),
      college TEXT NOT NULL DEFAULT 'Rajarajeswari College of Engineering',
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS faculty (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL,
      subject TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      office TEXT NOT NULL,
      office_hours TEXT NOT NULL,
      avatar_emoji TEXT NOT NULL DEFAULT '👨‍🏫',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS timetable_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
      section TEXT NOT NULL CHECK (section IN ('A', 'B', 'C')),
      day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
      period_no INTEGER NOT NULL CHECK (period_no BETWEEN 1 AND 6),
      time_slot TEXT NOT NULL,
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      faculty_id INTEGER REFERENCES faculty(id) ON DELETE SET NULL,
      room TEXT NOT NULL,
      slot_type TEXT NOT NULL DEFAULT 'Lecture' CHECK (slot_type IN ('Lecture', 'Lab', 'Tutorial', 'Activity')),
      UNIQUE (department_id, semester, section, day_of_week, period_no)
    )`,
    `CREATE TABLE IF NOT EXISTS updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('Academic', 'Students', 'Events', 'Exams')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
      published_by TEXT NOT NULL DEFAULT 'Campus Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS clubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🤝',
      description TEXT NOT NULL,
      coordinator TEXT NOT NULL,
      meeting_schedule TEXT NOT NULL,
      venue TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS club_memberships (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, club_id)
    )`,
    `CREATE TABLE IF NOT EXISTS study_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'General',
      due_date TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
      is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS guide_progress (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      step_no INTEGER NOT NULL CHECK (step_no BETWEEN 1 AND 5),
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, step_no)
    )`,
    `CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_type TEXT NOT NULL CHECK (group_type IN ('emergency', 'administration')),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT '📞'
    )`,
    `CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      url TEXT NOT NULL,
      category TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '📚'
    )`,
    `CREATE INDEX IF NOT EXISTS idx_students_department ON students(department_id)`,
    `CREATE INDEX IF NOT EXISTS idx_faculty_department ON faculty(department_id)`,
    `CREATE INDEX IF NOT EXISTS idx_timetable_lookup ON timetable_slots(department_id, semester, section)`,
    `CREATE INDEX IF NOT EXISTS idx_updates_created ON updates(is_pinned DESC, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_study_tasks_student ON study_tasks(student_id, is_completed)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_student ON sessions(student_id)`
  ];

  function toHttpPipelineUrl(rawUrl) {
    const clean = String(rawUrl || DEFAULT_LIBSQL_URL).trim().replace(/\/+$/, "");
    if (clean.startsWith("libsql://")) {
      return `https://${clean.slice("libsql://".length)}/v2/pipeline`;
    }
    if (clean.startsWith("https://") || clean.startsWith("http://")) {
      return clean.endsWith("/v2/pipeline") ? clean : `${clean}/v2/pipeline`;
    }
    return `https://${clean}/v2/pipeline`;
  }

  function encodeArg(value) {
    if (value === null || value === undefined) {
      return { type: "null", value: null };
    }
    if (typeof value === "boolean") {
      return { type: "integer", value: value ? "1" : "0" };
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return { type: "null", value: null };
      return Number.isInteger(value)
        ? { type: "integer", value: String(value) }
        : { type: "float", value: Number(value) };
    }
    return { type: "text", value: String(value) };
  }

  function decodeCell(cell) {
    if (!cell || cell.type === "null") return null;
    if (cell.type === "integer") return Number(cell.value);
    if (cell.type === "float") return Number(cell.value);
    return cell.value;
  }

  function mapRows(result) {
    const cols = result.cols || [];
    const rawRows = result.rows || [];
    return rawRows.map((row) => {
      const obj = {};
      cols.forEach((col, i) => {
        obj[col.name] = decodeCell(row[i]);
      });
      return obj;
    });
  }

  function getStorage() {
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      return null;
    }
  }

  function parseDotEnvText(text) {
    const vars = {};
    for (const rawLine of String(text || "").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key) vars[key] = val;
    }
    return vars;
  }

  let cachedDotEnv = null;
  let schemaReadyPromise = null;

  async function resolveConfig() {
    const storage = getStorage();
    const winEnv = (typeof window !== "undefined" && window.__ENV__) || {};
    const overrideUrl = storage ? storage.getItem(OVERRIDE_URL_KEY) : "";
    const overrideToken = storage ? storage.getItem(OVERRIDE_TOKEN_KEY) : "";

    let url = overrideUrl || winEnv.TURSO_DATABASE_URL || DEFAULT_LIBSQL_URL;
    let token = overrideToken || winEnv.TURSO_AUTH_TOKEN || "";

    if (!token && typeof window !== "undefined") {
      const host = window.location?.hostname || "";
      const isLocal = host === "localhost" || host === "127.0.0.1" || host === "";
      if (isLocal && window.location?.protocol?.startsWith("http")) {
        if (!cachedDotEnv) {
          try {
            const res = await fetch(".env", { cache: "no-store" });
            if (res.ok) {
              cachedDotEnv = parseDotEnvText(await res.text());
            } else {
              cachedDotEnv = {};
            }
          } catch {
            cachedDotEnv = {};
          }
        }
        url = cachedDotEnv.TURSO_DATABASE_URL || url;
        token = cachedDotEnv.TURSO_AUTH_TOKEN || token;
      }
    }

    return { url, pipelineUrl: toHttpPipelineUrl(url), token };
  }

  function setRuntimeOverride(url, token) {
    const storage = getStorage();
    if (!storage) return;
    if (url) storage.setItem(OVERRIDE_URL_KEY, url.trim());
    if (token !== undefined) storage.setItem(OVERRIDE_TOKEN_KEY, token.trim());
    schemaReadyPromise = null;
  }

  function clearRuntimeOverride() {
    const storage = getStorage();
    if (!storage) return;
    storage.removeItem(OVERRIDE_URL_KEY);
    storage.removeItem(OVERRIDE_TOKEN_KEY);
    schemaReadyPromise = null;
  }

  async function pipeline(statements) {
    const { pipelineUrl, token } = await resolveConfig();
    if (!token) {
      const err = new Error("TURSO_AUTH_TOKEN is not configured yet.");
      err.code = "MISSING_TOKEN";
      throw err;
    }

    const requests = statements.map((item) => {
      const stmt = typeof item === "string" ? { sql: item, args: [] } : item;
      return {
        type: "execute",
        stmt: {
          sql: stmt.sql,
          args: (stmt.args || []).map(encodeArg)
        }
      };
    });
    requests.push({ type: "close" });

    const res = await fetch(pipelineUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ requests })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Turso HTTP ${res.status}: ${text || res.statusText}`);
    }

    const data = await res.json();
    const out = [];
    for (let i = 0; i < statements.length; i++) {
      const step = data.results?.[i];
      if (!step) {
        throw new Error("Missing result step from Turso pipeline response.");
      }
      if (step.type === "error") {
        throw new Error(step.error?.message || "SQL execution failed in Turso.");
      }
      const result = step.response?.result || {};
      out.push({
        rows: mapRows(result),
        affectedRowCount: result.affected_row_count || 0,
        lastInsertRowid: result.last_insert_rowid ? Number(result.last_insert_rowid) : null
      });
    }
    return out;
  }

  async function queryAll(sql, args = []) {
    const [res] = await pipeline([{ sql, args }]);
    return res.rows;
  }

  async function queryOne(sql, args = []) {
    const rows = await queryAll(sql, args);
    return rows[0] || null;
  }

  async function execWrite(sql, args = []) {
    const [res] = await pipeline([{ sql, args }]);
    return res;
  }

  function randomHex(byteCount = 16) {
    const bytes = new Uint8Array(byteCount);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function sha256Hex(text) {
    const encoded = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function hashPassword(password) {
    const salt = randomHex(16);
    const digest = await sha256Hex(`${salt}:${password}`);
    return `sha256:${salt}:${digest}`;
  }

  async function verifyPassword(password, storedHash) {
    if (!storedHash) return false;
    const parts = String(storedHash).split(":");
    if (parts.length !== 3 || parts[0] !== "sha256") return false;
    const [, salt, expected] = parts;
    const actual = await sha256Hex(`${salt}:${password}`);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    return diff === 0;
  }

  const DEFAULT_CLUBS = [
    ["Coding Club", "Programming & Algorithms", "💻", "Weekly competitive programming, web dev sprints, and hackathons.", "Prof. Niharika Joshi", "Fridays · 3:30 PM", "CSE Seminar Hall"],
    ["Robotics & IoT Club", "Hardware & Innovation", "🤖", "Build autonomous bots, drones, and smart IoT prototypes.", "Dr. Sneha Deshmukh", "Wednesdays · 4:00 PM", "Block B Maker Lab"],
    ["Cultural Club", "Music, Dance & Drama", "🎵", "Campus cultural fests, theatre workshops, and music jam sessions.", "Prof. Divya Krishnan", "Thursdays · 4:00 PM", "Open Amphitheatre"],
    ["Sports Club", "Athletics & Team Sports", "🏆", "Cricket, badminton, basketball, chess, and inter-college tournaments.", "Mr. Harish Kumar", "Daily · 4:30 PM", "Campus Sports Complex"],
    ["AI & Data Science Guild", "Machine Learning", "🧠", "Study groups on Python, ML Kaggle challenges, and research papers.", "Dr. Rajesh Kulkarni", "Tuesdays · 3:45 PM", "Block B · B-302"],
    ["Photography & Media Club", "Creative Arts", "📷", "Campus storytelling, event photography, and video editing.", "Prof. Lakshmi Shetty", "Saturdays · 11:00 AM", "Media Studio"]
  ];

  const DEFAULT_CONTACTS = [
    { group_type: "emergency", title: "National Emergency (All-in-One)", subtitle: "24/7 Police, Fire & Ambulance Dispatch", phone: "112", email: "", location: "Pan-India Toll-Free", icon: "🚨" },
    { group_type: "emergency", title: "Medical Ambulance", subtitle: "24/7 Emergency Medical Transport", phone: "108", email: "", location: "Emergency EMS", icon: "🚑" },
    { group_type: "emergency", title: "Police Helpline", subtitle: "Immediate law enforcement assistance", phone: "100", email: "", location: "Kumbalgodu Police Station", icon: "🚓" },
    { group_type: "emergency", title: "Fire & Rescue", subtitle: "Fire safety & emergency rescue", phone: "101", email: "", location: "Fire & Emergency Services", icon: "🚒" },
    { group_type: "emergency", title: "Women's Safety Helpline", subtitle: "24/7 women safety & support", phone: "1091", email: "", location: "National Helpline", icon: "🟣" },
    { group_type: "emergency", title: "Anti-Ragging Helpline", subtitle: "Confidential 24/7 UGC student safety", phone: "1800-180-5522", email: "helpline@antiragging.in", location: "Dean Student Welfare", icon: "🆘" },
    { group_type: "emergency", title: "Cyber Crime Helpline", subtitle: "Report online fraud & cyber incidents", phone: "1930", email: "", location: "National Cyber Portal", icon: "🛡️" },
    { group_type: "emergency", title: "Campus Health Centre", subtitle: "First aid, resident nurse & doctor on duty", phone: "+91 80 2843 7190", email: "health@rrce.edu.in", location: "Ground Floor · Medical Wing", icon: "🏥" },
    { group_type: "emergency", title: "Campus Security Control Room", subtitle: "24/7 Main Gate & Hostel Security", phone: "+91 80 2843 7111", email: "security@rrce.edu.in", location: "Main Gate Security Cabin", icon: "👮" },
    { group_type: "emergency", title: "Hostel Chief Warden", subtitle: "After-hours hostel & student care", phone: "+91 98450 77889", email: "warden@rrce.edu.in", location: "Hostel Block Office", icon: "🏠" },
    { group_type: "administration", title: "Principal's Office", subtitle: "Academic governance & approvals (9:00 AM - 4:30 PM)", phone: "+91 80 2843 7124", email: "principal@rrce.edu.in", location: "Admin Block · 1st Floor", icon: "🏛️" },
    { group_type: "administration", title: "Admissions & ID Card Office", subtitle: "Admissions, student IDs & bonafide certificates", phone: "+91 80 2843 7125", email: "admissions@rrce.edu.in", location: "Admin Block · Counter 1", icon: "📝" },
    { group_type: "administration", title: "Examination Cell", subtitle: "Exam timetables, hall tickets, revaluation & results", phone: "+91 80 2843 7128", email: "examcell@rrce.edu.in", location: "Admin Block · 2nd Floor", icon: "📋" },
    { group_type: "administration", title: "Student Support & Scholarships", subtitle: "Mentoring, counseling & scholarship desk", phone: "+91 80 2843 7132", email: "support@rrce.edu.in", location: "Block A · Room A-102", icon: "💬" },
    { group_type: "administration", title: "Accounts & Fee Counter", subtitle: "Tuition receipts, challans & fee verification", phone: "+91 80 2843 7135", email: "accounts@rrce.edu.in", location: "Admin Block · Ground Floor", icon: "💳" },
    { group_type: "administration", title: "Central Library Desk", subtitle: "Smart ID activation, book lending & digital library", phone: "+91 80 2843 7140", email: "library@rrce.edu.in", location: "Library Block · Counter 2", icon: "📚" }
  ];

  const DEFAULT_RESOURCES = [
    { title: "NPTEL Engineering Courses", description: "IIT & IISc video lectures and notes for 1st-year engineering", url: "https://nptel.ac.in/", category: "Courses", icon: "📖" },
    { title: "Learn C Interactive", description: "Practice C syntax, pointers, and loops right in your browser", url: "https://www.learn-c.org/", category: "Programming", icon: "💻" },
    { title: "SWAYAM Portal", description: "Government of India online courses and credit transfers", url: "https://swayam.gov.in/", category: "Courses", icon: "🎓" },
    { title: "GeeksforGeeks DSA", description: "Step-by-step C, Python, and Data Structures tutorials", url: "https://www.geeksforgeeks.org/", category: "Programming", icon: "🧩" },
    { title: "MIT OpenCourseWare", description: "Calculus, Linear Algebra, and Physics reference lectures", url: "https://ocw.mit.edu/", category: "Reference", icon: "🌐" }
  ];

  async function ensureSchemaAndSeed() {
    if (schemaReadyPromise) return schemaReadyPromise;
    schemaReadyPromise = (async () => {
      await pipeline(SCHEMA_STATEMENTS);
      const counts = await pipeline([
        { sql: "SELECT COUNT(*) AS count FROM departments", args: [] },
        { sql: "SELECT COUNT(*) AS count FROM contacts", args: [] },
        { sql: "SELECT COUNT(*) AS count FROM clubs", args: [] },
        { sql: "SELECT COUNT(*) AS count FROM resources", args: [] }
      ]);
      const deptCount = counts[0].rows[0]?.count || 0;
      const contactCount = counts[1].rows[0]?.count || 0;
      const clubCount = counts[2].rows[0]?.count || 0;
      const resourceCount = counts[3].rows[0]?.count || 0;

      if (deptCount === 0) {
        await seedInitialData();
        return;
      }

      const backfill = [];
      if (clubCount === 0) {
        for (const c of DEFAULT_CLUBS) {
          backfill.push({
            sql: `INSERT OR IGNORE INTO clubs (name, category, icon, description, coordinator, meeting_schedule, venue) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: c
          });
        }
      }
      if (contactCount === 0) {
        for (const c of DEFAULT_CONTACTS) {
          backfill.push({
            sql: `INSERT INTO contacts (group_type, title, subtitle, phone, email, location, icon) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [c.group_type, c.title, c.subtitle, c.phone, c.email, c.location, c.icon]
          });
        }
      }
      if (resourceCount === 0) {
        for (const r of DEFAULT_RESOURCES) {
          backfill.push({
            sql: `INSERT INTO resources (title, description, url, category, icon) VALUES (?, ?, ?, ?, ?)`,
            args: [r.title, r.description, r.url, r.category, r.icon]
          });
        }
      }
      if (backfill.length > 0) {
        await pipeline(backfill);
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
    return schemaReadyPromise;
  }

  async function seedInitialData() {
    const departments = [
      ["CSE", "Computer Science Engineering", "💻", "Dr. Kavitha Rao", "Block A · 2nd Floor", 180, "Core computing, algorithms, software engineering, databases, and systems architecture."],
      ["AIML", "AIML", "🧠", "Dr. Rajesh Kulkarni", "Block B · 3rd Floor", 120, "Artificial Intelligence, Machine Learning, Neural Networks, and Data Science."],
      ["IOT", "IOT", "📡", "Dr. Sneha Deshmukh", "Block B · 2nd Floor", 60, "Internet of Things, Embedded Systems, Sensor Networks, and Smart Devices."],
      ["ECE", "Electronics and Communication", "🔌", "Dr. Arvind Nair", "Block C · 1st Floor", 120, "VLSI, Digital Signal Processing, Embedded Controllers, and Communication Systems."],
      ["ISE", "Information Science", "🌐", "Dr. Meenakshi Iyer", "Block A · 3rd Floor", 120, "Information systems, cloud computing, cybersecurity, and web technologies."],
      ["ME", "Mechanical Engineering", "⚙️", "Dr. Suresh Gowda", "Block D · Ground Floor", 120, "Thermodynamics, CAD/CAM, Robotics, Manufacturing, and Fluid Mechanics."],
      ["CE", "Civil Engineering", "🏗️", "Dr. Prakash Hegde", "Block E · 1st Floor", 60, "Structural Engineering, Surveying, Environmental Engineering, and Smart Infrastructure."]
    ];

    await pipeline(
      departments.map((d) => ({
        sql: `INSERT OR IGNORE INTO departments (code, name, icon, hod_name, building, intake, description) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: d
      }))
    );

    const deptRows = await queryAll("SELECT id, code FROM departments");
    const deptIds = Object.fromEntries(deptRows.map((r) => [r.code, r.id]));

    const studentPass = await hashPassword("student123");
    const adminPass = await hashPassword("admin123");

    await pipeline([
      {
        sql: `INSERT OR IGNORE INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, college, phone, role, password_hash)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: ["RRCE2026CSE001", "Aarav Sharma", "aarav.sharma@rrce.edu.in", deptIds.CSE, "First Year", 1, "A", "Rajarajeswari College of Engineering", "+91 98450 11223", "student", studentPass]
      },
      {
        sql: `INSERT OR IGNORE INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, college, phone, role, password_hash)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: ["RRCE2026AIML012", "Diya Nair", "diya.nair@rrce.edu.in", deptIds.AIML, "First Year", 2, "B", "Rajarajeswari College of Engineering", "+91 98450 33445", "student", studentPass]
      },
      {
        sql: `INSERT OR IGNORE INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, college, phone, role, password_hash)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: ["ADMIN001", "Prof. Campus Coordinator", "admin@rrce.edu.in", deptIds.CSE, "First Year", 1, "A", "Rajarajeswari College of Engineering", "+91 80 2843 7124", "admin", adminPass]
      }
    ]);

    const demoStudent = await queryOne("SELECT id FROM students WHERE admission_no = 'RRCE2026CSE001'");
    const demoStudentId = demoStudent.id;

    const facultyRows = [
      [deptIds.CSE, "Dr. Ananya Murthy", "Professor & First-Year Coordinator", "Problem Solving with C", "ananya.murthy@rrce.edu.in", "+91 98451 20101", "A-204", "Mon-Fri · 2:00 PM - 4:00 PM", "👩‍🏫"],
      [deptIds.CSE, "Prof. Karthik Subramanian", "Associate Professor", "Engineering Mathematics I & II", "karthik.s@rrce.edu.in", "+91 98451 20102", "A-108", "Mon, Wed, Fri · 11:00 AM - 1:00 PM", "👨‍🏫"],
      [deptIds.CSE, "Prof. Niharika Joshi", "Assistant Professor", "Web & Database Foundations", "niharika.j@rrce.edu.in", "+91 98451 20103", "A-210", "Tue, Thu · 3:00 PM - 4:30 PM", "👩‍💻"],
      [deptIds.AIML, "Dr. Rajesh Kulkarni", "Professor & HOD", "Intro to AI & Python", "rajesh.k@rrce.edu.in", "+91 98451 20201", "B-301", "Mon-Fri · 10:30 AM - 12:30 PM", "👨‍🏫"],
      [deptIds.AIML, "Prof. Divya Krishnan", "Assistant Professor", "Linear Algebra & Statistics", "divya.k@rrce.edu.in", "+91 98451 20202", "B-306", "Tue, Thu · 1:30 PM - 3:30 PM", "👩‍🏫"],
      [deptIds.IOT, "Dr. Sneha Deshmukh", "Professor & HOD", "IoT Sensors & Microcontrollers", "sneha.d@rrce.edu.in", "+91 98451 20301", "B-201", "Mon, Wed · 2:00 PM - 4:00 PM", "👩‍🔬"],
      [deptIds.IOT, "Prof. Vikram Bhat", "Assistant Professor", "Digital Logic Design", "vikram.b@rrce.edu.in", "+91 98451 20302", "B-205", "Thu, Fri · 11:00 AM - 1:00 PM", "👨‍🔧"],
      [deptIds.ECE, "Dr. Arvind Nair", "Professor & HOD", "Basic Electronics", "arvind.n@rrce.edu.in", "+91 98451 20401", "C-101", "Mon-Fri · 3:00 PM - 4:30 PM", "👨‍🏫"],
      [deptIds.ECE, "Prof. Shalini Verma", "Associate Professor", "Engineering Physics", "shalini.v@rrce.edu.in", "+91 98451 20402", "C-112", "Tue, Fri · 10:00 AM - 12:00 PM", "👩‍🔬"],
      [deptIds.ISE, "Dr. Meenakshi Iyer", "Professor & HOD", "Data Structures & Algorithms", "meenakshi.i@rrce.edu.in", "+91 98451 20501", "A-301", "Mon, Thu · 2:00 PM - 4:00 PM", "👩‍🏫"],
      [deptIds.ME, "Dr. Suresh Gowda", "Professor & HOD", "Elements of Mechanical Engg", "suresh.g@rrce.edu.in", "+91 98451 20601", "D-101", "Mon-Fri · 11:30 AM - 1:00 PM", "👨‍🔧"],
      [deptIds.ME, "Prof. Raghavendra Rao", "Associate Professor", "Engineering Graphics & CAD", "raghav.r@rrce.edu.in", "+91 98451 20602", "D-105", "Wed, Fri · 2:00 PM - 4:00 PM", "👨‍🏫"],
      [deptIds.CE, "Dr. Prakash Hegde", "Professor & HOD", "Engineering Mechanics", "prakash.h@rrce.edu.in", "+91 98451 20701", "E-101", "Tue, Thu · 11:00 AM - 1:00 PM", "👨‍🏫"],
      [deptIds.CE, "Prof. Lakshmi Shetty", "Assistant Professor", "Engineering Chemistry & Materials", "lakshmi.s@rrce.edu.in", "+91 98451 20702", "E-109", "Mon, Wed · 3:00 PM - 4:30 PM", "👩‍🔬"]
    ];

    await pipeline(
      facultyRows.map((f) => ({
        sql: `INSERT OR IGNORE INTO faculty (department_id, full_name, designation, subject, email, phone, office, office_hours, avatar_emoji)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: f
      }))
    );

    const allFac = await queryAll("SELECT id, department_id FROM faculty");
    const facultyByDept = {};
    for (const f of allFac) {
      if (!facultyByDept[f.department_id]) facultyByDept[f.department_id] = [];
      facultyByDept[f.department_id].push(f.id);
    }

    const timeSlots = {
      1: "09:00 - 09:55",
      2: "10:00 - 10:55",
      3: "11:15 - 12:10",
      4: "12:15 - 01:10",
      5: "02:00 - 02:55",
      6: "03:00 - 03:55"
    };
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const deptSubjects = {
      CSE: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24PHY12", "Applied Physics", "Lecture"], ["24CSE13", "Problem Solving with C", "Lecture"], ["24ELN14", "Basic Electronics", "Lecture"], ["24CPL15", "C Programming Lab", "Lab"], ["24ENG16", "Technical Communication", "Tutorial"]],
        2: [["24MAT21", "Engineering Mathematics II", "Lecture"], ["24CHE22", "Engineering Chemistry", "Lecture"], ["24CSE23", "Data Structures & SQL", "Lecture"], ["24CAD24", "Computer Aided Drawing", "Lab"], ["24PYT25", "Python Programming", "Lecture"], ["24IDT26", "Innovation & Design Thinking", "Activity"]]
      },
      AIML: {
        1: [["24MAT11", "Linear Algebra & Calculus", "Lecture"], ["24PHY12", "Quantum & Optics Physics", "Lecture"], ["24AML13", "Python & C Foundations", "Lecture"], ["24ELN14", "Digital Electronics", "Lecture"], ["24AML15", "AI Coding Lab", "Lab"], ["24ENG16", "Professional English", "Tutorial"]],
        2: [["24MAT21", "Probability & Statistics", "Lecture"], ["24CHE22", "Applied Chemistry", "Lecture"], ["24AML23", "Data Structures for AI", "Lecture"], ["24AML24", "Data Science Workshop", "Lab"], ["24IOT25", "Smart Computing Basics", "Lecture"], ["24IDT26", "Design Thinking Studio", "Activity"]]
      },
      IOT: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24PHY12", "Semiconductor Physics", "Lecture"], ["24IOT13", "Embedded C Programming", "Lecture"], ["24ELN14", "Analog & Digital Circuits", "Lecture"], ["24IOT15", "Sensors & Arduino Lab", "Lab"], ["24ENG16", "Technical Writing", "Tutorial"]],
        2: [["24MAT21", "Engineering Mathematics II", "Lecture"], ["24CHE22", "Materials Chemistry", "Lecture"], ["24IOT23", "Microcontrollers & IoT", "Lecture"], ["24IOT24", "IoT Prototyping Lab", "Lab"], ["24CSE25", "Database Basics", "Lecture"], ["24IDT26", "Maker Space Project", "Activity"]]
      },
      ECE: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24PHY12", "Engineering Physics", "Lecture"], ["24ECE13", "Basic Electronics & Circuits", "Lecture"], ["24CSE14", "C Programming", "Lecture"], ["24ECL15", "Electronics Lab", "Lab"], ["24ENG16", "Communication Skills", "Tutorial"]],
        2: [["24MAT21", "Differential Equations", "Lecture"], ["24CHE22", "Engineering Chemistry", "Lecture"], ["24ECE23", "Network Analysis", "Lecture"], ["24ECL24", "Analog Circuits Lab", "Lab"], ["24ECE25", "Digital System Design", "Lecture"], ["24IDT26", "Robotics & Innovation", "Activity"]]
      },
      ISE: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24PHY12", "Engineering Physics", "Lecture"], ["24ISE13", "Programming in C", "Lecture"], ["24ISE14", "Web Foundations", "Lecture"], ["24ISL15", "Web & C Lab", "Lab"], ["24ENG16", "Communication Lab", "Tutorial"]],
        2: [["24MAT21", "Discrete Mathematics", "Lecture"], ["24CHE22", "Engineering Chemistry", "Lecture"], ["24ISE23", "Data Structures", "Lecture"], ["24ISL24", "Database Systems Lab", "Lab"], ["24ISE25", "Python & Automation", "Lecture"], ["24IDT26", "Agile Mini Project", "Activity"]]
      },
      ME: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24PHY12", "Applied Physics", "Lecture"], ["24ME13", "Elements of Mechanical Engg", "Lecture"], ["24CAD14", "Engineering Graphics", "Lab"], ["24CSE15", "C Programming Basics", "Lecture"], ["24ME16", "Workshop Practice", "Lab"]],
        2: [["24MAT21", "Engineering Mathematics II", "Lecture"], ["24CHE22", "Engineering Chemistry", "Lecture"], ["24ME23", "Engineering Mechanics", "Lecture"], ["24ME24", "CAD Modeling Lab", "Lab"], ["24ME25", "Thermodynamics Intro", "Lecture"], ["24IDT26", "Product Design Studio", "Activity"]]
      },
      CE: {
        1: [["24MAT11", "Engineering Mathematics I", "Lecture"], ["24CHE12", "Engineering Chemistry", "Lecture"], ["24CE13", "Engineering Mechanics", "Lecture"], ["24CE14", "Surveying Fundamentals", "Lecture"], ["24CEL15", "Materials Testing Lab", "Lab"], ["24ENG16", "Technical Communication", "Tutorial"]],
        2: [["24MAT21", "Engineering Mathematics II", "Lecture"], ["24PHY22", "Engineering Physics", "Lecture"], ["24CE23", "Building Materials & Construction", "Lecture"], ["24CEL24", "AutoCAD Civil Lab", "Lab"], ["24CE25", "Environmental Studies", "Lecture"], ["24IDT26", "Sustainable Design", "Activity"]]
      }
    };

    const slotStmts = [];
    for (const [code, deptId] of Object.entries(deptIds)) {
      const fList = facultyByDept[deptId] || [];
      for (const sem of [1, 2]) {
        const subjects = deptSubjects[code][sem];
        for (const section of ["A", "B", "C"]) {
          const secOffset = section === "A" ? 0 : section === "B" ? 1 : 2;
          days.forEach((day, dIdx) => {
            const count = day === "Saturday" ? 4 : 6;
            for (let p = 1; p <= count; p++) {
              const subj = subjects[(dIdx + p + secOffset) % subjects.length];
              const facId = fList.length ? fList[(dIdx + p) % fList.length] : null;
              const room = subj[2] === "Lab"
                ? `${code}-LAB-${section}`
                : `${code[0]}-${sem}0${section === "A" ? 1 : section === "B" ? 2 : 3}`;
              slotStmts.push({
                sql: `INSERT OR IGNORE INTO timetable_slots (department_id, semester, section, day_of_week, period_no, time_slot, subject_code, subject_name, faculty_id, room, slot_type)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                args: [deptId, sem, section, day, p, timeSlots[p], subj[0], subj[1], facId, room, subj[2]]
              });
            }
          });
        }
      }
    }

    for (let i = 0; i < slotStmts.length; i += 200) {
      await pipeline(slotStmts.slice(i, i + 200));
    }

    await pipeline([
      {
        sql: `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)`,
        args: ["Academic", "First-Year Semester 1 Timetables Published", "Updated Section A, B, and C class timetables are live. Check lab room allocations before Monday morning.", null, 1, "Academic Office"]
      },
      {
        sql: `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)`,
        args: ["Students", "Central Library Smart ID Activation", "Freshmen can activate library borrowing privileges at Counter 2 between 9:30 AM and 4:30 PM with their admission receipt.", null, 1, "Central Library"]
      },
      {
        sql: `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)`,
        args: ["Events", "Freshers Tech Orientation & Coding Bootcamp", "Join the Coding Club and Robotics Club induction this Friday at 2:30 PM in the Main Auditorium.", deptIds.CSE, 0, "Student Council"]
      },
      {
        sql: `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)`,
        args: ["Exams", "Internal Assessment I Schedule Notice", "First internal assessment starts in Week 6. Syllabus covers Modules 1 and 2 across all core subjects.", null, 0, "Examination Cell"]
      },
      ...DEFAULT_CLUBS.map((c) => ({
        sql: `INSERT OR IGNORE INTO clubs (name, category, icon, description, coordinator, meeting_schedule, venue) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: c
      }))
    ]);

    const clubs = await queryAll("SELECT id, name FROM clubs");
    const clubMap = Object.fromEntries(clubs.map((c) => [c.name, c.id]));

    await pipeline([
      { sql: `INSERT OR IGNORE INTO club_memberships (student_id, club_id) VALUES (?, ?)`, args: [demoStudentId, clubMap["Coding Club"]] },
      { sql: `INSERT OR IGNORE INTO club_memberships (student_id, club_id) VALUES (?, ?)`, args: [demoStudentId, clubMap["Robotics & IoT Club"]] },
      { sql: `INSERT INTO study_tasks (student_id, title, subject, due_date, priority, is_completed) VALUES (?, ?, ?, ?, ?, ?)`, args: [demoStudentId, "Complete C Loops & Arrays Lab Sheet", "Problem Solving with C", "2026-12-07", "High", 0] },
      { sql: `INSERT INTO study_tasks (student_id, title, subject, due_date, priority, is_completed) VALUES (?, ?, ?, ?, ?, ?)`, args: [demoStudentId, "Revise Matrix Eigenvalues (Module 1)", "Engineering Mathematics I", "2026-12-09", "Medium", 0] },
      { sql: `INSERT INTO study_tasks (student_id, title, subject, due_date, priority, is_completed) VALUES (?, ?, ?, ?, ?, ?)`, args: [demoStudentId, "Activate Central Library ID Card", "Campus Onboarding", "2026-12-05", "Low", 1] },
      { sql: `INSERT OR IGNORE INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`, args: [demoStudentId, 1, 1] },
      { sql: `INSERT OR IGNORE INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`, args: [demoStudentId, 2, 1] },
      { sql: `INSERT OR IGNORE INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`, args: [demoStudentId, 3, 0] },
      { sql: `INSERT OR IGNORE INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`, args: [demoStudentId, 4, 0] },
      { sql: `INSERT OR IGNORE INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`, args: [demoStudentId, 5, 0] },
      ...DEFAULT_CONTACTS.map((c) => ({
        sql: `INSERT INTO contacts (group_type, title, subtitle, phone, email, location, icon) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [c.group_type, c.title, c.subtitle, c.phone, c.email, c.location, c.icon]
      })),
      ...DEFAULT_RESOURCES.map((r) => ({
        sql: `INSERT INTO resources (title, description, url, category, icon) VALUES (?, ?, ?, ?, ?)`,
        args: [r.title, r.description, r.url, r.category, r.icon]
      }))
    ]);
  }

  async function getCurrentUser() {
    const storage = getStorage();
    const token = storage ? storage.getItem(SESSION_STORAGE_KEY) : null;
    if (!token) return null;

    const row = await queryOne(
      `SELECT s.expires_at, st.id, st.admission_no, st.full_name, st.email, st.department_id,
              st.academic_year, st.semester, st.section, st.college, st.phone, st.role,
              d.code AS department_code, d.name AS department_name
       FROM sessions s
       JOIN students st ON st.id = s.student_id
       JOIN departments d ON d.id = st.department_id
       WHERE s.token = ?`,
      [token]
    );
    if (!row) {
      if (storage) storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await execWrite("DELETE FROM sessions WHERE token = ?", [token]);
      if (storage) storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    const { expires_at: _e, ...user } = row;
    return user;
  }

  async function requireUser() {
    const user = await getCurrentUser();
    if (!user) throw new Error("Please sign in to perform this action.");
    return user;
  }

  async function requireAdmin() {
    const user = await requireUser();
    if (user.role !== "admin") throw new Error("Administrator privileges required.");
    return user;
  }

  async function getBootstrap() {
    await ensureSchemaAndSeed();
    const user = await getCurrentUser();
    const userId = user ? user.id : -1;

    const queries = [
      {
        sql: `SELECT d.*,
                (SELECT COUNT(*) FROM faculty f WHERE f.department_id = d.id) AS faculty_count,
                (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id AND s.role = 'student') AS student_count
              FROM departments d ORDER BY d.id ASC`,
        args: []
      },
      {
        sql: `SELECT f.*, d.code AS department_code, d.name AS department_name
              FROM faculty f JOIN departments d ON d.id = f.department_id
              ORDER BY d.id ASC, f.id ASC`,
        args: []
      },
      {
        sql: `SELECT u.*, d.code AS department_code, d.name AS department_name
              FROM updates u LEFT JOIN departments d ON d.id = u.department_id
              ORDER BY u.is_pinned DESC, u.created_at DESC, u.id DESC`,
        args: []
      },
      {
        sql: `SELECT c.*,
                (SELECT COUNT(*) FROM club_memberships cm WHERE cm.club_id = c.id) AS member_count,
                EXISTS(SELECT 1 FROM club_memberships cm WHERE cm.club_id = c.id AND cm.student_id = ?) AS is_member
              FROM clubs c ORDER BY c.id ASC`,
        args: [userId]
      },
      { sql: "SELECT * FROM contacts ORDER BY id ASC", args: [] },
      { sql: "SELECT * FROM resources ORDER BY id ASC", args: [] },
      {
        sql: `SELECT
                (SELECT COUNT(*) FROM departments) AS departments,
                (SELECT COUNT(*) FROM faculty) AS faculty,
                (SELECT COUNT(*) FROM clubs) AS clubs,
                (SELECT COUNT(*) FROM timetable_slots) AS timetable_slots`,
        args: []
      }
    ];

    if (user) {
      queries.push({ sql: "SELECT * FROM study_tasks WHERE student_id = ? ORDER BY is_completed ASC, id DESC", args: [user.id] });
      queries.push({ sql: "SELECT step_no, completed FROM guide_progress WHERE student_id = ? ORDER BY step_no ASC", args: [user.id] });
    }

    const res = await pipeline(queries);
    return {
      user,
      departments: res[0].rows,
      faculty: res[1].rows,
      updates: res[2].rows,
      clubs: res[3].rows.map((c) => ({ ...c, is_member: Boolean(c.is_member) })),
      contacts: res[4].rows,
      resources: res[5].rows,
      counts: res[6].rows[0],
      tasks: user ? res[7].rows : [],
      guideProgress: user ? res[8].rows : []
    };
  }

  async function login(admissionNo, password) {
    await ensureSchemaAndSeed();
    const cleanAdm = String(admissionNo || "").trim().toUpperCase();
    const student = await queryOne(
      `SELECT st.*, d.code AS department_code, d.name AS department_name
       FROM students st JOIN departments d ON d.id = st.department_id
       WHERE UPPER(st.admission_no) = ?`,
      [cleanAdm]
    );
    if (!student || !(await verifyPassword(password, student.password_hash))) {
      throw new Error("Invalid admission number or password.");
    }
    const token = randomHex(24);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await execWrite("INSERT INTO sessions (token, student_id, expires_at) VALUES (?, ?, ?)", [token, student.id, expiresAt]);
    const storage = getStorage();
    if (storage) storage.setItem(SESSION_STORAGE_KEY, token);
    const { password_hash: _p, ...safe } = student;
    return safe;
  }

  async function register(payload) {
    await ensureSchemaAndSeed();
    const admissionNo = String(payload.admission_no || "").trim().toUpperCase();
    const fullName = String(payload.full_name || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const departmentId = Number(payload.department_id);
    const academicYear = String(payload.academic_year || "First Year").trim();
    const semester = Number(payload.semester || 1);
    const section = String(payload.section || "A").trim().toUpperCase();
    const phone = String(payload.phone || "").trim();
    const password = String(payload.password || "");

    if (!admissionNo || !fullName || !email || !Number.isInteger(departmentId)) {
      throw new Error("Admission number, full name, email, and department are required.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters long.");
    }

    const existing = await queryOne(
      "SELECT id FROM students WHERE UPPER(admission_no) = ? OR LOWER(email) = ?",
      [admissionNo, email]
    );
    if (existing) {
      throw new Error("A student with this admission number or email already exists.");
    }

    const passHash = await hashPassword(password);
    const ins = await execWrite(
      `INSERT INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, phone, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [admissionNo, fullName, email, departmentId, academicYear, semester, section, phone, passHash]
    );

    const newId = ins.lastInsertRowid;
    const guideStmts = [1, 2, 3, 4, 5].map((step) => ({
      sql: "INSERT INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, 0)",
      args: [newId, step]
    }));
    const token = randomHex(24);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    guideStmts.push({
      sql: "INSERT INTO sessions (token, student_id, expires_at) VALUES (?, ?, ?)",
      args: [token, newId, expiresAt]
    });
    await pipeline(guideStmts);

    const storage = getStorage();
    if (storage) storage.setItem(SESSION_STORAGE_KEY, token);

    return getCurrentUser();
  }

  async function logout() {
    const storage = getStorage();
    const token = storage ? storage.getItem(SESSION_STORAGE_KEY) : null;
    if (token) {
      await execWrite("DELETE FROM sessions WHERE token = ?", [token]).catch(() => {});
      storage.removeItem(SESSION_STORAGE_KEY);
    }
  }

  async function updateProfile(payload) {
    const user = await requireUser();
    const fullName = String(payload.full_name || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const departmentId = Number(payload.department_id);
    const academicYear = String(payload.academic_year || "").trim();
    const semester = Number(payload.semester);
    const section = String(payload.section || "").trim().toUpperCase();
    const phone = String(payload.phone || "").trim();

    if (!fullName || !email || !Number.isInteger(departmentId)) {
      throw new Error("Full name, email, and department are required.");
    }

    const clash = await queryOne("SELECT id FROM students WHERE LOWER(email) = ? AND id != ?", [email, user.id]);
    if (clash) throw new Error("Email is already used by another account.");

    await execWrite(
      `UPDATE students
       SET full_name = ?, email = ?, department_id = ?, academic_year = ?, semester = ?, section = ?, phone = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [fullName, email, departmentId, academicYear, semester, section, phone, user.id]
    );
    return getCurrentUser();
  }

  async function changePassword(currentPassword, newPassword) {
    const user = await requireUser();
    if (!currentPassword || String(newPassword || "").length < 6) {
      throw new Error("Current password and a new password (min 6 chars) are required.");
    }
    const row = await queryOne("SELECT password_hash FROM students WHERE id = ?", [user.id]);
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      throw new Error("Current password is incorrect.");
    }
    const nextHash = await hashPassword(newPassword);
    await execWrite("UPDATE students SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", [nextHash, user.id]);
    return { ok: true };
  }

  async function getTimetable(deptId, semester, section) {
    await ensureSchemaAndSeed();
    return queryAll(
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
         t.period_no ASC`,
      [Number(deptId), Number(semester), String(section).toUpperCase()]
    );
  }

  async function upsertTimetableSlot(payload) {
    await requireAdmin();
    await execWrite(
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
         slot_type = excluded.slot_type`,
      [
        Number(payload.department_id),
        Number(payload.semester),
        String(payload.section).toUpperCase(),
        payload.day_of_week,
        Number(payload.period_no),
        payload.time_slot,
        String(payload.subject_code).trim().toUpperCase(),
        String(payload.subject_name).trim(),
        payload.faculty_id ? Number(payload.faculty_id) : null,
        String(payload.room).trim(),
        payload.slot_type
      ]
    );
  }

  async function deleteTimetableSlot(id) {
    await requireAdmin();
    await execWrite("DELETE FROM timetable_slots WHERE id = ?", [Number(id)]);
  }

  function normalizeDepartmentPayload(payload) {
    const code = String(payload.code || "").trim().toUpperCase();
    const name = String(payload.name || "").trim();
    const icon = String(payload.icon || "🏛️").trim();
    const hodName = String(payload.hod_name || "").trim();
    const building = String(payload.building || "").trim();
    const intake = Number(payload.intake || 60);
    const description = String(payload.description || "").trim();
    if (!code || !name || !hodName || !building || !description || !Number.isFinite(intake) || intake <= 0) {
      throw new Error("All department fields are required.");
    }
    return { code, name, icon, hodName, building, intake, description };
  }

  async function createDepartment(payload) {
    await requireAdmin();
    const d = normalizeDepartmentPayload(payload);
    const exists = await queryOne("SELECT id FROM departments WHERE UPPER(code) = ? OR LOWER(name) = ?", [d.code, d.name.toLowerCase()]);
    if (exists) throw new Error("Department code or name already exists.");
    await execWrite(
      `INSERT INTO departments (code, name, icon, hod_name, building, intake, description) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [d.code, d.name, d.icon, d.hodName, d.building, d.intake, d.description]
    );
  }

  async function updateDepartment(id, payload) {
    await requireAdmin();
    const deptId = Number(id);
    if (!Number.isInteger(deptId) || deptId <= 0) throw new Error("Invalid department ID.");
    const existing = await queryOne("SELECT id FROM departments WHERE id = ?", [deptId]);
    if (!existing) throw new Error("Department not found.");
    const d = normalizeDepartmentPayload(payload);
    const clash = await queryOne(
      "SELECT id FROM departments WHERE (UPPER(code) = ? OR LOWER(name) = ?) AND id != ?",
      [d.code, d.name.toLowerCase(), deptId]
    );
    if (clash) throw new Error("Department code or name already exists.");
    await execWrite(
      `UPDATE departments SET code = ?, name = ?, icon = ?, hod_name = ?, building = ?, intake = ?, description = ? WHERE id = ?`,
      [d.code, d.name, d.icon, d.hodName, d.building, d.intake, d.description, deptId]
    );
    return queryOne("SELECT * FROM departments WHERE id = ?", [deptId]);
  }

  function normalizeFacultyPayload(payload) {
    const departmentId = Number(payload.department_id);
    const fullName = String(payload.full_name || "").trim();
    const designation = String(payload.designation || "").trim();
    const subject = String(payload.subject || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const phone = String(payload.phone || "").trim();
    const office = String(payload.office || "").trim();
    const officeHours = String(payload.office_hours || "").trim();
    const avatarEmoji = String(payload.avatar_emoji || "👨‍🏫").trim();
    if (!Number.isInteger(departmentId) || !fullName || !designation || !subject || !email || !phone || !office || !officeHours) {
      throw new Error("All faculty fields are required.");
    }
    return { departmentId, fullName, designation, subject, email, phone, office, officeHours, avatarEmoji };
  }

  async function createFaculty(payload) {
    await requireAdmin();
    const f = normalizeFacultyPayload(payload);
    const clash = await queryOne("SELECT id FROM faculty WHERE LOWER(email) = ?", [f.email]);
    if (clash) throw new Error("A faculty member with this email already exists.");
    await execWrite(
      `INSERT INTO faculty (department_id, full_name, designation, subject, email, phone, office, office_hours, avatar_emoji)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [f.departmentId, f.fullName, f.designation, f.subject, f.email, f.phone, f.office, f.officeHours, f.avatarEmoji]
    );
  }

  async function updateFaculty(id, payload) {
    await requireAdmin();
    const facId = Number(id);
    if (!Number.isInteger(facId) || facId <= 0) throw new Error("Invalid faculty ID.");
    const existing = await queryOne("SELECT id FROM faculty WHERE id = ?", [facId]);
    if (!existing) throw new Error("Faculty member not found.");
    const f = normalizeFacultyPayload(payload);
    const clash = await queryOne("SELECT id FROM faculty WHERE LOWER(email) = ? AND id != ?", [f.email, facId]);
    if (clash) throw new Error("A faculty member with this email already exists.");
    await execWrite(
      `UPDATE faculty
       SET department_id = ?, full_name = ?, designation = ?, subject = ?, email = ?, phone = ?, office = ?, office_hours = ?, avatar_emoji = ?
       WHERE id = ?`,
      [f.departmentId, f.fullName, f.designation, f.subject, f.email, f.phone, f.office, f.officeHours, f.avatarEmoji, facId]
    );
    return queryOne("SELECT * FROM faculty WHERE id = ?", [facId]);
  }

  async function deleteFaculty(id) {
    await requireAdmin();
    await execWrite("DELETE FROM faculty WHERE id = ?", [Number(id)]);
  }

  async function createUpdate(payload) {
    const user = await requireAdmin();
    const title = String(payload.title || "").trim();
    const content = String(payload.content || "").trim();
    if (!title || !content) throw new Error("Title and message are required.");
    await execWrite(
      `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        payload.category,
        title,
        content,
        payload.department_id ? Number(payload.department_id) : null,
        payload.is_pinned ? 1 : 0,
        user.full_name
      ]
    );
  }

  async function updateUpdate(id, payload) {
    await requireAdmin();
    const updateId = Number(id);
    if (!Number.isInteger(updateId) || updateId <= 0) throw new Error("Invalid notice ID.");
    const title = String(payload.title || "").trim();
    const content = String(payload.content || "").trim();
    if (!title || !content) throw new Error("Title and message are required.");
    await execWrite(
      `UPDATE updates SET category = ?, title = ?, content = ?, department_id = ?, is_pinned = ? WHERE id = ?`,
      [payload.category, title, content, payload.department_id ? Number(payload.department_id) : null, payload.is_pinned ? 1 : 0, updateId]
    );
    return queryOne("SELECT * FROM updates WHERE id = ?", [updateId]);
  }

  async function deleteUpdate(id) {
    await requireAdmin();
    await execWrite("DELETE FROM updates WHERE id = ?", [Number(id)]);
  }

  function normalizeClubPayload(payload) {
    const name = String(payload.name || "").trim();
    const category = String(payload.category || "").trim();
    const icon = String(payload.icon || "🤝").trim();
    const description = String(payload.description || "").trim();
    const coordinator = String(payload.coordinator || "").trim();
    const meetingSchedule = String(payload.meeting_schedule || "").trim();
    const venue = String(payload.venue || "").trim();

    if (!name || !category || !description || !coordinator || !meetingSchedule || !venue) {
      throw new Error("All club and community fields are required.");
    }

    return { name, category, icon, description, coordinator, meetingSchedule, venue };
  }

  async function createClub(payload) {
    await requireAdmin();
    const { name, category, icon, description, coordinator, meetingSchedule, venue } = normalizeClubPayload(payload);

    const exists = await queryOne("SELECT id FROM clubs WHERE LOWER(name) = ?", [name.toLowerCase()]);
    if (exists) {
      throw new Error("A club or community with this name already exists.");
    }

    const res = await execWrite(
      `INSERT INTO clubs (name, category, icon, description, coordinator, meeting_schedule, venue)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, category, icon, description, coordinator, meetingSchedule, venue]
    );
    return queryOne("SELECT *, 0 AS member_count, 0 AS is_member FROM clubs WHERE id = ?", [res.lastInsertRowid]);
  }

  async function updateClub(id, payload) {
    await requireAdmin();
    const clubId = Number(id);
    if (!Number.isInteger(clubId) || clubId <= 0) {
      throw new Error("Invalid club ID.");
    }

    const existing = await queryOne("SELECT id FROM clubs WHERE id = ?", [clubId]);
    if (!existing) {
      throw new Error("Club or community not found.");
    }

    const { name, category, icon, description, coordinator, meetingSchedule, venue } = normalizeClubPayload(payload);
    const clash = await queryOne("SELECT id FROM clubs WHERE LOWER(name) = ? AND id != ?", [name.toLowerCase(), clubId]);
    if (clash) {
      throw new Error("A club or community with this name already exists.");
    }

    await execWrite(
      `UPDATE clubs
       SET name = ?, category = ?, icon = ?, description = ?, coordinator = ?, meeting_schedule = ?, venue = ?
       WHERE id = ?`,
      [name, category, icon, description, coordinator, meetingSchedule, venue, clubId]
    );
    return queryOne(
      `SELECT c.*,
        (SELECT COUNT(*) FROM club_memberships cm WHERE cm.club_id = c.id) AS member_count,
        0 AS is_member
       FROM clubs c WHERE c.id = ?`,
      [clubId]
    );
  }

  async function deleteClub(id) {
    await requireAdmin();
    await execWrite("DELETE FROM clubs WHERE id = ?", [Number(id)]);
  }

  function normalizeContactPayload(payload) {
    const groupType = payload.group_type === "administration" ? "administration" : "emergency";
    const title = String(payload.title || "").trim();
    const subtitle = String(payload.subtitle || "").trim();
    const phone = String(payload.phone || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const location = String(payload.location || "").trim();
    const icon = String(payload.icon || (groupType === "emergency" ? "🚨" : "🏢")).trim();
    if (!title || !subtitle || !phone) {
      throw new Error("Title, description, and phone number are required.");
    }
    return { groupType, title, subtitle, phone, email, location, icon };
  }

  async function createContact(payload) {
    await requireAdmin();
    const c = normalizeContactPayload(payload);
    const res = await execWrite(
      `INSERT INTO contacts (group_type, title, subtitle, phone, email, location, icon)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [c.groupType, c.title, c.subtitle, c.phone, c.email, c.location, c.icon]
    );
    return queryOne("SELECT * FROM contacts WHERE id = ?", [res.lastInsertRowid]);
  }

  async function updateContact(id, payload) {
    await requireAdmin();
    const contactId = Number(id);
    if (!Number.isInteger(contactId) || contactId <= 0) throw new Error("Invalid contact ID.");
    const c = normalizeContactPayload(payload);
    await execWrite(
      `UPDATE contacts SET title = ?, subtitle = ?, phone = ?, email = ?, location = ?, icon = ? WHERE id = ?`,
      [c.title, c.subtitle, c.phone, c.email, c.location, c.icon, contactId]
    );
    return queryOne("SELECT * FROM contacts WHERE id = ?", [contactId]);
  }

  async function deleteContact(id) {
    await requireAdmin();
    await execWrite("DELETE FROM contacts WHERE id = ?", [Number(id)]);
  }

  async function updateStudentByAdmin(id, payload) {
    await requireAdmin();
    const studentId = Number(id);
    if (!Number.isInteger(studentId) || studentId <= 0) throw new Error("Invalid student ID.");
    const fullName = String(payload.full_name || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const departmentId = Number(payload.department_id);
    const academicYear = String(payload.academic_year || "First Year").trim();
    const semester = Number(payload.semester || 1);
    const section = String(payload.section || "A").trim().toUpperCase();
    const phone = String(payload.phone || "").trim();
    const role = payload.role === "admin" ? "admin" : "student";
    if (!fullName || !email || !Number.isInteger(departmentId)) {
      throw new Error("Full name, email, and department are required.");
    }
    const clash = await queryOne("SELECT id FROM students WHERE LOWER(email) = ? AND id != ?", [email, studentId]);
    if (clash) throw new Error("Email is already used by another account.");
    await execWrite(
      `UPDATE students
       SET full_name = ?, email = ?, department_id = ?, academic_year = ?, semester = ?, section = ?, phone = ?, role = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [fullName, email, departmentId, academicYear, semester, section, phone, role, studentId]
    );
    return queryOne(
      `SELECT st.id, st.admission_no, st.full_name, st.email, st.department_id, d.code AS department_code, d.name AS department_name,
              st.academic_year, st.semester, st.section, st.phone, st.role, st.created_at
       FROM students st JOIN departments d ON d.id = st.department_id WHERE st.id = ?`,
      [studentId]
    );
  }

  async function toggleClub(clubId) {
    const user = await requireUser();
    const id = Number(clubId);
    const existing = await queryOne("SELECT 1 AS found FROM club_memberships WHERE student_id = ? AND club_id = ?", [user.id, id]);
    let isMember;
    if (existing) {
      await execWrite("DELETE FROM club_memberships WHERE student_id = ? AND club_id = ?", [user.id, id]);
      isMember = false;
    } else {
      await execWrite("INSERT INTO club_memberships (student_id, club_id) VALUES (?, ?)", [user.id, id]);
      isMember = true;
    }
    const countRow = await queryOne("SELECT COUNT(*) AS member_count FROM club_memberships WHERE club_id = ?", [id]);
    return { club_id: id, is_member: isMember, member_count: countRow ? countRow.member_count : 0 };
  }

  async function createTask(payload) {
    const user = await requireUser();
    const title = String(payload.title || "").trim();
    if (!title) throw new Error("Task title is required.");
    const res = await execWrite(
      `INSERT INTO study_tasks (student_id, title, subject, due_date, priority) VALUES (?, ?, ?, ?, ?)`,
      [user.id, title, String(payload.subject || "General").trim(), String(payload.due_date || "").trim(), payload.priority || "Medium"]
    );
    return queryOne("SELECT * FROM study_tasks WHERE id = ?", [res.lastInsertRowid]);
  }

  async function updateTask(id, fields) {
    const user = await requireUser();
    await execWrite("UPDATE study_tasks SET is_completed = ? WHERE id = ? AND student_id = ?", [fields.is_completed ? 1 : 0, Number(id), user.id]);
    return queryOne("SELECT * FROM study_tasks WHERE id = ? AND student_id = ?", [Number(id), user.id]);
  }

  async function deleteTask(id) {
    const user = await requireUser();
    await execWrite("DELETE FROM study_tasks WHERE id = ? AND student_id = ?", [Number(id), user.id]);
  }

  async function setGuideStep(stepNo, completed) {
    const user = await requireUser();
    await execWrite(
      `INSERT INTO guide_progress (student_id, step_no, completed, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(student_id, step_no)
       DO UPDATE SET completed = excluded.completed, updated_at = datetime('now')`,
      [user.id, Number(stepNo), completed ? 1 : 0]
    );
    return queryAll("SELECT step_no, completed FROM guide_progress WHERE student_id = ? ORDER BY step_no ASC", [user.id]);
  }

  async function listStudents() {
    await requireAdmin();
    return queryAll(
      `SELECT st.id, st.admission_no, st.full_name, st.email, st.department_id, d.code AS department_code, d.name AS department_name,
              st.academic_year, st.semester, st.section, st.phone, st.role, st.created_at
       FROM students st JOIN departments d ON d.id = st.department_id ORDER BY st.id DESC`
    );
  }

  async function search(query) {
    const clean = String(query || "").trim().toLowerCase();
    if (!clean) return [];
    const like = `%${clean}%`;

    const res = await pipeline([
      { sql: "SELECT id, code, name, building, icon FROM departments WHERE LOWER(name) LIKE ? OR LOWER(code) LIKE ? OR LOWER(description) LIKE ? LIMIT 5", args: [like, like, like] },
      { sql: "SELECT f.full_name, f.subject, f.office, f.avatar_emoji, d.code FROM faculty f JOIN departments d ON d.id = f.department_id WHERE LOWER(f.full_name) LIKE ? OR LOWER(f.subject) LIKE ? OR LOWER(d.code) LIKE ? LIMIT 6", args: [like, like, like] },
      { sql: "SELECT title, category, content FROM updates WHERE LOWER(title) LIKE ? OR LOWER(content) LIKE ? LIMIT 5", args: [like, like] },
      { sql: "SELECT name, category, venue, icon FROM clubs WHERE LOWER(name) LIKE ? OR LOWER(description) LIKE ? LIMIT 5", args: [like, like] },
      { sql: "SELECT title, phone, group_type, icon FROM contacts WHERE LOWER(title) LIKE ? OR LOWER(subtitle) LIKE ? OR phone LIKE ? LIMIT 5", args: [like, like, like] }
    ]);

    return [
      ...res[0].rows.map((r) => ({ type: "Department", title: `${r.code} — ${r.name}`, subtitle: r.building, target: "#departments", icon: r.icon })),
      ...res[1].rows.map((r) => ({ type: "Faculty", title: r.full_name, subtitle: `${r.subject} · ${r.code} (${r.office})`, target: "#faculty", icon: r.avatar_emoji })),
      ...res[2].rows.map((r) => ({ type: "Update", title: r.title, subtitle: `${r.category} · ${r.content.slice(0, 60)}`, target: "#updates", icon: "📢" })),
      ...res[3].rows.map((r) => ({ type: "Club", title: r.name, subtitle: `${r.category} · ${r.venue}`, target: "#clubs", icon: r.icon })),
      ...res[4].rows.map((r) => ({ type: r.group_type === "emergency" ? "Emergency" : "Administration", title: r.title, subtitle: r.phone, target: r.group_type === "emergency" ? "#emergency" : "#administration", icon: r.icon }))
    ];
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function linkifyText(value) {
    const text = String(value ?? "");
    const urlRegex = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
    let result = "";
    let lastIndex = 0;

    for (const match of text.matchAll(urlRegex)) {
      const start = match.index;
      let rawUrl = match[0];
      let trailing = "";

      while (rawUrl.length > 0 && /[.,!?;:)\]]/.test(rawUrl[rawUrl.length - 1])) {
        const lastChar = rawUrl[rawUrl.length - 1];
        if (lastChar === ")" && (rawUrl.match(/\(/g) || []).length >= (rawUrl.match(/\)/g) || []).length) {
          break;
        }
        trailing = lastChar + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }

      if (!rawUrl || /^(?:https?:\/\/|www\.)$/i.test(rawUrl)) {
        continue;
      }

      result += escapeHtml(text.slice(lastIndex, start));
      const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      result += `<a class="inline-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rawUrl)}</a>${escapeHtml(trailing)}`;
      lastIndex = start + match[0].length;
    }

    result += escapeHtml(text.slice(lastIndex));
    return result;
  }

  return {
    DEFAULT_LIBSQL_URL,
    DEFAULT_CONTACTS,
    DEFAULT_RESOURCES,
    DEFAULT_CLUBS,
    escapeHtml,
    linkifyText,
    toHttpPipelineUrl,
    encodeArg,
    decodeCell,
    parseDotEnvText,
    resolveConfig,
    setRuntimeOverride,
    clearRuntimeOverride,
    pipeline,
    hashPassword,
    verifyPassword,
    ensureSchemaAndSeed,
    getBootstrap,
    login,
    register,
    logout,
    updateProfile,
    changePassword,
    getTimetable,
    upsertTimetableSlot,
    deleteTimetableSlot,
    createDepartment,
    updateDepartment,
    createFaculty,
    updateFaculty,
    deleteFaculty,
    createUpdate,
    updateUpdate,
    deleteUpdate,
    createClub,
    updateClub,
    deleteClub,
    createContact,
    updateContact,
    deleteContact,
    updateStudentByAdmin,
    toggleClub,
    createTask,
    updateTask,
    deleteTask,
    setGuideStep,
    listStudents,
    search
  };
});
