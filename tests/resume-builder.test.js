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

test("normalization accepts only the three supported templates and bounds user fields", () => {
  const normalized = builder.normalizeResume({
    template: "unsupported",
    fullName: "  Avery Example  ",
    summary: "x".repeat(2000),
    experience: [{ title: "Analyst", company: "Example Ltd", dates: "2022 to 2025", duties: "Review data" }, null],
    education: "not an array",
    extra: "should not survive"
  });
  assert.equal(normalized.template, "standard");
  assert.equal(normalized.fullName, "Avery Example");
  assert.equal(normalized.summary.length, 1600);
  assert.equal(normalized.experience.length, 2);
  assert.equal(normalized.experience[1].title, "");
  assert.deepEqual(Array.from(normalized.education), []);
  assert.equal(Object.hasOwn(normalized, "extra"), false);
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
    education: [],
    skills: "Planning\nClear writing",
    certificates: ""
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
  assert.doesNotMatch(preview, /Professional Profile|Professional Experience|Education|Skills|Certificates/);
});

test("rendered Standard, Care, and Tech/Admin previews show their own section headings", () => {
  const base = { fullName: "Avery Example", summary: "User supplied summary.", experience: [{ title: "Role", company: "Employer", dates: "2020 to 2024", duties: "User supplied duties." }], education: [{ qualification: "Qualification", institution: "Institution", dates: "2016 to 2020", details: "User supplied details." }], skills: "Skill", certificates: "Certificate" };
  const standard = builder.renderPreview({ ...base, template: "standard" });
  const care = builder.renderPreview({ ...base, template: "care" });
  const tech = builder.renderPreview({ ...base, template: "tech-admin" });
  assert.match(standard, /Professional Profile/);
  assert.match(standard, /Professional Experience/);
  assert.match(care, /Care Profile/);
  assert.match(care, /Care Experience/);
  assert.doesNotMatch(care, /Technology and Administration/);
  assert.match(tech, /Technology and Administration Profile/);
  assert.match(tech, /Technical and Administrative Skills/);
  assert.doesNotMatch(tech, /Care Profile|Care Experience|Care Certificates/);
});

test("CV wording adds no dash separators and print styles exclude the builder form and empty prompt", () => {
  const rendered = builder.renderPreview({ template: "standard", fullName: "Avery Example", email: "avery@example.invalid", city: "Bristol" });
  const visibleText = rendered.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  assert.doesNotMatch(visibleText, /[-–—]/);
  assert.match(styles, /body\.resume-print-mode \.resume-wizard[^\{]*\{ display: none!important;/);
  assert.match(styles, /body\.resume-print-mode \.resume-preview-empty \{ display: none!important;/);
});

test("HTML provides seven distinct step panels with only the current first panel initially visible", () => {
  const panels = Array.from(html.matchAll(/<section class="resume-step-panel"[^>]*data-resume-step="([0-6])"[^>]*>/g));
  assert.equal(panels.length, 7);
  assert.equal(panels[0][0].includes("hidden"), false);
  assert.equal(panels.slice(1).every((panel) => panel[0].includes("hidden")), true);
  assert.match(html, /data-resume-field="fullName"/);
  assert.match(html, /data-resume-field="city"/);
  assert.match(html, /data-resume-action="print"/);
});
