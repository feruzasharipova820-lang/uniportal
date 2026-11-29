const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const forgotForm = document.getElementById('forgotForm');
const resetForm = document.getElementById('resetForm');
const authTitle = document.getElementById('authTitle');
const message = document.getElementById('message');
const courseList = document.getElementById('courseList');

const authCol = document.getElementById('authCol');
const dashboard = document.getElementById('dashboard');
const navAuth = document.getElementById('navAuth');
const welcomeText = document.getElementById('welcomeText');
const roleBadge = document.getElementById('roleBadge');
const addCourseBox = document.getElementById('addCourseBox');
const courseForm = document.getElementById('courseForm');
const courseMessage = document.getElementById('courseMessage');
const myCourses = document.getElementById('myCourses');
const myCoursesTitle = document.getElementById('myCoursesTitle');
const logoutBtn = document.getElementById('logoutBtn');

let resetEmail = '';
let currentUser = null;
try {
  currentUser = JSON.parse(localStorage.getItem('user'));
} catch (e) {
  currentUser = null;
}

const titles = {
  login: 'Tizimga kirish',
  register: "Ro'yxatdan o'tish",
  forgot: 'Parolni tiklash',
  reset: "Yangi parol o'rnatish"
};

const allForms = { login: loginForm, register: registerForm, forgot: forgotForm, reset: resetForm };

function showForm(name) {
  for (const key in allForms) {
    allForms[key].classList.toggle('hidden', key !== name);
  }
  authTitle.textContent = titles[name];
  message.textContent = '';
}

function setMessage(text, ok) {
  message.textContent = text;
  message.className = ok ? 'ok' : 'error';
}

function setCourseMessage(text, ok) {
  courseMessage.textContent = text;
  courseMessage.className = ok ? 'ok' : 'error';
}

async function api(url, method, body) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) options.body = JSON.stringify(body);
  const response = await fetch(url, options);
  const data = await response.json();
  return { ok: response.ok, data };
}

/* ---------- Formalar orasida almashish ---------- */
document.getElementById('showRegister').addEventListener('click', (e) => {
  e.preventDefault();
  showForm('register');
});
document.getElementById('showForgot').addEventListener('click', (e) => {
  e.preventDefault();
  showForm('forgot');
});
document.querySelectorAll('.backToLogin').forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    showForm('login');
  });
});

/* ---------- Kirish / chiqish holati ---------- */
function renderAuthState() {
  const loggedIn = !!currentUser;
  authCol.classList.toggle('hidden', loggedIn);
  dashboard.classList.toggle('hidden', !loggedIn);
  navAuth.textContent = loggedIn ? 'Kabinet' : 'Kirish';
  navAuth.href = loggedIn ? '#dashboard' : '#auth';

  if (loggedIn) {
    const isTeacher = currentUser.role === 'teacher';
    welcomeText.textContent = `Salom, ${currentUser.full_name}!`;
    roleBadge.textContent = isTeacher ? "👨‍🏫 O'qituvchi" : '🎓 Talaba';
    addCourseBox.classList.toggle('hidden', !isTeacher);
    myCoursesTitle.textContent = isTeacher ? 'Mening kurslarim (men o\'qitaman)' : 'Mening kurslarim (yozilganlarim)';
    loadMyCourses();
  }
  loadCourses();
}

logoutBtn.addEventListener('click', () => {
  currentUser = null;
  localStorage.removeItem('user');
  showForm('login');
  renderAuthState();
  window.location.hash = '#top';
});

/* ---------- Kirish ---------- */
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { ok, data } = await api('/api/login', 'POST', {
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value
    });
    if (ok) {
      currentUser = data.user;
      localStorage.setItem('user', JSON.stringify(currentUser));
      loginForm.reset();
      message.textContent = '';
      renderAuthState();
      window.location.hash = '#dashboard';
    } else {
      setMessage(data.error, false);
    }
  } catch (err) {
    setMessage("Serverga ulanib bo'lmadi", false);
  }
});

/* ---------- Ro'yxatdan o'tish ---------- */
registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { ok, data } = await api('/api/register', 'POST', {
      full_name: document.getElementById('regName').value,
      email: document.getElementById('regEmail').value,
      password: document.getElementById('regPassword').value,
      role: document.getElementById('regRole').value
    });
    if (ok) {
      registerForm.reset();
      showForm('login');
      setMessage("Ro'yxatdan o'tdingiz! Endi tizimga kirishingiz mumkin.", true);
    } else {
      setMessage(data.error, false);
    }
  } catch (err) {
    setMessage("Serverga ulanib bo'lmadi", false);
  }
});

/* ---------- Parolni unutdim: kod yuborish ---------- */
forgotForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  resetEmail = document.getElementById('forgotEmail').value;
  try {
    const { ok, data } = await api('/api/forgot-password', 'POST', { email: resetEmail });
    if (ok) {
      showForm('reset');
      message.className = 'ok';
      message.textContent = 'Kod yuborildi. ';
      if (data.previewUrl) {
        const link = document.createElement('a');
        link.href = data.previewUrl;
        link.target = '_blank';
        link.textContent = "Xatni ko'rish uchun shu yerni bosing";
        message.appendChild(link);
      }
    } else {
      setMessage(data.error, false);
    }
  } catch (err) {
    setMessage("Serverga ulanib bo'lmadi", false);
  }
});

