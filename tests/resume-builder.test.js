const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "resume-builder.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const styles = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");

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
  assert.equal(new Set(templates.map((item) => item.accent)).size, 13);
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
  assert.match(standard, /Profile/);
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
