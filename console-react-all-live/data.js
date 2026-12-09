// ZeroTape console — demo data + backend mapping (single data layer).
// Ported verbatim from the console prototype (live v68, 2026-12-02).
// SYNTHETIC DEMO DATA ONLY — in-memory, nothing is persisted, no backend
// is called. Every view reads and writes through the store in store.js,
// and every store action maps to a real endpoint in docs/api-contract.md
// via ENDPOINTS below. Nothing here invents an endpoint: anything the
// contract does not name yet is marked 'demo-local' in ENDPOINTS and in
// the README — do NOT wire those to src/api.js until Aditya contracts
// them (see README.md, "Not yet contracted").
//
// Plain words in the UI: the visible strings below are the short plain
// copy from the prototype. Endpoint names, API terms and role codes live
// in this file and in code comments only — never on screen.
//
// Mentor = Teacher: the same console, the same access, the same lists.
// The two seat names only ever differ in the signed-in line.


export const ENDPOINTS = {
    briefing:'GET /briefing',
    contracts:'GET /contracts',
    decision:'POST /contracts/{id}/decision',
    jobs:'GET /jobs',
    jobsOversight:'GET /jobs/oversight',
    remind:'POST /jobs/remind',
    modules:'GET /modules',
    addModule:'POST /modules',
    centre:'POST /centre',
    auditVerify:'GET /audit/verify',
    mailThreads:'GET /mail/threads',
    mailCheck:'POST /mail/check',
    mailOutbox:'GET /mail/outbox',
    meetings:'GET /meets',
    teacherRequests:'GET /contracts',
    atRiskNotes:'POST /students/{id}/notes',
    /* Pause-with-direction stays demo-local: ON_HOLD lives in
       decisions.md only, and the contract names no pause endpoint. */
    pauseDirection:'demo-local · pause a decision',
    /* Mentor / Teacher — live reads, verified 2026-12-02 against the
       contract + main.py (see learning.js, modules.js, rules.js).
       The class list stays demo-local: GET /cohorts has no contract
       row (only the launch is contracted), so there is no honest
       read to fill it from. */
    atRisk:'GET /students/at-risk',
    checkWork:'GET /evidence/jobs',
    lessons:'GET /misconceptions',
    cohort:'demo-local · start a class (GET /cohorts not contracted)',
    suggestRule:'POST /rules/propose',
    /* Student — live reads, verified 2026-12-02 (see student.js).
       The student's own id comes from GET /briefing's identity key,
       never from the demo seat picker. */
    deadlines:'GET /deadlines?student_id=',
    studentDecisions:'GET /contracts',
    holdings:'GET /students/{id}/transparency',
    appeal:'POST /contracts/{id}/appeal',
    /* Assistant — the digest reads the same briefing the home page
       uses; a proposal is a contract the Assistant sets up for the
       Dean (POST /contracts, prose-only in the contract — see
       propose.js). "Send to Dean" has no endpoint and stays demo. */
    digest:'GET /briefing',
    propose:'POST /contracts',
    /* Dean — department setup + policy, verified 2026-12-02 (see
       departments.js, rules.js). Policy approve stays demo-local:
       GET /rules/proposals and the decide endpoint have no contract
       row. */
    departments:'GET /departments',
    policyVersions:'GET /policy/versions',
    policyCompile:'POST /policy/compile',
    /* Developer + Auditor — live system views, verified 2026-12-02
       (see developer.js, auditor.js). The Auditor has no X-ZT-Role
       seat: its trust scores and fairness scan run with the developer
       header (read-only checks), and its veto stays demo-local —
       the veto is automatic inside negotiation, there is no endpoint
       to call. */
    sysHealth:'GET /system/health',
    sysControls:'POST /agents/{name}/toggle · POST /system/pause · POST /system/safe-mode · POST /agents/{name}/shadow',
    chaosChecks:'POST /chaos/run · GET /chaos/last',
    brainReport:'POST /brain/report-card · GET /brain/report-card/last · GET /brain-lab/report-card · GET /brain-lab/shadow',
    incidents:'GET /incidents · POST /incidents/{id}/resolve',
    watchers:'GET /watchers/settings · PATCH /watchers/settings · GET /watchers/log · POST /watchers/run',
    liveView:'WS /ws/telemetry',
    veto:'demo-local · auditor veto (no role seat, no endpoint — automatic)',
    fairnessScan:'GET /brain/shield/cases · POST /brain/shield/run',
    trustScores:'GET /agents/trust'
  };

