/**
 * Suggestions for the University and Degree/major fields. Typing "CE" offers "Computer Engineering"; typing "UMD" offers
 * "University of Maryland, College Park". The lists are short on purpose (well-known names and common abbreviations, written by hand);
 * anything not on them can still be typed and is kept exactly as written.
 */
export type Entry = [name: string, ...aliases: string[]];

export const MAJORS: Entry[] = [
  ['Computer Science', 'CS', 'CompSci', 'Comp Sci', 'CSE'],
  ['Computer Engineering', 'CE', 'CompE', 'CpE', 'Comp Eng'],
  ['Software Engineering', 'SE', 'SWE', 'SWEN'],
  ['Electrical Engineering', 'EE', 'EEE', 'Electrical'],
  ['Electrical and Computer Engineering', 'ECE'],
  ['Electronics and Communication Engineering', 'ECE', 'E&C', 'Electronics', 'ENTC'],
  ['Information Technology', 'IT'],
  ['Information Systems', 'IS', 'MIS', 'Management Information Systems', 'CIS'],
  ['Information Science', 'INFO', 'Info Sci'],
  ['Data Science', 'DS', 'Data Sci'],
  ['Artificial Intelligence', 'AI'],
  ['Machine Learning', 'ML'],
  ['Cybersecurity', 'Cyber', 'InfoSec', 'Information Security'],
  ['Human-Computer Interaction', 'HCI'],
  ['Mechanical Engineering', 'ME', 'MechE', 'Mech'],
  ['Civil Engineering', 'CivE', 'Civil'],
  ['Chemical Engineering', 'ChemE', 'CHE'],
  ['Biomedical Engineering', 'BME', 'BioE', 'Biomed'],
  ['Aerospace Engineering', 'AE', 'Aero', 'AeroE'],
  ['Industrial Engineering', 'IE', 'ISE'],
  ['Materials Science and Engineering', 'MSE', 'Materials Science'],
  ['Environmental Engineering', 'EnvE'],
  ['Mechatronics', 'Mechatronic Engineering'],
  ['Robotics', 'Robotics Engineering'],
  ['Mathematics', 'Math', 'Maths'],
  ['Applied Mathematics', 'Applied Math', 'AMath'],
  ['Statistics', 'Stats', 'Stat'],
  ['Physics', 'Phys'],
  ['Chemistry', 'Chem'],
  ['Biology', 'Bio'],
  ['Biochemistry', 'Biochem'],
  ['Biotechnology', 'Biotech'],
  ['Neuroscience', 'Neuro'],
  ['Environmental Science', 'EnvSci', 'Env Sci'],
  ['Economics', 'Econ'],
  ['Finance', 'Fin'],
  ['Accounting', 'Acct'],
  ['Business Administration', 'BBA', 'Business', 'Biz', 'BA', 'Bus Admin'],
  ['Marketing', 'Mktg'],
  ['Management', 'Mgmt'],
  ['Entrepreneurship', 'Entrepreneur'],
  ['Supply Chain Management', 'SCM', 'Supply Chain'],
  ['Psychology', 'Psych'],
  ['Cognitive Science', 'CogSci', 'Cog Sci'],
  ['Sociology', 'Soc'],
  ['Political Science', 'Poli Sci', 'PoliSci', 'PS', 'Politics'],
  ['International Relations', 'IR'],
  ['Public Health', 'MPH'],
  ['Public Policy', 'Policy'],
  ['Philosophy', 'Phil'],
  ['History', 'Hist'],
  ['English Literature', 'English', 'Lit'],
  ['Linguistics', 'Ling'],
  ['Communication', 'Comm', 'Communications', 'Comms'],
  ['Journalism', 'Journ'],
  ['Graphic Design', 'Design', 'GD'],
  ['Interaction Design', 'IxD', 'UX Design', 'UX'],
  ['Industrial Design', 'ID'],
  ['Architecture', 'Arch'],
  ['Fine Arts', 'BFA', 'Art'],
  ['Film and Media Studies', 'Film', 'Media Studies'],
  ['Music', 'Music Production'],
  ['Education', 'Ed'],
  ['Nursing', 'RN', 'BSN'],
  ['Pre-Med', 'Premed', 'Pre Med'],
  ['Law', 'LLB', 'JD'],
  ['Game Design', 'Game Development', 'Games'],
  ['Geography', 'Geog'],
  ['Geology', 'Geo'],
  ['Astronomy', 'Astro'],
  ['Agriculture', 'Ag'],
  ['Food Science', 'Food Sci'],
  ['Kinesiology', 'Kines'],
  ['Computational Biology', 'CompBio', 'Bioinformatics'],
  ['Computer Applications', 'BCA', 'MCA'],
  ['Technology', 'B.Tech', 'BTech'],
];

