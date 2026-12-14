// ExamCheck Verification & Attendance — app entry.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { about } from './about.js';
import { reanchor, findUser, ROLE_LABEL } from './rules.js';
import { signInView } from './views/signin.js';
import { dashboardPage } from './views/dashboard.js';
import { studentsPage, studentDetail } from './views/students.js';
import { enrolmentPage } from './views/enrolment.js';
import { sessionsPage, sessionDetail } from './views/sessions.js';
import { attendancePage } from './views/attendance.js';
import { checkinPage } from './views/checkin.js';
import { reportsPage } from './views/reports.js';
import { auditPage } from './views/audit.js';

const store = createStore({ key: 'student-verification', version: 3, seed });
store.update(s => { reanchor(s, Date.now()); });   // keep today's sessions around the current time

const product = { name: 'ExamCheck', mark: 'EC', tagline: 'Verification & Attendance' };
const ADMIN = 'ADMINISTRATOR', INV = 'INVIGILATOR', FAC = 'FACULTY';

createApp({
  root: document.getElementById('app'), product, store, sessionKey: 'student-verification',
  findUser: (state, id) => findUser(state, id),
  userLabel: u => ({ name: u.name, role: ROLE_LABEL[u.role] }),
  roles: {
    [ADMIN]: { home: '/', nav: [
      { path: '/', label: 'Dashboard', icon: '◧' }, { path: '/students', label: 'Students', icon: '☰' }, { path: '/enrolment', label: 'Face enrolment', icon: '◉' },
      { path: '/sessions', label: 'Exam sessions', icon: '▦' }, { path: '/attendance', label: 'Live attendance', icon: '✓' },
      { path: '/reports', label: 'Reports', icon: '▤' }, { path: '/audit', label: 'Audit log', icon: '⧗' }] },
    [INV]: { home: '/', nav: [
      { path: '/', label: 'Dashboard', icon: '◧' }, { path: '/checkin', label: 'Check-in station', icon: '◉' }, { path: '/attendance', label: 'Live attendance', icon: '✓' }] },
    [FAC]: { home: '/', nav: [
      { path: '/', label: 'Dashboard', icon: '◧' }, { path: '/sessions', label: 'Exam schedule', icon: '▦' }, { path: '/reports', label: 'Reports', icon: '▤' }] }
  },
  routes: {
    '/': { roles: [ADMIN, INV, FAC], view: dashboardPage },
    '/students': { roles: [ADMIN], view: studentsPage },
    '/students/:id': { roles: [ADMIN], view: studentDetail },
    '/enrolment': { roles: [ADMIN], view: enrolmentPage },
    '/sessions': { roles: [ADMIN, FAC], view: sessionsPage },
    '/sessions/:id': { roles: [ADMIN, INV, FAC], view: sessionDetail },
    '/attendance': { roles: [ADMIN, INV], view: attendancePage },
    '/checkin': { roles: [INV], view: checkinPage },
    '/reports': { roles: [ADMIN, FAC], view: reportsPage },
    '/audit': { roles: [ADMIN], view: auditPage }
  },
  signIn: signInView(product),
  about
}).start();
