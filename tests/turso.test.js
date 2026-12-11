const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { parseDotEnv, buildEnvFile, buildPagesSite } = require("../scripts/build-env");
const PortalDB = require("../turso");

function installMockStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
  return store;
}

function installMockTursoFetch(expectedUrl, expectedToken) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");

  globalThis.fetch = async (url, init = {}) => {
    assert.equal(url, expectedUrl);
    assert.equal(init.headers.Authorization, `Bearer ${expectedToken}`);

    const body = JSON.parse(init.body);
    const results = [];

    for (const reqItem of body.requests) {
      if (reqItem.type === "close") {
        results.push({ type: "ok", response: { type: "close" } });
        continue;
      }
      const { sql, args = [] } = reqItem.stmt;
      const decodedArgs = args.map((a) => {
        if (a.type === "null") return null;
        if (a.type === "integer") return Number(a.value);
        if (a.type === "float") return Number(a.value);
        return a.value;
      });

      try {
        const stmt = db.prepare(sql);
        const isQuery = /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)/i.test(sql);
        if (isQuery) {
          const rowsObj = stmt.all(...decodedArgs);
          const colNames = stmt.columns().map((c) => c.name);
          const cols = colNames.map((name) => ({ name, decltype: null }));
          const rows = rowsObj.map((r) =>
            colNames.map((col) => {
              const v = r[col];
              if (v === null || v === undefined) return { type: "null", value: null };
              if (typeof v === "number") {
                return Number.isInteger(v)
                  ? { type: "integer", value: String(v) }
                  : { type: "float", value: v };
              }
              return { type: "text", value: String(v) };
            })
          );
          results.push({
            type: "ok",
            response: {
              type: "execute",
              result: { cols, rows, affected_row_count: 0, last_insert_rowid: null }
            }
          });
        } else {
          const info = stmt.run(...decodedArgs);
          results.push({
            type: "ok",
            response: {
              type: "execute",
              result: {
                cols: [],
                rows: [],
                affected_row_count: info.changes,
                last_insert_rowid: info.lastInsertRowid ? String(info.lastInsertRowid) : null
              }
            }
          });
        }
      } catch (err) {
        results.push({ type: "error", error: { message: err.message } });
      }
    }

    return {
      ok: true,
      status: 200,
      json: async () => ({ results })
    };
  };

  return db;
}

