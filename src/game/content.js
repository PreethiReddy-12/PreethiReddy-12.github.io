// All text in the 3D world comes from the classic portfolio (index.html), so there is
// one source of truth: edit index.html and the world updates too.
// A few extra facts come from the CV (Preethi_A_R_Resume.pdf) and are marked as such.

// From the CV: things that are not on the website itself.
export const FROM_CV = {
  certifications: ['Gen AI Exchange Academy – Google Cloud & H2Skills', 'Google AI Studio – Google Cloud'],
  activities: ['Volunteer, NSS Unit, The Oxford College of Engineering'],
  aiSkills: ['Generative AI / LLM applications', 'Prompt Engineering', 'Multimodal AI', 'Machine Learning', 'Computer Vision', 'Data Analytics'],
};

// Internships that have a building in the world but whose details are not on the
// website yet (PocketPlans and Electrobtech are read from the Journey timeline). Fill these in (same shape as Electrobtech below) and the building
// will show them; while `pending` is true it shows a "details coming soon" note.
export const MORE_INTERNSHIPS = {
};

const clean = s => (s || '').replace(/\s+/g, ' ').trim();
const T = el => clean(el && el.textContent);

export async function loadContent() {
  const res = await fetch('index.html', { cache: 'no-cache' });
  if (!res.ok) throw new Error('index.html: HTTP ' + res.status);
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];

  // numbers on the page are counted up by script; the real values live in data-count
  const statText = n => { const c = n.cloneNode(true); [c, ...$$('[data-count]', c)].filter(e => e.dataset.count).forEach(e => { e.textContent = (+e.dataset.count).toFixed(+(e.dataset.dec || 0)); }); return T(c); };
  const rolesMatch = (doc.body.innerHTML.match(/const roles = \[([^\]]*)\]/) || [])[1] || '';
  const roles = [...rolesMatch.matchAll(/'([^']+)'/g)].map(m => m[1]);
  // Jimmy the dog's lines on the classic page
  const petMatch = (doc.body.innerHTML.match(/const petLines = \[([\s\S]*?)\];/) || [])[1] || '';
  const petLines = [...petMatch.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\'/g, "'"));
  const petIntro = ((doc.body.innerHTML.match(/const petIntro = "([^"]+)"/) || [])[1]) || "Hi, I am Jimmy, Preethi's companion";

  const projects = $$('#grid .card').map(c => {
    const langDot = $('.lang i', c);
    return {
      kind: T($('.kind', c)), lang: T($('.lang', c)), langColor: langDot ? langDot.style.background : '#888',
      title: T($('h3', c)), desc: T($('p', c)), stack: $$('.stack .chip', c).map(T),
      links: $$('.actions a', c).map(a => ({ text: T(a).replace(/[↗↓]/g, '').trim(), href: a.getAttribute('href') })),
      note: T($('.private', c)), cats: (c.dataset.cat || '').split(' '), intern: c.dataset.intern || '',
    };
  });
  projects.forEach(p => {
    const gh = p.links.find(l => /github\.com/.test(l.href)); p.github = gh ? gh.href : null;
    const live = p.links.find(l => !/github\.com/.test(l.href)); p.live = live ? live.href : null;
    p.repo = p.github ? p.github.split('/').pop() : null;
  });

  const journey = $$('#journey .step').map(s => ({
    dates: T($('.mono', s)), title: T($('h3', s)), org: T($('.org', s)), points: $$('li', s).map(T),
  }));

  const content = {
    name: T($('h1')), hello: T($('.hero .hello')), badge: T($('.hero .badge')), intro: T($('.hero .intro')), roles,
    stats: $$('.hero .stat').map(s => ({ value: statText($('.n', s)), label: T($('.mono', s)) })),
    location: T($('.portrait .cap')).replace(/^●\s*/, ''),
    bio: $$('.bio > p').map(T), facts: $$('.facts > div').map(d => ({ label: T($('.mono', d)), value: T($('.v', d)) })),
    learning: $$('.learning .chip').map(T),
    hobbies: $$('.hobby').map(h => ({ title: T($('h3', h)), text: T($('.h-body p', h)) })),
    projects, journey,
    skills: $$('.skill-row').map(r => ({ group: T($('h4', r)), items: $$('.chip', r).map(T) })),
    creds: $$('.creds > div').map(d => ({ label: T($('.mono', d)), title: T($('b', d)), text: T($('p', d)) })),
    email: T($('.email-row a.mail')),
    socials: $$('footer .socials a').map(a => ({ text: T(a).replace(/[↗↓]/g, '').trim(), href: a.getAttribute('href') })),
    cv: ($('footer .socials a[download]') || {}).getAttribute ? $('footer .socials a[download]').getAttribute('href') : 'Preethi_A_R_Resume.pdf',
    allRepos: ($('#projects .more a') || { getAttribute: () => 'https://github.com/PreethiReddy-12' }).getAttribute('href'),
    cta: T($('.big-cta')),
    playground: { title: T($('#playground h2')), text: T($('#playground .sh p')), modes: $$('#playground .modes button').map(T) },
    petLines, petIntro,
    cv_extra: FROM_CV,
  };
  // internships come from the Journey timeline; the rest wait in MORE_INTERNSHIPS
  const fromJourney = (re, name) => {
    const j = journey.find(j => re.test(j.org));
    if (!j) return { name, pending: true };
    const projects = projects_.filter(p => p.intern && re.test(p.intern));
    return { name, role: j.title, org: j.org, dates: j.dates, points: j.points, projects, tech: [...new Set(projects.flatMap(p => p.stack))] };
  };
  const projects_ = projects;
  content.internships = {
    electrobtech: fromJourney(/electrobtech/i, 'Electrobtech'),
    pocketplans: fromJourney(/pocketplans/i, 'PocketPlans'),
    mindmatrix: fromJourney(/mindmatrix/i, 'MindMatrix'),
    ...MORE_INTERNSHIPS,
  };
  content.education = journey.filter(j => !/intern/i.test(j.title));
  return content;
}
