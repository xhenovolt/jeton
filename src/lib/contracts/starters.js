/**
 * The texts a contract or NDA starts from, for every kind of worker.
 * They are only a start: each one can be changed under Contracts, Starting texts, and again on every single contract.
 * They name the law in general words, without section numbers, and have not been checked by a lawyer.
 */
const c = (title, text) => ({ title, text });

const WHY = c('Why this agreement', 'While working with the Company, the Worker will see information about the Company, its products, its clients and the people who use its products. This agreement says how that information is protected.');
const WHAT = c('What is confidential', `Confidential information is everything about the Company that is not public, in any form, such as:
- source code, designs, databases, passwords and how the systems are built
- client and school lists, contacts, contracts and prices
- money matters, plans, and records of staff
- personal data of learners, parents, school staff and other users
- anything the Company says is confidential, or that a sensible person would see as confidential`);
const NOT = c('What is not confidential', 'Information is not confidential if it was already public without the Worker breaking this agreement, if the Worker lawfully knew it before, or if the Company has agreed in writing that it may be shared.');
const DUTIES = c('What the Worker agrees to', `The Worker will:
- use confidential information only for the Company’s work
- share it only with people in the Company who need it for their work
- not copy, publish, sell or pass it on
- not use it for themselves or for anybody else
- tell the Company at once if it is lost, stolen or seen by the wrong person`);
const DATA = c('Passwords, systems and personal data', `The Worker will keep passwords and sign-in codes secret, will use only the access they were given, and will not keep the Company’s or a client’s data on private devices or accounts unless the Company agrees in writing.

Personal data, above all of children, is handled only as the Data Protection and Privacy Act of Uganda and the Company’s instructions allow.`);
const MAY = c('What this agreement does not stop', 'Nothing in this agreement stops the Worker from giving information that a law or a court requires, from reporting a crime or a danger to the authorities, or from getting legal advice. Where the law allows it, the Worker tells the Company first.');
const BACK = c('Giving everything back', 'When the work ends, or earlier if the Company asks, the Worker returns all documents, devices, keys and access, and deletes every copy of confidential information that they still have.');
const LONG = c('How long this lasts', 'This agreement starts on {{contract_date}}. It lasts for as long as the Worker works with the Company and for {{nda_years}} years after that. For passwords, source code and personal data it lasts for as long as they are not public.');
const BREACH = c('If this agreement is broken', 'If the Worker breaks this agreement, the Company may end the work in the way the law allows, ask a court to stop the breach, and claim the loss it caused.');
const LAW = c('Law and disputes', 'The laws of Uganda apply. The two sides first try to settle any dispute by talking. If that fails, either side may take it to the office or court that the law provides for.');
const WHOLE = c('The whole agreement', 'This document is the whole agreement on these matters. It can be changed only in writing, signed by both sides. If one part is not valid, the rest still applies. Each side keeps a copy.');

const nda = (...own) => [WHY, WHAT, NOT, DUTIES, DATA, ...own, MAY, BACK, LONG, BREACH, LAW, WHOLE];

const PLACE = c('Place of work', 'The place of work is {{work_place}}. The Company may ask the Worker to work in another place when the work needs it, after telling them in good time.');
const HOURS = c('Working hours', 'The working hours are {{hours}}. Rest days, and pay for work beyond the normal hours, follow the Employment Act of Uganda.');
const PAY = c('Pay', `The Company pays the Worker {{pay}}, by {{pay_method}}.

The Company takes off the amounts the law requires, such as PAYE and the Worker’s NSSF contribution, and pays its own NSSF contribution on top. The Worker receives a payslip.`);
const LEAVE = c('Leave', 'The Worker has {{leave_days}} working days of paid leave for every full year of work, at times agreed with the Company, and the public holidays. Sick leave, maternity leave and paternity leave are given as the Employment Act of Uganda provides.');
const TRIAL = c('Trial period', 'The first {{trial}} are a trial period. During it, either side may end this contract with the shorter notice that the Employment Act of Uganda allows. At the end of it, the Company tells the Worker in writing whether they are confirmed.');
const JOB = c('The job', `The Worker is employed as {{job_title}} and reports to {{reports_to}}. The main duties are:

{{duties}}

The Company may give other reasonable duties that fit the job.`);
const CONDUCT = c('Conduct', 'The Worker works carefully and honestly, follows the Company’s rules and lawful instructions, treats colleagues, clients and children with respect, and does not take or give bribes.');
const PROPERTY = c('Company property', 'Devices, tools, documents and money given to the Worker remain the Company’s. The Worker looks after them, uses them for the work and returns them when asked. Loss or damage is reported at once.');
const SECRET = c('Confidential information', 'The Worker keeps the Company’s information, and the data of its clients and their learners, confidential during this contract and after it ends. If the Worker has also signed a non-disclosure agreement, it applies together with this contract.');
const OWN = c('Who owns the work', 'Everything the Worker makes for this work, such as code, designs, documents and ideas, belongs to the Company. The Worker signs whatever is needed to confirm this.');
const OTHER = c('Other work', 'The Worker may do other paid work only if it does not harm this job or compete with the Company, and after telling the Company in writing.');
const SAFE = c('Health and safety', 'The Company provides a safe place of work. The Worker follows the safety rules and reports dangers and accidents at once.');
const DISCIPLINE = c('Discipline and complaints', 'Before the Company punishes or dismisses the Worker, it tells them the reason and hears their side, with another person of their choice present. The Worker may bring a complaint to {{reports_to}} or to the management, and will not be punished for it.');
const NOTICE = c('Ending this contract', 'Either side may end this contract by giving {{notice}} of notice in writing, or pay in place of notice. The notice is never shorter than the Employment Act of Uganda requires. Serious misconduct may end it without notice, after a fair hearing.');
const LAST = c('When the contract ends', 'The Worker hands over the work, the Company’s property and all access. The Company pays what is still owed, including for leave not taken, and gives a certificate of service if the Worker asks for it.');
const START = c('Start', 'The work starts on {{start_date}} and continues until one side ends this contract.');
const FIXED = c('Start and end', 'The work starts on {{start_date}} and ends on {{end_date}}. The contract ends on that day without notice. It can be renewed only in writing.');
const NOT_STAFF = c('Not an employee', 'The Worker works independently and is not an employee of the Company. There is no paid leave, and the Worker pays their own taxes and contributions. The Company takes off withholding tax where the law requires it. The Worker may not sign or promise anything in the Company’s name.');

