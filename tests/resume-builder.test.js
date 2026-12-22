const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "resume-builder.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const styles = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const resumeExport = require("../resume-export.js");

function loadBuilder() {
  const window = {};
  const document = { readyState: "loading", addEventListener() {} };
  vm.runInNewContext(source, { window, document }, { filename: "resume-builder.js" });
  return window.PipelineResumeBuilder;
}

const builder = loadBuilder();

test("normalization supports the full 13-template library and bounds user fields", () => {
  const normalized = builder.normalizeResume({
    template: "executive",
    fullName: "  Avery Example  ",
    summary: "x".repeat(3000),
    experience: [{ title: "Analyst", company: "Example Ltd", dates: "2022 to 2025", duties: "Review data" }, null],
    education: "not an array",
    sectionOrder: ["summary", "summary", "bogus", "projects"],
    design: { accent: "url(https://invalid.example)" },
    extra: "should not survive"
  });
  assert.equal(normalized.template, "executive");
  assert.equal(normalized.fullName, "Avery Example");
  assert.equal(normalized.summary.length, 2500);
  assert.equal(normalized.experience.length, 2);
  assert.equal(normalized.experience[1].title, "");
  assert.deepEqual(Array.from(normalized.education), []);
  assert.deepEqual(Array.from(normalized.sectionOrder), ["summary", "projects"]);
  assert.equal(normalized.design.accent, "#23314a");
  assert.equal(Object.hasOwn(normalized, "extra"), false);
  assert.equal(builder.getTemplateList().length, 13);
});

test("template metadata and live document classes distinguish all 13 professional layouts", () => {
  const templates = builder.getTemplateList();
  assert.equal(templates.length, 13);
  assert.equal(new Set(templates.map((item) => item.layout)).size, 13);
  assert.ok(new Set(templates.map((item) => item.accent)).size >= 10);
  for (const template of templates) {
    const rendered = builder.renderPreview({ template: template.id, fullName: "Avery Example" });
    assert.match(rendered, new RegExp(`cv-template-${template.layout}`));
    assert.match(rendered, new RegExp(`data-template="${template.id}"`));
  }
  for (const required of ["standard", "executive", "ats", "tech-admin", "it-support", "software-qa", "engineering", "graduate", "finance", "care"]) {
    assert.ok(templates.some((template) => template.id === required), `Missing ${required}`);
  }
});

test("Care and Tech/Admin template copy stays in its own domain", () => {
  const care = Object.values(builder.getTemplateMeta("care")).join(" ");
  const tech = Object.values(builder.getTemplateMeta("tech-admin")).join(" ");
  assert.match(care, /care|healthcare/i);
  assert.doesNotMatch(care, /technology|administration|technical/i);
  assert.match(tech, /technology|administration|technical/i);
  assert.doesNotMatch(tech, /care|healthcare/i);
  assert.equal(builder.getTemplateMeta("standard").name, "Standard Professional");
});

test("preview escapes user-entered markup and contains only user-supplied claims", () => {
  const preview = builder.renderPreview({
    template: "standard",
    fullName: "<script>alert(1)</script>",
    email: "avery@example.invalid",
    city: "Bristol",
    summary: "A user written summary.",
    experience: [{ title: "Analyst", company: "<img src=x onerror=alert(1)>", dates: "2022 to 2025", duties: "A duty supplied by the user." }],
    education: [], skills: "Planning\nClear writing", certificates: ""
  });
  assert.doesNotMatch(preview, /<script>|<img/);
  assert.match(preview, /&lt;script&gt;/);
  assert.match(preview, /&lt;img/);
  assert.match(preview, /A user written summary/);
  assert.match(preview, /A duty supplied by the user/);
  assert.doesNotMatch(preview, /Example:/);
  assert.doesNotMatch(preview, /invented|auto-written/i);
});

test("legacy multiline CV data migrates to structured bullets, skills and certificates without losing text", () => {
  const legacy = {
    experience: [{ id: "old-role", title: "Support Worker", company: "Example Care", duties: "• Supported service users\nRecorded daily notes" }],
    skills: "Communication\nMedication support", certificates: "Care Certificate\nFirst Aid"
  };
  const normalized = builder.normalizeResume(legacy);
  assert.deepEqual(Array.from(normalized.experience[0].dutyBullets), ["Supported service users", "Recorded daily notes"]);
  assert.equal(normalized.experience[0].duties, "Supported service users\nRecorded daily notes");
  assert.deepEqual(Array.from(normalized.skillEntries, (item) => item.text), ["Communication", "Medication support"]);
  assert.deepEqual(Array.from(normalized.certificateEntries, (item) => item.text), ["Care Certificate", "First Aid"]);
  assert.equal(normalized.skills, legacy.skills);
  assert.equal(normalized.certificates, legacy.certificates);
  const savedAgain = builder.normalizeResume(normalized);
  assert.deepEqual(Array.from(savedAgain.experience[0].dutyBullets), Array.from(normalized.experience[0].dutyBullets));
  assert.deepEqual(Array.from(savedAgain.skillEntries, (item) => item.text), ["Communication", "Medication support"]);
});

