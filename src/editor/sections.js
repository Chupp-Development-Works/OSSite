/** Finished sections and whole-page designs. Their looks are in sections.css. */
const wrap = (content, name = "") => `<section class="section${name}"><div class="wrap">${content}</div></section>`;
const intro = (title, lead) => `<div class="narrow"><h2 class="title">${title}</h2><p class="lead">${lead}</p></div>`;
const actions = (first, second, kind = "button") => `<div class="actions"><a class="${kind}" href="index.html">${first}</a>${second ? `<a class="button-plain" href="index.html">${second}</a>` : ""}</div>`;
const icon = (path) => `<div class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"></path></svg></div>`;
const ICONS = {
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z", shield: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4", layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2", chat: "M4 5h16v11H9l-5 4z", chart: "M4 20V10M10 20V4M16 20v-7M21 20H3",
};
const feature = (name, title, text) => `<div class="feature">${icon(ICONS[name])}<h3>${title}</h3><p>${text}</p></div>`;
const bars = (heights) => `<div class="bars">${heights.map((h, i) => `<div class="bar h-${h}${i > heights.length - 4 ? " bar-strong" : ""}"></div>`).join("")}</div>`;
const mock = (wide) => `<div class="mock${wide ? " mock-wide" : ""}"><div class="mock-top"><div>What you make</div><div class="tag">Live</div></div><div class="mock-body"><p class="mock-number">1,284</p><p class="mock-note">Something worth showing, this month</p>${bars(wide ? [30, 45, 30, 60, 45, 60, 45, 75, 60, 75, 60, 90, 75, 90] : [30, 45, 30, 60, 45, 75, 60, 90])}<div class="mock-row"><div>First thing</div><span>Today</span></div><div class="mock-row"><div>Second thing</div><span>Yesterday</span></div></div></div>`;
const list = `<div class="mock"><div class="mock-top"><div>This week</div><div class="tag">4 done</div></div><div class="mock-body mock-list">${["The first job", "The second job", "The third job", "The fourth job"].map((name) => `<div class="mock-row"><div><strong>${name}</strong><p class="mock-note">What happened with it</p></div><div class="tag">Done</div></div>`).join("")}</div></div>`;
const chips = `<div class="chips">${["One", "Two", "Three", "Four", "Five"].map((name) => `<div class="chip">Part ${name.toLowerCase()}</div>`).join("")}</div>`;
const plan = (name, price, note, items, pick) => `<div class="plan${pick ? " plan-pick" : ""}"><h3>${name}</h3><p class="plan-note">${note}</p><p class="price">${price} <small>a month</small></p><a class="button" href="index.html">Choose ${name}</a><ul class="checks">${items.map((item) => `<li>${item}</li>`).join("")}</ul></div>`;
const question = (title, open) => `<details${open ? " open" : ""}><summary>${title}</summary><p>Answer it here, in a sentence or two.</p></details>`;
const stat = (number, label) => `<div class="stat"><p class="stat-number">${number}</p><p class="stat-label">${label}</p></div>`;