const employee = (when, ...more) => [JOB, when, TRIAL, PLACE, HOURS, PAY, LEAVE, CONDUCT, PROPERTY, SECRET, OWN, ...more, SAFE, DISCIPLINE, NOTICE, LAST, LAW, WHOLE];

/** kind: [clauses of the contract, clauses the NDA has on top, title of the contract] */
const KINDS = {
  'Permanent employee': [employee(START, OTHER), [], 'Employment contract'],
  'Fixed-term employee': [employee(FIXED, OTHER), [], 'Fixed-term employment contract'],
  'Part-time employee': [employee(START, c('Other work', 'The Worker may do other work outside these hours. They tell the Company about it in writing and do not work for a competitor while this contract lasts.')), [], 'Part-time employment contract'],
  'Casual worker': [[
    c('The work', 'The Worker is taken on for this work:\n\n{{duties}}'),
    c('Days of work', 'The work starts on {{start_date}} and is expected to end on {{end_date}}. The place of work is {{work_place}} and the hours are {{hours}}.'),
    c('Pay', 'The Company pays the Worker {{pay}}, by {{pay_method}}. Only days that were worked are paid. Amounts the law requires are taken off.'),
    CONDUCT, PROPERTY, SECRET, SAFE,
    c('Ending the work', 'Either side may end the work at the end of any day. Work that was done is paid. If the work goes on for longer, the Worker gets the rights that the Employment Act of Uganda gives, and a new contract is written.'), LAW, WHOLE], [], 'Casual work agreement'],
  'Intern or trainee': [[
    c('Purpose', 'The Company offers the Worker a place as {{job_title}}, to learn by doing real work. The supervisor is {{reports_to}}. The Worker will take part in:\n\n{{duties}}'),
    c('Start and end', 'The internship starts on {{start_date}} and ends on {{end_date}}. It is not a promise of a job afterwards.'), PLACE,
    c('Hours', 'The hours are {{hours}}. The Company gives time for school, examinations and reports that the Worker’s place of study requires.'),
    c('Allowance', 'The Company pays an allowance of {{pay}}, by {{pay_method}}.'),
    CONDUCT, PROPERTY, SECRET, OWN, SAFE,
    c('Report and certificate', 'The supervisor tells the Worker regularly how the work is going. At the end, the Company gives a certificate that shows the time and the work done.'),
    c('Ending early', 'Either side may end the internship by giving {{notice}} of notice in writing. Serious misconduct may end it at once, after a fair hearing.'), LAW, WHOLE],
  [c('School reports', 'The Worker may write about the internship in a school report or a CV, but without confidential information. The supervisor reads the report before it is handed in.')], 'Internship agreement'],
  'Contractor or freelancer': [[
    c('The work', 'The Company hires the Worker as {{job_title}} to deliver:\n\n{{duties}}\n\nThe contact person in the Company is {{reports_to}}.'),
    c('Time', 'The work starts on {{start_date}} and is delivered by {{end_date}}. The Worker tells the Company at once if something delays it.'), NOT_STAFF,
    c('Fee', 'The fee is {{pay}}, paid by {{pay_method}} after the Worker sends an invoice and the Company has accepted the work. Extra work is paid only if it was agreed in writing first.'),
    c('Quality', 'The Worker does the work with care and skill, and corrects faults in it without charge if the Company reports them within 30 days of delivery.'),
    c('Own tools and helpers', 'The Worker uses their own tools. Another person may do part of the work only if the Company agrees in writing, and the Worker stays responsible for it.'), SECRET,
    c('Who owns the work', 'When a part of the work has been paid for, everything in it belongs to the Company, including source code, designs and documents. The Worker lists anything in it that belongs to somebody else, such as open-source code.'),
    c('Ending early', 'Either side may end this agreement by giving {{notice}} of notice in writing, or at once if the other side seriously breaks it. Work that was done and accepted is paid, and unfinished work is handed over.'), LAW, WHOLE],
  [c('Helpers', 'If the Worker uses helpers, they see confidential information only after the Company agrees and after they sign an agreement like this one. The Worker answers for what they do.')], 'Service agreement'],
  'Sales agent': [[
    c('The work', 'The Worker finds clients for the Company’s products as {{job_title}}, and works with {{reports_to}}. The products, area and tasks are:\n\n{{duties}}'),
    c('Start', 'The work starts on {{start_date}} and continues until one side ends this agreement.'), NOT_STAFF,
    c('Commission', 'The Company pays the Worker {{commission}}. Commission is due only on money the Company has actually received from a client that the Worker brought. It is paid by {{pay_method}}, with a list of the sales it covers. If money is returned to a client, the commission on it is returned too.'),
    c('Money from clients', 'Clients pay straight into the Company’s accounts. The Worker does not take money from a client, unless the Company agreed in writing. Money taken is handed over the same day.'),
    c('Honest selling', 'The Worker uses only the Company’s prices and terms, tells clients the truth about the products, and does not promise anything the Company has not agreed to.'),
    SECRET,
    c('Clients', 'The clients belong to the Company, and so do the lists and notes about them. After this agreement ends, commission is still paid on sales the Worker had finished before the end.'),
    c('Ending this agreement', 'Either side may end this agreement by giving {{notice}} of notice in writing, or at once if the other side seriously breaks it.'), LAW, WHOLE],
  [c('Client lists', 'Lists of clients and possible clients, and everything learned about them during this work, belong to the Company. The Worker does not use them for another company’s products.')], 'Sales agent agreement'],
  'Volunteer': [[
    c('The work', 'The Worker helps the Company of their own free will as {{job_title}}, and works with {{reports_to}}. The tasks are:\n\n{{duties}}'),
    c('Time', 'The work starts on {{start_date}} and is expected to end on {{end_date}}. The usual hours are {{hours}}.'),
    c('No salary', 'This is volunteer work without a salary, and it is not a promise of a job. The Company pays back costs that it agreed to before they were made.'),
    CONDUCT, PROPERTY, SECRET, OWN, SAFE,
    c('Ending', 'Either side may end this agreement at any time by telling the other.'), LAW, WHOLE], [], 'Volunteer agreement'],
};