export const UNIVERSITIES: Entry[] = [
  // United States
  ['University of Maryland, College Park', 'UMD', 'UMCP', 'Maryland', 'Terps'],
  ['Massachusetts Institute of Technology', 'MIT'],
  ['Stanford University', 'Stanford'],
  ['Harvard University', 'Harvard'],
  ['Carnegie Mellon University', 'CMU', 'Carnegie Mellon'],
  ['University of California, Berkeley', 'UC Berkeley', 'UCB', 'Berkeley', 'Cal'],
  ['University of California, Los Angeles', 'UCLA'],
  ['University of California, San Diego', 'UCSD', 'UC San Diego'],
  ['University of California, Irvine', 'UCI', 'UC Irvine'],
  ['University of California, Davis', 'UCD', 'UC Davis'],
  ['University of California, Santa Barbara', 'UCSB', 'UC Santa Barbara'],
  ['University of California, Santa Cruz', 'UCSC', 'UC Santa Cruz'],
  ['University of Southern California', 'USC'],
  ['California Institute of Technology', 'Caltech'],
  ['California Polytechnic State University', 'Cal Poly', 'Cal Poly SLO'],
  ['San Jose State University', 'SJSU'],
  ['Georgia Institute of Technology', 'Georgia Tech', 'GT', 'GaTech'],
  ['University of Georgia', 'UGA'],
  ['Cornell University', 'Cornell'],
  ['Columbia University', 'Columbia'],
  ['New York University', 'NYU'],
  ['Princeton University', 'Princeton'],
  ['Yale University', 'Yale'],
  ['Brown University', 'Brown'],
  ['Dartmouth College', 'Dartmouth'],
  ['University of Pennsylvania', 'UPenn', 'Penn', 'UPENN'],
  ['Pennsylvania State University', 'Penn State', 'PSU'],
  ['Duke University', 'Duke'],
  ['Northwestern University', 'Northwestern', 'NU'],
  ['University of Chicago', 'UChicago', 'UChi'],
  ['University of Michigan', 'UMich', 'Michigan', 'UM'],
  ['Michigan State University', 'MSU'],
  ['University of Illinois Urbana-Champaign', 'UIUC', 'Illinois', 'UIUC'],
  ['Purdue University', 'Purdue'],
  ['Ohio State University', 'OSU', 'Ohio State'],
  ['Indiana University Bloomington', 'IU', 'Indiana University'],
  ['University of Wisconsin-Madison', 'UW Madison', 'Wisconsin', 'UW-Madison'],
  ['University of Minnesota, Twin Cities', 'UMN', 'Minnesota'],
  ['University of Washington', 'UW', 'UDub'],
  ['Washington State University', 'WSU'],
  ['University of Texas at Austin', 'UT Austin', 'UT', 'UTA'],
  ['Texas A&M University', 'TAMU', 'Texas A&M', 'A&M'],
  ['University of Texas at Dallas', 'UTD'],
  ['Rice University', 'Rice'],
  ['University of Florida', 'UF'],
  ['Florida State University', 'FSU'],
  ['University of Central Florida', 'UCF'],
  ['University of Virginia', 'UVA'],
  ['Virginia Tech', 'VT', 'Virginia Polytechnic Institute and State University'],
  ['George Mason University', 'GMU', 'George Mason'],
  ['Georgetown University', 'Georgetown'],
  ['George Washington University', 'GWU', 'GW'],
  ['Johns Hopkins University', 'JHU', 'Johns Hopkins'],
  ['University of North Carolina at Chapel Hill', 'UNC', 'UNC Chapel Hill'],
  ['North Carolina State University', 'NC State', 'NCSU'],
  ['University of Colorado Boulder', 'CU Boulder', 'CU'],
  ['Arizona State University', 'ASU'],
  ['University of Arizona', 'UArizona', 'UA'],
  ['University of Utah', 'UofU', 'Utah'],
  ['Boston University', 'BU'],
  ['Northeastern University', 'NEU', 'Northeastern'],
  ['Boston College', 'BC'],
  ['Tufts University', 'Tufts'],
  ['Rensselaer Polytechnic Institute', 'RPI'],
  ['Rochester Institute of Technology', 'RIT'],
  ['University of Pittsburgh', 'Pitt'],
  ['Syracuse University', 'SU', 'Cuse'],
  ['Stony Brook University', 'SBU', 'Stony Brook'],
  ['University at Buffalo', 'UB', 'Buffalo'],
  ['Rutgers University', 'Rutgers'],
  ['University of Notre Dame', 'Notre Dame', 'ND'],
  ['Vanderbilt University', 'Vandy', 'Vanderbilt'],
  ['Emory University', 'Emory'],
  ['University of Maryland, Baltimore County', 'UMBC'],
  ['Towson University', 'Towson'],
  ['Montgomery College', 'MC'],
  ['Howard University', 'Howard'],
  ['University of Massachusetts Amherst', 'UMass Amherst', 'UMass', 'UMASS'],
  ['University of Connecticut', 'UConn'],
  ['University of Oregon', 'UO'],
  ['Oregon State University', 'OSU', 'Oregon State'],
  ['University of Iowa', 'UIowa'],
  ['University of Kansas', 'KU'],
  ['Colorado State University', 'CSU'],
  ['University of Miami', 'UM', 'The U'],
  ['Wake Forest University', 'Wake Forest'],
  ['Clemson University', 'Clemson'],
  ['Auburn University', 'Auburn'],
  ['Texas Tech University', 'TTU'],
  ['University of Houston', 'UH'],
  // Canada
  ['University of Toronto', 'UofT', 'U of T', 'UToronto'],
  ['University of Waterloo', 'UWaterloo', 'Waterloo', 'UW Canada'],
  ['McGill University', 'McGill'],
  ['University of British Columbia', 'UBC'],
  ['McMaster University', 'McMaster', 'Mac'],
  ['Queen’s University', 'Queens', 'Queen’s'],
  ['University of Alberta', 'UAlberta', 'UofA'],
  ['Simon Fraser University', 'SFU'],
  ['York University', 'YorkU'],
  ['University of Ottawa', 'uOttawa'],
  ['Western University', 'Western', 'UWO'],
  // United Kingdom and Ireland
  ['University of Oxford', 'Oxford'],
  ['University of Cambridge', 'Cambridge'],
  ['Imperial College London', 'Imperial', 'ICL'],
  ['University College London', 'UCL'],
  ['King’s College London', 'KCL', 'Kings College London'],
  ['London School of Economics and Political Science', 'LSE'],
  ['University of Edinburgh', 'Edinburgh'],
  ['University of Manchester', 'Manchester'],
  ['University of Warwick', 'Warwick'],
  ['University of Bristol', 'Bristol'],
  ['University of Glasgow', 'Glasgow'],
  ['Durham University', 'Durham'],
  ['University of Leeds', 'Leeds'],
  ['University of Birmingham', 'Birmingham'],
  ['Trinity College Dublin', 'TCD', 'Trinity'],
  // India
  ['Indian Institute of Technology Bombay', 'IIT Bombay', 'IITB', 'IIT B'],
  ['Indian Institute of Technology Delhi', 'IIT Delhi', 'IITD'],
  ['Indian Institute of Technology Madras', 'IIT Madras', 'IITM'],
  ['Indian Institute of Technology Kanpur', 'IIT Kanpur', 'IITK'],
  ['Indian Institute of Technology Kharagpur', 'IIT Kharagpur', 'IITKGP'],
  ['Indian Institute of Technology Roorkee', 'IIT Roorkee', 'IITR'],
  ['Indian Institute of Technology Guwahati', 'IIT Guwahati', 'IITG'],
  ['Indian Institute of Technology Hyderabad', 'IIT Hyderabad', 'IITH'],
  ['Indian Institute of Science', 'IISc'],
  ['National Institute of Technology Trichy', 'NIT Trichy', 'NITT'],
  ['National Institute of Technology Surathkal', 'NIT Surathkal', 'NITK'],
  ['Birla Institute of Technology and Science, Pilani', 'BITS Pilani', 'BITS'],
  ['Vellore Institute of Technology', 'VIT'],
  ['SRM Institute of Science and Technology', 'SRM'],
  ['Delhi Technological University', 'DTU'],
  ['Manipal Institute of Technology', 'MIT Manipal', 'MAHE'],
  ['Savitribai Phule Pune University', 'SPPU', 'Pune University'],
  ['University of Delhi', 'DU', 'Delhi University'],
  ['Anna University', 'Anna Univ'],
  // Europe
  ['ETH Zurich', 'ETH', 'ETHZ'],
  ['EPFL', 'École Polytechnique Fédérale de Lausanne'],
  ['Technical University of Munich', 'TUM'],
  ['Delft University of Technology', 'TU Delft', 'TUD'],
  ['KTH Royal Institute of Technology', 'KTH'],
  ['University of Amsterdam', 'UvA'],
  ['Sorbonne University', 'Sorbonne'],
  ['École Polytechnique', 'Polytechnique', 'X'],
  ['Politecnico di Milano', 'PoliMi'],
  // Asia-Pacific and elsewhere
  ['National University of Singapore', 'NUS'],
  ['Nanyang Technological University', 'NTU'],
  ['Tsinghua University', 'Tsinghua'],
  ['Peking University', 'PKU', 'Beida'],
  ['University of Hong Kong', 'HKU'],
  ['Hong Kong University of Science and Technology', 'HKUST'],
  ['University of Tokyo', 'UTokyo', 'Todai'],
  ['Seoul National University', 'SNU'],
  ['KAIST', 'Korea Advanced Institute of Science and Technology'],
  ['University of Melbourne', 'UniMelb', 'Melbourne'],
  ['University of Sydney', 'USyd', 'Sydney'],
  ['University of New South Wales', 'UNSW'],
  ['Australian National University', 'ANU'],
  ['Monash University', 'Monash'],
  ['University of Auckland', 'Auckland'],
  ['University of Cape Town', 'UCT'],
  ['American University of Beirut', 'AUB'],
  ['University of São Paulo', 'USP', 'Sao Paulo'],
  ['National Autonomous University of Mexico', 'UNAM'],
  ['Tel Aviv University', 'TAU'],
  ['Technion – Israel Institute of Technology', 'Technion'],
];

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
const initials = (name: string) => norm(name).split(' ').filter((w) => !['of', 'the', 'at', 'and', 'in', 'de', 'di'].includes(w)).map((w) => w[0]).join('');