export const sections = {
  heroPicture: `<section class="stage"><div class="wrap split"><div><p class="eyebrow">What's new goes here</p><h1 class="display">Say the one thing people should remember</h1><p class="lead">Then explain it in a sentence or two, in words they'd use themselves.</p>${actions("Get started", "See how it works")}</div>${mock(false)}</div></section>`,
  heroCenter: `<section class="glow"><div class="wrap"><p class="eyebrow">What's new goes here</p><h1 class="display">A big promise, in a few short words</h1><p class="lead">Then explain it in a sentence or two, in words they'd use themselves.</p>${actions("Get started", "See how it works")}${mock(true)}</div></section>`,
  heroCode: `<section class="band"><div class="wrap split"><div><p class="eyebrow">What's new goes here</p><h1 class="display">Made for people who build things</h1><p class="lead">Say what they can do with it, and how fast they can start.</p>${actions("Read the docs", "", "button-white")}</div><div class="code-window"><p class="code-name">start.sh</p><pre><i># Show how it works\n</i><em>git</em> clone your-project\n<em>cd</em> your-project\n<em>npm</em> start\n\n<i># Ready at localhost:3000</i></pre></div></div></section>`,
  names: wrap(`<div class="names"><p class="names-label">People who use it</p>${["one", "two", "three", "four"].map((name) => `<p class="name">Customer ${name}</p>`).join("")}</div>`),
  features: wrap(`${intro("Everything they need", "Name the things that matter most to them.")}<div class="features">${feature("bolt", "It's fast", "Say what they get done sooner.")}${feature("shield", "It's safe", "Say how you look after their things.")}${feature("layers", "It fits in", "Say what it works together with.")}${feature("clock", "It's always there", "Say when they can count on it.")}${feature("chat", "You're there", "Say how they reach a person.")}${feature("chart", "It grows", "Say what happens when they need more.")}</div>`),
  tiles: wrap(`${intro("One place for all of it", "Give the most important thing the most room.")}<div class="tiles"><div class="tile tile-wide"><h3>The most important thing</h3><p>Say why it matters, in a sentence or two.</p>${bars([30, 45, 30, 60, 45, 60, 75, 60, 75, 90])}</div><div class="tile tile-dark"><h3>The surprising thing</h3><p>Something they don't expect.</p><p class="tile-number">2x</p></div><div class="tile"><h3>Another good thing</h3><p>Keep each one short, so people read all of them.</p></div><div class="tile tile-wide"><h3>What ties it together</h3><p>Say how the parts help each other.</p>${chips}</div></div>`),
  picture: wrap(`<div class="split"><div><h2 class="title">Show how it works</h2><p class="lead">Take one job people have, and show how you make it easier.</p><ul class="checks"><li>The first thing that gets easier</li><li>The second thing</li><li>And the third</li></ul></div>${list}</div>`),
  code: `<section class="band"><div class="wrap split"><div><h2 class="title">A few lines to start</h2><p class="lead">Show the shortest example that does something useful.</p></div><div class="code-window"><p class="code-name">example.js</p><pre><em>const</em> thing = <em>await</em> make({\n  name: "yours",\n});\n\nconsole.log(thing.ready); <i>// true</i></pre></div></div></section>`,
  stats: `<section class="band"><div class="wrap"><div class="stats">${stat("00", "Something you've counted")}${stat("00%", "Something that got better")}${stat("24/7", "When you're there")}${stat("0", "Things they have to worry about")}</div></div></section>`,
  steps: wrap(`${intro("Three steps, that's it", "Show people how little it takes.")}<div class="steps">${["Start", "Set it up", "Enjoy it"].map((name, i) => `<div class="step"><div class="step-number">${i + 1}</div><h3>${name}</h3><p>Say what happens here, and how long it takes.</p></div>`).join("")}</div>`),
  pricing: wrap(`${intro("Simple prices", "Pick one, and change it whenever you want.")}<div class="plans">${plan("Starter", "$0", "To try it out", ["The basics", "One person"])}${plan("Plus", "$12", "For most people", ["Everything in Starter", "Up to ten people", "Help by email"], true)}${plan("Pro", "$48", "For bigger teams", ["Everything in Plus", "As many people as you like", "Help by phone"])}</div>`),
  said: wrap('<div class="said"><blockquote>Put the best thing a customer has said about you here, in their own words.</blockquote><p>Their name, and what they do</p></div>'),
  questions: wrap(`${intro("Questions people ask", "Answer them before they have to.")}<div class="questions">${question("What's the first question people ask?", true)}${question("What's the second one?")}${question("And the third?")}</div>`),
  call: wrap(`<div class="call"><h2 class="title">Ready when you are</h2><p class="lead">Say what happens after they select the button.</p>${actions("Get started", "", "button-white")}</div>`),
  bigType: wrap(`<h1 class="display">We make things people like to use.</h1><p class="lead">Say who you are and what you do, in a sentence or two.</p>${actions("See the work", "Say hello")}`),
  foot: '<div class="foot"><div><h3>Your name</h3><p>Say in one line what you do.</p></div><div><h3>Pages</h3><a href="index.html">Home</a><a href="about.html">About</a></div><div><h3>Help</h3><a href="mailto:you@example.com">Email</a></div><div><h3>Follow</h3><a href="https://github.com">GitHub</a></div></div>',
};

/** Colors for a whole site. The rest of the colors are mixed from these. */
export const looks = {
  "Ink": { background: "#ffffff", text: "#1b2330", button: "#1b2330", link: "#2456c4", second: "#12a594" },
  "Cobalt": { background: "#ffffff", text: "#0f1b33", button: "#1f5eff", link: "#1f5eff", second: "#ff8a5c" },
  "Forest": { background: "#ffffff", text: "#14241d", button: "#0b7a55", link: "#0b7a55", second: "#e2b33c" },
  "Ember": { background: "#ffffff", text: "#1a1512", button: "#1a1512", link: "#d13d1c", second: "#ffb02e" },
  "Night": { background: "#0b0f14", text: "#eef3f8", button: "#5ce0a0", link: "#5ce0a0", second: "#4aa8ff" },
  "Midnight": { background: "#0c1022", text: "#eff1fb", button: "#ffb347", link: "#ffb347", second: "#ff6f91" },
};

export const designs = [
  { id: "product", name: "Product", about: "For an app or a service", look: "Cobalt", parts: ["heroPicture", "names", "features", "picture", "stats", "pricing", "questions", "call"] },
  { id: "developer", name: "Developer", about: "For a tool or an open source project", look: "Night", parts: ["heroCode", "tiles", "code", "steps", "questions", "call"] },
  { id: "launch", name: "Launch", about: "For something new", look: "Forest", parts: ["heroCenter", "names", "tiles", "said", "steps", "call"] },
  { id: "studio", name: "Studio", about: "For a person or a small team", look: "Ember", parts: ["bigType", "tiles", "said", "steps", "call"] },
];