export const INTRO = 'This agreement is made on {{contract_date}} between {{company_name}}, {{company_address}} (“the Company”), and {{worker_name}}, holder of ID number {{worker_id}}, of {{worker_address}} (“the Worker”). The two sides agree as follows.';

export const STARTERS = Object.entries(KINDS).flatMap(([kind, [contract, extra, title]]) => [
  { paper: 'contract', kind, title, intro: INTRO, clauses: contract },
  { paper: 'nda', kind, title: 'Non-disclosure agreement', intro: INTRO, clauses: nda(...extra) },
]);

/** Ready clauses that can be added to any contract. */
export const READY = [
  c('Source code', 'Source code stays only in the places the Company has chosen for it. The Worker does not copy it to private accounts, does not publish it, and does not use it in other projects.'),
  c('Clients after the work ends', 'For 12 months after the work ends, the Worker does not ask clients they dealt with during the work to leave the Company.'),
  c('Handling money', 'The Worker gives a receipt for all money received for the Company, hands it over the same day and keeps a record. Missing money is reported at once.'),
  c('Company laptop or phone', 'The Worker receives: [list the devices and serial numbers]. They are used for the work, locked with a password, and returned in good condition, apart from normal wear.'),
  c('Company vehicle', 'The Worker may drive the Company’s vehicle only with a valid permit and only for the work. Traffic fines are paid by the driver who caused them. Accidents are reported at once.'),
  c('Working from home', 'The Worker may work from home as agreed with their supervisor. They can be reached during working hours and make sure that nobody else can see confidential information.'),
  c('Visiting schools', 'In a school, the Worker follows the school’s rules, is never alone with a child in a closed room, and takes pictures of learners only if the school has agreed.'),
  c('Social media', 'The Worker does not speak in the Company’s name on social media unless it is their task, and does not publish anything about clients without their agreement.'),
  c('Photos and name', 'The Company may use the Worker’s name and photo on its website and staff cards while they work for it. The Worker may withdraw this at any time in writing.'),
  c('Travel and costs', 'The Company pays back travel and other costs that it agreed to before they were made, when the Worker hands in receipts.'),
  c('Being reachable', 'The Worker can be called outside working hours when a system is down. This time is paid or given back as free time, as agreed with the supervisor.'),
  SAFE, OTHER, DATA,
];
