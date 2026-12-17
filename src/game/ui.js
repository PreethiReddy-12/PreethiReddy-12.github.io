// DOM side of the game: location card, discovery toasts, the info panels you open with E,
// the mini-map and full map, the pause menu and fast travel.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ext = href => /^https?:/.test(href);
const linkAttrs = href => ext(href) ? ' target="_blank" rel="noopener"' : (/\.pdf$/i.test(href) ? ' download' : '');
const linkify = s => esc(s).replace(/\b(https?:\/\/[^\s<]+[^\s<.,;:!?)'"])/g, u => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\//, '')} ↗</a>`)
  .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.]+\w)/g, (m, a, e) => `${a}<a href="mailto:${e}">${e}</a>`);
const chips = list => list.map(c => `<span class="chip">${esc(c)}</span>`).join('');

export function createUI({ content, town, game }) {
  const C = content, zones = town.zones;
  const mainZones = zones.filter(z => !['electrobtech', 'mindmatrix', 'pocketplans'].includes(z.id));
  const go = (zone, text) => `<button class="btn" data-travel-to="${zone}">${text || 'Take me there'} →</button>`;

  /* ---------------- toasts ---------------- */
  function toast(title, sub = '', icon = '✨', big = false) {
    const el = document.createElement('div');
    el.className = 'toast glass' + (big ? ' big' : '');
    el.innerHTML = `<span class="ti">${esc(icon)}</span><div>${big ? '<div class="eyebrow">New place discovered</div>' : ''}<b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, big ? 3600 : 2600);
    while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  }

  /* ---------------- location card + progress ---------------- */
  let curZone = undefined;
  function setZone(z) {
    if (z === curZone) return; curZone = z;
    $('#locName').textContent = z ? z.name : 'Around town';
    $('#locSub').textContent = z ? z.sub : "Follow the paths to find the next place";
    $('#locIco').textContent = z ? z.icon : '🧭';
    $('#locIco').style.background = z ? z.color : '#4b5277';
  }
  function setProgress(found, total, spots, spotsTotal) {
    $('#progText').textContent = `${found} / ${total} places · ${spots} / ${spotsTotal} spots explored`;
    $('#progBar').style.width = (found / total * 100) + '%';
    $('#menuProg').textContent = `${found} of ${total} places discovered · ${spots} of ${spotsTotal} spots explored`;
  }

  /* ---------------- panels ---------------- */
  const panel = $('#panel'), sheet = $('#sheet');
  let lastFocus = null, onPanelClose = null;
  function head(eyebrow, title, sub, color) {
    return `<div class="sheet-head" style="--hc:${color || 'var(--a)'}"><button class="close" data-close aria-label="Close">✕</button>
      <div class="eyebrow">${esc(eyebrow)}</div><h2 id="panelTitle">${title}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
  }
  const projCard = (p, i) => `<div class="card${i != null ? ' clickable' : ''}"${i != null ? ` data-go-project="${i}" data-card tabindex="0" role="button" aria-label="Open ${esc(p.title)}"` : ''}><span class="mono">${esc(p.kind)}</span>
    <b>${p.github ? `<a class="title-link" href="${esc(p.github)}" target="_blank" rel="noopener">${esc(p.title)} ↗</a>` : esc(p.title)}</b><p>${linkify(p.desc)}</p>
    <div class="row-btns" style="margin-top:10px">${p.links.map(l => `<a class="btn" href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.text)} ↗</a>`).join('')}
    ${i != null ? `<button class="btn" data-go-project="${i}">Details</button>` : ''}</div></div>`;
  const step = j => `<div class="card"><span class="mono">${esc(j.dates)}</span><b>${esc(j.title)}</b><p>${esc(j.org)}</p>${j.points.length ? `<ul style="margin-top:8px;font-size:14px">${j.points.map(p => `<li>${linkify(p)}</li>`).join('')}</ul>` : ''}</div>`;
  // clicking a hobby makes Preethi do it while the visitor walks around (see game.startHobby)
  const hobbyKind = h => /photo/i.test(h.title) ? 'photo' : /writ/i.test(h.title) ? 'write' : /garden/i.test(h.title) ? 'garden' : /freelanc/i.test(h.title) ? 'freelance' : '';
  const hobbyCard = h => { const k = hobbyKind(h); return `<div class="card${k ? ' clickable' : ''}"${k ? ` data-hobby="${k}" data-card tabindex="0" role="button"` : ''}><b>${esc(h.title)}${k ? ' <span style="color:var(--a)">→ watch me</span>' : ''}</b><p>${linkify(h.text)}</p></div>`; };
  const hobby = name => C.hobbies.find(h => new RegExp(name, 'i').test(h.title));
  const cvBtn = `<a class="btn" href="${esc(C.cv)}" download>Download résumé ↓</a>`;
  const classic = (hash, text = 'See it on the classic portfolio') => `<a class="btn" href="index.html?classic${hash}">${text} ↗</a>`;
  const findCred = re => C.creds.find(c => re.test(c.label + ' ' + c.title));

  const QUICK = [
    { id: 'hire', key: '1', icon: '☕', label: 'Why hire me', sub: 'My case, over a coffee' },
    { id: 'experience', key: '2', icon: '💼', label: 'Experience', sub: 'My internships' },
    { id: 'skills', key: '3', icon: '⚙', label: 'Skills', sub: 'Tools & languages' },
    { id: 'projects', key: '4', icon: '★', label: 'Projects', sub: 'Code & live demos' },
    { id: 'education', key: '5', icon: '🎓', label: 'Education', sub: 'College & school' },
    { id: 'contact', key: '6', icon: '✉', label: 'Contact', sub: 'Email, LinkedIn, GitHub' },
    { id: 'cv', key: '7', icon: '📄', label: 'Download CV', sub: 'PDF résumé' },
    { id: 'hobbies', key: '8', icon: '🌱', label: 'Hobbies', sub: 'Freelancing, gardening & more' },
  ];
  const interns = ['pocketplans', 'electrobtech', 'mindmatrix'].map(k => [k, C.internships[k]]).filter(([, it]) => it && !it.pending);
  const R = {
    // she sits at the café table and makes her case; every point comes from the portfolio itself
    hire: () => {
      const cgpa = C.stats.find(s => /cgpa/i.test(s.label)), doc = findCred(/docathon/i), sch = findCred(/scholar/i);
      const test = (C.skills.find(g => /test/i.test(g.group)) || { items: [] }).items, langs = (C.skills.find(g => /lang/i.test(g.group)) || { items: [] }).items;
      return `<div class="sheet-head hire-head" style="--hc:#ffd166"><button class="close" data-close aria-label="Stand up and close">✕</button>
        <img class="hire-pic" src="preethi-3d.webp" alt="Preethi A R" width="96" height="105">
        <div><div class="eyebrow">Café Curious · over a coffee</div><h2 id="panelTitle">Why you should <em>hire me</em></h2><p>${esc(C.roles.length ? 'Aspiring ' + C.roles.join(' · ') : '')}</p></div></div>
        <div class="sheet-body hire">
          <ol class="reasons">
            <li><b>I test and I build.</b> ${esc(C.intro)}</li>
            <li><b>Real industry experience: ${interns.length} internships.</b> ${interns.map(([, it]) => `${esc(it.role)} at ${esc(it.org.split(',')[0])} (${esc(it.dates.replace(/\s*[—–-]\s*/, ' – '))})`).join('; ')}.</li>
            <li><b>Strong foundations.</b> ${esc((C.education[0] || {}).title || '')}${cgpa ? `, CGPA ${esc(cgpa.value)}` : ''}${sch ? `; ${esc(sch.title)} (${esc(sch.text.replace(/,? during B\.E\.?/i, ''))})` : ''}.</li>
            ${doc ? `<li><b>I deliver under pressure.</b> ${esc(doc.title)}: ${esc(doc.text)}.</li>` : ''}
            <li><b>Tools I already use.</b> ${chips([...test.slice(1), ...langs].slice(0, 9))}</li>
            <li><b>Always learning.</b> Right now: ${esc(C.learning.join(', '))}.</li>
          </ol>
          <div class="row-btns"><a class="btn primary" href="${esc(C.cv)}" download>Download my CV ↓</a><a class="btn" href="mailto:${esc(C.email)}">Email me</a><button class="btn" data-go="experience">My experience</button></div>
          <p class="stand-hint">${game.touch ? 'Move the joystick' : 'Press a movement key or Esc'} to stand up.</p></div>`;
    },

    experience: () => head('Experience', 'Where I have <em>worked</em>', `${interns.length} internships`, '#3f7fd9') + `<div class="sheet-body">
      ${interns.map(([k, it]) => `<div class="card" style="margin-bottom:12px"><span class="mono">${esc(it.dates)}</span><b style="font-size:17px">${esc(it.role)}</b><p>${esc(it.org)}</p>
        <ul style="margin-top:8px;font-size:14px">${it.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
        <div class="row-btns" style="margin-top:10px"><button class="btn" data-go-intern="${k}">Details</button>${go(k, 'Walk to the office')}</div></div>`).join('')}
      <div class="row-btns">${cvBtn}${classic('#journey')}</div></div>`,

    projects: () => head('Project exhibition', 'Things I have <em>built</em>', `${C.projects.length} projects`, '#8b5cf6') + `<div class="sheet-body">
      <div class="cards">${C.projects.map((p, i) => projCard(p, i)).join('')}</div>
      <div class="row-btns">${go('expo', 'Walk to the exhibition')}<a class="btn" href="${esc(C.allRepos)}" target="_blank" rel="noopener">All repositories ↗</a></div></div>`,

    schooling: ({ which }) => {
      const e = C.education.find(x => which === 'x' ? /class x\b|icse/i.test(x.title) : /xii|puc/i.test(x.title)) || {};
      return head(which === 'x' ? 'My school' : 'My PU college', esc(e.org || ''), `${e.title || ''} · ${e.dates || ''}`, which === 'x' ? '#3f6fa8' : '#b5563b') + `<div class="sheet-body">
        ${step(e)}<h3>Then</h3><div class="cards">${C.education.filter(x => x !== e).map(step).join('')}</div>
        <div class="row-btns">${go('college', 'Walk to my college')}${classic('#journey')}</div></div>`;
    },

    quick: () => head('Quick info', 'What would you like to <em>see?</em>', 'Shortcuts, so you don\'t have to walk', '#d9774f') + `<div class="sheet-body"><div class="quick-grid">
      ${QUICK.map(q => `<button class="quick-item" data-quick="${q.id}"><span class="qi">${q.icon}</span><b>${esc(q.label)}</b><small>${esc(q.sub)}</small>${game.touch ? '' : `<span class="kbd">${q.key}</span>`}</button>`).join('')}</div></div>`,

    welcome: () => head(C.hello || 'Hello', `${esc(C.name)}`, C.roles.length ? 'Aspiring ' + C.roles.join(' · ') : '', '#ffd166') + `<div class="sheet-body">
      <p class="lead">Hey! I'm Preethi. Welcome to my world!</p><p>${esc(C.intro)}</p>
      <h3>At a glance</h3><div class="stats">${C.stats.map(s => `<div><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('')}</div>
      <h3>Places to explore</h3><div class="cards">${mainZones.filter(z => z.id !== 'welcome').map(z => `<div class="card"><b>${esc(z.icon)} ${esc(z.name)}</b><p>${esc(z.sub)}</p></div>`).join('')}</div>
      <h3>How to play</h3><p>${game.touch ? 'Use the joystick to walk (push it all the way to run), drag the right side of the screen to look around, and tap <b>E</b> near a glowing marker.' : 'Walk with <span class="kbd">W A S D</span> or the arrow keys, hold <span class="kbd">Shift</span> to run, <span class="kbd">Space</span> to jump and drag the mouse to look around. Press <span class="kbd">E</span> next to a glowing marker, and <span class="kbd">M</span> for the map.'}</p>
      <div class="row-btns">${classic('', 'Open the classic portfolio')}${cvBtn}</div></div>`,

    education: () => {
      const be = C.education[0] || {}, sch = findCred(/scholar/i);
      return head('College campus', esc(be.org || 'The Oxford College of Engineering'), `${be.title || ''} · ${be.dates || ''}`, '#d9774f') + `<div class="sheet-body">
        <div class="stats">${C.stats.filter(s => /cgpa/i.test(s.label)).map(s => `<div><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('')}
          ${C.facts.filter(f => /degree/i.test(f.label)).map(f => `<div><b style="font-size:20px;line-height:1.2">${esc(f.value)}</b><span>${esc(f.label)}</span></div>`).join('')}</div>
        <h3>Degree</h3>${step(be)}
        ${sch ? `<h3>Scholarship</h3><div class="card"><span class="mono">${esc(sch.label)}</span><b>${esc(sch.title)}</b><p>${esc(sch.text)}</p></div>` : ''}
        <h3>Achievements</h3><div class="cards">${C.creds.filter(c => c !== sch).map(c => `<div class="card"><span class="mono">${esc(c.label)}</span><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div>`).join('')}</div>
        <h3>Before college</h3><div class="cards">${C.education.slice(1).map(step).join('')}</div>
        <div class="row-btns">${go('school', 'My school')}${go('puc', 'My PU college')}${classic('#journey', 'Journey on the classic portfolio')}${cvBtn}</div></div>`;
    },

    learning: () => head('Classrooms', 'Always <em>learning</em>', 'My education, from school to my B.E.', '#d9774f') + `<div class="sheet-body">
      <h3>Education</h3><div class="cards">${C.education.map(step).join('')}</div>
      <h3>Currently learning</h3><p>${chips(C.learning)}</p>
      <div class="row-btns">${classic('#about')}</div></div>`,

    lab: () => {
      const ai = C.projects.map((p, i) => [p, i]).filter(([p]) => p.cats.includes('ai'));
      return head('AI & ML lab', 'Where the <em>models</em> live', 'Projects from my AI & ML degree', '#18b6c9') + `<div class="sheet-body">
        <h3>AI & ML projects</h3><div class="cards">${ai.map(([p, i]) => projCard(p, i)).join('')}</div>
        <h3>AI skills <small style="color:var(--ink2);font:500 11px var(--mono);letter-spacing:0">· from my résumé</small></h3><p>${chips(C.cv_extra.aiSkills)}</p>
        <h3>Certifications <small style="color:var(--ink2);font:500 11px var(--mono);letter-spacing:0">· from my résumé</small></h3><ul>${C.cv_extra.certifications.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
        <div class="row-btns">${classic('#projects', 'All projects on the classic portfolio')}</div></div>`;
    },

    achievements: () => head('Notice board', 'Achievements & <em>scholarship</em>', '', '#ffd166') + `<div class="sheet-body">
      <div class="cards">${C.creds.map(c => `<div class="card"><span class="mono">${esc(c.label)}</span><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div>`).join('')}</div>
      <h3>Certifications <small style="color:var(--ink2);font:500 11px var(--mono);letter-spacing:0">· from my résumé</small></h3><ul>${C.cv_extra.certifications.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <h3>Activities <small style="color:var(--ink2);font:500 11px var(--mono);letter-spacing:0">· from my résumé</small></h3><ul>${C.cv_extra.activities.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <div class="row-btns">${classic('#journey')}${cvBtn}</div></div>`,

    internship: ({ key }) => {
      const it = C.internships[key], o = town.places.offices.find(o => o.id === key);
      if (!it || it.pending) return head('Internship avenue', esc(it ? it.name : key), 'Internship', o && o.color) + `<div class="sheet-body">
        <p class="lead">Welcome to the ${esc(it ? it.name : key)} office!</p>
        <p class="note">The details of this internship aren't on my portfolio or résumé yet, so this building is waiting for them. Until then, you'll find my other internships in the buildings on this street.</p>
        <div class="row-btns"><button class="btn primary" data-go-intern="pocketplans">PocketPlans (now)</button><button class="btn" data-go-intern="electrobtech">Electrobtech</button>${cvBtn}</div></div>`;
      return head('Internship · ' + it.dates, esc(it.role), it.org, o && o.color) + `<div class="sheet-body">
        <h3>What I did</h3><ul>${it.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
        ${it.tech.length ? `<h3>Tech & tools</h3><p>${chips(it.tech)}</p>` : ''}
        ${it.projects.length ? `<h3>Projects from this internship</h3><div class="cards">${it.projects.map(p => projCard(p, C.projects.indexOf(p))).join('')}</div>` : ''}
        <div class="row-btns">${classic('#journey')}${cvBtn}</div></div>`;
    },

    transit: ({ mode, stop }) => {
      const T = town.transit, bus = mode === 'bus', list = bus ? T.stops : T.metro.stations, here = list.find(s => s.id === stop) || list[0];
      return head(bus ? 'BMTC bus stop' : 'Metro station', esc(here.name), bus ? 'Chandapura Road route' : 'Tech Park ⇄ College ⇄ Internship Avenue', bus ? '#1f7a3c' : '#7b3fb0') + `<div class="sheet-body">
        <p class="lead">${bus ? 'Hop on a BMTC bus' : 'Take the metro'}. Where would you like to go?</p>
        <div class="cards">${list.filter(s => s.id !== here.id).map(s => `<div class="card clickable" data-ride="${mode}:${here.id}:${s.id}" data-card tabindex="0" role="button"><b>${bus ? '🚌' : '🚇'} ${esc(s.name)} <span style="color:var(--a)">→</span></b><p>${esc(s.near)}</p></div>`).join('')}</div>
        <p class="note">${bus ? 'Buses keep left and stop at every stop.' : 'Trains stop at all three stations.'} Walking instead? Stay on the footpaths and cross at the zebra crossings 🚸</p></div>`;
    },

    skills: ({ group }) => {
      const groups = [...C.skills, { group: 'AI & ML', items: C.cv_extra.aiSkills, cv: true }], g = groups[group] || groups[0];
      return head('Technology park', esc(g.group), g.cv ? 'From my résumé' : 'Skills & tools', '#18b6c9') + `<div class="sheet-body">
        <p style="font-size:16px">${chips(g.items)}</p>
        <h3>All my skills</h3>${groups.map(x => `<div class="card" style="margin-bottom:10px"><b>${esc(x.group)}${x.cv ? ' <small style="color:var(--ink2);font:500 11px var(--mono)">· from my résumé</small>' : ''}</b><p>${chips(x.items)}</p></div>`).join('')}
        <h3>Currently learning</h3><p>${chips(C.learning)}</p>
        <div class="row-btns">${classic('#skills')}</div></div>`;
    },

    playground: () => head('Arcade', esc(C.playground.title), C.playground.text, '#ff5d8f') + `<div class="sheet-body">
      <p>The playground on my classic portfolio has three modes you can try in your browser:</p><p>${chips(C.playground.modes)}</p>
      <div class="row-btns"><a class="btn primary" href="index.html?classic#playground">Open the playground ↗</a></div></div>`,

    project: ({ index }) => {
      const p = C.projects[index]; if (!p) return '';
      const shot = p.repo ? `<img class="shot" src="https://opengraph.githubassets.com/1/PreethiReddy-12/${encodeURIComponent(p.repo)}" alt="GitHub preview card for ${esc(p.title)}" loading="lazy" onerror="this.remove()">` : '';
      const live = p.live ? `<h3>Live demo</h3><div class="frame-wrap" id="liveWrap"><button class="btn primary" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)" data-live="${esc(p.live)}">Load a live preview</button></div><p style="font-size:12.5px;color:var(--ink2)">If the preview stays blank, open the demo in a new tab.</p>` : '';
      return head('Project exhibition · ' + p.kind, esc(p.title), p.lang, '#8b5cf6') + `<div class="sheet-body">
        <p class="lead">${linkify(p.desc)}</p>
        <h3>Built with</h3><p>${chips(p.stack)}</p>
        ${live}${shot ? `<h3>On GitHub</h3>${shot}` : ''}
        ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
        <div class="row-btns">${p.links.map(l => `<a class="btn${/live|demo/i.test(l.text) ? ' primary' : ''}" href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.text)} ↗</a>`).join('')}
          ${index > 0 ? `<button class="btn" data-go-project="${index - 1}">← Previous</button>` : ''}${index < C.projects.length - 1 ? `<button class="btn" data-go-project="${index + 1}">Next →</button>` : ''}</div></div>`;
    },

    repos: () => head('Project exhibition', 'All my <em>code</em>', 'Public repositories on GitHub', '#24292f') + `<div class="sheet-body">
      <h3>Featured</h3><div class="cards">${C.projects.filter(p => p.github).map(p => projCard(p, C.projects.indexOf(p))).join('')}</div>
      <h3>Every public repository</h3><div class="cards" id="allRepos"><p>Loading from GitHub…</p></div>
      <div class="row-btns"><a class="btn primary" href="${esc(C.allRepos)}" target="_blank" rel="noopener">All repositories on GitHub ↗</a></div></div>`,

    freelance: () => { const h = hobby('freelanc'), web = C.projects.filter(p => p.cats.includes('web')), sk = (C.skills.find(g => /web/i.test(g.group)) || { items: [] }).items;
      return head('Freelance desk', esc(h ? h.title : 'Freelance web development'), '', '#3f7fd9') + `<div class="sheet-body">
        <p class="lead">${linkify(h ? h.text : '')}</p>
        ${sk.length ? `<h3>Languages & web</h3><p>${chips(sk)}</p>` : ''}
        ${web.length ? `<h3>Web projects</h3><div class="cards">${web.map(p => projCard(p, C.projects.indexOf(p))).join('')}</div>` : ''}
        <div class="row-btns"><a class="btn primary" href="mailto:${esc(C.email)}?subject=${encodeURIComponent('Freelance web project')}">Email me about a project</a>${cvBtn}${classic('#about')}</div></div>`; },

    garden: () => { const h = hobby('garden'); return head('Hobby corner', esc(h ? h.title : 'Gardening'), '', '#16a37f') + `<div class="sheet-body">
      <p class="lead">${linkify(h ? h.text : '')}</p><div class="row-btns">${go('cafes', 'Walk to my garden')}${classic('#about')}</div></div>`; },

    photohobby: () => { const h = hobby('photo'); return head('Hobby corner', esc(h ? h.title : 'Photography'), '', '#4f8a5b') + `<div class="sheet-body">
      <p class="lead">${linkify(h ? h.text : '')}</p><p>There's a camera on a tripod in the Café Corner: walk up to it and take a photo of my world.</p>
      <div class="row-btns">${go('cafes', 'Walk to the camera')}${classic('#about')}</div></div>`; },

    about: () => head('Café Curious', 'A little <em>about me</em>', C.location, '#c0563b') + `<div class="sheet-body">
      ${C.bio.map((b, i) => `<p${i ? '' : ' class="lead"'}>${linkify(b)}</p>`).join('')}
      <div class="stats">${C.facts.map(f => `<div><b style="font-size:18px;line-height:1.25">${esc(f.value)}</b><span>${esc(f.label)}</span></div>`).join('')}</div>
      <h3>Currently learning</h3><p>${chips(C.learning)}</p>
      <h3>Hobbies</h3><div class="cards">${C.hobbies.map(hobbyCard).join('')}</div>
      <div class="row-btns">${classic('#about')}</div></div>`,

    hobbies: () => head('Hobby corner', 'Things I <em>love</em>', 'Click a hobby and I\'ll do it while you walk around with me', '#4f8a5b') + `<div class="sheet-body">
      <div class="cards">${C.hobbies.map(hobbyCard).join('')}</div>
      <div class="row-btns">${classic('#about')}</div></div>`,

    photo: ({ img }) => { const h = hobby('photo'); return head('Hobby corner', esc(h ? h.title : 'Photography'), h ? h.text : '', '#4f8a5b') + `<div class="sheet-body">
      <div class="polaroid"><img src="${img}" alt="A photo of the town you just took"><span>Preethi's World</span></div>
      <div class="row-btns" style="justify-content:center"><a class="btn primary" href="${img}" download="preethis-world.jpg">Save the photo ↓</a></div></div>`; },

    water: ({ stage }) => { const h = hobby('garden'); return head('Hobby corner', esc(h ? h.title : 'Gardening'), h ? h.text : '', '#16a37f') + `<div class="sheet-body">
      <p class="lead">${['You watered the plant. A sprout appears 🌱', 'It is growing taller 🌿', 'Look, new leaves!', 'Almost there…', 'It bloomed! 🌸'][Math.min(stage - 1, 4)]}</p>
      <p>Come back and water it again${stage >= 5 ? ' any time' : ' to help it grow'}.</p></div>`; },

    writing: () => { const h = hobby('writ'); return head('Hobby corner', esc(h ? h.title : 'Writing'), '', '#c0843d') + `<div class="sheet-body"><p class="lead">${esc(h ? h.text : '')}</p><div class="row-btns">${classic('#about')}</div></div>`; },

    contact: ({ kiosk = { id: 'email' } } = {}) => {
      const k = town.places.kiosks, mail = C.email, subj = encodeURIComponent('Hello from Preethi\'s World');
      const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(mail)}&su=${subj}`;
      const icon = { github: 'GH', linkedin: 'in', email: '@', resume: 'CV', instagram: 'IG' };
      return head('Contact garden', esc(C.cta || "Let's talk"), 'Thanks for exploring my world!', '#e0457b') + `<div class="sheet-body">
        <div class="contact-list">${k.map(x => `<a href="${esc(x.href)}"${linkAttrs(x.href)} class="${x.id === kiosk.id ? 'hl' : ''}"><i style="background:${x.color}">${icon[x.id]}</i><span><b>${esc(x.label)}</b><small>${esc(x.id === 'email' ? mail : x.id === 'resume' ? 'Preethi_A_R_Resume.pdf' : x.href.replace(/^https?:\/\/(www\.)?/, ''))}</small></span></a>`).join('')}</div>
        <div class="row-btns"><a class="btn primary" href="${gmail}" target="_blank" rel="noopener">Write in Gmail ↗</a><button class="btn" data-copy="${esc(mail)}">Copy email</button>${classic('#contact', 'Message form on the classic portfolio')}</div></div>`;
    },
  };

  function open(action, data = {}) {
    const html = R[action] ? R[action](data) : ''; if (!html) return false;
    if (panel.hidden) lastFocus = document.activeElement;
    sheet.innerHTML = html; sheet.scrollTop = 0; panel.hidden = false;
    if (action === 'repos') loadRepos();
    panel.classList.toggle('side', action === 'hire');
    const c = sheet.querySelector('[data-close]'); c && c.focus({ preventScroll: true });
    return true;
  }
  let repoCache = null;
  function loadRepos() {
    const box = $('#allRepos'); if (!box) return;
    const user = (C.allRepos.match(/github\.com\/([^/?#]+)/) || [])[1] || 'PreethiReddy-12';
    const render = list => { const b = $('#allRepos'); if (!b) return;
      b.innerHTML = list.length ? list.map(r => `<a class="card clickable repo" href="${esc(r.html_url)}" target="_blank" rel="noopener"><span class="mono">${esc(r.language || 'repo')}${r.stargazers_count ? ' · ★ ' + r.stargazers_count : ''}</span><b>${esc(r.name)} ↗</b>${r.description ? `<p>${esc(r.description)}</p>` : ''}${r.homepage ? `<p><span class="mono">live: ${esc(r.homepage.replace(/^https?:\/\//, ''))}</span></p>` : ''}</a>`).join('')
        : `<p>Couldn't reach GitHub right now. <a href="${esc(C.allRepos)}" target="_blank" rel="noopener">Open my repositories ↗</a></p>`; };
    if (repoCache) return render(repoCache);
    fetch(`https://api.github.com/users/${user}/repos?per_page=100&sort=updated`).then(r => r.ok ? r.json() : []).then(list => { repoCache = (Array.isArray(list) ? list : []).filter(r => !r.fork); render(repoCache); }, () => render([]));
  }
  function close() {
    if (panel.hidden) return; panel.hidden = true; sheet.innerHTML = '';
    (lastFocus && lastFocus !== document.body ? lastFocus : $('#game')).focus({ preventScroll: true });
    onPanelClose && onPanelClose();
  }
  panel.addEventListener('click', e => {
    const t = e.target.closest('button, a, [data-card]') || e.target;
    if (t.dataset.open) { open(t.dataset.open, {}); return; }
    if (t.dataset.ride) { const [m, f, to] = t.dataset.ride.split(':'); close(); game.ride(m, f, to); return; }
    if (t.dataset.hobby) { const h = C.hobbies.find(h => hobbyKind(h) === t.dataset.hobby); close(); game.startHobby(t.dataset.hobby, h ? h.title : ''); return; }
    if (e.target === panel || t.matches('[data-close]')) return close();
    if (t.dataset.goProject != null) { open('project', { index: +t.dataset.goProject }); game.markSeen('project-' + t.dataset.goProject); }
    if (t.dataset.goIntern) open('internship', { key: t.dataset.goIntern });
    if (t.dataset.go) { close(); game.quick(t.dataset.go); }
    if (t.dataset.quick) { close(); game.quick(t.dataset.quick); }
    if (t.dataset.travelTo) { const z = zones.find(z => z.id === t.dataset.travelTo); close(); if (z) game.travel(z); }
    if (t.dataset.live) { const w = $('#liveWrap'); w.innerHTML = `<iframe src="${esc(t.dataset.live)}" title="Live demo preview" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms"></iframe>`; }
    if (t.dataset.copy) { navigator.clipboard && navigator.clipboard.writeText(t.dataset.copy).then(() => { t.textContent = 'Copied ✓'; }, () => { t.textContent = t.dataset.copy; }); }
  });
  // keep keyboard focus inside the open dialog
  function trap(e, root) {
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('a[href], button:not([disabled]), canvas[tabindex], iframe')].filter(x => x.offsetParent !== null);
    if (!f.length) return; const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  panel.addEventListener('keydown', e => { trap(e, panel); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-card]')) { e.preventDefault(); e.target.click(); } });

  /* ---------------- maps ---------------- */
  const EXT = 112, MAPPX = 1024, S = MAPPX / (EXT * 2);          // static map: 224 m across
  const base = document.createElement('canvas'); base.width = base.height = MAPPX;
  { const g = base.getContext('2d'), m = town.map, X = x => (x + EXT) * S;
    g.fillStyle = '#6f9f55'; g.fillRect(0, 0, MAPPX, MAPPX);
    g.fillStyle = '#8fbf68'; g.beginPath(); g.arc(X(0), X(0), (game.WORLD_R + 4) * S, 0, Math.PI * 2); g.fill();
    g.lineCap = g.lineJoin = 'round';
    for (const p of m.paths) { g.strokeStyle = p.c; g.lineWidth = p.w * S; g.beginPath(); p.pts.forEach(([x, z], i) => i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z))); g.stroke(); }
    for (const c of m.circles) { g.fillStyle = c.c; g.beginPath(); g.arc(X(c.x), X(c.z), c.r * S, 0, Math.PI * 2); g.fill(); }
    for (const r of m.rects) { g.fillStyle = r.c; g.fillRect(X(r.x - r.w / 2), X(r.z - r.d / 2), r.w * S, r.d * S); g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.strokeRect(X(r.x - r.w / 2), X(r.z - r.d / 2), r.w * S, r.d * S); }
  }
  const W2M = x => (x + EXT) * S;
  const mini = $('#mini'), mg = mini.getContext('2d'), big = $('#bigMap'), bg = big.getContext('2d');
  function arrow(g, x, y, ang, size, color = '#e0457b') {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = size * .22;
    g.beginPath(); g.moveTo(0, -size); g.lineTo(size * .72, size * .75); g.lineTo(0, size * .38); g.lineTo(-size * .72, size * .75); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
  function marker(g, x, y, z, found, r) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = found ? z.color : 'rgba(29,35,64,.55)'; g.fill(); g.lineWidth = r * .18; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `${r * 1.05}px system-ui, "Segoe UI Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(found ? z.icon : '?', x, y + r * .06);
  }
  function drawMini(px, pz, yaw, camYaw, found) {
    const W = mini.width, R = 58 * S;                     // shows ~58 m around the player
    mg.clearRect(0, 0, W, W); mg.save(); mg.beginPath(); mg.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); mg.clip();
    mg.translate(W / 2, W / 2); mg.scale(W / (2 * R), W / (2 * R)); mg.rotate(camYaw); mg.translate(-W2M(px), -W2M(pz));
    mg.drawImage(base, 0, 0);
    for (const z of mainZones) { mg.save(); mg.translate(W2M(z.x), W2M(z.z)); mg.rotate(-camYaw); marker(mg, 0, 0, z, found.has(z.id), 7.5 * S); mg.restore(); }
    mg.restore();
    arrow(mg, W / 2, W / 2, camYaw + Math.PI - yaw, 15);
    // north marker on the rim
    const na = -camYaw - Math.PI / 2; mg.fillStyle = '#1d2340'; mg.font = '700 22px Inter, sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle';
    mg.fillText('N', W / 2 + Math.cos(na) * (W / 2 - 18), W / 2 + Math.sin(na) * (W / 2 - 18));
  }
  let bigHits = [];
  function drawBig(px, pz, yaw, found) {
    const W = big.width, k = W / MAPPX; bg.clearRect(0, 0, W, W); bg.drawImage(base, 0, 0, W, W);
    bigHits = [];
    for (const z of mainZones) { const x = W2M(z.x) * k, y = W2M(z.z) * k; marker(bg, x, y, z, found.has(z.id), 24); if (found.has(z.id)) { bg.fillStyle = '#1d2340'; bg.font = '700 20px Inter, sans-serif'; bg.fillText(z.name, x, y + 42); } bigHits.push({ z, x, y }); }
    arrow(bg, W2M(px) * k, W2M(pz) * k, Math.PI - yaw, 20);
  }
  big.addEventListener('click', e => {
    const r = big.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * big.width, y = (e.clientY - r.top) / r.height * big.height;
    const hit = bigHits.find(h => Math.hypot(h.x - x, h.y - y) < 40);
    if (hit) { if (game.found.has(hit.z.id)) { closeMenu(); game.travel(hit.z); } else toast('Not discovered yet', 'Walk there first to unlock fast travel', '🔒'); }
  });

  /* ---------------- pause menu ---------------- */
  const menu = $('#menu');
  function fillTravel() {
    $('#travel').innerHTML = mainZones.map(z => `<button data-travel="${z.id}" ${game.found.has(z.id) ? '' : 'disabled'}><span class="d" style="background:${z.color}"></span>${game.found.has(z.id) ? esc(z.icon + ' ' + z.name) : '??? · not found yet'}</button>`).join('');
  }
  function openMenu() {
    if (!panel.hidden) close();
    lastFocus = document.activeElement; menu.hidden = false; fillTravel(); syncMenu(); drawBig(game.player.x, game.player.z, game.player.yaw, game.found);
    $('#mResume').focus({ preventScroll: true }); game.setPaused(true);
  }
  function closeMenu() { if (menu.hidden) return; menu.hidden = true; game.setPaused(false); $('#game').focus({ preventScroll: true }); }
  function syncMenu() {
    $('#mSoundVal').textContent = game.audio.on ? 'on' : 'off';
    $('#mTimeVal').textContent = (game.env.mode === 'auto' ? 'auto · ' : '') + game.env.time;
    $('#mQualVal').textContent = ({ low: 'Low', mid: 'Medium', high: 'High' })[game.quality.level] + (game.quality.auto ? ' (auto)' : '');
    $('#soundBtn').textContent = game.audio.on ? '🔊' : '🔇'; $('#soundBtn').setAttribute('aria-pressed', game.audio.on);
    $('#timeBtn').textContent = { day: '☀️', sunset: '🌇', night: '🌙' }[game.env.time];
    $('#timeBtn').title = `Time of day: ${game.env.mode === 'auto' ? 'follows your clock (' + game.env.time + ')' : game.env.time} · T to change`;
  }
  menu.addEventListener('click', e => {
    const t = e.target.closest('button, a'); if (e.target === menu) return closeMenu(); if (!t) return;
    if (t.id === 'mResume') closeMenu();
    if (t.id === 'mHome') { closeMenu(); game.goHome(); }
    if (t.id === 'mSound') game.toggleSound();
    if (t.id === 'mTime') game.toggleTime();
    if (t.id === 'mQuality') game.cycleQuality();
    if (t.id === 'mReset' && confirm('Forget which places you have discovered?')) { game.resetProgress(); fillTravel(); drawBig(game.player.x, game.player.z, game.player.yaw, game.found); }
    if (t.dataset.travel) { const z = zones.find(z => z.id === t.dataset.travel); closeMenu(); game.travel(z); }
    syncMenu();
  });
  menu.addEventListener('keydown', e => trap(e, menu));

  /* ---------------- prompt ---------------- */
  const prompt = $('#prompt'), useBtn = $('#useBtn');
  let promptOn = null;
  function setPrompt(it) {
    if (it === promptOn) return; promptOn = it;
    prompt.classList.toggle('on', !!it); useBtn.hidden = !it;
    if (it) $('#promptText').textContent = it.label;
    $('#promptKey').textContent = game.touch ? 'Tap' : 'E';
  }
  prompt.addEventListener('click', () => game.use());

  $('#quickbar').innerHTML = QUICK.map(q => `<button data-quick="${q.id}" title="${esc(q.label)}${game.touch ? '' : ' (' + q.key + ')'}"><span>${q.icon}</span><b>${esc(q.label)}</b>${game.touch ? '' : `<i>${q.key}</i>`}</button>`).join('');
  $('#quickbar').addEventListener('click', e => { const b = e.target.closest('[data-quick]'); if (b) game.quick(b.dataset.quick); });
  $('#quickBtn').addEventListener('click', () => open('quick'));
  const bubble = $('#dogBubble'); let bubbleT = 0;
  function dogSay(text, secs = 4) { bubble.textContent = text; bubble.classList.add('on'); bubbleT = secs; }
  function dogBubble(x, y, visible, dt) {
    bubbleT -= dt; if (bubbleT <= 0) bubble.classList.remove('on');
    bubble.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`; bubble.style.visibility = visible ? 'visible' : 'hidden';
  }
  $('#mini').addEventListener('click', openMenu);
  $('#mini').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openMenu(); } });
  $('#menuBtn').addEventListener('click', openMenu);
  $('#homeBtn').addEventListener('click', () => game.goHome());
  $('#soundBtn').addEventListener('click', () => { game.toggleSound(); syncMenu(); });
  $('#timeBtn').addEventListener('click', () => { game.toggleTime(); syncMenu(); });

  return {
    toast, setZone, setProgress, open, close, openMenu, closeMenu, setPrompt, drawMini, syncMenu, dogSay, dogBubble, QUICK,
    get panelOpen() { return !panel.hidden; }, get menuOpen() { return !menu.hidden; },
    set onPanelClose(f) { onPanelClose = f; },
  };
}
