(() => {
  "use strict";

  const TEMPLATE_META = Object.freeze({
    standard: Object.freeze({
      name: "Standard Professional",
      intro: "A neutral professional CV format using only the details you enter.",
      profile: "Professional Profile",
      experience: "Professional Experience",
      education: "Education",
      skills: "Skills",
      certificates: "Certificates",
      summaryLabel: "Professional summary",
      summaryGuidance: "Use a concise factual professional summary in your own words. Pipeline adds no claims."
    }),
    care: Object.freeze({
      name: "Care / Healthcare",
      intro: "A care-focused CV format for your own healthcare and support background.",
      profile: "Care Profile",
      experience: "Care Experience",
      education: "Care Education",
      skills: "Care Skills",
      certificates: "Care Certificates",
      summaryLabel: "Care or healthcare profile",
      summaryGuidance: "Use only your own care or healthcare experience and training. Pipeline adds no claims."
    }),
    "tech-admin": Object.freeze({
      name: "Tech / Admin",
      intro: "A technology and administration CV format for your own work history and skills.",
      profile: "Technology and Administration Profile",
      experience: "Technology and Administration Experience",
      education: "Technology and Administration Education",
      skills: "Technical and Administrative Skills",
      certificates: "Technical and Administrative Certificates",
      summaryLabel: "Technology or administration profile",
      summaryGuidance: "Use only your own technology or administration background. Pipeline adds no claims."
    })
  });

  const EMPTY_RESUME = Object.freeze({
    template: "standard", fullName: "", email: "", phone: "", city: "", summary: "",
    experience: [], education: [], skills: "", certificates: ""
  });
  const STEP_META = [
    ["Choose a template", "Choose the plain professional format that fits your CV."],
    ["Contact details", "Add the contact details you want employers to use."],
    ["Profile summary", "Write a short, factual summary in your own words."],
    ["Work experience", "Add only roles, dates and duties that are true for you."],
    ["Education", "Add your own education and qualifications."],
    ["Skills and certificates", "List your own relevant skills and certificates."],
    ["Review your CV", "Check the live preview before printing or saving as PDF."]
  ];
  const MAX_STEPS = STEP_META.length;
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const cleanText = (value, max) => String(value == null ? "" : value).trim().slice(0, max);
  const normalizeEntry = (item, fields) => {
    const source = item && typeof item === "object" ? item : {};
    return fields.reduce((row, key) => {
      row[key] = cleanText(source[key], key === "duties" || key === "details" ? 2000 : 180);
      return row;
    }, {});
  };

  function normalizeResume(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      template: Object.hasOwn(TEMPLATE_META, source.template) ? source.template : "standard",
      fullName: cleanText(source.fullName, 120),
      email: cleanText(source.email, 254),
      phone: cleanText(source.phone, 80),
      city: cleanText(source.city, 120),
      summary: cleanText(source.summary, 1600),
      experience: Array.isArray(source.experience) ? source.experience.slice(0, 30).map((row) => normalizeEntry(row, ["title", "company", "dates", "duties"])) : [],
      education: Array.isArray(source.education) ? source.education.slice(0, 30).map((row) => normalizeEntry(row, ["qualification", "institution", "dates", "details"])) : [],
      skills: cleanText(source.skills, 2400),
      certificates: cleanText(source.certificates, 2400)
    };
  }

  function getTemplateMeta(id) {
    return TEMPLATE_META[id] || TEMPLATE_META.standard;
  }

  function renderItems(value) {
    const items = String(value || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (!items.length) return "";
    return `<ul class="resume-cv-list">${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
  }

  function renderEntry(entry, title, subtitle, detail) {
    const heading = entry[title] ? `<h3>${esc(entry[title])}</h3>` : "";
    const sub = entry[subtitle] ? `<p class="resume-cv-subtitle">${esc(entry[subtitle])}</p>` : "";
    const dates = entry.dates ? `<p class="resume-cv-dates">${esc(entry.dates)}</p>` : "";
    const extra = entry[detail] ? `<p class="resume-cv-detail">${esc(entry[detail])}</p>` : "";
    if (!heading && !sub && !dates && !extra) return "";
    return `<article class="resume-cv-entry">${heading}${sub}${dates}${extra}</article>`;
  }

  function renderSection(heading, content) {
    return content ? `<section class="resume-cv-section"><h2>${esc(heading)}</h2>${content}</section>` : "";
  }

  function renderPreview(value) {
    const resume = normalizeResume(value);
    const meta = getTemplateMeta(resume.template);
    const name = resume.fullName ? `<h1 class="resume-cv-name">${esc(resume.fullName)}</h1>` : "";
    const contacts = [resume.email, resume.phone, resume.city].filter(Boolean);
    const contactLine = contacts.length ? `<p class="resume-cv-contact">${contacts.map(esc).join(" <span aria-hidden=\"true\">·</span> ")}</p>` : "";
    const profile = resume.summary ? `<p class="resume-cv-profile">${esc(resume.summary)}</p>` : "";
    const experience = resume.experience.map((row) => renderEntry(row, "title", "company", "duties")).filter(Boolean).join("");
    const education = resume.education.map((row) => renderEntry(row, "qualification", "institution", "details")).filter(Boolean).join("");
    const skills = renderItems(resume.skills);
    const certificates = renderItems(resume.certificates);
    const content = [
      renderSection(meta.profile, profile),
      renderSection(meta.experience, experience),
      renderSection(meta.education, education),
      renderSection(meta.skills, skills),
      renderSection(meta.certificates, certificates)
    ].join("");
    const empty = !name && !contactLine && !content;
    return `<article class="resume-cv resume-cv-${esc(resume.template)}">${name}${contactLine}${content}${empty ? '<p class="resume-preview-empty">Your CV preview will appear here as you add your details.</p>' : ""}</article>`;
  }

  window.PipelineResumeBuilder = Object.freeze({ normalizeResume, getTemplateMeta, renderPreview, escapeHtml: esc });

  function initialize() {
    const form = document.querySelector("#resume-form");
    if (!form || !window.PipelineApp) return;

    let currentStep = 0;
    let resume = normalizeResume(window.PipelineApp.getResume());
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    function updateSaveNote() {
      const note = $("#resume-save-note");
      if (!note) return;
      const cloud = window.PipelineCloud;
      if (cloud && cloud.isAccountMode()) {
        note.textContent = "Resume is part of your signed-in account workspace. Sync status is shown in Settings. Browser caches are not encrypted.";
      } else if (cloud && cloud.isLocalMode()) {
        note.textContent = "Resume is saved in this browser only. It is not synced to an account. Browser caches are not encrypted.";
      } else {
        note.textContent = "Resume follows your current Pipeline storage mode. Sign in for account sync, or use device-only mode on this browser.";
      }
    }

    function writeAndRender() {
      resume = normalizeResume(resume);
      const saved = window.PipelineApp.saveResume(resume);
      $("#resume-preview").innerHTML = renderPreview(resume);
      updateSaveNote();
      if (!saved) {
        const note = $("#resume-save-note");
        if (note) note.textContent = "This change could not be saved. Check account sync in Settings and try again.";
      }
      setTemplateCopy();
    }

    function collectEntries(type) {
      return $$(type === "experience" ? "[data-experience-row]" : "[data-education-row]", form).map((row) => {
        const record = {};
        $$('[data-entry-field]', row).forEach((field) => { record[field.dataset.entryField] = field.value; });
        return record;
      });
    }

    function collectForm() {
      const next = { ...resume };
      const template = $('input[name="resume-template"]:checked', form);
      if (template) next.template = template.value;
      $$('[data-resume-field]', form).forEach((field) => { next[field.dataset.resumeField] = field.value; });
      next.experience = collectEntries("experience");
      next.education = collectEntries("education");
      resume = normalizeResume(next);
      writeAndRender();
    }

    function makeEntryMarkup(type, row, index) {
      const experience = type === "experience";
      const rows = experience
        ? [
          ["title", "Job title", "Example: Registered Nurse", 180],
          ["company", "Company or employer", "Example: Example Health Centre", 180],
          ["dates", "Dates", "Example: Jan 2021 to Mar 2024", 180]
        ]
        : [
          ["qualification", "Qualification", "Example: Your qualification", 180],
          ["institution", "School or institution", "Example: Example College", 180],
          ["dates", "Dates", "Example: Sep 2018 to Jun 2020", 180]
        ];
      const fields = rows.map(([key, label, placeholder, max]) => `<label class="field"><span>${label}</span><input type="text" data-entry-field="${key}" maxlength="${max}" value="${esc(row[key])}" placeholder="${placeholder}"></label>`).join("");
      const longKey = experience ? "duties" : "details";
      const longLabel = experience ? "Duties" : "Additional details";
      const longPlaceholder = experience ? "Example: Describe duties you actually performed. This example will not print." : "Example: Add an optional detail in your own words. This example will not print.";
      return `<fieldset class="resume-entry" ${experience ? "data-experience-row" : "data-education-row"}><legend>${experience ? `Work experience ${index + 1}` : `Education ${index + 1}`}</legend><div class="resume-entry-grid">${fields}<label class="field resume-entry-wide"><span>${longLabel}</span><textarea data-entry-field="${longKey}" rows="4" maxlength="2000" placeholder="${longPlaceholder}">${esc(row[longKey])}</textarea></label></div><button class="text-button resume-remove-entry" type="button" data-resume-action="remove-${type}" data-entry-index="${index}">Remove ${experience ? "experience" : "education"}</button></fieldset>`;
    }

    function renderEntryLists() {
      const work = $("#resume-experience-list");
      const education = $("#resume-education-list");
      work.innerHTML = resume.experience.map((row, index) => makeEntryMarkup("experience", row, index)).join("");
      education.innerHTML = resume.education.map((row, index) => makeEntryMarkup("education", row, index)).join("");
      if (!resume.experience.length) work.innerHTML = '<p class="resume-empty-entry">No work experience added yet. Use the button below to add your own details.</p>';
      if (!resume.education.length) education.innerHTML = '<p class="resume-empty-entry">No education added yet. Use the button below to add your own details.</p>';
    }

    function setTemplateCopy() {
      const meta = getTemplateMeta(resume.template);
      const summaryLabel = $("#resume-summary-label");
      const summaryGuidance = $("#resume-summary-guidance");
      const skillsLabel = $("#resume-skills-label");
      const certificatesLabel = $("#resume-certificates-label");
      if (summaryLabel) summaryLabel.textContent = meta.summaryLabel;
      if (summaryGuidance) summaryGuidance.textContent = meta.summaryGuidance;
      if (skillsLabel) skillsLabel.textContent = meta.skills;
      if (certificatesLabel) certificatesLabel.textContent = meta.certificates;
      const standardCopy = $("#resume-step-description");
      if (standardCopy && currentStep === 0) standardCopy.textContent = meta.intro;
    }

    function showStep(index) {
      currentStep = Math.max(0, Math.min(MAX_STEPS - 1, index));
      $$("[data-resume-step]", form).forEach((panel) => { panel.hidden = Number(panel.dataset.resumeStep) !== currentStep; });
      $("#resume-step-count").textContent = `STEP ${currentStep + 1} OF ${MAX_STEPS}`;
      $("#resume-step-title").textContent = STEP_META[currentStep][0];
      $("#resume-step-description").textContent = STEP_META[currentStep][1];
      $("#resume-step-status").textContent = `Step ${currentStep + 1} of ${MAX_STEPS}`;
      $("#resume-progress").value = currentStep + 1;
      $("#resume-previous").disabled = currentStep === 0;
      $("#resume-next").textContent = currentStep === MAX_STEPS - 1 ? "Back to template" : "Continue";
      setTemplateCopy();
      if (currentStep === 0) $("#resume-step-description").textContent = getTemplateMeta(resume.template).intro;
    }

    function syncFields() {
      const snapshot = normalizeResume(window.PipelineApp.getResume());
      resume = snapshot;
      const selected = $('input[name="resume-template"][value="' + CSS.escape(resume.template) + '"]', form);
      if (selected) selected.checked = true;
      $$('[data-resume-field]', form).forEach((field) => { field.value = resume[field.dataset.resumeField] || ""; });
      renderEntryLists();
      $("#resume-preview").innerHTML = renderPreview(resume);
      setTemplateCopy();
      updateSaveNote();
    }

    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("input", (event) => {
      if (event.target.matches('[data-resume-field], [data-entry-field]')) collectForm();
    });
    form.addEventListener("change", (event) => {
      if (event.target.matches('input[name="resume-template"]')) collectForm();
    });
    form.addEventListener("click", (event) => {
      const button = event.target.closest("[data-resume-action]");
      if (!button) return;
      const action = button.dataset.resumeAction;
      if (action === "previous") { showStep(currentStep - 1); return; }
      if (action === "next") { showStep(currentStep === MAX_STEPS - 1 ? 0 : currentStep + 1); return; }
      if (action === "add-experience") {
        resume.experience.push({ title: "", company: "", dates: "", duties: "" });
        renderEntryLists();
        collectForm();
        const input = $('[data-experience-row] [data-entry-field="title"]:last-of-type', form) || $('[data-experience-row] [data-entry-field="title"]', form);
        input?.focus();
        return;
      }
      if (action === "add-education") {
        resume.education.push({ qualification: "", institution: "", dates: "", details: "" });
        renderEntryLists();
        collectForm();
        $('[data-education-row] [data-entry-field="qualification"]:last-of-type', form)?.focus();
        return;
      }
      if (action === "remove-experience" || action === "remove-education") {
        const type = action === "remove-experience" ? "experience" : "education";
        const index = Number(button.dataset.entryIndex);
        if (Number.isInteger(index) && index >= 0) resume[type].splice(index, 1);
        renderEntryLists();
        collectForm();
        return;
      }
      if (action === "print") printResume();
    });

    function printResume() {
      collectForm();
      document.body.classList.add("resume-print-mode");
      const cleanup = () => document.body.classList.remove("resume-print-mode");
      window.addEventListener("afterprint", cleanup, { once: true });
      window.print();
      window.setTimeout(cleanup, 1200);
    }

    window.addEventListener("pipeline:workspace-rendered", syncFields);
    syncFields();
    showStep(0);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
