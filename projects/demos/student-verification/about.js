// "About this build" panel: provenance, what is simulated, and what changed from the original project.
export const about = {
  product: 'ExamCheck Verification & Attendance',
  origin: 'ExamCheck started as a senior project at HiLCoE School of Computer Science and Technology: an automated student verification and exam attendance system, where students are identified at the exam door by face and attendance is recorded by the check-in rules.',
  stack: 'Spring Boot microservices (authentication with JWT, attendance with PostgreSQL, Flyway, Redis and STOMP WebSockets), React front ends, and a Python Flask face service using InsightFace embeddings (an earlier version used dlib facial landmarks with blink-based liveness).',
  summary: 'The thresholds and decision rules are the ones the original services use: image quality at least 0.35, face similarity at least 0.55, the uniqueness check against other enrolled faces (closest other below 0.70, or the match ahead by more than 0.10), enrolment that keeps frames of quality 0.35 or more and averages the best five, check-in opening 30 minutes before the start with LATE after start + 15 minutes, confidence at least 0.8, and overrides by invigilators or administrators with a reason of up to 200 characters.',
  simulated: [
    'Face matching: no face detection or recognition runs in the browser. The similarity score and the closest other-template score are generated from the chosen scenario; the rules applied to them are real.',
    'Liveness: the blink check (eye aspect ratio below 0.25, two blinks) is animated from generated values. It follows the older version of the face service; the current one has no liveness step.',
    'Geofence: no location is read. The device distance from the hall is generated, then checked against the 50 m rule.',
    'Face templates: enrolment stores a random placeholder instead of an encrypted 512-number embedding.',
    'Image quality with the sample face is made up. With the camera, brightness, contrast and Laplacian sharpness are measured from real frames in the page (size, pose and symmetry are fixed estimates); frames are never stored or sent.',
    'Sign-in checks the sample accounts in the browser; there are no tokens or sessions on a server. Live updates are local re-renders, not WebSocket broadcasts.'
  ],
  added: [
    'A student registry with search, programme and status filters, student detail with enrolment status and attendance history, registration, editing, and suspend/reactivate. The original had an unconnected registration form and no student list.',
    'Face enrolment joined to the registry, with an explicit consent step, frame-by-frame quality and template replacement or deletion. The original enrolment wizard was a placeholder.',
    'Exam session create, edit and cancel (with a reason), hall and invigilator clash checks, and per-session rosters. The original attendance service had no endpoint to create, update or delete sessions, and its create dialog was not wired up.',
    'Roster-based check-in: students must be on the session roster, and roster students who never check in are shown and counted as absent once the session ends.',
    'Manual overrides that are saved and audited, including marking a roster student who never checked in. The original override dialog only logged to the console.',
    'An audit log screen for overrides and administrative changes, and a log of refused check-in attempts with the failing step.',
    'Reports by session, by student and by course with CSV export. The original reports page called a reporting service that was never built.',
    'Dashboards for each role computed from the records (the original dashboard showed fixed sample figures), and a faculty view limited to the courses they teach.',
    'A scenario control on the check-in station to show each refusal path (weak match, look-alike, different person, photo, outside the hall).'
  ],
  changed: [
    'Sign-in uses a username and password for three roles; the original React login was mocked to always return an administrator.',
    'Role naming is unified as ADMINISTRATOR (one original front end used ADMIN, which did not match the back end).',
    'The face-match similarity is passed to check-in as the confidence score. In the original, the face and attendance services were not wired together and the client supplied the score.',
    'The attendance CSV (same columns and attendance_YYYY-MM-DD.csv file name as the original faculty export) is available on every attendance board and includes roster students without a record.',
    'Check-in runs every step in one visible pipeline: face service checks first, then the attendance rules in the attendance service order.'
  ],
  backend: [
    'Auth service with hashed passwords, short-lived tokens and the original rate limiting.',
    'Attendance service endpoints for session create/update/cancel, rosters, and overrides that write the audit log in the same transaction.',
    'Face service for enrolment and verification with encrypted templates, plus a liveness step, called server-side so the confidence score cannot be supplied by the client.',
    'Hall coordinates and device geolocation for the geofence, and device identifiers for the fraud checks.',
    'WebSocket broadcasts for the live attendance board, and a reporting/export service.',
    'Consent records and a retention policy for biometric templates.'
  ]
};