type Row = { name: string; n: string; al: string[]; ini: string; words: string[] };
// Normalising 10,000 names on every keystroke would be slow, so each list is prepared once.
const prepared = new WeakMap<Entry[], Row[]>();
const rowsOf = (list: Entry[]): Row[] => {
  let r = prepared.get(list);
  if (!r) { r = list.map(([name, ...aliases]) => { const n = norm(name); return { name, n, al: aliases.map(norm), ini: initials(name), words: n.split(' ') }; }); prepared.set(list, r); }
  return r;
};

/** Best matches first: an abbreviation you typed exactly, then names starting with it, words starting with it, initials, then anything containing it. */
export function suggest(list: Entry[], input: string, max = 6): string[] {
  const t = norm(input);
  if (t.length < 2) return [];
  const flat = t.replace(/ /g, '');
  const scored: { name: string; score: number }[] = [];
  for (const r of rowsOf(list)) {
    let score = 0;
    if (r.n === t) score = 100;
    else if (r.al.includes(t)) score = 95;
    else if (r.n.startsWith(t)) score = 80;
    else if (r.al.some((a) => a.startsWith(t))) score = 70;
    else if (r.words.some((w) => w.startsWith(t))) score = 60;
    else if (r.ini.startsWith(flat)) score = 55;
    else if (t.length >= 3 && (r.n.includes(t) || r.al.some((a) => a.includes(t)))) score = 40;
    if (score) scored.push({ name: r.name, score });
  }
  const seen = new Set<string>();
  return scored.sort((a, b) => b.score - a.score || a.name.length - b.name.length).filter((s) => !seen.has(s.name) && seen.add(s.name)).slice(0, max).map((s) => s.name);
}