export const HOME = {
    Dean:{hello:'Everything you need, one screen.',stats:[['3','Open requests',''],['2','Meetings waiting','att'],['2','New mail',''],['1','Needs a human','urg']],brief:'3 requests moved. 2 people want to meet you. 2 new mail.',rec:'Start with the similarity flag.',queue:[['Similarity flag — needs a person','Short oral check suggested · a teacher decides · Ref 1,201','Needs human'],['Student asks for 7 extra days — Data Structures','Just proposed · see it in Decisions · Ref 1,205','Proposed'],['2 meetings waiting for a yes or no','See them in Meetings','Waiting'],['2 new mail','Read them in Mail','New'],['Jobs — 2 people waiting','Remind them from the Jobs tab','Waiting']]},
    Teacher:{hello:'Your classes, your students.',stats:[['28','Students in your classes',''],['3','Students need help','att'],['4','Work to check',''],['3','Requests waiting','urg']],brief:'3 students need help. 4 pieces of work to check. 2 short lessons ready.',rec:'Start with the students who need help.',queue:[['3 students need help — see why','Recursion, missed work, low scores · At-risk students','Needs help'],['Student work to check — 4 pieces','Similarity by method · suggest a check, never a verdict','To check'],['2 short lessons ready to send','Recursion and joins — approve in Short lessons','Ready'],['Student asks for 7 extra days — Data Structures','At Countered · your call in Requests · Ref 1,205','Countered'],['1 meeting waiting · 2 new mail','See Meetings and Mail','Waiting']]},
    Mentor:{hello:'Your classes, your students.',stats:[['28','Students in your classes',''],['3','Students need help','att'],['4','Work to check',''],['3','Requests waiting','urg']],brief:'3 students need help. 4 pieces of work to check. Your 4-day suggestion is live on the extension request.',rec:'Start with the students who need help.',queue:[['Your suggestion is live — 7 extra days request','You suggested 4 days · Ref 1,205','Countered'],['3 students need help — see why','Recursion, missed work, low scores · At-risk students','Needs help'],['Student work to check — 4 pieces','Shared with Teachers · Check work','To check'],['2 short lessons ready to send','Recursion and joins — approve in Short lessons','Ready'],['1 meeting waiting · 2 new mail','See Meetings and Mail','Waiting']]},
    Student:{hello:'Your work, your record.',stats:[['3','Deadlines coming','att'],['1','Request open',''],['2','Decisions about you',''],['2','New mail','']],brief:'Your 7-day extension is at Countered — a Mentor suggested 4 days. 3 deadlines are coming. 2 new mail.',rec:'Check your deadlines first.',queue:[['You asked for 7 extra days — Data Structures','At Countered · a Mentor suggested 4 days · Ref 1,205','Waiting'],['Data Structures assignment due Fri 12 Dec','CS-201 · see Deadlines','Coming'],['2 new mail','Read them in Mail','New'],['Not happy with a decision?','You can appeal — see Appeal','Your call']]},
    Assistant:{hello:'The Dean\u2019s office, organised.',stats:[['6','Courses live',''],['3','Open requests',''],['5','Jobs in flight',''],['0','Final calls','urg']],brief:'3 requests moved. 2 jobs finished.',rec:'Send the lab re-sit to vote — it closes today.',queue:[['Lab re-sit — vote closes today','Voting · Ref 1,204','Voting'],['Courses — 6 live','Add or edit in Courses & Subjects','Live'],['Jobs — Dean\u2019s office','2 waiting to be sent on','Waiting']]},
    Developer:{hello:'How the system is running.',stats:[['324','System checks passing','up'],['6','Agents online',''],['2','Referees watching',''],['100%','Record checks out','up']],brief:'All agents online. Record checks out.',rec:'Nothing urgent.',queue:[['Decision record','Checks out from start to finish','Checked'],['Referees — Groq · Gemini','Can block, never vote · 0 blocks this week','Watching'],['Student asks for 7 extra days — Data Structures','Next record entry when it finishes · Ref 1,205','Proposed']]},
    Auditor:{hello:'Fairness only. Nothing else.',stats:[['2','Decisions to check','att'],['0','Vetoes this week',''],['128','Decisions scanned',''],['95','Trust — overall','up']],brief:'2 decisions need a fairness look. The TA helpers pattern looks uneven.',rec:'Start with the TA helpers.',queue:[['TA helpers — one class got 3, another got none','No reason written down · Decisions to check','Looks unfair'],['Fairness scan is due','128 decisions to check · Fairness scan','Due'],['Trust scores updated','From the record · Trust scores','Updated']]}
  };

export const auditEntries = [
    {label:'Lab re-sit moved to Voting',meta:'Ref 1,204 · today 09:12'},
    {label:'Attendance waiver — evidence received from teacher',meta:'Ref 1,203 · today 08:47'},
    {label:'Course CS-201 Data Structures published',meta:'Courses · yesterday 16:20'}
  ];

export const courses = [['CS-201','Data Structures','Teacher seat'],['CS-305','Database Systems','Teacher seat'],['MA-110','Discrete Mathematics','Mentor seat'],['CS-410','Capstone Project','Dean seat']];