test("build-env parses .env, supports CI env vars, and stages _site for GitHub Pages", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "turso-env-"));
  const envFile = path.join(tmpDir, ".env");
  const outFile = path.join(tmpDir, "env.js");

  fs.writeFileSync(
    envFile,
    `# comment\nTURSO_DATABASE_URL="libsql://fr-sushantmnaik.aws-ap-south-1.turso.io"\nTURSO_AUTH_TOKEN=secret_tok_123\n`,
    "utf8"
  );

  const parsed = parseDotEnv(fs.readFileSync(envFile, "utf8"));
  assert.equal(parsed.TURSO_DATABASE_URL, "libsql://fr-sushantmnaik.aws-ap-south-1.turso.io");
  assert.equal(parsed.TURSO_AUTH_TOKEN, "secret_tok_123");

  buildEnvFile(envFile, outFile, {});
  const generated = fs.readFileSync(outFile, "utf8");
  assert.match(generated, /window\.__ENV__/);
  assert.match(generated, /secret_tok_123/);

  // Simulate GitHub Actions (no .env file, token passed via environment)
  const siteDir = path.join(tmpDir, "_site");
  const missingEnv = path.join(tmpDir, ".env.missing");
  buildPagesSite(path.resolve(__dirname, ".."), siteDir, missingEnv, {
    TURSO_DATABASE_URL: "libsql://fr-sushantmnaik.aws-ap-south-1.turso.io",
    TURSO_AUTH_TOKEN: "ci_secret_456"
  });
  assert.ok(fs.existsSync(path.join(siteDir, "index.html")));
  assert.ok(fs.existsSync(path.join(siteDir, "login.html")));
  assert.ok(fs.existsSync(path.join(siteDir, "profile.html")));
  assert.ok(fs.existsSync(path.join(siteDir, "auth.js")));
  assert.ok(fs.existsSync(path.join(siteDir, "profile.js")));
  assert.ok(fs.existsSync(path.join(siteDir, ".nojekyll")));
  assert.ok(fs.existsSync(path.join(siteDir, "turso.js")));
  assert.match(fs.readFileSync(path.join(siteDir, "env.js"), "utf8"), /ci_secret_456/);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Turso static client URL mapping, seeding, auth, tasks, clubs, and search", async (t) => {
  assert.equal(
    PortalDB.toHttpPipelineUrl("libsql://fr-sushantmnaik.aws-ap-south-1.turso.io"),
    "https://fr-sushantmnaik.aws-ap-south-1.turso.io/v2/pipeline"
  );

  installMockStorage();
  const db = installMockTursoFetch(
    "https://fr-sushantmnaik.aws-ap-south-1.turso.io/v2/pipeline",
    "test-token-abc"
  );
  t.after(() => db.close());

  PortalDB.setRuntimeOverride("libsql://fr-sushantmnaik.aws-ap-south-1.turso.io", "test-token-abc");

  const boot = await PortalDB.getBootstrap();
  assert.equal(boot.departments.length, 7);
  assert.equal(boot.faculty.length, 14);
  assert.equal(boot.clubs.length, 6);
  assert.ok(boot.counts.timetable_slots > 100);

  // Register & verify profile update
  const reg = await PortalDB.register({
    admission_no: "RRCE2026CSE077",
    full_name: "Meera Nair",
    email: "meera@rrce.edu.in",
    department_id: 1,
    academic_year: "First Year",
    semester: 1,
    section: "A",
    phone: "+91 90000 11111",
    password: "password123"
  });
  assert.equal(reg.admission_no, "RRCE2026CSE077");
  assert.equal(reg.password_hash, undefined);

  const updated = await PortalDB.updateProfile({
    full_name: "Meera K Nair",
    email: "meera@rrce.edu.in",
    department_id: 1,
    academic_year: "First Year",
    semester: 2,
    section: "B",
    phone: "+91 90000 22222"
  });
  assert.equal(updated.full_name, "Meera K Nair");
  assert.equal(updated.section, "B");

  // Tasks & guide progress
  const task = await PortalDB.createTask({ title: "Read DBMS Notes", subject: "SQL", priority: "High" });
  assert.equal(task.title, "Read DBMS Notes");
  const toggled = await PortalDB.updateTask(task.id, { is_completed: true });
  assert.equal(toggled.is_completed, 1);
  await PortalDB.deleteTask(task.id);

  const guide = await PortalDB.setGuideStep(3, true);
  assert.equal(guide.find((g) => g.step_no === 3).completed, 1);

  // Club toggle
  const clubToggle = await PortalDB.toggleClub(1);
  assert.equal(clubToggle.is_member, true);

  // Contacts seeded (Emergency + Administration)
  const emergencyContacts = boot.contacts.filter((c) => c.group_type === "emergency");
  const adminContacts = boot.contacts.filter((c) => c.group_type === "administration");
  assert.ok(emergencyContacts.length >= 10);
  assert.ok(adminContacts.length >= 6);

  // Student cannot create clubs or contacts
  await assert.rejects(
    () =>
      PortalDB.createClub({
        name: "Unauthorized Club",
        category: "Tech",
        description: "Test",
        coordinator: "Prof",
        meeting_schedule: "Fri",
        venue: "Hall"
      }),
    /Administrator privileges required/
  );

  // Timetable & Search
  const slots = await PortalDB.getTimetable(1, 1, "A");
  assert.ok(slots.length >= 30);

  const hits = await PortalDB.search("Coding");
  assert.ok(hits.some((h) => h.title === "Coding Club"));

  // Admin login, notice, club creation, and contact creation
  await PortalDB.logout();
  const admin = await PortalDB.login("ADMIN001", "admin123");
  assert.equal(admin.role, "admin");
  await PortalDB.createUpdate({ category: "Events", title: "Static Turso Launch", content: "Live on Turso!", is_pinned: true });

  const newClub = await PortalDB.createClub({
    name: "Open Source Community",
    category: "Software & Linux",
    icon: "🐧",
    description: "Contribute to open-source projects together.",
    coordinator: "Prof. Niharika Joshi",
    meeting_schedule: "Saturdays · 2:00 PM",
    venue: "CSE Lab 1"
  });
  assert.equal(newClub.name, "Open Source Community");

  // Student joins the newly created club
  await PortalDB.logout();
  await PortalDB.login("RRCE2026CSE077", "password123");
  const joinedNew = await PortalDB.toggleClub(newClub.id);
  assert.equal(joinedNew.is_member, true);
  assert.equal(joinedNew.member_count, 1);

  // Admin adds an emergency contact & administration office, then cleans up
  await PortalDB.logout();
  await PortalDB.login("ADMIN001", "admin123");
  const newEmergency = await PortalDB.createContact({
    group_type: "emergency",
    title: "Campus Transport Desk",
    subtitle: "Late bus & shuttle support",
    phone: "+91 80 2843 7199",
    location: "Transport Bay"
  });
  assert.equal(newEmergency.group_type, "emergency");

  const newAdminOffice = await PortalDB.createContact({
    group_type: "administration",
    title: "Training & Placement Cell",
    subtitle: "Internships & campus placements",
    phone: "+91 80 2843 7150",
    email: "placements@rrce.edu.in",
    location: "Block A · 4th Floor"
  });
  assert.equal(newAdminOffice.group_type, "administration");

  await PortalDB.logout();
  await PortalDB.login("ADMIN001", "admin123");
  const updatedClub = await PortalDB.updateClub(newClub.id, {
    name: "Open Source & Linux Guild",
    category: "Systems & OSS",
    icon: "💻",
    description: "Contribute to open-source and Linux tooling.",
    coordinator: "Dr. Ananya Murthy",
    meeting_schedule: "Saturdays · 3:00 PM",
    venue: "CSE Seminar Hall"
  });
  assert.equal(updatedClub.name, "Open Source & Linux Guild");
  assert.equal(updatedClub.venue, "CSE Seminar Hall");
  assert.equal(updatedClub.member_count, 1);

  const boot2 = await PortalDB.getBootstrap();
  assert.ok(boot2.updates.some((u) => u.title === "Static Turso Launch"));
  assert.ok(boot2.clubs.some((c) => c.name === "Open Source & Linux Guild"));
  assert.ok(boot2.contacts.some((c) => c.title === "Campus Transport Desk"));
  assert.ok(boot2.contacts.some((c) => c.title === "Training & Placement Cell"));

  // Admin edit options across departments, faculty, notices, contacts, and students
  const firstDept = boot2.departments[0];
  const editedDept = await PortalDB.updateDepartment(firstDept.id, {
    code: firstDept.code,
    name: firstDept.name,
    icon: firstDept.icon,
    hod_name: "Dr. Kavitha R",
    building: firstDept.building,
    intake: 200,
    description: firstDept.description
  });
  assert.equal(editedDept.intake, 200);

  const firstFac = boot2.faculty[0];
  const editedFac = await PortalDB.updateFaculty(firstFac.id, {
    department_id: firstFac.department_id,
    full_name: firstFac.full_name,
    designation: firstFac.designation,
    subject: "C & Problem Solving",
    email: firstFac.email,
    phone: firstFac.phone,
    office: "A-209",
    office_hours: firstFac.office_hours,
    avatar_emoji: firstFac.avatar_emoji
  });
  assert.equal(editedFac.office, "A-209");

  const notice = boot2.updates.find((u) => u.title === "Static Turso Launch");
  const editedNotice = await PortalDB.updateUpdate(notice.id, {
    category: "Academic",
    title: "Static Turso Launch v2",
    content: "Updated announcement body.",
    is_pinned: false
  });
  assert.equal(editedNotice.title, "Static Turso Launch v2");

  const editedContact = await PortalDB.updateContact(newAdminOffice.id, {
    group_type: "administration",
    title: "Training & Placement Cell",
    subtitle: "Internships, mock interviews & placements",
    phone: "+91 80 2843 7155",
    email: "placements@rrce.edu.in",
    location: "Block A · 4th Floor",
    icon: "💼"
  });
  assert.equal(editedContact.phone, "+91 80 2843 7155");

  const students = await PortalDB.listStudents();
  const meera = students.find((s) => s.admission_no === "RRCE2026CSE077");
  const editedStudent = await PortalDB.updateStudentByAdmin(meera.id, {
    full_name: "Meera Nair (Updated)",
    email: meera.email,
    phone: meera.phone,
    department_id: meera.department_id,
    academic_year: "Second Year",
    semester: 3,
    section: "C",
    role: "student"
  });
  assert.equal(editedStudent.full_name, "Meera Nair (Updated)");
  assert.equal(editedStudent.section, "C");

  await PortalDB.deleteClub(newClub.id);
  await PortalDB.deleteContact(newEmergency.id);
  await PortalDB.deleteContact(newAdminOffice.id);
});

test("linkifyText converts http/https/www URLs safely without XSS", () => {
  const withUrl = PortalDB.linkifyText("Join Discord at https://discord.gg/rrce-club. Also see www.github.com/rrce!");
  assert.match(withUrl, /<a class="inline-link" href="https:\/\/discord\.gg\/rrce-club" target="_blank" rel="noopener noreferrer">https:\/\/discord\.gg\/rrce-club<\/a>\./);
  assert.match(withUrl, /<a class="inline-link" href="https:\/\/www\.github\.com\/rrce" target="_blank" rel="noopener noreferrer">www\.github\.com\/rrce<\/a>!/);

  const unsafe = PortalDB.linkifyText(`<script>alert(1)</script> javascript:alert(1)`);
  assert.doesNotMatch(unsafe, /<a\b/);
  assert.doesNotMatch(unsafe, /<script>/);
  assert.match(unsafe, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
