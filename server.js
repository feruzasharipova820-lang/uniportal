const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors'); const crypto = require('crypto');
const nodemailer = require('nodemailer');

let transporter;
nodemailer.createTestAccount().then((account) => {
  transporter = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: { user: account.user, pass: account.pass }
  });
  console.log('Test pochta tayyor');
});

// Tasdiqlash kodlari vaqtincha shu yerda saqlanadi
const resetCodes = new Map();
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));


// Ma'lumotlar bazasiga ulanish (fayl mavjud bo'lmasa, avtomatik yaratiladi)
const db = new sqlite3.Database('./university_information.db', (err) => {
  if (err) {
    console.error('Bazaga ulanishda xato:', err.message);
  } else {
    console.log('university_information.db bazasiga muvaffaqiyatli ulandi');
  }
});

// Foreign key qo'llab-quvvatlashni yoqish (SQLite'da bu standart o'chirilgan)
db.run('PRAGMA foreign_keys = ON');

// Jadvallarni yaratish
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS Users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT CHECK(role IN ('student', 'teacher')) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS Courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    teacher_id INTEGER NOT NULL,
    FOREIGN KEY (teacher_id) REFERENCES Users(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS Enrollments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    course_id INTEGER NOT NULL,
    enrolled_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES Users(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES Courses(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS Assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    deadline DATETIME,
    FOREIGN KEY (course_id) REFERENCES Courses(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS Submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    content TEXT,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (assignment_id) REFERENCES Assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES Users(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS Grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    grade INTEGER CHECK(grade BETWEEN 0 AND 100),
    feedback TEXT,
    graded_by INTEGER NOT NULL,
    graded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (submission_id) REFERENCES Submissions(id) ON DELETE CASCADE,
    FOREIGN KEY (graded_by) REFERENCES Users(id) ON DELETE CASCADE
  )`, () => {
    console.log('Barcha jadvallar tayyor!');
  });
});

// Sinov uchun oddiy yo'l (route) - server ishlayotganini tekshirish uchun
app.get('/', (req, res) => {
  res.send('Server ishlayapti! Universitet portali backend tayyor.');
});
// 1) Tasdiqlash kodini yuborish
app.post('/api/forgot-password', (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email kiriting' });

  db.get('SELECT id FROM Users WHERE email = ?', [email], (err, user) => {
    if (err) return res.status(500).json({ error: 'Server xatosi' });
    if (!user) return res.status(404).json({ error: 'Bu email bilan foydalanuvchi topilmadi' });
    if (!transporter) return res.status(503).json({ error: 'Pochta xizmati hali tayyor emas, qayta urinib ko\'ring' });

    const code = crypto.randomInt(100000, 1000000).toString();
    resetCodes.set(email, { code, expires: Date.now() + 10 * 60 * 1000 });

    transporter.sendMail({
      from: 'Universitet axborot tizimi <noreply@university.local>',
      to: email,
      subject: 'Parolni tiklash kodi',
      text: `Parolni tiklash kodingiz: ${code}\nKod 10 daqiqa amal qiladi.`
    }, (error, info) => {
      if (error) {
        console.error('Xat yuborishda xato:', error.message);
        return res.status(500).json({ error: "Xat yuborib bo'lmadi" });
      }
      const previewUrl = nodemailer.getTestMessageUrl(info);
      console.log("Xatni ko'rish havolasi:", previewUrl);
      res.json({ message: 'Tasdiqlash kodi yuborildi', previewUrl });
    });
  });
});

// 2) Kodni tekshirib, yangi parol o'rnatish
app.post('/api/reset-password', (req, res) => {
  const { email, code, new_password } = req.body;
  if (!email || !code || !new_password) {
    return res.status(400).json({ error: "Barcha maydonlarni to'ldiring" });
  }

  const saved = resetCodes.get(email);
  if (!saved || saved.expires < Date.now()) {
    return res.status(400).json({ error: "Kod eskirgan yoki so'ralmagan" });
  }
  if (saved.code !== String(code)) {
    return res.status(400).json({ error: "Kod noto'g'ri" });
  }

  db.run(
    'UPDATE Users SET password_hash = ? WHERE email = ?',
    [hashPassword(new_password), email],
    function (err) {
      if (err) return res.status(500).json({ error: 'Server xatosi' });
      resetCodes.delete(email);
      res.json({ message: "Parol muvaffaqiyatli o'zgartirildi" });
    }
  );
});
// Parolni shifrlash funksiyasi
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Ro'yxatdan o'tish
app.post('/api/register', (req, res) => {
  const { full_name, email, password, role } = req.body;
  if (!full_name || !email || !password || !role) {
    return res.status(400).json({ error: "Barcha maydonlarni to'ldiring" });
  }
  db.run(
    'INSERT INTO Users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [full_name, email, hashPassword(password), role],
    function (err) {
      if (err) {
        return res.status(400).json({ error: "Bu email band yoki ma'lumot noto'g'ri" });
      }
      res.json({ message: "Muvaffaqiyatli ro'yxatdan o'tdingiz", id: this.lastID });
    }
  );
});

// Tizimga kirish
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get(
    'SELECT id, full_name, email, role FROM Users WHERE email = ? AND password_hash = ?',
    [email, hashPassword(password || '')],
    (err, user) => {
      if (err) return res.status(500).json({ error: 'Server xatosi' });
      if (!user) return res.status(401).json({ error: "Email yoki parol noto'g'ri" });
      res.json({ message: 'Xush kelibsiz!', user });
    }
  );
});

// Kurslar ro'yxatini olish
app.get('/api/courses', (req, res) => {
  db.all(
    `SELECT Courses.id, Courses.name, Users.full_name AS teacher
     FROM Courses JOIN Users ON Courses.teacher_id = Users.id`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Server xatosi' });
      res.json(rows);
    }
  );
});

// Yangi kurs qo'shish (faqat o'qituvchi)
app.post('/api/courses', (req, res) => {
  const { name, teacher_id } = req.body;
  if (!name || !teacher_id) {
    return res.status(400).json({ error: "Kurs nomini kiriting" });
  }
  db.get("SELECT id FROM Users WHERE id = ? AND role = 'teacher'", [teacher_id], (err, teacher) => {
    if (err) return res.status(500).json({ error: 'Server xatosi' });
    if (!teacher) return res.status(403).json({ error: "Faqat o'qituvchi kurs qo'sha oladi" });
    db.run('INSERT INTO Courses (name, teacher_id) VALUES (?, ?)', [name.trim(), teacher_id], function (err2) {
      if (err2) return res.status(400).json({ error: "Kurs qo'shib bo'lmadi" });
      res.json({ message: "Kurs qo'shildi", id: this.lastID });
    });
  });
});

// Kursga yozilish (faqat talaba)
app.post('/api/enroll', (req, res) => {
  const { student_id, course_id } = req.body;
  if (!student_id || !course_id) {
    return res.status(400).json({ error: "Ma'lumot yetarli emas" });
  }
  db.get("SELECT id FROM Users WHERE id = ? AND role = 'student'", [student_id], (err, student) => {
    if (err) return res.status(500).json({ error: 'Server xatosi' });
    if (!student) return res.status(403).json({ error: 'Faqat talaba kursga yozila oladi' });

    db.get('SELECT id FROM Enrollments WHERE student_id = ? AND course_id = ?', [student_id, course_id], (err2, exists) => {
      if (err2) return res.status(500).json({ error: 'Server xatosi' });
      if (exists) return res.status(400).json({ error: 'Siz bu kursga allaqachon yozilgansiz' });

      db.run('INSERT INTO Enrollments (student_id, course_id) VALUES (?, ?)', [student_id, course_id], function (err3) {
        if (err3) {
          console.error('Enroll xatosi:', err3.message);
          return res.status(400).json({ error: "Kursga yozilib bo'lmadi" });
        }
        res.json({ message: 'Kursga muvaffaqiyatli yozildingiz' });
      });
    });
  });
});

// Kursdan chiqish
app.post('/api/unenroll', (req, res) => {
  const { student_id, course_id } = req.body;
  db.run('DELETE FROM Enrollments WHERE student_id = ? AND course_id = ?', [student_id, course_id], function (err) {
    if (err) return res.status(500).json({ error: 'Server xatosi' });
    res.json({ message: 'Kursdan chiqdingiz' });
  });
});

// Mening kurslarim (talaba: yozilganlari, o'qituvchi: o'zi ochganlari)
app.get('/api/my-courses/:userId', (req, res) => {
  const userId = req.params.userId;
  db.get('SELECT role FROM Users WHERE id = ?', [userId], (err, user) => {
    if (err) return res.status(500).json({ error: 'Server xatosi' });
    if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });

    if (user.role === 'student') {
      db.all(
        `SELECT Courses.id, Courses.name, Users.full_name AS teacher
         FROM Enrollments
         JOIN Courses ON Enrollments.course_id = Courses.id
         JOIN Users ON Courses.teacher_id = Users.id
         WHERE Enrollments.student_id = ?`,
        [userId],
        (err2, rows) => {
          if (err2) return res.status(500).json({ error: 'Server xatosi' });
          res.json({ role: 'student', courses: rows });
        }
      );
    } else {
      db.all(
        `SELECT Courses.id, Courses.name,
                (SELECT COUNT(*) FROM Enrollments WHERE Enrollments.course_id = Courses.id) AS students
         FROM Courses WHERE teacher_id = ?`,
        [userId],
        (err2, rows) => {
          if (err2) return res.status(500).json({ error: 'Server xatosi' });
          res.json({ role: 'teacher', courses: rows });
        }
      );
    }
  });
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server http://localhost:${PORT} manzilida ishlamoqda`);
});
