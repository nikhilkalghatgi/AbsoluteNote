// Shared by the background worker and the page extractor: site folder names and note assembly.

var AN_SITES = {
  naukri: "Naukri", udemy: "Udemy", youtube: "YouTube", youtu: "YouTube", linkedin: "LinkedIn", github: "GitHub",
  stackoverflow: "Stack Overflow", medium: "Medium", coursera: "Coursera", reddit: "Reddit", wikipedia: "Wikipedia",
  twitter: "X", x: "X", glassdoor: "Glassdoor", indeed: "Indeed", instahyre: "Instahyre", wellfound: "Wellfound",
  foundit: "Foundit", hirist: "Hirist", cutshort: "Cutshort", geeksforgeeks: "GeeksforGeeks", leetcode: "LeetCode",
  hackerrank: "HackerRank", kaggle: "Kaggle", arxiv: "arXiv", huggingface: "Hugging Face", pytorch: "PyTorch",
  tensorflow: "TensorFlow", openai: "OpenAI", anthropic: "Anthropic", google: "Google", amazon: "Amazon",
  flipkart: "Flipkart", notion: "Notion", atlassian: "Atlassian", microsoft: "Microsoft", towardsdatascience: "Towards Data Science",
};

/** Folder name for a URL: naukri.com -> "Naukri", youtu.be -> "YouTube", foo.co.in -> "Foo". */
function anSiteName(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "Web";
  }
  const parts = host.replace(/^(www\d*|m)\./, "").split(".");
  let label = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  if (parts.length >= 3 && parts[parts.length - 1].length === 2 && ["co", "com", "ac", "gov", "org", "net", "edu"].includes(label)) {
    label = parts[parts.length - 3];
  }
  if (!label || /^\d+$/.test(label)) return "Web";
  return AN_SITES[label] ?? label.charAt(0).toUpperCase() + label.slice(1);
}

function anStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Full note text. The `source:` line is how AbsoluteNote recognises a re-save of the same page. */
function anNote({ title, url, site, body }) {
  return [
    "---",
    `title: ${JSON.stringify(title)}`,
    `source: ${url}`,
    `site: ${site}`,
    `saved: ${anStamp()}`,
    "---",
    `# ${title.replace(/\n/g, " ")}`,
    "",
    (body || `[${url}](${url})`).trim(),
    "",
  ].join("\n");
}