/* ---------- Kodni tekshirib, yangi parol o'rnatish ---------- */
resetForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { ok, data } = await api('/api/reset-password', 'POST', {
      email: resetEmail,
      code: document.getElementById('resetCode').value,
      new_password: document.getElementById('newPassword').value
    });
    if (ok) {
      resetForm.reset();
      showForm('login');
      setMessage("Parol o'zgartirildi. Yangi parol bilan kiring.", true);
    } else {
      setMessage(data.error, false);
    }
  } catch (err) {
    setMessage("Serverga ulanib bo'lmadi", false);
  }
});

/* ---------- Kurs elementini yasash ---------- */
function makeCourseItem(titleText, subText) {
  const li = document.createElement('li');
  const info = document.createElement('div');
  info.className = 'course-info';
  const title = document.createElement('span');
  title.textContent = titleText;
  const sub = document.createElement('small');
  sub.textContent = subText;
  info.appendChild(title);
  info.appendChild(sub);
  li.appendChild(info);
  return li;
}

/* ---------- Barcha kurslar ---------- */
async function loadCourses() {
  try {
    const all = await api('/api/courses', 'GET');
    let enrolledIds = [];

    if (currentUser && currentUser.role === 'student') {
      const mine = await api(`/api/my-courses/${currentUser.id}`, 'GET');
      if (mine.ok) enrolledIds = mine.data.courses.map((c) => c.id);
    }

    courseList.innerHTML = '';
    if (!all.ok || all.data.length === 0) {
      const li = document.createElement('li');
      li.textContent = "Hozircha kurslar yo'q";
      courseList.appendChild(li);
      return;
    }

    all.data.forEach((course) => {
      const li = makeCourseItem(course.name, `O'qituvchi: ${course.teacher}`);

      if (currentUser && currentUser.role === 'student') {
        if (enrolledIds.includes(course.id)) {
          const badge = document.createElement('span');
          badge.className = 'badge-enrolled';
          badge.textContent = '✓ Yozilgansiz';
          li.appendChild(badge);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-small';
          btn.textContent = 'Yozilish';
          btn.addEventListener('click', () => enroll(course.id));
          li.appendChild(btn);
        }
      }
      courseList.appendChild(li);
    });
  } catch (err) {
    courseList.innerHTML = '';
    const li = document.createElement('li');
    li.textContent = "Kurslarni yuklab bo'lmadi";
    courseList.appendChild(li);
  }
}

/* ---------- Mening kurslarim ---------- */
async function loadMyCourses() {
  if (!currentUser) return;
  try {
    const { ok, data } = await api(`/api/my-courses/${currentUser.id}`, 'GET');
    myCourses.innerHTML = '';
    if (!ok) {
      // Foydalanuvchi bazada topilmasa, chiqarib yuboramiz
      currentUser = null;
      localStorage.removeItem('user');
      renderAuthState();
      return;
    }
    if (data.courses.length === 0) {
      const li = document.createElement('li');
      li.textContent = data.role === 'teacher'
        ? "Siz hali kurs qo'shmagansiz"
        : "Siz hali hech qaysi kursga yozilmagansiz";
      myCourses.appendChild(li);
      return;
    }
    data.courses.forEach((course) => {
      if (data.role === 'teacher') {
        myCourses.appendChild(makeCourseItem(course.name, `${course.students} ta talaba yozilgan`));
      } else {
        const li = makeCourseItem(course.name, `O'qituvchi: ${course.teacher}`);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-small danger';
        btn.textContent = 'Chiqish';
        btn.addEventListener('click', () => unenroll(course.id));
        li.appendChild(btn);
        myCourses.appendChild(li);
      }
    });
  } catch (err) {
    myCourses.innerHTML = '';
    const li = document.createElement('li');
    li.textContent = "Yuklab bo'lmadi";
    myCourses.appendChild(li);
  }
}

/* ---------- Kursga yozilish / chiqish ---------- */
async function enroll(courseId) {
  try {
    const { ok, data } = await api('/api/enroll', 'POST', {
      student_id: currentUser.id,
      course_id: courseId
    });
    if (!ok) alert(data.error);
    loadCourses();
    loadMyCourses();
  } catch (err) {
    alert("Serverga ulanib bo'lmadi");
  }
}

async function unenroll(courseId) {
  try {
    await api('/api/unenroll', 'POST', {
      student_id: currentUser.id,
      course_id: courseId
    });
    loadCourses();
    loadMyCourses();
  } catch (err) {
    alert("Serverga ulanib bo'lmadi");
  }
}

/* ---------- O'qituvchi: yangi kurs qo'shish ---------- */
courseForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { ok, data } = await api('/api/courses', 'POST', {
      name: document.getElementById('courseName').value,
      teacher_id: currentUser.id
    });
    if (ok) {
      courseForm.reset();
      setCourseMessage("Kurs qo'shildi!", true);
      loadCourses();
      loadMyCourses();
    } else {
      setCourseMessage(data.error, false);
    }
  } catch (err) {
    setCourseMessage("Serverga ulanib bo'lmadi", false);
  }
});

/* ---------- Boshlash ---------- */
renderAuthState();