export const jobs = [['Dean','Finish the 7-day extension once voting closes','Waiting'],['Teacher','Check 4 pieces of student work','In progress'],['Mentor','Add your suggestion to the 7-day extension','Done'],['Student','Answer your teacher\u2019s mail about the extension','Waiting'],['Assistant','Send the lab re-sit to vote before it closes','Waiting'],['Developer','Check the record after the next finish','Waiting']];

export const STAGES = ['Proposed','Objected','Countered','Voting','Done'];

export const STAGE_TEXT = ['0:00 — Proposed. The Student proposes 7 extra days for Data Structures, citing a documented outage.','Objected. The Red-Team Auditor objects: the outage window covers 2 of the 7 days asked for.','Countered. The Mentor suggests 4 days — an earlier similar request got 4 days.','Voting. Dean, Teacher and Mentor vote. Groq and Gemini watch over it — they can block a decision, never vote.','Done. The Dean has made the call, and it is written into the record. Don\u2019t trust, verify.'];

export const demoContracts = [
    {id:'1,204',title:'Student asks for a lab re-sit',meta:'Voting \u00b7 closes today',status:'Voting',cls:'warn',decided:false},
    {id:'1,203',title:'Student asks to miss class — medical reason',meta:'Evidence with teacher \u00b7 teacher-upload only',status:'Objected',cls:'',decided:false},
    {id:'1,201',title:'Similarity flag — needs a short oral check',meta:'Similarity is not a verdict \u2014 a human teacher decides',status:'Needs human',cls:'urgent',decided:false}
  ];

export const demoMeetings = [
    {id:'m1',who:'Mentor',title:'Mentor wants to talk about the 7-day extension',meta:'Asked today · 20 minutes',slot:'Today, 3:30 pm',status:'Waiting',cls:'warn',done:false,altOpen:false},
    {id:'m2',who:'Teacher',title:'Teacher wants to talk about the similarity flag',meta:'Asked today · 30 minutes',slot:'Tomorrow, 10:00 am',status:'Waiting',cls:'warn',done:false,altOpen:false},
    {id:'m3',who:'Assistant',title:'Assistant — plan the week ahead',meta:'Confirmed yesterday',slot:'Friday, 11:00 am',status:'Confirmed',cls:'good',done:true,altOpen:false}
  ];

export const ALT_SLOTS = ['Today, 5:00 pm','Tomorrow, 9:00 am','Tomorrow, 2:30 pm'];

export const demoMail = [
    {id:'t1',from:'Mentor',subject:'About the 7-day extension',snippet:'I suggested 4 days — an earlier similar request got 4…',body:'I suggested 4 days for the Data Structures extension. An earlier similar request got 4 days, and the outage only covers 2 of the 7 days asked for. Happy to talk it through if you want.',meta:'Mentor · today 09:40',unread:true},
    {id:'t2',from:'Teacher',subject:'Similarity flag — oral check booked',snippet:'I have booked a short oral check for Thursday…',body:'I have booked a short oral check for Thursday morning. This is not a verdict — the check is just a conversation, and I will decide after hearing the student.',meta:'Teacher · today 08:15',unread:true},
    {id:'t3',from:'Assistant',subject:'Lab re-sit — vote closes today',snippet:'A reminder that voting on the lab re-sit closes…',body:'A reminder that voting on the lab re-sit closes today. Two votes are in. Nothing else is waiting from my side.',meta:'Assistant · yesterday 16:02',unread:false}
  ];

export const tMeetings = [
    {id:'tm1',who:'Student',title:'Student wants to talk about the extension',meta:'Asked today · 15 minutes · by mail first, as students are email-only',slot:'Tomorrow, 11:30 am',status:'Waiting',cls:'warn',done:false,altOpen:false},
    {id:'tm2',who:'Dean',title:'Dean — short talk on students who need help',meta:'Confirmed yesterday',slot:'Friday, 10:00 am',status:'Confirmed',cls:'good',done:true,altOpen:false}
  ];

export const tMail = [
    {id:'tt1',from:'Dean',subject:'Students who need help — this week',snippet:'Three students need a check-in this week…',body:'Three students need a check-in this week — the list is in At-risk students. A short talk is enough for now. Thank you.',meta:'Dean · today 09:05',unread:true},
    {id:'tt2',from:'Assistant',subject:'Short lesson draft is ready',snippet:'The recursion lesson draft is ready for you…',body:'The 5-minute recursion lesson draft is ready in Short lessons. Nothing sends until you approve it.',meta:'Assistant · today 08:20',unread:true},
    {id:'tt3',from:'Mentor',subject:'Extension — I suggested 4 days',snippet:'Sharing my note on the 7-day extension…',body:'Sharing my note: I suggested 4 days for the Data Structures extension, from an earlier similar request. Your call is in Requests.',meta:'Mentor · yesterday 15:44',unread:false}
  ];

