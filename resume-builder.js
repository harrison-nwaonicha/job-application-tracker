(() => {
  "use strict";

  const SECTION_KEYS = Object.freeze(["summary", "experience", "education", "skills", "certificates", "projects", "achievements"]);
  const BASE_ORDER = Object.freeze(SECTION_KEYS.slice());
  const TEMPLATE_META = Object.freeze({
    standard: { name: "Standard Professional", family: "Corporate", layout: "corporate", accent: "#222222", font: "serif", order: ["summary", "experience", "education", "skills", "certificates", "projects", "achievements"], intro: "A polished corporate layout with a clear, familiar hierarchy.", headings: {} },
    executive: { name: "Executive", family: "Leadership", layout: "executive", accent: "#23314a", font: "serif", order: ["summary", "achievements", "experience", "education", "skills", "certificates", "projects"], intro: "A confident leadership profile with prominent achievements.", headings: { summary: "Executive Profile", achievements: "Selected Achievements", experience: "Leadership Experience" } },
    ats: { name: "ATS Friendly", family: "ATS focused", layout: "ats", accent: "#222222", font: "sans", order: ["summary", "experience", "education", "skills", "certificates", "projects", "achievements"], intro: "A restrained single-column layout with conventional headings and no decorative columns.", headings: { summary: "Professional Summary", experience: "Work Experience", certificates: "Certifications" } },
    "tech-admin": { name: "Tech / Admin", family: "Technology", layout: "tech", accent: "#245a78", font: "sans", order: ["summary", "skills", "experience", "projects", "education", "certificates", "achievements"], intro: "A technology and administration CV with skills and projects easy to scan.", headings: { summary: "Technology and Administration Profile", experience: "Technology and Administration Experience", skills: "Technical and Administrative Skills", certificates: "Technical and Administrative Certificates" } },
    "it-support": { name: "IT Operations", family: "Information technology", layout: "it", accent: "#1d5c63", font: "mono", order: ["summary", "certificates", "skills", "experience", "education", "projects", "achievements"], intro: "A service-operations layout that brings user support and credentials forward.", headings: { summary: "IT Operations Profile", experience: "Support and Operations Experience", certificates: "Technical Certifications", skills: "Systems and Support Skills" } },
    "software-qa": { name: "Software / QA", family: "Software quality", layout: "qa", accent: "#37654a", font: "sans", order: ["summary", "skills", "projects", "experience", "education", "certificates", "achievements"], intro: "A structured software and quality-assurance layout with project evidence near the top.", headings: { summary: "Software Profile", experience: "Software and QA Experience", skills: "Tools and Methods", projects: "Selected Projects" } },
    engineering: { name: "Engineering", family: "Engineering", layout: "engineering", accent: "#28606b", font: "sans", order: ["summary", "skills", "experience", "projects", "education", "certificates", "achievements"], intro: "A technical grid with concise metadata and a clear engineering chronology.", headings: { summary: "Engineering Profile", experience: "Engineering Experience", skills: "Technical Skills" } },
    graduate: { name: "Graduate / Early Career", family: "Early career", layout: "graduate", accent: "#596274", font: "serif", order: ["education", "projects", "summary", "experience", "skills", "certificates", "achievements"], intro: "An education-first layout for graduates and people early in their careers.", headings: { summary: "Profile", experience: "Experience", projects: "Projects and Coursework" } },
    finance: { name: "Finance", family: "Financial services", layout: "finance", accent: "#79552d", font: "serif", order: ["summary", "certificates", "experience", "achievements", "education", "skills", "projects"], intro: "A formal finance layout with orderly credentials and achievement sections.", headings: { summary: "Professional Profile", experience: "Professional Experience", certificates: "Credentials" } },
    care: { name: "Care / Healthcare", family: "Healthcare", layout: "healthcare", accent: "#246a70", font: "sans", order: ["summary", "certificates", "skills", "experience", "education", "achievements", "projects"], intro: "A clear care and healthcare layout with training and care experience prominent.", headings: { summary: "Care Profile", experience: "Care and Healthcare Experience", education: "Care Education", skills: "Care Skills", certificates: "Care Training and Certificates" } },
    modern: { name: "Modern Minimal", family: "Minimal", layout: "minimal", accent: "#745c51", font: "sans", order: ["summary", "experience", "projects", "education", "skills", "achievements", "certificates"], intro: "A spacious, low-ink design with strong type and restrained rules.", headings: { summary: "About", experience: "Experience", projects: "Selected Work" } },
    academic: { name: "Academic / Research", family: "Research", layout: "academic", accent: "#43496b", font: "serif", order: ["education", "projects", "achievements", "experience", "skills", "certificates", "summary"], intro: "A research-oriented structure that leads with education, projects and contributions.", headings: { summary: "Research Profile", experience: "Research and Professional Experience", projects: "Research and Projects", achievements: "Selected Contributions" } },
    product: { name: "Product / Project", family: "Project delivery", layout: "product", accent: "#8a4d44", font: "sans", order: ["summary", "achievements", "projects", "experience", "skills", "education", "certificates"], intro: "A project-led layout with distinct blocks for outcomes and delivery work.", headings: { summary: "Profile", achievements: "Impact and Achievements", projects: "Projects and Delivery" } }
  });
  const DEFAULT_DESIGN = Object.freeze({ font: "serif", accent: "#222222", spacing: "standard", margins: "standard" });
  const FONT_STACKS = Object.freeze({ serif: 'Georgia, "Times New Roman", serif', sans: 'Arial, "Helvetica Neue", sans-serif', modern: '"Trebuchet MS", Arial, sans-serif', mono: '"Courier New", monospace' });
  const PALETTE = Object.freeze(["#284b63", "#23314a", "#222222", "#245a78", "#1d5c63", "#37654a", "#28606b", "#596274", "#79552d", "#246a70", "#745c51", "#43496b", "#8a4d44", "#354052"]);
  const MAX_TEXT = 4000;
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const cleanText = (value, max = 500) => String(value == null ? "" : value).replace(/\u0000/g, "").trim().slice(0, max);
  const makeId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `cv-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function templateId(value) { return Object.hasOwn(TEMPLATE_META, value) ? value : "standard"; }
  function normalizeEntry(item, fields) {
    const source = item && typeof item === "object" ? item : {};
    const row = { id: cleanText(source.id, 80) || makeId() };
    fields.forEach((key) => { row[key] = cleanText(source[key], key === "duties" || key === "details" || key === "description" ? 2500 : 200); });
    return row;
  }
  function normalizeListEntries(items, legacyText, prefix) {
    const source = Array.isArray(items) ? items : listLines(legacyText).map((text, index) => ({ id: `legacy-${prefix}-${index + 1}`, text }));
    return source.slice(0, 100).map((item, index) => {
      const row = item && typeof item === "object" ? item : { text: item };
      return { id: cleanText(row.id, 80) || `legacy-${prefix}-${index + 1}`, text: cleanText(row.text ?? row.value, 180) };
    }).filter((item) => item.text);
  }
  function normalizeResume(value) {
    const source = value && typeof value === "object" ? value : {};
    const template = templateId(source.template);
    const orderInput = Array.isArray(source.sectionOrder) ? source.sectionOrder : TEMPLATE_META[template].order;
    const sectionOrder = orderInput.filter((key, index) => SECTION_KEYS.includes(key) && orderInput.indexOf(key) === index);
    const designSource = source.design && typeof source.design === "object" ? source.design : {};
    const accent = /^#[0-9a-f]{6}$/i.test(designSource.accent || "") ? designSource.accent.toLowerCase() : (PALETTE.includes(TEMPLATE_META[template].accent) ? TEMPLATE_META[template].accent : DEFAULT_DESIGN.accent);
    return {
      fullName: cleanText(source.fullName, 120), email: cleanText(source.email, 254), phone: cleanText(source.phone, 80), city: cleanText(source.city, 120),
      headline: cleanText(source.headline, 160), website: cleanText(source.website, 240), summary: cleanText(source.summary, 2500),
      experience: Array.isArray(source.experience) ? source.experience.slice(0, 40).map((row, index) => {
        const normalized = normalizeEntry(row, ["title", "company", "location", "startDate", "endDate", "dates", "duties"]);
        normalized.current = !!(row && row.current);
        normalized.dutyBullets = Array.isArray(row && row.dutyBullets)
          ? row.dutyBullets.slice(0, 80).map((item) => cleanText(item, 700)).filter(Boolean)
          : listLines(normalized.duties).slice(0, 80);
        normalized.duties = normalized.dutyBullets.join("\n");
        if (!normalized.id) normalized.id = `legacy-experience-${index + 1}`;
        return normalized;
      }) : [],
      education: Array.isArray(source.education) ? source.education.slice(0, 40).map((row) => normalizeEntry(row, ["qualification", "institution", "location", "startDate", "endDate", "dates", "details"])) : [],
      skillEntries: normalizeListEntries(source.skillEntries, source.skills, "skill"),
      certificateEntries: normalizeListEntries(source.certificateEntries, source.certificates, "certificate"),
      skills: Array.isArray(source.skillEntries) ? normalizeListEntries(source.skillEntries, "", "skill").map((item) => item.text).join("\n") : cleanText(source.skills, 5000),
      certificates: Array.isArray(source.certificateEntries) ? normalizeListEntries(source.certificateEntries, "", "certificate").map((item) => item.text).join("\n") : cleanText(source.certificates, 4000),
      projects: Array.isArray(source.projects) ? source.projects.slice(0, 40).map((row) => normalizeEntry(row, ["name", "link", "dates", "description"])) : [],
      achievements: Array.isArray(source.achievements) ? source.achievements.slice(0, 40).map((row) => normalizeEntry(row, ["title", "date", "description"])) : [],
      template, sectionOrder,
      design: { font: Object.hasOwn(FONT_STACKS, designSource.font) ? designSource.font : TEMPLATE_META[template].font, accent, spacing: ["compact", "standard", "relaxed"].includes(designSource.spacing) ? designSource.spacing : "standard", margins: ["narrow", "standard", "wide"].includes(designSource.margins) ? designSource.margins : "standard" }
    };
  }
  function getTemplateMeta(id) { return TEMPLATE_META[templateId(id)]; }
  function getTemplateList() { return Object.entries(TEMPLATE_META).map(([id, value]) => ({ id, ...value })); }
  function words(value) { return cleanText(value, MAX_TEXT).split(/\s+/).filter(Boolean); }
  function displayDates(entry) {
    const from = entry.startDate || "";
    const to = entry.current ? "Present" : (entry.endDate || "");
    return [from, to].filter(Boolean).join(" – ") || entry.dates || "";
  }
  function listLines(value) { return String(value || "").split(/\r?\n/).map((line) => line.replace(/^\s*[•*]\s*/, "").trim()).filter(Boolean); }
  function block(html, className = "") { return `<div class="cv-block ${className}" data-cv-block>${html}</div>`; }
  function renderHeader(cv) {
    const contacts = [cv.email, cv.phone, cv.city, cv.website].filter(Boolean);
    const title = cv.headline ? `<p class="cv-headline">${esc(cv.headline)}</p>` : "";
    const name = cv.fullName ? `<h1 class="cv-name">${esc(cv.fullName)}</h1>` : "";
    const contact = contacts.length ? `<p class="cv-contact">${contacts.map((value) => `<span>${esc(value)}</span>`).join("")}</p>` : "";
    return block(`${name}${title}${contact}`, "cv-header-block");
  }
  function sectionTitle(cv, key) {
    const meta = TEMPLATE_META[cv.template];
    const defaults = { summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", certificates: "Certifications", projects: "Projects", achievements: "Achievements" };
    return meta.headings[key] || defaults[key];
  }
  function entryBlock(title, subtitle, date, description, extra = "", bulletPoints = null) {
    if (![title, subtitle, date, description, extra, ...(bulletPoints || [])].some(Boolean)) return "";
    const heading = title ? `<strong class="cv-item-title">${esc(title)}</strong>` : "";
    const sub = subtitle ? `<span class="cv-item-subtitle">${esc(subtitle)}</span>` : "";
    const dateLine = date ? `<span class="cv-item-date">${esc(date)}</span>` : "";
    const extraLine = extra ? `<span class="cv-item-extra">${esc(extra)}</span>` : "";
    const descriptionBlock = bulletPoints && bulletPoints.length
      ? `<ul class="cv-item-bullets">${bulletPoints.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`
      : description ? `<p class="cv-item-description">${esc(description)}</p>` : "";
    return block(`<div class="cv-entry-top">${heading}${dateLine}</div>${sub}${extraLine}${descriptionBlock}`, "cv-entry-block");
  }
  function sectionBlocks(cv, key) {
    let content = [];
    if (key === "summary" && cv.summary) content.push(block(`<p class="cv-profile">${esc(cv.summary)}</p>`, "cv-copy-block"));
    if (key === "experience") content = cv.experience.map((row) => entryBlock(row.title, row.company, displayDates(row), "", row.location, row.dutyBullets)).filter(Boolean);
    if (key === "education") content = cv.education.map((row) => entryBlock(row.qualification, row.institution, displayDates(row), row.details, row.location)).filter(Boolean);
    if (key === "skills") content = cv.skillEntries.map((skill) => block(`<span class="cv-skill-label">${esc(skill.text)}</span>`, "cv-skill-block"));
    if (key === "certificates") content = cv.certificateEntries.map((item) => block(`<span class="cv-certificate-label">${esc(item.text)}</span>`, "cv-list-block"));
    if (key === "projects") content = cv.projects.map((row) => entryBlock(row.name, row.link, row.dates, row.description)).filter(Boolean);
    if (key === "achievements") content = cv.achievements.map((row) => entryBlock(row.title, "", row.date, row.description)).filter(Boolean);
    if (!content.length) return [];
    return [block(`<h2>${esc(sectionTitle(cv, key))}</h2>`, `cv-section-heading cv-heading-${key}`), ...content];
  }
  function documentBlocks(value) {
    const cv = normalizeResume(value);
    const blocks = [];
    if (cv.fullName || cv.headline || cv.email || cv.phone || cv.city || cv.website) blocks.push(renderHeader(cv));
    cv.sectionOrder.forEach((key) => blocks.push(...sectionBlocks(cv, key)));
    return { cv, blocks };
  }
  function designStyle(cv) {
    const accent = cv.design.accent;
    const font = FONT_STACKS[cv.design.font] || FONT_STACKS.serif;
    return `--cv-accent:${accent};--cv-font:${font};--cv-space:${cv.design.spacing === "compact" ? "10px" : cv.design.spacing === "relaxed" ? "23px" : "16px"};--cv-page-margin:${cv.design.margins === "narrow" ? "30px" : cv.design.margins === "wide" ? "56px" : "43px"}`;
  }
  function renderPreview(value) {
    const { cv, blocks } = documentBlocks(value);
    const isEmpty = blocks.length === 0;
    return `<article class="cv-document cv-template-${esc(TEMPLATE_META[cv.template].layout)}" data-template="${esc(cv.template)}" style="${esc(designStyle(cv))}">${blocks.join("")}${isEmpty ? '<p class="cv-preview-empty">Your CV preview will appear here as you add your own details.</p>' : ""}</article>`;
  }
  function qualityChecks(value, jobDescription = "") {
    const cv = normalizeResume(value);
    const findings = [];
    const add = (severity, key, message) => findings.push({ severity, key, message });
    if (!cv.fullName) add("attention", "name", "Add your name so employers can identify your CV.");
    if (!cv.email && !cv.phone) add("attention", "contact", "Add at least one contact method, such as an email address or phone number.");
    if (!cv.email) add("suggestion", "email", "Consider adding a professional email address.");
    if (!cv.city) add("suggestion", "city", "Add a town or city if you want employers to see your location. A full postcode is not needed.");
    if (!cv.summary) add("suggestion", "summary", "Add a short profile in your own words, if it helps explain your background.");
    else if (words(cv.summary).length < 25) add("suggestion", "summary-short", "Your profile is quite brief. Add factual context about your focus or experience if useful.");
    else if (words(cv.summary).length > 110) add("format", "summary-long", "Consider shortening the profile so important details are easier to scan.");
    if (!cv.experience.length && !cv.education.length && !cv.projects.length) add("attention", "content", "Add at least one relevant experience, education entry or project.");
    const ranges = [];
    cv.experience.forEach((row, index) => {
      const dateText = displayDates(row);
      if (!dateText) add("attention", `experience-date-${index}`, `Add dates for ${row.title || `experience entry ${index + 1}`}.`);
      const years = Array.from(dateText.matchAll(/(?:19|20)\d{2}/g), (match) => Number(match[0]));
      if (years.length >= 2 && years.at(-1) < years[0] && !/present/i.test(dateText)) add("format", `date-order-${index}`, `Check the date order for ${row.title || `experience entry ${index + 1}`}.`);
      if (years.length) ranges.push(dateText.replace(/\s+/g, " ").trim());
      if (row.duties && words(row.duties).length < 8) add("suggestion", `duty-${index}`, `Consider adding more specific detail to ${row.title || `experience entry ${index + 1}`} using only work you actually did.`);
      if (!row.duties) add("suggestion", `detail-${index}`, `Add a concise description for ${row.title || `experience entry ${index + 1}`}, if relevant.`);
    });
    const formats = ranges.map((value) => /\b(?:(?:19|20)\d{2}[-/](?:0?[1-9]|1[0-2])|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2})\b/i.test(value) ? "month-year" : /\b(?:19|20)\d{2}\b/.test(value) ? "year" : "other");
    if (new Set(formats).size > 1) add("format", "date-style", "Use a consistent date style across employment entries where possible.");
    if (!cv.skills) add("suggestion", "skills", "Add a concise list of relevant skills you can support with real experience.");
    const jobText = cleanText(jobDescription, 12000);
    if (jobText) {
      const stop = new Set("about after again against also another any are because been before being between both but can could did does each few for from had has have having how into its may more most other our out over same should some such than that the their them then there these they this through under until using very was were what when where which while with would your role team work experience skills candidate responsibilities requirements required preferred looking including ability strong must knowledge".split(" "));
      const tokens = Array.from(new Set(jobText.toLowerCase().match(/[a-z][a-z0-9+#.]{3,}/g) || [])).filter((word) => !stop.has(word));
      const resumeText = [cv.summary, cv.skills, cv.experience.map((item) => `${item.title} ${item.company} ${item.duties}`).join(" "), cv.projects.map((item) => `${item.name} ${item.description}`).join(" ")].join(" ").toLowerCase();
      const missing = tokens.filter((word) => !resumeText.includes(word)).slice(0, 8);
      if (missing.length) add("keywords", "keywords", `Review these job-description terms and include only those that genuinely match your background: ${missing.join(", ")}.`);
      else add("positive", "keywords-matched", "No obvious missing terms were found in the job-description text. Check relevance manually.");
    }
    return findings;
  }

  window.PipelineResumeBuilder = Object.freeze({
    SECTION_KEYS, TEMPLATE_META, normalizeResume, getTemplateMeta, getTemplateList, renderPreview, documentBlocks, qualityChecks, displayDates, escapeHtml: esc
  });

  function initialize() {
    const root = document.querySelector("#resume-editor");
    if (!root || !window.PipelineApp) return;
    const $ = (selector, scope = root) => scope.querySelector(selector);
    const $$ = (selector, scope = root) => Array.from(scope.querySelectorAll(selector));
    const uid = makeId;
    let versions = window.PipelineApp.getResumeVersions ? window.PipelineApp.getResumeVersions() : [];
    let activeId = window.PipelineApp.getActiveResumeId ? window.PipelineApp.getActiveResumeId() : (versions[0] && versions[0].id);
    let version = versions.find((item) => item.id === activeId) || versions[0] || { id: activeId || "cv-default", name: "My CV", resume: window.PipelineApp.getResume() };
    let resume = normalizeResume(version.resume);
    let selectedSection = "personal";
    let mobileTab = "edit";
    let historyUndo = [];
    let historyRedo = [];
    let pendingBefore = null;
    let historyTimer = null;
    let saveTimer = null;
    let renderTimer = null;
    let jobDescription = "";
    let pendingAssistantSuggestions = [];
    let pendingAssistantBinding = null;
    let assistantGeneration = 0;
    const MAX_HISTORY = 60;

    function activeVersionName() { return version && version.name || "My CV"; }
    function renderVersionControls() {
      const select = $("#cv-version-select");
      if (select) {
        select.innerHTML = versions.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
        select.value = activeId || (versions[0] && versions[0].id) || "";
      }
      const nameField = $("#cv-version-name");
      if (nameField) nameField.value = activeVersionName();
      const remove = $("#cv-delete-version");
      if (remove) remove.disabled = versions.length <= 1;
    }
    function flushHistory() {
      if (historyTimer) clearTimeout(historyTimer);
      historyTimer = null;
      if (pendingBefore) { historyUndo.push(pendingBefore); if (historyUndo.length > MAX_HISTORY) historyUndo.shift(); pendingBefore = null; historyRedo = []; updateHistoryButtons(); }
    }
    function recordChange() {
      clearAssistantResults();
      if (!pendingBefore) pendingBefore = clone(resume);
      if (historyTimer) clearTimeout(historyTimer);
      historyTimer = setTimeout(flushHistory, 450);
    }
    function updateHistoryButtons() {
      const undo = $("#cv-undo"), redo = $("#cv-redo");
      if (undo) undo.disabled = !historyUndo.length && !pendingBefore;
      if (redo) redo.disabled = !historyRedo.length;
    }
    function updateSaveState(text, tone = "") {
      const node = $("#resume-save-state");
      if (!node) return;
      node.textContent = text;
      node.className = `cv-save-state${tone ? ` is-${tone}` : ""}`;
    }
    function updateStorageNote() {
      const node = $("#resume-save-note");
      const cloud = window.PipelineCloud;
      if (!node) return;
      node.textContent = cloud && cloud.isAccountMode()
        ? "Saved in your signed-in account workspace. The same private account isolation as your applications applies."
        : cloud && cloud.isLocalMode()
          ? "Saved in this browser only. It is not synced to an account. Browser caches are not encrypted."
          : "CVs follow your current Pipeline storage mode. Sign in for account sync, or use device-only mode on this browser.";
    }
    function refreshVersions() {
      versions = window.PipelineApp.getResumeVersions ? window.PipelineApp.getResumeVersions() : versions;
      activeId = window.PipelineApp.getActiveResumeId ? window.PipelineApp.getActiveResumeId() : activeId;
      version = versions.find((item) => item.id === activeId) || versions[0] || version;
      if (version) resume = normalizeResume(version.resume);
      renderVersionControls();
    }
    function applyTemplate(id) {
      const nextTemplate = Object.hasOwn(TEMPLATE_META, id) ? id : "standard";
      if (resume.template === nextTemplate) return;
      recordChange();
      const meta = TEMPLATE_META[nextTemplate];
      resume.template = nextTemplate;
      resume.sectionOrder = meta.order.slice();
      resume.design = { ...resume.design, accent: meta.accent, font: meta.font };
      scheduleSave();
      renderEverything();
    }
    function field(label, key, type = "text", placeholder = "", max = 500, wide = false) {
      const value = resume[key] || "";
      const control = type === "textarea"
        ? `<textarea data-cv-field="${esc(key)}" maxlength="${max}" rows="5" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
        : `<input type="${type}" data-cv-field="${esc(key)}" maxlength="${max}" value="${esc(value)}" placeholder="${esc(placeholder)}">`;
      return `<label class="field cv-field${wide ? " cv-field-wide" : ""}"><span>${esc(label)}</span>${control}</label>`;
    }
    function bulletEditor(item) {
      const bullets = Array.isArray(item.dutyBullets) ? item.dutyBullets : listLines(item.duties);
      return `<div class="cv-bullet-editor cv-field-wide"><span class="cv-field-label">Duties and achievements · one bullet per line</span><div class="cv-bullet-list">${bullets.map((text, index) => `<div class="cv-list-entry"><span class="cv-bullet-marker" aria-hidden="true">•</span><input type="text" data-entry-bullet="${index}" maxlength="700" value="${esc(text)}" aria-label="Work bullet ${index + 1}" placeholder="A responsibility or achievement you can verify"><button type="button" class="text-button cv-remove-item" data-bullet-remove="${index}" aria-label="Remove work bullet ${index + 1}">Remove</button></div>`).join("")}</div><button type="button" class="text-button" data-bullet-add="${esc(item.id)}">Add bullet</button></div>`;
    }
    function entryForm(type, item, index) {
      const defs = {
        experience: { label: "Work experience", title: ["title", "Job title"], subtitle: ["company", "Employer"], dates: true, description: ["duties", "Responsibilities and work you actually did"] },
        education: { label: "Education", title: ["qualification", "Qualification or course"], subtitle: ["institution", "School or institution"], dates: true, description: ["details", "Optional factual details"] },
        projects: { label: "Project", title: ["name", "Project name"], subtitle: ["link", "Project link (optional)"], dates: false, description: ["description", "Your role and project details"] },
        achievements: { label: "Achievement", title: ["title", "Achievement title"], subtitle: ["date", "Date (optional)"], dates: false, description: ["description", "What you achieved, in your own words"] }
      }[type];
      const dateFields = defs.dates ? `<div class="cv-entry-date-grid"><label class="field"><span>From</span><input type="month" data-entry-field="startDate" value="${esc(item.startDate || "")}"></label><label class="field"><span>To</span><input type="month" data-entry-field="endDate" value="${esc(item.endDate || "")}" ${item.current ? "disabled" : ""}></label>${type === "experience" ? `<label class="cv-current-check"><input type="checkbox" data-entry-field="current" ${item.current ? "checked" : ""}><span>Current role</span></label>` : ""}</div>` : "";
      const assistant = type === "experience" ? `<button type="button" class="text-button cv-ai-inline-action" data-ai-action="rewrite-experience" data-entry-id="${esc(item.id)}">Suggest a stronger bullet</button>` : "";
      const detailsControl = type === "experience" ? bulletEditor(item) : `<label class="field cv-field-wide"><span>${defs.description[1]}</span><textarea data-entry-field="${defs.description[0]}" rows="4" maxlength="2500" placeholder="Only enter details that are accurate for you">${esc(item[defs.description[0]])}</textarea></label>`;
      return `<fieldset class="cv-entry-card" data-entry-type="${type}" data-entry-id="${esc(item.id)}"><legend>${defs.label} ${index + 1}</legend><div class="cv-entry-fields"><label class="field cv-field-wide"><span>${defs.title[1]}</span><input type="text" data-entry-field="${defs.title[0]}" maxlength="200" value="${esc(item[defs.title[0]])}" placeholder="Enter your own details"></label><label class="field cv-field-wide"><span>${defs.subtitle[1]}</span><input type="text" data-entry-field="${defs.subtitle[0]}" maxlength="240" value="${esc(item[defs.subtitle[0]])}" placeholder="Optional"></label>${dateFields}${detailsControl}${assistant}<div class="cv-entry-actions"><button type="button" class="text-button" data-item-move="up" ${index === 0 ? "disabled" : ""}>Move up</button><button type="button" class="text-button" data-item-move="down" ${index === (resume[type].length - 1) ? "disabled" : ""}>Move down</button><button type="button" class="text-button cv-remove-item" data-item-remove>Remove</button></div></div></fieldset>`;
    }
    function renderPersonal() {
      return `<div class="cv-editor-heading"><div><p class="eyebrow">CONTACT</p><h2>Personal details</h2><p>Choose what you want employers to see.</p></div></div><div class="cv-form-grid">${field("Full name", "fullName", "text", "Your name", 120, true)}${field("Professional headline (optional)", "headline", "text", "Your role or focus", 160, true)}${field("Email address", "email", "email", "name@example.com", 254)}${field("Phone", "phone", "tel", "Phone number", 80)}${field("Town or city", "city", "text", "No full postcode", 120)}${field("Website or portfolio (optional)", "website", "url", "https://…", 240, true)}</div><p class="cv-editor-hint">Example prompts are never printed. Add only details you want to share.</p>`;
    }
    function renderSectionEditor() {
      const panel = $("#cv-section-editor");
      if (!panel) return;
      if (selectedSection === "personal") { panel.innerHTML = renderPersonal(); return; }
      if (selectedSection === "summary") {
        const label = resume.template === "care" ? "Care profile" : resume.template === "tech-admin" ? "Technology and administration profile" : "Professional summary";
        panel.innerHTML = `<div class="cv-editor-heading"><div><p class="eyebrow">PROFILE</p><h2>${esc(label)}</h2><p>Write only factual information in your own words.</p></div></div><label class="field cv-field-wide"><span>${esc(label)}</span><textarea data-cv-field="summary" rows="9" maxlength="2500" placeholder="Write a concise summary using your own experience and facts">${esc(resume.summary)}</textarea></label><div class="cv-ai-inline-row"><p class="cv-editor-hint">Pipeline does not generate or add claims.</p><button type="button" class="button button-secondary" data-ai-action="improve-summary">Suggest a clearer summary</button></div>`;
        return;
      }
      if (selectedSection === "skills" || selectedSection === "certificates") {
        const isSkills = selectedSection === "skills";
        const label = isSkills ? (resume.template === "care" ? "Care skills" : resume.template === "tech-admin" ? "Technical and administrative skills" : "Skills") : (resume.template === "care" ? "Care training and certificates" : resume.template === "tech-admin" ? "Technical and administrative certificates" : "Certifications and training");
        const key = isSkills ? "skillEntries" : "certificateEntries";
        const legacyKey = isSkills ? "skills" : "certificates";
        const entries = resume[key];
        panel.innerHTML = `<div class="cv-editor-heading"><div><p class="eyebrow">${isSkills ? "CAPABILITIES" : "CREDENTIALS"}</p><h2>${esc(label)}</h2><p>Include only items you can substantiate.</p></div></div><div class="cv-list-entry-editor">${entries.map((item, index) => `<div class="cv-list-entry"><input type="text" data-list-entry="${key}" data-list-index="${index}" maxlength="180" value="${esc(item.text)}" aria-label="${esc(label)} item ${index + 1}" placeholder="Enter your own ${isSkills ? "skill" : "certificate"}"><button type="button" class="text-button cv-remove-item" data-list-remove="${key}" data-list-index="${index}" aria-label="Remove ${esc(label)} item ${index + 1}">Remove</button></div>`).join("") || `<p class="cv-empty-entry">No ${label.toLowerCase()} added yet.</p>`}</div><button type="button" class="button button-secondary cv-add-entry" data-list-add="${key}">Add ${isSkills ? "skill" : "certification"}</button><span class="visually-hidden" data-legacy-list="${legacyKey}">${esc(resume[legacyKey])}</span>`;
        return;
      }
      const labels = { experience: "Work experience", education: "Education", projects: "Projects", achievements: "Achievements" };
      const meta = labels[selectedSection] || "CV section";
      const rows = resume[selectedSection] || [];
      const addLabels = { experience: "Add experience", education: "Add education", projects: "Add project", achievements: "Add achievement" };
      panel.innerHTML = `<div class="cv-editor-heading"><div><p class="eyebrow">${selectedSection === "experience" ? "EMPLOYMENT HISTORY" : selectedSection === "education" ? "EDUCATION" : selectedSection.toUpperCase()}</p><h2>${meta}</h2><p>Use your own factual details. No experience or qualifications will be generated.</p></div></div><div class="cv-entry-list">${rows.length ? rows.map((item, index) => entryForm(selectedSection, item, index)).join("") : `<p class="cv-empty-entry">No ${meta.toLowerCase()} added yet.</p>`}</div><button type="button" class="button button-secondary cv-add-entry" data-add-entry="${selectedSection}">Add ${addLabels[selectedSection].replace(/^Add /, "")}</button>`;
    }
    function renderSectionNav() {
      const nav = $("#cv-section-nav");
      if (!nav) return;
      const labels = { personal: "Personal details", summary: "Summary", experience: "Work experience", education: "Education", skills: "Skills", certificates: "Certifications", projects: "Projects", achievements: "Achievements" };
      const active = ["personal", ...resume.sectionOrder];
      nav.innerHTML = active.map((key, index) => `<div class="cv-nav-row"><button type="button" class="cv-nav-item${selectedSection === key ? " is-active" : ""}" data-select-section="${key}" aria-current="${selectedSection === key ? "true" : "false"}"><span class="cv-nav-number">${String(index + 1).padStart(2, "0")}</span><span>${labels[key]}</span></button>${key !== "personal" ? `<span class="cv-nav-order"><button type="button" aria-label="Move ${labels[key]} up" data-section-move="up" data-section="${key}" ${index <= 1 ? "disabled" : ""}>↑</button><button type="button" aria-label="Move ${labels[key]} down" data-section-move="down" data-section="${key}" ${index >= active.length - 1 ? "disabled" : ""}>↓</button><button type="button" aria-label="Remove ${labels[key]} from CV" data-section-hide="${key}">×</button></span>` : ""}</div>`).join("");
      const addSelect = $("#cv-add-section");
      if (addSelect) {
        const available = SECTION_KEYS.filter((key) => !resume.sectionOrder.includes(key));
        addSelect.innerHTML = `<option value="">Add a section…</option>${available.map((key) => `<option value="${key}">${labels[key]}</option>`).join("")}`;
        addSelect.disabled = !available.length;
      }
    }
    function renderTemplateGallery() {
      const gallery = $("#cv-template-gallery");
      if (!gallery) return;
      gallery.innerHTML = Object.entries(TEMPLATE_META).map(([id, meta]) => `<button type="button" class="cv-template-card${resume.template === id ? " is-selected" : ""}" data-template-select="${id}" aria-pressed="${resume.template === id ? "true" : "false"}"><span class="cv-template-thumb thumb-${meta.layout}" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="cv-template-card-copy"><strong>${esc(meta.name)}</strong><small>${esc(meta.family)}</small></span></button>`).join("");
    }
    function renderDesign() {
      const font = $("#cv-font-select"), accent = $("#cv-accent-select"), spacing = $("#cv-spacing-select"), margins = $("#cv-margin-select");
      if (font) font.value = resume.design.font;
      if (accent) accent.value = resume.design.accent;
      if (spacing) spacing.value = resume.design.spacing;
      if (margins) margins.value = resume.design.margins;
      renderTemplateGallery();
    }
    function renderQuality() {
      const list = $("#cv-quality-list");
      const count = $("#cv-quality-count");
      if (!list) return;
      const findings = qualityChecks(resume, jobDescription);
      if (count) count.textContent = `${findings.length} recommendation${findings.length === 1 ? "" : "s"}`;
      const classMap = { attention: "attention", format: "format", keywords: "keywords", suggestion: "suggestion", positive: "positive" };
      list.innerHTML = findings.length ? findings.map((item) => `<li class="cv-quality-item is-${classMap[item.severity] || "suggestion"}"><span aria-hidden="true">${item.severity === "positive" ? "✓" : item.severity === "format" ? "↔" : "•"}</span><p>${esc(item.message)}</p></li>`).join("") : `<li class="cv-quality-empty">No recommendations right now. Review your CV carefully before sharing.</li>`;
    }
    function assistantContext() {
      return {
        headline: resume.headline,
        summary: resume.summary,
        experience: resume.experience.slice(0, 10).map((item) => ({ title: item.title, company: item.company, startDate: item.startDate, endDate: item.current ? "Present" : item.endDate, duties: item.duties })),
        education: resume.education.slice(0, 10).map((item) => ({ qualification: item.qualification, institution: item.institution, details: item.details })),
        skills: resume.skills, certificates: resume.certificates,
        projects: resume.projects.slice(0, 10).map((item) => ({ name: item.name, description: item.description })),
        achievements: resume.achievements.slice(0, 10).map((item) => ({ title: item.title, description: item.description }))
      };
    }
    function assistantStatus(message, tone = "") {
      const node = $("#cv-ai-status");
      if (node) { node.textContent = message; node.dataset.tone = tone; }
    }
    function currentAssistantUserId() {
      const user = window.PipelineCloud && window.PipelineCloud.getCurrentUser ? window.PipelineCloud.getCurrentUser() : null;
      return user && user.id ? String(user.id) : "";
    }
    function assistantBindingIsCurrent(binding) {
      const cloud = window.PipelineCloud;
      const currentId = window.PipelineApp.getActiveResumeId ? window.PipelineApp.getActiveResumeId() : activeId;
      const advert = binding && binding.jobDescription !== null ? ($("#cv-job-description")?.value.trim() || "") : null;
      return !!binding && !!cloud && typeof cloud.isAccountMode === "function" && cloud.isAccountMode()
        && currentAssistantUserId() === binding.accountId && activeId === binding.versionId && currentId === binding.versionId
        && JSON.stringify(resume) === binding.resumeSnapshot && advert === binding.jobDescription;
    }
    function clearAssistantResults(message = "") {
      const output = $("#cv-ai-results");
      const hadResults = !!pendingAssistantBinding || pendingAssistantSuggestions.length > 0 || !!(output && output.childElementCount);
      assistantGeneration++;
      pendingAssistantBinding = null;
      pendingAssistantSuggestions = [];
      if (output) { output.replaceChildren(); output.hidden = true; }
      if (message && hadResults) assistantStatus(message, "pending");
      else if (hadResults) assistantStatus("The CV changed. Previous AI results were cleared; run the assistant again if needed.", "pending");
    }
    function appendAssistantText(parent, tag, text, className = "") {
      if (!text) return null;
      const node = document.createElement(tag); node.textContent = String(text).slice(0, 1600);
      if (className) node.className = className;
      parent.appendChild(node); return node;
    }
    function showAssistantResults(action, data, entryId = "", binding = null) {
      const output = $("#cv-ai-results");
      if (!output) return;
      output.replaceChildren(); output.hidden = false; pendingAssistantSuggestions = []; pendingAssistantBinding = binding;
      const remaining = Number.isInteger(data.remaining) ? ` · ${data.remaining} requests left today (UTC)` : "";
      assistantStatus(`Suggestion ready${remaining}. Check every claim against your own records.`, "success");
      if (action === "job-match") {
        appendAssistantText(output, "p", data.assessment, "cv-ai-assessment");
        const lists = [["Evidence in your CV", data.alignedEvidence], ["Requirements to verify or develop", data.requirementsToVerify]];
        lists.forEach(([heading, items]) => {
          if (!Array.isArray(items) || !items.length) return;
          appendAssistantText(output, "strong", heading);
          const list = document.createElement("ul");
          items.slice(0, 6).forEach((item) => { const li = document.createElement("li"); li.textContent = String(item).slice(0, 400); list.appendChild(li); });
          output.appendChild(list);
        });
        (Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 3).forEach((item) => {
          const targetId = item.target === "experience" && Number.isInteger(item.experienceIndex) ? resume.experience[item.experienceIndex]?.id : "";
          if (item.target === "experience" && !targetId) return;
          const suggestion = { target: item.target, entryId: targetId, text: String(item.text || "").slice(0, 1800) };
          if (!suggestion.text || !["summary", "experience"].includes(suggestion.target)) return;
          const card = document.createElement("div"); card.className = "cv-ai-suggestion";
          appendAssistantText(card, "p", item.reason, "cv-ai-reason");
          appendAssistantText(card, "blockquote", suggestion.text);
          const button = document.createElement("button"); button.type = "button"; button.className = "button button-secondary"; button.dataset.aiAccept = String(pendingAssistantSuggestions.length); button.textContent = suggestion.target === "summary" ? "Accept into summary" : "Accept into experience";
          pendingAssistantSuggestions.push(suggestion); card.appendChild(button); output.appendChild(card);
        });
        if (!output.childElementCount) appendAssistantText(output, "p", "No recommendations were returned. No CV changes were made.");
        return;
      }
      const suggestionText = String(data.suggestion || "").slice(0, 1800);
      if (!suggestionText) { appendAssistantText(output, "p", "No rewrite was returned. No CV changes were made."); return; }
      const suggestion = { target: action === "improve-summary" ? "summary" : "experience", entryId, text: suggestionText };
      appendAssistantText(output, "p", data.note || "Review this wording carefully for accuracy.", "cv-ai-reason");
      appendAssistantText(output, "blockquote", suggestion.text);
      pendingAssistantSuggestions.push(suggestion);
      const button = document.createElement("button"); button.type = "button"; button.className = "button button-secondary"; button.dataset.aiAccept = "0"; button.textContent = action === "improve-summary" ? "Accept into summary" : "Accept into experience"; output.appendChild(button);
    }
    async function runAssistantAction(button) {
      const consent = $("#cv-ai-consent");
      const action = button.dataset.aiAction;
      if (!window.PipelineCloud || !window.PipelineCloud.isAccountMode || !window.PipelineCloud.isAccountMode()) { assistantStatus("Sign in to an account before using AI. No CV text was sent.", "error"); return; }
      if (!consent || !consent.checked) { assistantStatus("Please confirm the AI data-sharing notice for this request. No text was sent.", "error"); return; }
      const accountId = currentAssistantUserId();
      if (!accountId) { assistantStatus("Your account session could not be verified. No CV text was sent.", "error"); consent.checked = false; return; }
      const request = { action };
      let entryId = "";
      if (action === "improve-summary") {
        if (!resume.summary.trim()) { assistantStatus("Add your own summary first. The assistant will not invent one.", "error"); consent.checked = false; return; }
        request.text = resume.summary; request.cv = {};
      } else if (action === "rewrite-experience") {
        entryId = button.dataset.entryId || "";
        const entry = resume.experience.find((item) => item.id === entryId);
        if (!entry || !entry.duties.trim()) { assistantStatus("Add a rough description based on your real work first.", "error"); consent.checked = false; return; }
        request.text = entry.duties; request.context = { title: entry.title, company: entry.company, startDate: entry.startDate, endDate: entry.current ? "Present" : entry.endDate }; request.cv = {};
      } else if (action === "job-match") {
        const advert = $("#cv-job-description")?.value.trim() || "";
        if (!advert) { assistantStatus("Paste a job advert first. No CV changes were made.", "error"); consent.checked = false; return; }
        request.jobDescription = advert; request.cv = assistantContext();
      } else return;
      clearAssistantResults();
      const binding = { accountId, versionId: activeId, resumeSnapshot: JSON.stringify(resume), jobDescription: action === "job-match" ? request.jobDescription : null };
      const requestId = assistantGeneration;
      pendingAssistantBinding = binding;
      const originalLabel = button.textContent;
      button.disabled = true; button.textContent = "Working…"; consent.checked = false;
      assistantStatus("Sending this request through the signed-in Supabase function…", "pending");
      try {
        const response = await window.PipelineCloud.requestResumeAssistant(request);
        if (requestId !== assistantGeneration) return;
        if (!assistantBindingIsCurrent(binding)) { clearAssistantResults("The CV or account changed during this request. No suggestion was applied; run it again."); return; }
        if (!response || response.error || !response.data || response.data.error) throw new Error("The assistant could not complete this request. Check that it is configured and that your daily limit is available. No suggestion was saved.");
        showAssistantResults(action, response.data, entryId, binding);
      } catch (error) {
        if (requestId === assistantGeneration) { pendingAssistantBinding = null; assistantStatus(error && error.message ? error.message : "The assistant could not complete this request. No suggestion was saved.", "error"); }
      } finally { button.disabled = false; button.textContent = originalLabel; }
    }
    function acceptAssistantSuggestion(index) {
      const suggestion = pendingAssistantSuggestions[index];
      if (!suggestion || !suggestion.text) return;
      if (!assistantBindingIsCurrent(pendingAssistantBinding)) { clearAssistantResults("The CV or account changed after this suggestion was prepared. Nothing was applied; run the assistant again."); return; }
      if (suggestion.target === "summary") { recordChange(); resume.summary = suggestion.text; }
      else {
        const entry = resume.experience.find((item) => item.id === suggestion.entryId);
        if (!entry) { assistantStatus("That work entry no longer exists. Nothing was applied.", "error"); return; }
        recordChange(); entry.dutyBullets = listLines(suggestion.text).slice(0, 80); entry.duties = entry.dutyBullets.join("\n");
      }
      pendingAssistantSuggestions = [];
      scheduleSave(); renderEverything();
      assistantStatus("Accepted into your CV. This change will now autosave; review it before sharing.", "success");
    }
    function paginatePreview() {
      const container = $("#resume-preview");
      if (!container) return;
      const { cv, blocks } = documentBlocks(resume);
      const previewWidth = Math.max(300, container.clientWidth || 540);
      const padding = cv.design.margins === "narrow" ? 30 : cv.design.margins === "wide" ? 56 : 43;
      const pageHeight = Math.max(650, Math.round(previewWidth * 1.414));
      const availableHeight = pageHeight - padding * 2 - 30;
      const measure = document.createElement("div");
      measure.className = `cv-page cv-measure-page cv-template-${TEMPLATE_META[cv.template].layout}`;
      measure.style.cssText = `position:fixed;left:-20000px;top:0;width:${previewWidth}px;visibility:hidden;pointer-events:none;--cv-page-margin:${padding}px;${designStyle(cv)}`;
      document.body.appendChild(measure);
      const groups = [];
      let current = [];
      let used = 0;
      blocks.forEach((source) => {
        const wrapper = document.createElement("div");
        wrapper.className = `cv-document cv-template-${TEMPLATE_META[cv.template].layout}`;
        wrapper.style.cssText = designStyle(cv);
        wrapper.innerHTML = source;
        measure.innerHTML = "";
        measure.appendChild(wrapper);
        const height = wrapper.firstElementChild ? wrapper.firstElementChild.getBoundingClientRect().height : 0;
        const gap = current.length ? 5 : 0;
        if (current.length && used + height + gap > availableHeight) { groups.push(current); current = []; used = 0; }
        current.push(source);
        used += height + gap;
      });
      if (current.length || !groups.length) groups.push(current);
      measure.remove();
      const pages = groups.map((items, index) => `<section class="cv-page cv-template-${esc(TEMPLATE_META[cv.template].layout)}" style="${esc(designStyle(cv))};min-height:${pageHeight}px" aria-label="CV page ${index + 1}"><article class="cv-document cv-template-${esc(TEMPLATE_META[cv.template].layout)}" style="${esc(designStyle(cv))}">${items.join("")}${!blocks.length && index === 0 ? '<p class="cv-preview-empty">Your CV preview will appear here as you add your own details.</p>' : ""}</article><span class="cv-page-number">${index + 1}</span></section>`).join("");
      container.innerHTML = pages;
      const counter = $("#cv-page-count");
      if (counter) counter.textContent = `${groups.length} page${groups.length === 1 ? "" : "s"} · A4 preview`;
    }
    function updateMobileTab() {
      const grid = $("#cv-editor-grid");
      if (grid) grid.dataset.mobileTab = mobileTab;
      $$('[data-cv-mobile-tab]').forEach((button) => {
        const selected = button.dataset.cvMobileTab === mobileTab;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-selected", selected ? "true" : "false");
      });
    }
    function renderEverything() {
      renderSectionNav(); renderSectionEditor(); renderDesign(); renderQuality(); renderVersionControls();
      updateMobileTab(); updateHistoryButtons(); updateStorageNote();
      window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview();
    }
    function scheduleSave() {
      updateSaveState("Unsaved changes", "pending");
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 420);
      if (renderTimer) clearTimeout(renderTimer);
      renderTimer = setTimeout(() => { renderQuality(); renderTemplateGallery(); window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview(); }, 30);
    }
    function saveNow() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      const ok = window.PipelineApp.saveResume(resume, activeId);
      if (ok) {
        versions = window.PipelineApp.getResumeVersions ? window.PipelineApp.getResumeVersions() : versions;
        version = versions.find((item) => item.id === activeId) || version;
        updateSaveState("Saved to your workspace");
      } else updateSaveState("Could not save · check workspace status", "error");
    }
    function onFieldInput(event) {
      const target = event.target;
      if (target.matches("#cv-job-description")) { clearAssistantResults(); jobDescription = target.value; renderQuality(); return; }
      if (target.matches("[data-cv-field]")) {
        recordChange();
        resume[target.dataset.cvField] = target.value;
        scheduleSave();
        renderQuality();
        window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview();
        return;
      }
      if (target.matches("[data-list-entry]")) {
        recordChange();
        const entries = resume[target.dataset.listEntry];
        const item = entries && entries[Number(target.dataset.listIndex)];
        if (item) {
          item.text = target.value;
          resume[target.dataset.listEntry === "skillEntries" ? "skills" : "certificates"] = entries.map((entry) => entry.text).filter(Boolean).join("\n");
        }
        scheduleSave();
        window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview();
        return;
      }
      const row = target.closest("[data-entry-type]");
      if (row && target.matches("[data-entry-bullet]")) {
        recordChange();
        const entry = resume[row.dataset.entryType].find((item) => item.id === row.dataset.entryId);
        if (entry) { entry.dutyBullets[Number(target.dataset.entryBullet)] = target.value; entry.duties = entry.dutyBullets.filter(Boolean).join("\n"); }
        scheduleSave(); window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview(); return;
      }
      if (row && target.matches("[data-entry-field]")) {
        recordChange();
        const entry = resume[row.dataset.entryType].find((item) => item.id === row.dataset.entryId);
        if (entry) entry[target.dataset.entryField] = target.type === "checkbox" ? target.checked : target.value;
        scheduleSave();
        renderQuality();
        window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview();
      }
    }
    function newEntry(type) {
      const shapes = { experience: { title: "", company: "", location: "", startDate: "", endDate: "", current: false, duties: "", dutyBullets: [] }, education: { qualification: "", institution: "", location: "", startDate: "", endDate: "", dates: "", details: "" }, projects: { name: "", link: "", dates: "", description: "" }, achievements: { title: "", date: "", description: "" } };
      recordChange();
      resume[type].push({ id: uid(), ...shapes[type] });
      scheduleSave(); renderEverything();
    }
    function changeSectionOrder(key, direction) {
      const index = resume.sectionOrder.indexOf(key);
      const target = index + (direction === "up" ? -1 : 1);
      if (index < 0 || target < 0 || target >= resume.sectionOrder.length) return;
      recordChange();
      [resume.sectionOrder[index], resume.sectionOrder[target]] = [resume.sectionOrder[target], resume.sectionOrder[index]];
      scheduleSave(); renderEverything();
    }
    function addSection(key) {
      if (!SECTION_KEYS.includes(key) || resume.sectionOrder.includes(key)) return;
      recordChange(); resume.sectionOrder.push(key); selectedSection = key; scheduleSave(); renderEverything();
    }
    function hideSection(key) {
      recordChange(); resume.sectionOrder = resume.sectionOrder.filter((item) => item !== key);
      if (selectedSection === key) selectedSection = "personal";
      scheduleSave(); renderEverything();
    }
    function undo() {
      flushHistory();
      const prior = historyUndo.pop();
      if (!prior) return;
      historyRedo.push(clone(resume)); resume = normalizeResume(prior); scheduleSave(); renderEverything();
    }
    function redo() {
      flushHistory();
      const next = historyRedo.pop();
      if (!next) return;
      historyUndo.push(clone(resume)); resume = normalizeResume(next); scheduleSave(); renderEverything();
    }
    function duplicateVersion() {
      const name = activeVersionName().trim();
      const created = window.PipelineApp.createResumeVersion ? window.PipelineApp.createResumeVersion(`Copy of ${name || "My CV"}`, activeId) : null;
      if (!created) { updateSaveState("Could not duplicate this CV", "error"); return; }
      historyUndo = []; historyRedo = []; pendingBefore = null;
      activeId = created.id; versions = window.PipelineApp.getResumeVersions(); version = versions.find((item) => item.id === activeId); resume = normalizeResume(version.resume);
      renderEverything(); updateSaveState("Copy created");
    }
    function deleteVersion() {
      if (versions.length <= 1) return;
      const linked = window.PipelineApp.getApplicationsForResume ? window.PipelineApp.getApplicationsForResume(activeId) : 0;
      const message = linked ? `This CV is attached to ${linked} application${linked === 1 ? "" : "s"}. Delete the saved CV? Applications will retain their historical version label.` : "Delete this CV version? This cannot be undone.";
      if (!window.confirm(message)) return;
      const result = window.PipelineApp.deleteResumeVersion && window.PipelineApp.deleteResumeVersion(activeId);
      if (!result) { updateSaveState("Could not delete this CV", "error"); return; }
      versions = window.PipelineApp.getResumeVersions(); activeId = window.PipelineApp.getActiveResumeId(); version = versions.find((item) => item.id === activeId); resume = normalizeResume(version.resume);
      historyUndo = []; historyRedo = []; pendingBefore = null; renderEverything(); updateSaveState("CV version deleted");
    }
    root.addEventListener("input", onFieldInput);
    root.addEventListener("change", (event) => {
      const target = event.target;
      if (target.matches("[data-entry-field]")) onFieldInput(event);
      if (target.matches("#cv-font-select")) { recordChange(); resume.design.font = target.value; scheduleSave(); renderEverything(); }
      if (target.matches("#cv-accent-select")) { recordChange(); resume.design.accent = target.value; scheduleSave(); renderEverything(); }
      if (target.matches("#cv-spacing-select")) { recordChange(); resume.design.spacing = target.value; scheduleSave(); renderEverything(); }
      if (target.matches("#cv-margin-select")) { recordChange(); resume.design.margins = target.value; scheduleSave(); renderEverything(); }
      if (target.matches("#cv-add-section")) { addSection(target.value); target.value = ""; }
      if (target.matches("#cv-version-select")) {
        flushHistory(); saveNow();
        const nextId = target.value;
        const switched = window.PipelineApp.setActiveResumeVersion && window.PipelineApp.setActiveResumeVersion(nextId);
        if (switched) { clearAssistantResults("CV version changed; prior AI results were cleared."); historyUndo = []; historyRedo = []; pendingBefore = null; refreshVersions(); renderEverything(); updateSaveState("CV version opened"); }
      }
      if (target.matches("#cv-job-description")) { clearAssistantResults(); jobDescription = target.value; renderQuality(); }
    });
    root.addEventListener("click", (event) => {
      const target = event.target;
      const aiAction = target.closest("[data-ai-action]");
      if (aiAction) { runAssistantAction(aiAction); return; }
      const aiAccept = target.closest("[data-ai-accept]");
      if (aiAccept) { acceptAssistantSuggestion(Number(aiAccept.dataset.aiAccept)); return; }
      const sectionButton = target.closest("[data-select-section]");
      if (sectionButton) { selectedSection = sectionButton.dataset.selectSection; renderSectionNav(); renderSectionEditor(); return; }
      const templateButton = target.closest("[data-template-select]");
      if (templateButton) { applyTemplate(templateButton.dataset.templateSelect); return; }
      const mobileButton = target.closest("[data-cv-mobile-tab]");
      if (mobileButton) { mobileTab = mobileButton.dataset.cvMobileTab; updateMobileTab(); return; }
      if (target.closest("#cv-undo")) { undo(); return; }
      if (target.closest("#cv-redo")) { redo(); return; }
      if (target.closest("#cv-duplicate-version")) { saveNow(); duplicateVersion(); return; }
      if (target.closest("#cv-delete-version")) { deleteVersion(); return; }
      if (target.closest("[data-section-move]")) { const button = target.closest("[data-section-move]"); changeSectionOrder(button.dataset.section, button.dataset.sectionMove); return; }
      const hide = target.closest("[data-section-hide]");
      if (hide) { hideSection(hide.dataset.sectionHide); return; }
      const add = target.closest("[data-add-entry]");
      if (add) { newEntry(add.dataset.addEntry); return; }
      const listAdd = target.closest("[data-list-add]");
      if (listAdd) {
        const key = listAdd.dataset.listAdd;
        if (!Array.isArray(resume[key])) return;
        recordChange(); resume[key].push({ id: uid(), text: "" });
        scheduleSave(); renderEverything(); return;
      }
      const listRemove = target.closest("[data-list-remove]");
      if (listRemove) {
        const key = listRemove.dataset.listRemove;
        if (!Array.isArray(resume[key])) return;
        recordChange(); resume[key].splice(Number(listRemove.dataset.listIndex), 1);
        resume[key === "skillEntries" ? "skills" : "certificates"] = resume[key].map((item) => item.text).filter(Boolean).join("\n");
        scheduleSave(); renderEverything(); return;
      }
      const bulletAdd = target.closest("[data-bullet-add]");
      if (bulletAdd) {
        const entry = resume.experience.find((item) => item.id === bulletAdd.dataset.bulletAdd);
        if (!entry) return;
        recordChange(); entry.dutyBullets.push(""); scheduleSave(); renderEverything(); return;
      }
      const bulletRemove = target.closest("[data-bullet-remove]");
      if (bulletRemove) {
        const row = bulletRemove.closest("[data-entry-type]");
        const entry = row && resume.experience.find((item) => item.id === row.dataset.entryId);
        if (!entry) return;
        recordChange(); entry.dutyBullets.splice(Number(bulletRemove.dataset.bulletRemove), 1); entry.duties = entry.dutyBullets.filter(Boolean).join("\n");
        scheduleSave(); renderEverything(); return;
      }
      const remove = target.closest("[data-item-remove]");
      if (remove) {
        const row = remove.closest("[data-entry-type]");
        if (!row) return;
        recordChange(); resume[row.dataset.entryType] = resume[row.dataset.entryType].filter((item) => item.id !== row.dataset.entryId); scheduleSave(); renderEverything(); return;
      }
      const move = target.closest("[data-item-move]");
      if (move) {
        const row = move.closest("[data-entry-type]");
        const values = resume[row.dataset.entryType];
        const index = values.findIndex((item) => item.id === row.dataset.entryId);
        const next = index + (move.dataset.itemMove === "up" ? -1 : 1);
        if (next < 0 || next >= values.length) return;
        recordChange(); [values[index], values[next]] = [values[next], values[index]]; scheduleSave(); renderSectionEditor(); renderEverything(); return;
      }
      if (target.closest("[data-resume-action='pdf']")) { saveNow(); window.PipelineResumeExport?.downloadPDF(resume, TEMPLATE_META[resume.template]); return; }
      if (target.closest("[data-resume-action='docx']")) { saveNow(); window.PipelineResumeExport?.downloadDOCX(resume, TEMPLATE_META[resume.template]); return; }
      if (target.closest("[data-resume-action='print']")) { saveNow(); window.print(); return; }
    });
    $("#cv-version-name")?.addEventListener("change", (event) => {
      const value = cleanText(event.target.value, 80) || "My CV";
      const result = window.PipelineApp.renameResumeVersion && window.PipelineApp.renameResumeVersion(activeId, value);
      if (result) { version = result; refreshVersions(); updateSaveState("Version name saved"); }
    });
    window.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      if (!root.contains(document.activeElement)) return;
      event.preventDefault(); event.shiftKey ? redo() : undo();
    });
    window.addEventListener("pagehide", () => { flushHistory(); saveNow(); });
    window.addEventListener("resize", () => { window.requestAnimationFrame ? requestAnimationFrame(paginatePreview) : paginatePreview(); });
    window.addEventListener("pipeline:workspace-rendered", () => {
      if (pendingAssistantBinding && !assistantBindingIsCurrent(pendingAssistantBinding)) clearAssistantResults("The account or CV changed. Previous AI results were cleared.");
      const remote = window.PipelineApp.getResumeVersions ? window.PipelineApp.getResumeVersions() : [];
      const id = window.PipelineApp.getActiveResumeId ? window.PipelineApp.getActiveResumeId() : activeId;
      const next = remote.find((item) => item.id === id);
      if (!next) return;
      if (JSON.stringify(next.resume) !== JSON.stringify(resume)) { clearAssistantResults("The saved CV changed in another session. Previous AI results were cleared."); versions = remote; version = next; activeId = id; resume = normalizeResume(next.resume); historyUndo = []; historyRedo = []; renderEverything(); }
      updateStorageNote();
    });
    refreshVersions(); renderEverything(); updateSaveState("All changes save automatically");
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
    else initialize();
  }
})();
