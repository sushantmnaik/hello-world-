const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const SCHEMA_PATH = path.join(__dirname, "schema.sql");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function seedDatabase(db) {
  const row = db.prepare("SELECT COUNT(*) AS count FROM departments").get();
  if (row.count > 0) return;

  db.exec("BEGIN");
  try {
    const insertDept = db.prepare(
      `INSERT INTO departments (code, name, icon, hod_name, building, intake, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const departments = [
      ["CSE", "Computer Science Engineering", "💻", "Dr. Kavitha Rao", "Block A · 2nd Floor", 180, "Core computing, algorithms, software engineering, databases, and systems architecture."],
      ["AIML", "AIML", "🧠", "Dr. Rajesh Kulkarni", "Block B · 3rd Floor", 120, "Artificial Intelligence, Machine Learning, Neural Networks, and Data Science."],
      ["IOT", "IOT", "📡", "Dr. Sneha Deshmukh", "Block B · 2nd Floor", 60, "Internet of Things, Embedded Systems, Sensor Networks, and Smart Devices."],
      ["ECE", "Electronics and Communication", "🔌", "Dr. Arvind Nair", "Block C · 1st Floor", 120, "VLSI, Digital Signal Processing, Embedded Controllers, and Communication Systems."],
      ["ISE", "Information Science", "🌐", "Dr. Meenakshi Iyer", "Block A · 3rd Floor", 120, "Information systems, cloud computing, cybersecurity, and web technologies."],
      ["ME", "Mechanical Engineering", "⚙️", "Dr. Suresh Gowda", "Block D · Ground Floor", 120, "Thermodynamics, CAD/CAM, Robotics, Manufacturing, and Fluid Mechanics."],
      ["CE", "Civil Engineering", "🏗️", "Dr. Prakash Hegde", "Block E · 1st Floor", 60, "Structural Engineering, Surveying, Environmental Engineering, and Smart Infrastructure."]
    ];

    const deptIds = {};
    for (const d of departments) {
      const res = insertDept.run(...d);
      deptIds[d[0]] = Number(res.lastInsertRowid);
    }

    const insertStudent = db.prepare(
      `INSERT INTO students (admission_no, full_name, email, department_id, academic_year, semester, section, college, phone, role, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const demoStudentRes = insertStudent.run(
      "RRCE2026CSE001",
      "Aarav Sharma",
      "aarav.sharma@rrce.edu.in",
      deptIds.CSE,
      "First Year",
      1,
      "A",
      "Rajarajeswari College of Engineering",
      "+91 98450 11223",
      "student",
      hashPassword("student123")
    );
    const demoStudentId = Number(demoStudentRes.lastInsertRowid);

    insertStudent.run(
      "RRCE2026AIML012",
      "Diya Nair",
      "diya.nair@rrce.edu.in",
      deptIds.AIML,
      "First Year",
      2,
      "B",
      "Rajarajeswari College of Engineering",
      "+91 98450 33445",
      "student",
      hashPassword("student123")
    );

    insertStudent.run(
      "ADMIN001",
      "Prof. Campus Coordinator",
      "admin@rrce.edu.in",
      deptIds.CSE,
      "First Year",
      1,
      "A",
      "Rajarajeswari College of Engineering",
      "+91 80 2843 7124",
      "admin",
      hashPassword("admin123")
    );

    const insertFaculty = db.prepare(
      `INSERT INTO faculty (department_id, full_name, designation, subject, email, phone, office, office_hours, avatar_emoji)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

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

    const facultyByDept = {};
    for (const f of facultyRows) {
      const res = insertFaculty.run(...f);
      const id = Number(res.lastInsertRowid);
      if (!facultyByDept[f[0]]) facultyByDept[f[0]] = [];
      facultyByDept[f[0]].push(id);
    }

    const timeSlots = {
      1: "09:00 - 09:55",
      2: "10:00 - 10:55",
      3: "11:15 - 12:10",
      4: "12:15 - 01:10",
      5: "02:00 - 02:55",
      6: "03:00 - 03:55"
    };

    const insertSlot = db.prepare(
      `INSERT INTO timetable_slots
       (department_id, semester, section, day_of_week, period_no, time_slot, subject_code, subject_name, faculty_id, room, slot_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const deptMeta = {
      CSE: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24PHY12", "Applied Physics", "Lecture"],
          ["24CSE13", "Problem Solving with C", "Lecture"],
          ["24ELN14", "Basic Electronics", "Lecture"],
          ["24CPL15", "C Programming Lab", "Lab"],
          ["24ENG16", "Technical Communication", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Engineering Mathematics II", "Lecture"],
          ["24CHE22", "Engineering Chemistry", "Lecture"],
          ["24CSE23", "Data Structures & SQL", "Lecture"],
          ["24CAD24", "Computer Aided Drawing", "Lab"],
          ["24PYT25", "Python Programming", "Lecture"],
          ["24IDT26", "Innovation & Design Thinking", "Activity"]
        ]
      },
      AIML: {
        sem1: [
          ["24MAT11", "Linear Algebra & Calculus", "Lecture"],
          ["24PHY12", "Quantum & Optics Physics", "Lecture"],
          ["24AML13", "Python & C Foundations", "Lecture"],
          ["24ELN14", "Digital Electronics", "Lecture"],
          ["24AML15", "AI Coding Lab", "Lab"],
          ["24ENG16", "Professional English", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Probability & Statistics", "Lecture"],
          ["24CHE22", "Applied Chemistry", "Lecture"],
          ["24AML23", "Data Structures for AI", "Lecture"],
          ["24AML24", "Data Science Workshop", "Lab"],
          ["24IOT25", "Smart Computing Basics", "Lecture"],
          ["24IDT26", "Design Thinking Studio", "Activity"]
        ]
      },
      IOT: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24PHY12", "Semiconductor Physics", "Lecture"],
          ["24IOT13", "Embedded C Programming", "Lecture"],
          ["24ELN14", "Analog & Digital Circuits", "Lecture"],
          ["24IOT15", "Sensors & Arduino Lab", "Lab"],
          ["24ENG16", "Technical Writing", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Engineering Mathematics II", "Lecture"],
          ["24CHE22", "Materials Chemistry", "Lecture"],
          ["24IOT23", "Microcontrollers & IoT", "Lecture"],
          ["24IOT24", "IoT Prototyping Lab", "Lab"],
          ["24CSE25", "Database Basics", "Lecture"],
          ["24IDT26", "Maker Space Project", "Activity"]
        ]
      },
      ECE: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24PHY12", "Engineering Physics", "Lecture"],
          ["24ECE13", "Basic Electronics & Circuits", "Lecture"],
          ["24CSE14", "C Programming", "Lecture"],
          ["24ECL15", "Electronics Lab", "Lab"],
          ["24ENG16", "Communication Skills", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Differential Equations", "Lecture"],
          ["24CHE22", "Engineering Chemistry", "Lecture"],
          ["24ECE23", "Network Analysis", "Lecture"],
          ["24ECL24", "Analog Circuits Lab", "Lab"],
          ["24ECE25", "Digital System Design", "Lecture"],
          ["24IDT26", "Robotics & Innovation", "Activity"]
        ]
      },
      ISE: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24PHY12", "Engineering Physics", "Lecture"],
          ["24ISE13", "Programming in C", "Lecture"],
          ["24ISE14", "Web Foundations", "Lecture"],
          ["24ISL15", "Web & C Lab", "Lab"],
          ["24ENG16", "Communication Lab", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Discrete Mathematics", "Lecture"],
          ["24CHE22", "Engineering Chemistry", "Lecture"],
          ["24ISE23", "Data Structures", "Lecture"],
          ["24ISL24", "Database Systems Lab", "Lab"],
          ["24ISE25", "Python & Automation", "Lecture"],
          ["24IDT26", "Agile Mini Project", "Activity"]
        ]
      },
      ME: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24PHY12", "Applied Physics", "Lecture"],
          ["24ME13", "Elements of Mechanical Engg", "Lecture"],
          ["24CAD14", "Engineering Graphics", "Lab"],
          ["24CSE15", "C Programming Basics", "Lecture"],
          ["24ME16", "Workshop Practice", "Lab"]
        ],
        sem2: [
          ["24MAT21", "Engineering Mathematics II", "Lecture"],
          ["24CHE22", "Engineering Chemistry", "Lecture"],
          ["24ME23", "Engineering Mechanics", "Lecture"],
          ["24ME24", "CAD Modeling Lab", "Lab"],
          ["24ME25", "Thermodynamics Intro", "Lecture"],
          ["24IDT26", "Product Design Studio", "Activity"]
        ]
      },
      CE: {
        sem1: [
          ["24MAT11", "Engineering Mathematics I", "Lecture"],
          ["24CHE12", "Engineering Chemistry", "Lecture"],
          ["24CE13", "Engineering Mechanics", "Lecture"],
          ["24CE14", "Surveying Fundamentals", "Lecture"],
          ["24CEL15", "Materials Testing Lab", "Lab"],
          ["24ENG16", "Technical Communication", "Tutorial"]
        ],
        sem2: [
          ["24MAT21", "Engineering Mathematics II", "Lecture"],
          ["24PHY22", "Engineering Physics", "Lecture"],
          ["24CE23", "Building Materials & Construction", "Lecture"],
          ["24CEL24", "AutoCAD Civil Lab", "Lab"],
          ["24CE25", "Environmental Studies", "Lecture"],
          ["24IDT26", "Sustainable Design", "Activity"]
        ]
      }
    };

    for (const [code, deptId] of Object.entries(deptIds)) {
      const fList = facultyByDept[deptId] || [];
      for (const sem of [1, 2]) {
        const subjects = sem === 1 ? deptMeta[code].sem1 : deptMeta[code].sem2;
        for (const section of ["A", "B", "C"]) {
          const secOffset = section === "A" ? 0 : section === "B" ? 1 : 2;
          days.forEach((day, dIdx) => {
            const periodsCount = day === "Saturday" ? 4 : 6;
            for (let p = 1; p <= periodsCount; p++) {
              const subj = subjects[(dIdx + p + secOffset) % subjects.length];
              const facId = fList.length ? fList[(dIdx + p) % fList.length] : null;
              const roomPrefix = code.slice(0, 1);
              const room = subj[2] === "Lab"
                ? `${code}-LAB-${section}`
                : `${roomPrefix}-${sem}0${section === "A" ? 1 : section === "B" ? 2 : 3}`;
              insertSlot.run(
                deptId,
                sem,
                section,
                day,
                p,
                timeSlots[p],
                subj[0],
                subj[1],
                facId,
                room,
                subj[2]
              );
            }
          });
        }
      }
    }

    const insertUpdate = db.prepare(
      `INSERT INTO updates (category, title, content, department_id, is_pinned, published_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    insertUpdate.run("Academic", "First-Year Semester 1 Timetables Published", "Updated Section A, B, and C class timetables are live. Check lab room allocations before Monday morning.", null, 1, "Academic Office");
    insertUpdate.run("Students", "Central Library Smart ID Activation", "Freshmen can activate library borrowing privileges at Counter 2 between 9:30 AM and 4:30 PM with their admission receipt.", null, 1, "Central Library");
    insertUpdate.run("Events", "Freshers Tech Orientation & Coding Bootcamp", "Join the Coding Club and Robotics Club induction this Friday at 2:30 PM in the Main Auditorium.", deptIds.CSE, 0, "Student Council");
    insertUpdate.run("Exams", "Internal Assessment I Schedule Notice", "First internal assessment starts in Week 6. Syllabus covers Modules 1 and 2 across all core subjects.", null, 0, "Examination Cell");

    const insertClub = db.prepare(
      `INSERT INTO clubs (name, category, icon, description, coordinator, meeting_schedule, venue)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const club1 = Number(insertClub.run("Coding Club", "Programming & Algorithms", "💻", "Weekly competitive programming, web dev sprints, and hackathons.", "Prof. Niharika Joshi", "Fridays · 3:30 PM", "CSE Seminar Hall").lastInsertRowid);
    const club2 = Number(insertClub.run("Robotics & IoT Club", "Hardware & Innovation", "🤖", "Build autonomous bots, drones, and smart IoT prototypes.", "Dr. Sneha Deshmukh", "Wednesdays · 4:00 PM", "Block B Maker Lab").lastInsertRowid);
    insertClub.run("Cultural Club", "Music, Dance & Drama", "🎵", "Campus cultural fests, theatre workshops, and music jam sessions.", "Prof. Divya Krishnan", "Thursdays · 4:00 PM", "Open Amphitheatre");
    insertClub.run("Sports Club", "Athletics & Team Sports", "🏆", "Cricket, badminton, basketball, chess, and inter-college tournaments.", "Mr. Harish Kumar", "Daily · 4:30 PM", "Campus Sports Complex");
    insertClub.run("AI & Data Science Guild", "Machine Learning", "🧠", "Study groups on Python, ML Kaggle challenges, and research papers.", "Dr. Rajesh Kulkarni", "Tuesdays · 3:45 PM", "Block B · B-302");
    insertClub.run("Photography & Media Club", "Creative Arts", "📷", "Campus storytelling, event photography, and video editing.", "Prof. Lakshmi Shetty", "Saturdays · 11:00 AM", "Media Studio");

    db.prepare("INSERT INTO club_memberships (student_id, club_id) VALUES (?, ?)").run(demoStudentId, club1);
    db.prepare("INSERT INTO club_memberships (student_id, club_id) VALUES (?, ?)").run(demoStudentId, club2);

    const insertTask = db.prepare(
      `INSERT INTO study_tasks (student_id, title, subject, due_date, priority, is_completed)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    insertTask.run(demoStudentId, "Complete C Loops & Arrays Lab Sheet", "Problem Solving with C", "2026-12-07", "High", 0);
    insertTask.run(demoStudentId, "Revise Matrix Eigenvalues (Module 1)", "Engineering Mathematics I", "2026-12-09", "Medium", 0);
    insertTask.run(demoStudentId, "Activate Central Library ID Card", "Campus Onboarding", "2026-12-05", "Low", 1);

    const insertGuide = db.prepare(
      `INSERT INTO guide_progress (student_id, step_no, completed) VALUES (?, ?, ?)`
    );
    insertGuide.run(demoStudentId, 1, 1);
    insertGuide.run(demoStudentId, 2, 1);
    insertGuide.run(demoStudentId, 3, 0);
    insertGuide.run(demoStudentId, 4, 0);
    insertGuide.run(demoStudentId, 5, 0);

    const insertContact = db.prepare(
      `INSERT INTO contacts (group_type, title, subtitle, phone, email, location, icon)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertContact.run("emergency", "Ambulance & Medical Emergency", "24/7 National Emergency Response", "112", "", "Campus Gate & City EMS", "🚑");
    insertContact.run("emergency", "Police Helpline", "Immediate law enforcement assistance", "112", "", "Kumbalgodu Police Station", "🚓");
    insertContact.run("emergency", "Campus Health Centre", "First aid, nurse & doctor on duty", "+91 80 2843 7190", "health@rrce.edu.in", "Ground Floor · Medical Wing", "🏥");
    insertContact.run("emergency", "Campus Security Desk", "24/7 Main Gate & Hostel Security", "+91 80 2843 7111", "security@rrce.edu.in", "Main Gate Security Cabin", "🛡️");
    insertContact.run("emergency", "Anti-Ragging & Student Safety", "Confidential 24/7 student helpline", "1800-180-5522", "antiragging@rrce.edu.in", "Dean Student Welfare", "🆘");

    insertContact.run("administration", "Principal's Office", "Academic leadership & governance", "+91 80 2843 7124", "principal@rrce.edu.in", "Admin Block · 1st Floor", "🏛️");
    insertContact.run("administration", "Admission Office", "Admissions, ID cards & bonafide certificates", "+91 80 2843 7125", "admissions@rrce.edu.in", "Admin Block · Counter 1", "📝");
    insertContact.run("administration", "Examination Cell", "Exam timetables, hall tickets & results", "+91 80 2843 7128", "examcell@rrce.edu.in", "Admin Block · 2nd Floor", "📋");
    insertContact.run("administration", "Student Support & Scholarships", "Counseling, mentoring & scholarship desk", "+91 80 2843 7132", "support@rrce.edu.in", "Block A · Room A-102", "💬");

    const insertResource = db.prepare(
      `INSERT INTO resources (title, description, url, category, icon)
       VALUES (?, ?, ?, ?, ?)`
    );
    insertResource.run("NPTEL Engineering Courses", "IIT & IISc video lectures and notes for 1st-year engineering", "https://nptel.ac.in/", "Courses", "📖");
    insertResource.run("Learn C Interactive", "Practice C syntax, pointers, and loops right in your browser", "https://www.learn-c.org/", "Programming", "💻");
    insertResource.run("SWAYAM Portal", "Government of India online courses and credit transfers", "https://swayam.gov.in/", "Courses", "🎓");
    insertResource.run("GeeksforGeeks DSA", "Step-by-step C, Python, and Data Structures tutorials", "https://www.geeksforgeeks.org/", "Programming", "🧩");
    insertResource.run("MIT OpenCourseWare", "Calculus, Linear Algebra, and Physics reference lectures", "https://ocw.mit.edu/", "Reference", "🌐");

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function createDatabase(dbPath) {
  const targetPath = dbPath || path.join(__dirname, "..", "data", "portal.db");
  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  const schemaSql = fs.readFileSync(SCHEMA_PATH, "utf8");
  db.exec(schemaSql);
  seedDatabase(db);
  return db;
}

module.exports = {
  createDatabase,
  hashPassword,
  verifyPassword
};