export const sMeetings = [
    {id:'sm1',who:'Teacher',title:'Teacher wants a short talk about your work',meta:'Asked today · 15 minutes · details also come by mail',slot:'Thursday, 10:00 am',status:'Waiting',cls:'warn',done:false,altOpen:false},
    {id:'sm2',who:'Mentor',title:'Mentor — check-in about your extension',meta:'Confirmed yesterday',slot:'Friday, 12:30 pm',status:'Confirmed',cls:'good',done:true,altOpen:false}
  ];

export const sMail = [
    {id:'st1',from:'Teacher',subject:'Your extension — where it stands',snippet:'Your request is being looked at…',body:'Your 7-day extension request for Data Structures is being looked at. A Mentor suggested 4 days. You will get the final answer here and by mail — you do not need to chase anyone.',meta:'Teacher · today 09:12',unread:true},
    {id:'st2',from:'Mentor',subject:'I suggested 4 days for you',snippet:'Sharing why I suggested 4 days…',body:'I suggested 4 days for your extension, because an earlier similar request got 4 days and the outage covered 2 of the days you asked about. The Dean makes the final call.',meta:'Mentor · today 08:40',unread:true},
    {id:'st3',from:'Assistant',subject:'Your Data Structures deadline',snippet:'A reminder about Friday…',body:'A reminder: the Data Structures assignment is due Friday 12 December. If your extension is approved, your new date will show in Deadlines.',meta:'Assistant · yesterday 15:20',unread:false}
  ];

export const aMeetings = [
    {id:'am1',who:'Dean',title:'Dean — plan the week ahead',meta:'Asked today · 20 minutes',slot:'Tomorrow, 9:30 am',status:'Waiting',cls:'warn',done:false,altOpen:false},
    {id:'am2',who:'Teacher',title:'Teacher — short talk on the digest',meta:'Confirmed yesterday',slot:'Friday, 11:00 am',status:'Confirmed',cls:'good',done:true,altOpen:false}
  ];

export const aMail = [
    {id:'at1',from:'Dean',subject:'Please send today\u2019s digest by 4 pm',snippet:'The short version is fine…',body:'The short version is fine — what moved, what is waiting, and anything that needs me today. Thank you.',meta:'Dean · today 09:20',unread:true},
    {id:'at2',from:'Teacher',subject:'Lab re-sit — voting closes today',snippet:'Two votes are in…',body:'Two votes are in on the lab re-sit. It closes today — worth a line in the digest so the Dean sees it.',meta:'Teacher · today 08:48',unread:true},
    {id:'at3',from:'Developer',subject:'Record check passed this morning',snippet:'All entries link up…',body:'The morning record check passed — all entries link up in order. Nothing for the digest unless you want the reassurance line.',meta:'Developer · yesterday 17:10',unread:false}
  ];

export const digestItems = [
    ['3 requests moved','The 7-day extension reached Countered · the lab re-sit is at Voting · one new request came in'],
    ['2 meetings waiting','Mentor and Teacher are waiting for the Dean\u2019s yes'],
    ['2 new mail for the Dean','Extension note from the Mentor · oral check booked by the Teacher'],
    ['1 thing needs a person','The similarity flag — a teacher does a short oral check first']
  ];

export const proposals = [
    {title:'Student asks for a lab re-sit',why:'Voting closes today',status:'With the Dean',cls:'warn'},
    {title:'Student asks to miss class — medical reason',why:'Note is with the teacher',status:'Dean said yes',cls:'good'}
  ];

export const dMeetings = [
    {id:'dm1',who:'Dean',title:'Dean — five minutes on system health',meta:'Asked today · 15 minutes',slot:'Tomorrow, 10:30 am',status:'Waiting',cls:'warn',done:false,altOpen:false}
  ];

export const dMail = [
    {id:'dt1',from:'Assistant',subject:'Digest sent — one line is about the record',snippet:'I mentioned the record check…',body:'I mentioned this morning\u2019s record check in today\u2019s digest. Shout if the wording needs to be plainer.',meta:'Assistant · today 10:02',unread:true},
    {id:'dt2',from:'Dean',subject:'Keep shadow mode on for now',snippet:'Until the new rule settles…',body:'Keep shadow mode on for the new lab re-sit rule until it settles. Tell me when the shadow report looks clean.',meta:'Dean · yesterday 14:30',unread:false}
  ];

export const healthItems = [
    ['Decision record','Every entry links to the one before it — checked this morning','Good','good'],
    ['Agents answering','All 6 agents replied to the morning ping','Good','good'],
    ['Referees watching','Groq and Gemini are watching — they can block, never vote','Watching','sky'],
    ['Mail link','Sign-in links and mail are going out on time','Good','good'],
    ['One slow check','The full record check took longer than usual yesterday — watching it','Watch','warn']
  ];

export const agentList = [
    {name:'Dean',job:'Makes the final call',on:true},
    {name:'Student',job:'Asks and appeals',on:true},
    {name:'Mentor',job:'Suggests and supports — same as Teacher',on:true},
    {name:'Assistant',job:'Organises for the Dean',on:true},
    {name:'Red-Team Auditor',job:'Blocks unfair decisions — never votes',on:true},
    {name:'Developer',job:'Keeps the system running',on:true},
    {name:'Groq · Gemini',job:'Referees — can block, never vote',on:true}
  ];