/** The entry whose name, or whose only-claimed abbreviation, is exactly what was typed (ignoring case and punctuation); otherwise null. */
export function matchExact(list: Entry[], input: string): string | null {
  const t = norm(input);
  if (!t) return null;
  const rows = rowsOf(list);
  const byName = rows.find((r) => r.n === t);
  if (byName) return byName.name;
  const byAlias = rows.filter((r) => r.al.includes(t));
  return byAlias.length === 1 ? byAlias[0].name : null;
}

/** If what was typed is exactly one entry's abbreviation (and nothing else claims it), the full name; otherwise null. */
export function expandAbbreviation(list: Entry[], input: string): string | null {
  const t = norm(input);
  if (!t) return null;
  const hits = rowsOf(list).filter((r) => r.n !== t && r.al.includes(t));
  return hits.length === 1 ? hits[0].name : null;
}

let everyUniversity: Promise<Entry[]> | null = null;
/**
 * The hand-written list (with abbreviations) plus about 10,000 more university names from the public Hipo "world universities" list,
 * loaded only when needed so the sign-in and home pages stay small. If it cannot load, the short list is used.
 */
export function loadUniversities(): Promise<Entry[]> {
  everyUniversity ??= import('../data/universities.json').then((m) => {
    const names = ((m as { default?: string[] }).default ?? (m as unknown as string[])) as string[];
    const have = new Set(UNIVERSITIES.map(([n]) => norm(n)));
    return [...UNIVERSITIES, ...names.filter((n) => !have.has(norm(n))).map((n): Entry => [n])];
  }).catch(() => UNIVERSITIES);
  return everyUniversity;
}