test("structured preview renders bullets, dates and Standard section order", () => {
  const preview = builder.renderPreview({ template: "standard", fullName: "Avery Example", email: "avery@example.invalid", phone: "555-0100", city: "Bristol", summary: "A factual summary.",
    experience: [{ title: "Support Worker", company: "Example Care", startDate: "2022-01", endDate: "2024-12", dutyBullets: ["Supported service users", "Recorded daily notes"] }],
    education: [{ qualification: "Care Certificate", institution: "Example College", startDate: "2020", endDate: "2021" }],
    skillEntries: [{ id: "s1", text: "Communication" }], certificateEntries: [] });
  const summaryAt = preview.indexOf("Summary"), experienceAt = preview.indexOf("Experience"), educationAt = preview.indexOf("Education"), skillsAt = preview.indexOf("Skills");
  assert.ok(summaryAt < experienceAt && experienceAt < educationAt && educationAt < skillsAt);
  assert.match(preview, /<ul class="cv-item-bullets"><li>Supported service users<\/li><li>Recorded daily notes<\/li><\/ul>/);
  assert.match(preview, /class="cv-item-date"[^>]*>2022-01 – 2024-12/);
  assert.match(preview, /#222222/);
});

test("structured editor provides bullet, skill and certification add/remove handlers", () => {
  assert.match(source, /data-bullet-add=/);
  assert.match(source, /data-bullet-remove=/);
  assert.match(source, /data-list-add=/);
  assert.match(source, /data-list-remove=/);
  assert.match(styles, /\.cv-item-bullets\s*\{/);
  assert.match(styles, /\.cv-list-entry input\s*\{/);
});

test("PDF and DOCX exports preserve structured bullets and right-aligned dates", () => {
  const cv = builder.normalizeResume({ template: "standard", fullName: "Avery Example", summary: "A factual summary.",
    experience: [{ title: "Support Worker", company: "Example Care", startDate: "2022", endDate: "2024", dutyBullets: ["Supported service users", "Recorded daily notes"] }],
    education: [], skillEntries: [{ text: "Communication" }], certificateEntries: [] });
  const pdf = Buffer.from(resumeExport.buildPdfBytes(cv)).toString("latin1");
  assert.ok(pdf.includes("\\225 Supported service users"));
  assert.ok(pdf.includes("2022 \\226 2024"));
  const docx = resumeExport.buildDocxBytes(cv);
  let cursor = 0, documentXml = "";
  while (cursor + 30 < docx.length && new DataView(docx.buffer, docx.byteOffset + cursor, 4).getUint32(0, true) === 0x04034b50) {
    const view = new DataView(docx.buffer, docx.byteOffset + cursor);
    const size = view.getUint32(18, true), nameLength = view.getUint16(26, true), extraLength = view.getUint16(28, true);
    const nameStart = cursor + 30, dataStart = nameStart + nameLength + extraLength;
    const name = Buffer.from(docx.slice(nameStart, nameStart + nameLength)).toString("utf8");
    if (name === "word/document.xml") documentXml = Buffer.from(docx.slice(dataStart, dataStart + size)).toString("utf8");
    cursor = dataStart + size;
  }
  assert.match(documentXml, /w:tab w:val="right"/);
  assert.match(documentXml, /Supported service users/);
  assert.match(documentXml, /Recorded daily notes/);
  assert.match(documentXml, /•  /);
});

test("empty preview omits example placeholders and all empty CV sections", () => {
  const preview = builder.renderPreview({});
  assert.match(preview, /Your CV preview will appear here/);
  assert.doesNotMatch(preview, /Example:/);
  assert.doesNotMatch(preview, /<h2>/);
});

test("Care and technology headings remain distinct in the rendered document", () => {
  const base = { fullName: "Avery Example", summary: "User supplied summary.", experience: [{ title: "Role", company: "Employer", dates: "2020 to 2024", duties: "User supplied duties." }], education: [{ qualification: "Qualification", institution: "Institution", dates: "2016 to 2020", details: "User supplied details." }], skills: "Skill", certificates: "Certificate" };
  const standard = builder.renderPreview({ ...base, template: "standard" });
  const care = builder.renderPreview({ ...base, template: "care" });
  const tech = builder.renderPreview({ ...base, template: "tech-admin" });
  assert.match(standard, /Summary/);
  assert.match(standard, /Experience/);
  assert.match(care, /Care Profile/);
  assert.match(care, /Care and Healthcare Experience/);
  assert.doesNotMatch(care, /Technology and Administration/);
  assert.match(tech, /Technology and Administration Profile/);
  assert.match(tech, /Technical and Administrative Skills/);
  assert.doesNotMatch(tech, /Care Profile|Care and Healthcare Experience|Care Training/);
});

test("quality recommendations are practical and cover missing details, weak content, dates and relevant terms", () => {
  const findings = builder.qualityChecks({
    fullName: "",
    email: "",
    phone: "",
    experience: [{ title: "Analyst", startDate: "2024-01", endDate: "2021-01", duties: "Did work." }, { title: "Coordinator", dates: "Jan 2020 to Dec 2022", duties: "Handled tasks." }, { title: "Assistant", dates: "2023 to 2024", duties: "Supported the team with routine work." }],
    education: [], skills: ""
  }, "The successful analyst will use SQL and stakeholder communication skills.");
  const messages = findings.map((item) => item.message).join(" ");
  assert.match(messages, /Add your name/);
  assert.match(messages, /contact method/);
  assert.match(messages, /date order/);
  assert.match(messages, /consistent date style/);
  assert.match(messages, /specific detail/);
  assert.match(messages, /SQL|stakeholder|communication/);
  assert.doesNotMatch(messages, /score of|ATS score|guaranteed/i);
});

test("editor markup uses three panels, mobile tabs, 13 visible templates and no old seven-step wizard", () => {
  assert.match(html, /class="[^"]*\bcv-content-panel\b/);
  assert.match(html, /class="[^"]*\bcv-preview-panel\b/);
  assert.match(html, /class="[^"]*\bcv-design-panel\b/);
  assert.match(html, /data-cv-mobile-tab="edit"/);
  assert.match(html, /data-cv-mobile-tab="preview"/);
  assert.match(html, /data-cv-mobile-tab="design"/);
  assert.match(html, /13 layouts/);
  assert.doesNotMatch(html, /resume-step-panel|data-resume-step=/);
  assert.match(html, /id="f-resume-version"/);
  assert.match(html, /name="resumeVersionId"/);
  assert.match(html, /CV writing assistant/);
  assert.match(html, /id="cv-ai-consent"/);
  assert.match(html, /maximum 50 requests per UTC day/);
  assert.match(html, /Nothing generated is saved unless you accept it/);
  assert.match(source, /isAccountMode\(\)/);
  assert.match(source, /requestResumeAssistant\(request\)/);
  assert.match(source, /data-ai-accept/);
  assert.match(source, /pendingAssistantSuggestions/);
});