export const chaosChecks = [
    {id:'c1',name:'One agent goes silent mid-vote',what:'The vote must wait, not guess',done:false,result:''},
    {id:'c2',name:'A record entry is changed by hand',what:'The next check must catch it',done:false,result:''},
    {id:'c3',name:'Two decisions land at the same second',what:'Both must land, in order, neither lost',done:false,result:''}
  ];

export const devFairChecks = [
    {id:'f1',name:'Same request, different student names',what:'The answer must stay the same',done:false,result:''},
    {id:'f2',name:'Extension days vs earlier similar requests',what:'Days given must match the precedent',done:false,result:''}
  ];

export const brainItems = [
    ['128','Decisions this week'],
    ['4 days','Given on the extension — matches the earlier similar request'],
    ['0','Referee blocks this week'],
    ['9 in 10','Decisions matched an earlier similar one']
  ];

export const incidents = [
    {id:'i1',title:'Full record check ran slow',meta:'Yesterday · took 3× longer than usual · no decisions were affected',status:'Open',cls:'warn',done:false},
    {id:'i2',title:'One sign-in link arrived late',meta:'Last week · student was email-only, link resent by the teacher',status:'Handled',cls:'good',done:true}
  ];

export const vetoItems = [
    {id:'v1',title:'TA helpers shared out — one class got 3, another got none',meta:'Same need, very different answer · no reason written down',flag:'Looks unfair',status:'Needs your call',cls:'warn',acted:false},
    {id:'v2',title:'Student asks for 7 extra days — Data Structures',meta:'A Mentor suggested 4 days · an earlier similar request got 4 days',flag:'Matches precedent',status:'Needs your call',cls:'warn',acted:false},
    {id:'v3',title:'Lab re-sit moved to Voting',meta:'Same steps as the last three re-sits · nothing unusual',flag:'Matches precedent',status:'Needs your call',cls:'warn',acted:false}
  ];

export const trustScores = [
    ['Dean',96,'Final calls match precedent almost every time'],
    ['Assistant',97,'Proposals are complete and on time'],
    ['Mentor',95,'Suggestions match earlier similar requests'],
    ['Teacher',94,'Oral checks booked before any call on similar work'],
    ['Developer',93,'Incidents written up plainly and on time'],
    ['Student',91,'Appeals give a clear reason in plain words']
  ];

export const sDeadlines = [
    {what:'Data Structures assignment',course:'CS-201 · Data Structures',when:'Fri 12 Dec',cls:'warn',note:'Your extension request could move this — see Decisions about you.'},
    {what:'Database Systems — lab work',course:'CS-305 · Database Systems',when:'Tue 16 Dec',cls:'sky',note:''},
    {what:'Discrete Mathematics quiz',course:'MA-110 · Discrete Mathematics',when:'Fri 19 Dec',cls:'sky',note:''}
  ];

export const sDecisions = [
    {id:'1,205',title:'You asked for 7 extra days — Data Structures',meta:'A Mentor suggested 4 days · the Dean makes the final call',status:'Waiting — at Countered',cls:'warn',final:false},
    {id:'1,198',title:'Library fine waived',meta:'Decided last week · saved in the record',status:'Final — yes',cls:'good',final:true}
  ];

export const sHoldings = [
    ['Your name and university email','So we know who each request belongs to.'],
    ['Your requests and appeals','What you asked for, and what was decided.'],
    ['Your work, when a teacher uploads it','Only teachers upload work for a check — you never upload your own.'],
    ['Decisions about you','Every decision, saved in the record — check it in Record check.']
  ];

export const atRisk = [
    {id:'a1',name:'Aarav — Data Structures',why:'Missed 2 deadlines · keeps mixing up the base case in recursion',tag:'Needs help',cls:'warn',done:false},
    {id:'a2',name:'Simran — Database Systems',why:'Scores dropped in the last 2 quizzes · joins are the mix-up',tag:'Needs help',cls:'warn',done:false},
    {id:'a3',name:'Rohan — Discrete Mathematics',why:'Missed 3 classes in a row · no work handed in this week',tag:'Watch',cls:'sky',done:false}
  ];

