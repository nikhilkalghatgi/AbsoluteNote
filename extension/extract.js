// Runs in the page (isolated world). Builds { site, title, url, markdown } for the native host.
// Naming: "<creator> - <title>" — company for job posts, instructor for courses, channel for videos, author for articles.

function absoluteNoteExtract(mode) {
  const url = location.href;
  const site = anSiteName(url);
  const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const meta = (n) => squash(document.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`)?.content);
  const pick = (...sels) => {
    for (const s of sels) {
      const el = document.querySelector(s);
      const t = squash(el?.getAttribute?.("content") || el?.textContent);
      if (t) return t;
    }
    return "";
  };
  const nameOf = (v) => squash(Array.isArray(v) ? v.map(nameOf).filter(Boolean)[0] : typeof v === "object" && v ? v.name : v);

  // JSON-LD (schema.org): job postings, courses, videos, articles.
  const ld = [];
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const walk = (o) => {
        if (Array.isArray(o)) return o.forEach(walk);
        if (!o || typeof o !== "object") return;
        ld.push(o);
        if (o["@graph"]) walk(o["@graph"]);
      };
      walk(JSON.parse(s.textContent));
    } catch {
      /* malformed block */
    }
  }
  const ofType = (...types) => ld.find((o) => [].concat(o["@type"] || []).some((t) => types.includes(String(t).toLowerCase())));
  const job = ofType("jobposting");
  const course = ofType("course");
  const video = ofType("videoobject");
  const article = ofType("article", "newsarticle", "blogposting", "techarticle");

  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*", strongDelimiter: "**", hr: "---" });
  td.use(turndownPluginGfm.gfm);
  td.remove(["script", "style", "noscript", "iframe", "form", "button"]);
  const md = (html) => (html ? td.turndown(html).replace(/\n{3,}/g, "\n\n").trim() : "");
  const readable = () => {
    try {
      return new Readability(document.cloneNode(true)).parse();
    } catch {
      return null;
    }
  };

  /** Page title without "(3) " counters and the trailing " - Site" / " | Site" part. */
  const cleanTitle = (t) => {
    const segs = squash(t).replace(/^\(\d+\)\s*/, "").split(/\s+[|–—-]\s+/);
    const key = site.toLowerCase().replace(/\W/g, "");
    while (segs.length > 1 && segs[segs.length - 1].toLowerCase().replace(/\W/g, "").includes(key)) segs.pop();
    return segs.join(" - ");
  };

  let creator = "";
  let title = "";
  const facts = [];
  let body = "";
  const isJobSite = ["Naukri", "LinkedIn", "Indeed", "Glassdoor", "Instahyre", "Wellfound", "Foundit", "Hirist", "Cutshort"].includes(site);

  if (job || (isJobSite && /job|jd|view/i.test(url))) {
    creator =
      nameOf(job?.hiringOrganization) ||
      pick(
        '[class*="jd-header-comp-name"] a', '[class*="jd-header-comp-name"]', '[class*="comp-name"]',
        ".job-details-jobs-unified-top-card__company-name", ".topcard__org-name-link",
        '[data-testid="inlineHeader-companyName"]', '[class*="companyName"]', '[class*="company-name"]',
      );
    title = squash(job?.title) || pick("h1") || cleanTitle(document.title);
    const loc = [].concat(job?.jobLocation || []).map((l) => squash(l?.address?.addressLocality || l?.address?.addressRegion)).filter(Boolean);
    if (creator) facts.push(`**Company:** ${creator}`);
    if (loc.length) facts.push(`**Location:** ${[...new Set(loc)].join(", ")}`);
    const exp = job?.experienceRequirements;
    const months = exp?.monthsOfExperience;
    if (months) facts.push(`**Experience:** ${Math.round(months / 12)}+ years`);
    else if (typeof exp === "string") facts.push(`**Experience:** ${squash(exp)}`);
    if (job?.employmentType) facts.push(`**Type:** ${[].concat(job.employmentType).join(", ")}`);
    if (job?.datePosted) facts.push(`**Posted:** ${squash(job.datePosted).slice(0, 10)}`);
    body = md(job?.description) || md(readable()?.content);
  } else if (site === "YouTube" || video) {
    creator =
      pick("#owner #channel-name a", "ytd-video-owner-renderer ytd-channel-name a", '[itemprop="author"] [itemprop="name"]') ||
      nameOf(video?.author);
    title = pick("h1.ytd-watch-metadata", "#title h1") || squash(video?.name) || meta("og:title") || cleanTitle(document.title);
    if (creator) facts.push(`**Channel:** ${creator}`);
    const thumb = meta("og:image");
    const desc = squash(video?.description) ? String(video.description) : meta("og:description");
    body = [thumb ? `![](${thumb})` : "", `[Watch on YouTube](${url})`, desc ? desc.trim() : ""].filter(Boolean).join("\n\n");
  } else if (site === "Udemy" || course) {
    creator =
      nameOf(course?.creator) ||
      pick('[data-purpose="instructor-name-top"] a', ".instructor-links a", '[class*="instructor"] a') ||
      nameOf(course?.provider);
    title = squash(course?.name) || pick("h1") || cleanTitle(document.title);
    if (creator) facts.push(`**Instructor:** ${creator}`);
    const learn = [...document.querySelectorAll('[data-purpose="objective"], [class*="what-you-will-learn"] li')].map((li) => `- ${squash(li.textContent)}`);
    body = [md(course?.description) || meta("og:description"), learn.length ? `## What you'll learn\n\n${learn.join("\n")}` : ""]
      .filter(Boolean)
      .join("\n\n");
    if (!body) body = md(readable()?.content);
  } else {
    const r = readable();
    title = squash(article?.headline) || cleanTitle(r?.title || meta("og:title") || document.title);
    const author = nameOf(article?.author) || meta("author") || squash(r?.byline);
    // An author prefix only when it is a short name (not "By X on 3 May, 5 min read")
    if (author && author.length <= 40 && author.toLowerCase() !== site.toLowerCase()) creator = author.replace(/^by\s+/i, "");
    if (creator) facts.push(`**Author:** ${creator}`);
    body = md(r?.content) || meta("og:description");
  }

  if (mode === "selection") {
    const sel = window.getSelection();
    const box = document.createElement("div");
    for (let i = 0; i < (sel?.rangeCount || 0); i++) box.appendChild(sel.getRangeAt(i).cloneContents());
    body = md(box.innerHTML) || squash(sel?.toString());
  }

  title = title || cleanTitle(document.title) || url;
  let name = creator && !title.toLowerCase().startsWith(creator.toLowerCase()) ? `${creator} - ${title}` : title;
  if (mode === "selection") {
    const d = new Date();
    name += ` (excerpt ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")})`;
  }
  const head = facts.length ? facts.map((f) => `- ${f}`).join("\n") + "\n\n" : "";
  return {
    action: "save",
    site,
    title: name,
    url,
    markdown: anNote({ title: name, url, site, body: `${head}[Open original](${url})\n\n${body}` }),
  };
}