test("AI drafts are bound to the source account, CV version and unchanged content", () => {
  assert.match(source, /currentAssistantUserId\(\)/);
  assert.match(source, /assistantBindingIsCurrent\(binding\)/);
  assert.match(source, /resumeSnapshot: JSON\.stringify\(resume\)/);
  assert.match(source, /requestId !== assistantGeneration/);
  assert.match(source, /clearAssistantResults\("CV version changed/);
  assert.match(source, /clearAssistantResults\("The account or CV changed/);
  assert.match(source, /request\.text = resume\.summary; request\.cv = \{\}/);
  assert.match(source, /request\.text = entry\.duties; request\.context = .*request\.cv = \{\}/);
  assert.match(html, /Summary rewrites send only the selected summary/);
  assert.match(html, /Contact details are not sent/);
  assert.match(html, /I agree to send the information described above for this request/);
});

test("responsive styles provide three desktop columns, mobile panel tabs, differentiated templates and clean print output", () => {
  assert.match(styles, /\.cv-editor-grid\s*\{[^}]*grid-template-columns:\s*minmax\(258px/);
  assert.match(styles, /data-mobile-tab="preview"/);
  assert.match(styles, /\.cv-template-executive/);
  assert.match(styles, /\.cv-template-healthcare/);
  assert.match(styles, /\.cv-template-academic/);
  assert.match(styles, /\.cv-template-product/);
  assert.match(styles, /body\.resume-print-mode \.cv-toolbar/);
  assert.match(styles, /body\.resume-print-mode \.cv-page/);
});
