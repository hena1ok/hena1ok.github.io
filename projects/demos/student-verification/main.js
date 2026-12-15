// ExamCheck Attendance — app entry: store, roles, navigation and routes.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { about } from './about.js';
import { reanchor, migrateRoles, findUser, findStudent, ROLE_LABEL, pendingFor, unreadCount, registersNotTaken, sectionsOfLecturer } from './rules.js';
import { signInView } from './views/signin.js';
import { dashboardPage } from './views/dashboard.js';
import { todayPage, classesPage } from './views/today.js';
import { registersPage, registerPage } from './views/register.js';
import { studentsPage, studentDetail } from './views/students.js';
import { enrolmentPage } from './views/enrolment.js';
import { coursesPage, courseDetail } from './views/courses.js';
import { sessionsPage, sessionDetail } from './views/sessions.js';
import { attendancePage } from './views/attendance.js';
import { checkinPage } from './views/checkin.js';
import { seatsPage } from './views/seats.js';
import { incidentsPage } from './views/incidents.js';
import { excusesPage, excuseDetail, myExcusesPage } from './views/excuses.js';
import { watchlistPage } from './views/watchlist.js';
import { reportsPage } from './views/reports.js';
import { outboxPage, notificationsPage } from './views/outbox.js';
import { auditPage } from './views/audit.js';
import { settingsPage } from './views/settings.js';
import { myAttendancePage, myExamsPage } from './views/student.js';

const KEY = 'student-verification';
const store = createStore({ key: KEY, version: 4, seed });
store.update(s => { migrateRoles(s); reanchor(s, Date.now()); });   // rename any stored FACULTY role; keep the sample data around today

const product = { name: 'ExamCheck', mark: 'EC', tagline: 'Class & exam attendance' };
const ADMIN = 'ADMINISTRATOR', LEC = 'LECTURER', INV = 'INVIGILATOR', STU = 'STUDENT';

// Nav badges are read on every render, so they follow the data.
const me = () => { try { const s = JSON.parse(sessionStorage.getItem(`hy-demo:${KEY}:session`)); return s ? findUser(store.state, s.id) : null; } catch { return null; } };
const count = n => (n ? String(n) : null);
const badge = fn => ({ get badge() { const u = me(); return u ? count(fn(u)) : null; } });
const nav = (path, label, icon, extra = {}) => Object.defineProperties({ path, label, icon }, Object.getOwnPropertyDescriptors(extra));

createApp({
  root: document.getElementById('app'), product, store, sessionKey: KEY,
  findUser: (state, id) => findUser(state, id),
  userLabel: u => ({ name: u.name, role: u.role === STU ? `Student · ${findStudent(store.state, u.studentId)?.studentNo || ''}` : (u.title || ROLE_LABEL[u.role]) }),
  roles: {
    [ADMIN]: { home: '/', nav: [
      nav('/', 'Dashboard', '◧'), nav('/today', 'Today', '◷'), nav('/students', 'Students', '☰'), nav('/enrolment', 'Face enrolment', '◉'),
      nav('/courses', 'Courses & timetable', '▥'), nav('/exams', 'Exams', '▦'), nav('/attendance', 'Live exam attendance', '✓'),
      nav('/excuses', 'Excuses', '✉', badge(u => pendingFor(store.state, u).length)), nav('/watchlist', 'Watchlist', '⚑'),
      nav('/reports', 'Reports', '▤'), nav('/outbox', 'Outbox', '⇪'), nav('/audit', 'Audit log', '⧗'), nav('/settings', 'Settings', '⚙')] },
    [LEC]: { home: '/', nav: [
      nav('/', 'Dashboard', '◧'), nav('/classes', 'My classes', '◷'),
      nav('/registers', 'Registers', '✎', badge(u => registersNotTaken(store.state, Date.now(), sectionsOfLecturer(store.state, u.id).map(s => s.id)).length)),
      nav('/excuses', 'Excuses', '✉', badge(u => pendingFor(store.state, u).length)), nav('/watchlist', 'Watchlist', '⚑'),
      nav('/exams', 'Exams', '▦'), nav('/reports', 'Reports', '▤')] },
    [INV]: { home: '/', nav: [
      nav('/', 'Dashboard', '◧'), nav('/checkin', 'Check-in station', '◉'), nav('/attendance', 'Live exam attendance', '✓'),
      nav('/seats', 'Seat plans', '▦'), nav('/incidents', 'Incidents', '⚠')] },
    [STU]: { home: '/', nav: [
      nav('/', 'Home', '◧'), nav('/my/attendance', 'My attendance', '✓'), nav('/my/excuses', 'Excuses', '✉'),
      nav('/my/exams', 'Exams', '▦'), nav('/my/notifications', 'Notifications', '◔', badge(u => unreadCount(store.state, u.studentId)))] }
  },
  routes: {
    '/': { roles: [ADMIN, LEC, INV, STU], view: dashboardPage },
    '/today': { roles: [ADMIN], view: todayPage },
    '/classes': { roles: [LEC], view: classesPage },
    '/registers': { roles: [LEC, ADMIN], view: registersPage },
    '/registers/:id': { roles: [LEC, ADMIN], view: registerPage },
    '/students': { roles: [ADMIN], view: studentsPage },
    '/students/:id': { roles: [ADMIN, LEC], view: studentDetail },
    '/enrolment': { roles: [ADMIN], view: enrolmentPage },
    '/courses': { roles: [ADMIN], view: coursesPage },
    '/courses/:code': { roles: [ADMIN, LEC], view: courseDetail },
    '/exams': { roles: [ADMIN, LEC], view: sessionsPage },
    '/exams/:id': { roles: [ADMIN, INV, LEC], view: sessionDetail },
    '/attendance': { roles: [ADMIN, INV], view: attendancePage },
    '/checkin': { roles: [INV], view: checkinPage },
    '/seats': { roles: [INV, ADMIN], view: seatsPage },
    '/incidents': { roles: [INV, ADMIN], view: incidentsPage },
    '/excuses': { roles: [ADMIN, LEC], view: excusesPage },
    '/excuses/:id': { roles: [ADMIN, LEC], view: excuseDetail },
    '/watchlist': { roles: [ADMIN, LEC], view: watchlistPage },
    '/reports': { roles: [ADMIN, LEC], view: reportsPage },
    '/outbox': { roles: [ADMIN], view: outboxPage },
    '/audit': { roles: [ADMIN], view: auditPage },
    '/settings': { roles: [ADMIN], view: settingsPage },
    '/my/attendance': { roles: [STU], view: myAttendancePage },
    '/my/excuses': { roles: [STU], view: myExcusesPage },
    '/my/excuses/:id': { roles: [STU], view: myExcusesPage },
    '/my/exams': { roles: [STU], view: myExamsPage },
    '/my/notifications': { roles: [STU], view: notificationsPage }
  },
  signIn: signInView(product),
  about
}).start();