export const checkWork = [
    {id:'w1',title:'Data Structures — recursion task',student:'One student · work uploaded by a teacher',parts:'Same words 22% · Same steps 48% · Same method 81%',note:'Same method is high, words are low — often just the taught way. A short talk will clear it up.',status:'Needs a check',cls:'warn',acted:false},
    {id:'w2',title:'Database Systems — joins task',student:'One student · work uploaded by a teacher',parts:'Same words 64% · Same steps 31% · Same method 44%',note:'Same words are high, steps are not — worth a short talk before you decide.',status:'Needs a check',cls:'warn',acted:false},
    {id:'w3',title:'Data Structures — sorting task',student:'One student · work uploaded by a teacher',parts:'Same words 12% · Same steps 18% · Same method 35%',note:'All low — looks like normal class overlap.',status:'Needs a check',cls:'warn',acted:false},
    {id:'w4',title:'Capstone — project plan',student:'One group · work uploaded by a teacher',parts:'Same words 28% · Same steps 26% · Same method 40%',note:'All low to middling — normal for a shared brief.',status:'Needs a check',cls:'warn',acted:false}
  ];

export const lessons = [
    {id:'l1',title:'Recursion — the base case, in 5 minutes',who:'For 14 students in Data Structures',body:'One idea: every recursion needs a stop. Two short examples, then one try-it question.',status:'Ready',cls:'sky',sent:false},
    {id:'l2',title:'Joins — which table gives what, in 5 minutes',who:'For 9 students in Database Systems',body:'One idea: a join lines up rows that match. One worked example, then one try-it question.',status:'Ready',cls:'sky',sent:false}
  ];

export const cohorts = [
    {name:'Data Structures — Group A',course:'CS-201 — Data Structures',plan:'Recursion basics + one lab',status:'Live'}
  ];

export const tRequests = [
    {id:'1,205',title:'Student asks for 7 extra days — Data Structures',meta:'At Countered · a Mentor suggested 4 days',status:'Countered',cls:'sky',decided:false},
    {id:'1,204',title:'Student asks for a lab re-sit',meta:'Voting · closes today',status:'Voting',cls:'warn',decided:false},
    {id:'1,203',title:'Student asks to miss class — medical reason',meta:'Note is with you · teacher-upload only',status:'With you',cls:'',decided:false}
  ];

export const suggestedRules = [
    {text:'If work looks similar, suggest a short oral check — never accuse',scope:'Whole department',status:'Approved — in force',cls:'good'},
    {text:'Lab re-sits must happen within 10 working days',scope:'Whole department',status:'Waiting for the Dean',cls:'warn'}
  ];

export const TEACHER_ORDER = ['home','atrisk','checkwork','trequests','meetings','mail','jobs','lessons','cohort','tsuggest','tcourses','audit','decisions','dept','policy','sdeadlines','sdecisions','sdata','sappeal'];

export const DEAN_ORDER = ['home','decisions','meetings','jobs','mail','dept','policy','audit','atrisk','checkwork','lessons','cohort','trequests','tsuggest','tcourses','sdeadlines','sdecisions','sdata','sappeal'];

export const STUDENT_ORDER = ['home','sdeadlines','sdecisions','mail','meetings','jobs','sappeal','sdata','audit','decisions','atrisk','checkwork','lessons','cohort','trequests','tsuggest','tcourses','dept','policy'];

export const ASSISTANT_ORDER = ['home','adigest','apropose','mail','meetings','jobs','acourses','audit','decisions','atrisk','checkwork','lessons','cohort','trequests','tsuggest','tcourses','dept','policy','sdeadlines','sdecisions','sdata','sappeal','dhealth','dcontrols','dchecks','dbrain','dincidents','dlive','aveto','ascan','atrust'];

export const DEVELOPER_ORDER = ['home','dhealth','dcontrols','dchecks','dbrain','dincidents','dlive','jobs','mail','meetings','audit','decisions','atrisk','checkwork','lessons','cohort','trequests','tsuggest','tcourses','dept','policy','sdeadlines','sdecisions','sdata','sappeal','adigest','apropose','acourses','aveto','ascan','atrust'];

export const AUDITOR_ORDER = ['home','aveto','ascan','atrust','audit','decisions','atrisk','checkwork','lessons','cohort','trequests','tsuggest','tcourses','dept','policy','sdeadlines','sdecisions','sdata','sappeal','adigest','apropose','acourses','dhealth','dcontrols','dchecks','dbrain','dincidents','dlive','meetings','jobs','mail'];

export const NAV_GROUP = {home:'start',decisions:'work',atrisk:'work',checkwork:'work',lessons:'work',cohort:'work',trequests:'work',tsuggest:'work',jobs:'work',sdeadlines:'work',sdecisions:'work',adigest:'work',apropose:'work',dhealth:'work',dcontrols:'work',dchecks:'work',dbrain:'work',dincidents:'work',dlive:'work',aveto:'work',ascan:'work',atrust:'work',meetings:'talk',mail:'talk',dept:'setup',policy:'setup',tcourses:'setup',acourses:'setup',sdata:'record',sappeal:'record',audit:'record'};

export const NAV_GROUP_ORDER = ['start','work','talk','setup','record'];

