const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../server");

async function startTestServer() {
  const { server } = createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

async function reqJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await res.json();
  return { status: res.status, data, headers: res.headers };
}

test("database bootstrap, auth, profile, tasks, clubs, and admin CRUD", async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // 1. Health & seed verification
  const health = await reqJson(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.counts.departments, 7);
  assert.ok(health.data.counts.faculty >= 14);
  assert.ok(health.data.counts.timetable_slots > 100);

  // 2. Timetable query works publicly
  const tt = await reqJson(`${baseUrl}/api/timetables?department_id=1&semester=1&section=A`);
  assert.equal(tt.status, 200);
  assert.ok(tt.data.slots.length >= 30);

  // 3. Register new student & verify password hash is never exposed
  const reg = await reqJson(`${baseUrl}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({
      admission_no: "RRCE2026CSE099",
      full_name: "Priya Menon",
      email: "priya.menon@rrce.edu.in",
      department_id: 1,
      academic_year: "First Year",
      semester: 1,
      section: "A",
      phone: "+91 99001 11223",
      password: "mypassword1"
    })
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.admission_no, "RRCE2026CSE099");
  assert.equal(reg.data.user.password_hash, undefined);
  const studentAuth = { Authorization: `Bearer ${reg.data.token}` };

  // 4. Update student profile
  const profUpd = await reqJson(`${baseUrl}/api/profile`, {
    method: "PUT",
    headers: studentAuth,
    body: JSON.stringify({ full_name: "Priya K Menon", section: "B", semester: 2 })
  });
  assert.equal(profUpd.status, 200);
  assert.equal(profUpd.data.user.full_name, "Priya K Menon");
  assert.equal(profUpd.data.user.section, "B");

  // 5. Change password & verify login with new password
  const pwChange = await reqJson(`${baseUrl}/api/auth/change-password`, {
    method: "POST",
    headers: studentAuth,
    body: JSON.stringify({ current_password: "mypassword1", new_password: "newpassword2" })
  });
  assert.equal(pwChange.status, 200);

  const reLogin = await reqJson(`${baseUrl}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ admission_no: "RRCE2026CSE099", password: "newpassword2" })
  });
  assert.equal(reLogin.status, 200);

  // 6. Study tasks CRUD & guide progress
  const taskCreate = await reqJson(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: studentAuth,
    body: JSON.stringify({ title: "Practice SQL Joins", subject: "DBMS", priority: "High" })
  });
  assert.equal(taskCreate.status, 201);
  const taskId = taskCreate.data.task.id;

  const taskToggle = await reqJson(`${baseUrl}/api/tasks/${taskId}`, {
    method: "PATCH",
    headers: studentAuth,
    body: JSON.stringify({ is_completed: true })
  });
  assert.equal(taskToggle.status, 200);
  assert.equal(taskToggle.data.task.is_completed, 1);

  const taskDelete = await reqJson(`${baseUrl}/api/tasks/${taskId}`, {
    method: "DELETE",
    headers: studentAuth
  });
  assert.equal(taskDelete.status, 200);

  const guide = await reqJson(`${baseUrl}/api/guide-progress`, {
    method: "POST",
    headers: studentAuth,
    body: JSON.stringify({ step_no: 3, completed: true })
  });
  assert.equal(guide.status, 200);
  assert.equal(guide.data.guideProgress.find((g) => g.step_no === 3).completed, 1);

  // 7. Club membership toggle
  const clubJoin = await reqJson(`${baseUrl}/api/clubs/1/toggle`, {
    method: "POST",
    headers: studentAuth
  });
  assert.equal(clubJoin.status, 200);
  assert.equal(clubJoin.data.is_member, true);

  // 8. Student cannot access admin routes (403)
  const forbidden = await reqJson(`${baseUrl}/api/students`, { headers: studentAuth });
  assert.equal(forbidden.status, 403);

  // 9. Admin login & CRUD
  const adminLogin = await reqJson(`${baseUrl}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ admission_no: "ADMIN001", password: "admin123" })
  });
  assert.equal(adminLogin.status, 200);
  const adminAuth = { Authorization: `Bearer ${adminLogin.data.token}` };

  const notice = await reqJson(`${baseUrl}/api/updates`, {
    method: "POST",
    headers: adminAuth,
    body: JSON.stringify({ category: "Events", title: "Hackathon 2026", content: "Register by Friday.", is_pinned: true })
  });
  assert.equal(notice.status, 201);

  const search = await reqJson(`${baseUrl}/api/search?q=Hackathon`);
  assert.equal(search.status, 200);
  assert.ok(search.data.results.some((r) => r.title === "Hackathon 2026"));

  const studentsList = await reqJson(`${baseUrl}/api/students`, { headers: adminAuth });
  assert.equal(studentsList.status, 200);
  assert.ok(studentsList.data.students.length >= 4);
  assert.ok(studentsList.data.students.every((s) => s.password_hash === undefined));
});
