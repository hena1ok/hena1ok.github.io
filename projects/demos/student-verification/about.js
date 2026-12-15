// "About this build" panel: provenance, what is simulated, and what changed from the original project.
export const about = {
  product: 'ExamCheck Verification & Attendance',
  live: 'https://examcheck-demo.onrender.com/', // the full-stack rewrite (Spring Boot, React, MySQL), on fictional sample data
  origin: 'ExamCheck started as a senior project at HiLCoE School of Computer Science and Technology: an automated student verification and exam attendance system, where students are identified at the exam door by face and attendance is recorded by the check-in rules.',
  stack: 'Spring Boot microservices (authentication with JWT, attendance with PostgreSQL, Flyway, Redis and STOMP WebSockets), React front ends, and a Python Flask face service using InsightFace embeddings (an earlier version used dlib facial landmarks with blink-based liveness).',
  summary: 'This build grows the exam-door system into class and exam attendance for a school or university: lecturer registers, absence excuses, an attendance minimum for exam eligibility, early-warning tiers, notifications, seat plans and a student portal. The exam check-in keeps the thresholds and decision rules of the original services: image quality at least 0.35, face similarity at least 0.55, the uniqueness check against other enrolled faces (closest other below 0.70, or the match ahead by more than 0.10), enrolment that keeps frames of quality 0.35 or more and averages the best five, check-in opening 30 minutes before the start with LATE after start + 15 minutes, confidence at least 0.8, and overrides by invigilators or administrators with a reason of up to 200 characters.',
  simulated: [
    'Self check-in with a rotating code: the 6-digit code is derived in the browser from a random secret and the 30-second time step. There is no device binding or location check, so a code read out or photographed can be used by someone outside the room (the register screen and the student dialog say so). A real build would add device registration or a location or Wi-Fi check, and the lecturer still confirms the head count.',
    'Notifications: absence alerts, tier changes, excuse decisions and barred warnings are written to an outbox and to the student portal. No email or SMS is sent; guardian contacts are example.com addresses and 0900000xxx numbers.',
    'Supporting documents for excuse requests: only the file name and size are kept. The file is not read, uploaded or stored.',
    'The QR-style grid next to the check-in code and the barcode on exam slips are decorative; nothing scans them.',
    'The sample term is built around today: registers, excuses, interventions and messages are generated so that today falls in week 10 of 14, and the data moves with the calendar when you come back.',
    'Face matching: no face detection or recognition runs in the browser. The similarity score and the closest other-template score are generated from the chosen scenario; the rules applied to them are real.',
    'Liveness: the blink check (eye aspect ratio below 0.25, two blinks) is animated from generated values. It follows the older version of the face service; the current one has no liveness step.',
    'Geofence: no location is read. The device distance from the hall is generated, then checked against the 50 m rule.',
    'Face templates: enrolment stores a random placeholder instead of an encrypted 512-number embedding.',
    'Image quality with the sample face is made up. With the camera, brightness, contrast and Laplacian sharpness are measured from real frames in the page (size, pose and symmetry are fixed estimates); frames are never stored or sent.',
    'Sign-in checks the sample accounts in the browser; there are no tokens or sessions on a server. Live updates are local re-renders, not WebSocket broadcasts.'
  ],
  added: [
    'Class attendance: sections with a weekly timetable, classes generated for the term skipping holidays, and a lecturer register with one control per student, Mark all present, minutes late, notes, keyboard marking (arrow keys, P/L/A/E, Enter) and a sticky summary. Registers lock after a configurable number of hours (48 by default); after that only the attendance office can change them, with a reason that is audited. Registers not taken are listed for lecturers and the office.',
    'Configurable attendance codes (present, late, late excused, absent, excused, medical, official activity) with their effect on the percentage; codes can be added, edited and deactivated, and cannot be deleted once used.',
    'Absence excuse requests: students choose a date range, see the classes it covers, pick a reason and attach a document name. Lecturers decide requests that only touch their own classes, the office decides any; approve, reject with a reason, or ask for more information. Approval converts the absences to the excuse code, is audited, and later registers default to it.',
    'Exam eligibility from class attendance: a configurable minimum (85% by default) per course, OK / at risk / barred standings with a plain-language projection, refusal at the exam door for barred students, and audited waivers by the attendance office.',
    'Early-warning tiers from the registers (overall rate, recent and consecutive absences), a watchlist with reasons, trend and last contact, interventions with follow-ups, and a printable warning letter that records itself as an intervention.',
    'Notification rules with editable templates and a preview, guardian contacts with opt-in, an outbox for the office and an inbox in the student portal.',
    'Exam seat plans from the hall layout (rows and columns, spare seats, every other seat), shown at check-in and on the exam slip, with printable seat plans and door lists; an incident log for exams; and admission after a manual ID check when the face check fails, marked MANUAL and audited.',
    'A student portal: attendance per course with projection and class history, excuse requests, exam slips, notifications, and self check-in with the class code.',
    'Class attendance reports: rate by course and by week, a weekday strip, chronic absence, register compliance by lecturer and excuse turnaround, with a period filter and CSV for every table. Settings for the term, holidays, rules, codes and templates, with inline validation.',
    'A student registry with search, programme and status filters, student detail with enrolment status and attendance history, registration, editing, and suspend/reactivate. The original had an unconnected registration form and no student list.',
    'Face enrolment joined to the registry, with an explicit consent step, frame-by-frame quality and template replacement or deletion. The original enrolment wizard was a placeholder.',
    'Exam session create, edit and cancel (with a reason), hall and invigilator clash checks, and per-session rosters. The original attendance service had no endpoint to create, update or delete sessions, and its create dialog was not wired up.',
    'Roster-based check-in: students must be on the session roster, and roster students who never check in are shown and counted as absent once the session ends.',
    'Manual overrides that are saved and audited, including marking a roster student who never checked in. The original override dialog only logged to the console.',
    'An audit log screen for overrides and administrative changes, and a log of refused check-in attempts with the failing step.',
    'Reports by session, by student and by course with CSV export. The original reports page called a reporting service that was never built.',
    'Dashboards for each role computed from the records (the original dashboard showed fixed sample figures), with linked figures and a list of what needs attention.',
    'A scenario control on the check-in station to show each refusal path (weak match, look-alike, different person, photo, outside the hall).'
  ],
  changed: [
    'Sign-in uses a username and password for four roles (administrator, lecturer, invigilator, student); the original React login was mocked to always return an administrator.',
    'The FACULTY role is now LECTURER; stored data from earlier builds is migrated when the page loads.',
    'The exam roster check also checks class attendance against the minimum (with waivers), and new exam rosters default to the students enrolled in the course instead of the whole programme.',
    'Role naming is unified as ADMINISTRATOR (one original front end used ADMIN, which did not match the back end).',
    'The face-match similarity is passed to check-in as the confidence score. In the original, the face and attendance services were not wired together and the client supplied the score.',
    'The attendance CSV (same columns and attendance_YYYY-MM-DD.csv file name as the original faculty export) is available on every attendance board and includes roster students without a record.',
    'Check-in runs every step in one visible pipeline: face service checks first, then the attendance rules in the attendance service order.'
  ],
  backend: [
    'Auth service with hashed passwords, short-lived tokens and the original rate limiting.',
    'Attendance service endpoints for session create/update/cancel, rosters, and overrides that write the audit log in the same transaction.',
    'Face service for enrolment and verification with encrypted templates, plus a liveness step, called server-side so the confidence score cannot be supplied by the client.',
    'Hall coordinates and device geolocation for the geofence, and device identifiers for the fraud checks (also needed to make code check-in resistant to sharing).',
    'Integration with the student information system and timetabling: enrolments, sections, rooms and term dates would be imported rather than kept here.',
    'A messaging provider for email and SMS with delivery status, and document storage with virus scanning and retention rules for excuse attachments.',
    'Scheduled jobs for alerts and tier changes, and server-side enforcement of register locks and permissions.',
    'WebSocket broadcasts for the live attendance board, and a reporting/export service.',
    'Consent records and a retention policy for biometric templates.'
  ]
};