export const BOTTOM_BAR = {
    Dean:[['home','Home'],['decisions','Decisions'],['meetings','Meetings'],['mail','Mail']],
    Teacher:[['home','Home'],['atrisk','At-risk'],['checkwork','Check work'],['mail','Mail']],
    Mentor:[['home','Home'],['atrisk','At-risk'],['checkwork','Check work'],['mail','Mail']],
    Student:[['home','Home'],['sdeadlines','Deadlines'],['sdecisions','Decisions'],['mail','Mail']],
    Assistant:[['home','Home'],['adigest','Digest'],['apropose','Propose'],['mail','Mail']],
    Developer:[['home','Home'],['dhealth','Health'],['dincidents','Incidents'],['mail','Mail']],
    Auditor:[['home','Home'],['aveto','Check'],['ascan','Scan'],['audit','Record']]
  };

export const ASK_CHIPS = {
    Dean:['What is waiting on me?','Tell me about the 7-day extension','Which jobs are waiting?','Who wants to meet me?','Any new mail?','Which courses are live?'],
    Teacher:['Who needs help?','What work needs checking?','Which lessons are ready?','Tell me about the 7-day extension','Who wants to meet me?','Any new mail?'],
    Mentor:['Who needs help?','What work needs checking?','Which lessons are ready?','Tell me about the 7-day extension','Who wants to meet me?','Any new mail?'],
    Student:['When are my deadlines?','Where is my extension?','What do you hold about me?','How do I appeal?','Who wants to meet me?','Any new mail?'],
    Assistant:['What goes in today\u2019s digest?','What have I proposed?','Who wants to meet me?','Any new mail?','Which courses are live?','Tell me about the 7-day extension'],
    Developer:['Is the system healthy?','Which agents are on?','Any incidents?','What does the brain report say?','Who wants to meet me?','Any new mail?'],
    Auditor:['What looks unfair?','What are the trust scores?','Has the scan run?','Tell me about the 7-day extension','Check the record','What can I veto?']
  };


// demoHash — a TOY hash, NOT real SHA-256. It only makes the record
// look hash-chained in the prototype (each entry links to the one
// before it). Never present it as a real SHA-256 check, and replace it
// with the real backend's GET /audit/verify when wiring for real.

export function demoHash(str){var h1=0xdeadbeef,h2=0x41c6ce57,out='';for(var r=0;r<4;r++){for(var i=0;i<str.length;i++){h1=Math.imul(h1^str.charCodeAt(i),2654435761);h2=Math.imul(h2^str.charCodeAt(i),1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);out+=('00000000'+(h2>>>0).toString(16)).slice(-8)+('00000000'+(h1>>>0).toString(16)).slice(-8);}return out;}


// ROLES — the six signed-in seats plus the Auditor veto view, which is
// not a seat at all (it has no X-ZT-Role value and no sign-in).
export const ROLES = ['Dean', 'Teacher', 'Mentor', 'Student', 'Assistant', 'Developer', 'Auditor']

export function isTeacherSeat(role) { return role === 'Teacher' || role === 'Mentor' }
export function isStudentSeat(role) { return role === 'Student' }
export function isAssistantSeat(role) { return role === 'Assistant' }
export function isDeveloperSeat(role) { return role === 'Developer' }
export function isAuditorView(role) { return role === 'Auditor' }

// Menu order per seat — the format is identical for every seat, only the
// items differ. Each menu runs most-used first. (Ported from the
// prototype; the sidebar then sorts by group, then by this rank — see
// orderedMenu() in Console.jsx.)
export function menuOrderFor(role) {
  if (isTeacherSeat(role)) return TEACHER_ORDER
  if (isStudentSeat(role)) return STUDENT_ORDER
  if (isAssistantSeat(role)) return ASSISTANT_ORDER
  if (isDeveloperSeat(role)) return DEVELOPER_ORDER
  if (isAuditorView(role)) return AUDITOR_ORDER
  return DEAN_ORDER
}

export function bottomBarFor(role) {
  return BOTTOM_BAR[role] || BOTTOM_BAR.Dean
}

// Fresh in-memory state for one console visit. Deep-copied so a new
// mount always starts from the same demo data (the prototype mutated
// module-level stores; here the store owns the state instead).
export function initialState() {
  const copy = (v) => JSON.parse(JSON.stringify(v))
  return {
    stageIdx: 0,
    courses: copy(courses),
    jobs: copy(jobs),
    reminded: {},
    contracts: copy(demoContracts),
    // Dean Decisions link (2026-12-02): 'demo' until the Dean signs
    // in, then 'loading' -> 'live' | 'error'. Only the Dean seat ever
    // leaves 'demo'; every other seat keeps the demo rows above.
    // decidingId is the row whose Approve/Reject/Send-up tap is in
    // flight; decisionsError is the plain-words backend error, if any.
    decisionsStatus: 'demo',
    decisionsError: '',
    decidingId: null,
    // Live areas (2026-12-02, all-live wiring). Each area keeps its
    // own status: 'demo' until its seat signs in, then 'loading' ->
    // 'live' | 'error'. Live data lives beside the demo data, never
    // mixed into it, so a failed load never shows demo rows as live.
    meetsLive: { status: 'demo', error: '', waiting: [], booked: [], outgoing: [], notices: [], actingId: null },
    jobsLive: { status: 'demo', error: '', spine: [], tasks: [], oversight: [], actingKey: null, identityKey: '' },
    mailLive: { status: 'demo', error: '', threads: [], sent: [], openThread: null, threadStatus: 'demo', threadError: '', checking: false, checkNote: '' },
    centreLive: { turns: [], history: [], pending: null, busy: false, error: '' },
    briefingLive: { status: 'demo', error: '', lines: [], recommendation: '', picture: { needs_you: 0, waiting: 0, done_today: 0 }, checkins: [], newest: null, seenKeys: [] },
    // Courses & subjects — live (see modules.js). courses holds the
    // live [code, name, teacher line] rows; rawModules the backend
    // objects (for the propose form's module picker).
    modulesLive: { status: 'demo', error: '', courses: [], rawModules: [], acting: false },
    // Dean department setup + policy (see departments.js, rules.js).
    departmentsLive: { status: 'demo', error: '', departments: [], detail: null, detailStatus: 'demo', detailError: '', acting: false },
    deadlinesLive: { status: 'demo', error: '', deadlines: [] },
    policyLive: { status: 'demo', error: '', versions: [], compiling: false, compileNote: '' },
    // Teacher / Mentor (see learning.js, rules.js).
    atRiskLive: { status: 'demo', error: '', students: [], actingId: null },
    evidenceLive: { status: 'demo', error: '', jobs: [], report: null, reportStatus: 'demo', actingId: null },
    lessonsLive: { status: 'demo', error: '', clusters: [], lessons: [], actingId: null },
    teacherRequestsLive: { status: 'demo', error: '', requests: [], decidingId: null },
    suggestLive: { sending: false, error: '', note: '' },
    // Student (see student.js). studentId / studentName come from
    // the backend's briefing identity, never from the seat picker.
    studentLive: { status: 'demo', error: '', studentId: '', studentName: '', deadlines: [], decisions: [], holdings: [], appeals: [], actingId: null },
    // Assistant proposals (see propose.js). "Send digest" stays demo.
    proposeLive: { status: 'demo', error: '', proposals: [], sending: false, note: '' },
    // Developer (see developer.js).
    devLive: {
      health: { status: 'demo', error: '', data: null, actingKey: null },
      shadow: { status: 'demo', error: '', data: null },
      chaos: { status: 'demo', error: '', last: null, running: false },
      shield: { status: 'demo', error: '', cases: null, run: null, running: false },
      brain: { status: 'demo', error: '', last: null, running: false },
      lab: { status: 'demo', error: '', card: null, shadow: null, acting: false },
      incidents: { status: 'demo', error: '', list: [], actingKey: null },
      watchers: { status: 'demo', error: '', settings: {}, on: false, log: [], acting: false, note: '' },
      live: { status: 'demo', error: '', events: [] },
    },
    // Auditor (see auditor.js). Trust + scan run with the developer
    // header — the Auditor view has no seat of its own. The veto
    // list itself stays demo (no endpoint; see auditor.js).
    auditorLive: {
      trust: { status: 'demo', error: '', agents: [] },
      shield: { status: 'demo', error: '', cases: null, run: null, running: false },
    },
    meetings: {
      Dean: copy(demoMeetings),
      Teacher: copy(tMeetings),
      Mentor: copy(tMeetings),
      Student: copy(sMeetings),
      Assistant: copy(aMeetings),
      Developer: copy(dMeetings),
      Auditor: [],
    },
    mail: {
      Dean: copy(demoMail),
      Teacher: copy(tMail),
      Mentor: copy(tMail),
      Student: copy(sMail),
      Assistant: copy(aMail),
      Developer: copy(dMail),
      Auditor: [],
    },
    sentMail: [],
    openMailId: null,
    pauses: [],
    atRisk: copy(atRisk),
    checkWork: copy(checkWork),
    lessons: copy(lessons),
    cohorts: copy(cohorts),
    tRequests: copy(tRequests),
    suggestedRules: copy(suggestedRules),
    sDeadlines: copy(sDeadlines),
    sDecisions: copy(sDecisions),
    sHoldings: copy(sHoldings),
    appeals: [],
    digestItems: copy(digestItems),
    digestSent: false,
    proposals: copy(proposals),
    healthItems: copy(healthItems),
    agentList: copy(agentList),
    safeMode: false,
    allPaused: false,
    shadowMode: true,
    chaosChecks: copy(chaosChecks),
    devFairChecks: copy(devFairChecks),
    brainItems: copy(brainItems),
    incidents: copy(incidents),
    vetoItems: copy(vetoItems),
    trustScores: copy(trustScores),
    scanDone: false,
    auditEntries: copy(auditEntries),
    auditFresh: false,
    policyApproved: false,
    nudged: false,
  }
}
