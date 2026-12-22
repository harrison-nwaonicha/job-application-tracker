(() => {
  "use strict";
  const PDF_MIME = "application/pdf";
  const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const PAGE = { width: 595.28, height: 841.89 };
  const escXml = (value) => String(value == null ? "" : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const txt = (value, max = 5000) => String(value == null ? "" : value).replace(/\u0000/g, "").trim().slice(0, max);
  const lines = (value) => String(value || "").split(/\r?\n/).map((line) => line.replace(/^\s*[•*]\s*/, "").trim()).filter(Boolean);
  const COLOR_DEFAULT = "#222222";
  const COLOR_HEX = /^#[0-9a-f]{6}$/i;
  const FONT_NAMES = { serif: "Georgia", sans: "Arial", modern: "Trebuchet MS", mono: "Courier New" };
  const TEMPLATE_TITLES = { summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", certificates: "Certifications", projects: "Projects", achievements: "Achievements" };
  const TEMPLATE_FONTS = { serif: ["Times-Roman", "Times-Bold"], sans: ["Helvetica", "Helvetica-Bold"], modern: ["Helvetica", "Helvetica-Bold"], mono: ["Courier", "Courier-Bold"] };

  function getDocument(value) {
    const api = typeof window !== "undefined" && window.PipelineResumeBuilder;
    const cv = api ? api.normalizeResume(value) : (value && typeof value === "object" ? value : {});
    const meta = api ? api.getTemplateMeta(cv.template) : { layout: "corporate", accent: COLOR_DEFAULT, font: "serif", headings: {} };
    const themeColor = COLOR_HEX.test(cv.design && cv.design.accent || "") ? cv.design.accent : (COLOR_HEX.test(meta.accent || "") ? meta.accent : COLOR_DEFAULT);
    return { cv, meta, color: themeColor, font: cv.design && cv.design.font || meta.font || "serif", margin: cv.design && cv.design.margins || "standard", spacing: cv.design && cv.design.spacing || "standard" };
  }
  function dateRange(row) {
    const start = txt(row.startDate, 40);
    const end = row.current ? "Present" : txt(row.endDate, 40);
    return [start, end].filter(Boolean).join(" – ") || txt(row.dates, 100);
  }
  function getSections(doc) {
    const { cv, meta } = doc;
    const sections = [];
    const order = Array.isArray(cv.sectionOrder) ? cv.sectionOrder : Object.keys(TEMPLATE_TITLES);
    const title = (key) => (meta.headings && meta.headings[key]) || TEMPLATE_TITLES[key] || key;
    order.forEach((key) => {
      let entries = [];
      if (key === "summary" && txt(cv.summary)) entries = [{ body: txt(cv.summary, 2500) }];
      if (key === "experience") entries = (cv.experience || []).map((row) => ({ title: row.title, subtitle: row.company, date: dateRange(row), extra: row.location, bullets: Array.isArray(row.dutyBullets) ? row.dutyBullets : lines(row.duties), body: "" })).filter((row) => [row.title, row.subtitle, row.date, row.extra, row.body, ...row.bullets].some(Boolean));
      if (key === "education") entries = (cv.education || []).map((row) => ({ title: row.qualification, subtitle: row.institution, date: dateRange(row), extra: row.location, body: row.details })).filter((row) => [row.title, row.subtitle, row.date, row.extra, row.body].some(Boolean));
      if (key === "skills") entries = (Array.isArray(cv.skillEntries) ? cv.skillEntries.map((item) => txt(item && item.text, 180)).filter(Boolean) : lines(cv.skills)).map((body) => ({ body }));
      if (key === "certificates") entries = (Array.isArray(cv.certificateEntries) ? cv.certificateEntries.map((item) => txt(item && item.text, 180)).filter(Boolean) : lines(cv.certificates)).map((body) => ({ body }));
      if (key === "projects") entries = (cv.projects || []).map((row) => ({ title: row.name, subtitle: row.link, date: row.dates, body: row.description })).filter((row) => [row.title, row.subtitle, row.date, row.body].some(Boolean));
      if (key === "achievements") entries = (cv.achievements || []).map((row) => ({ title: row.title, date: row.date, body: row.description })).filter((row) => [row.title, row.date, row.body].some(Boolean));
      if (entries.length) sections.push({ key, title: title(key), entries });
    });
    return sections;
  }
  function colorRgb(hex) { const clean = (hex || COLOR_DEFAULT).replace("#", ""); return [0, 2, 4].map((index) => parseInt(clean.slice(index, index + 2), 16) / 255); }
  function rgbCommand(hex, stroke = false) { const values = colorRgb(hex).map((value) => value.toFixed(3)).join(" "); return `${values} ${stroke ? "RG" : "rg"}`; }
  const WIN1252 = Object.freeze({ 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f });
  function pdfByte(char) { const code = char.codePointAt(0); if (WIN1252[code]) return WIN1252[code]; if (code >= 32 && code <= 126) return code; if (code >= 160 && code <= 255) return code; return 63; }
  function pdfLiteral(value) {
    let result = "(";
    for (const char of String(value || "")) {
      const byte = pdfByte(char);
      if (byte === 40 || byte === 41 || byte === 92) result += `\\${String.fromCharCode(byte)}`;
      else if (byte < 32 || byte > 126) result += `\\${byte.toString(8).padStart(3, "0")}`;
      else result += String.fromCharCode(byte);
    }
    return `${result})`;
  }
  function approxWidth(text, size, font) { const factor = font === "mono" ? 0.61 : 0.52; return Array.from(String(text || "")).length * size * factor; }
  function wrapText(text, maxWidth, size, font) {
    const out = [];
    String(text || "").split(/\r?\n/).forEach((paragraph) => {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(""); return; }
      let current = "";
      words.forEach((word) => {
        if (current && approxWidth(`${current} ${word}`, size, font) > maxWidth) { out.push(current); current = word; }
        else current = current ? `${current} ${word}` : word;
      });
      if (current) out.push(current);
    });
    return out;
  }
  function toByteArray(binary) { const out = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 255; return out; }
  function buildPdfBytes(value) {
    const doc = getDocument(value); const { cv, meta, color } = doc;
    const fonts = TEMPLATE_FONTS[doc.font] || TEMPLATE_FONTS.serif;
    const regularFont = fonts[0], boldFont = fonts[1];
    const margin = doc.margin === "narrow" ? 38 : doc.margin === "wide" ? 68 : 52;
    const gap = doc.spacing === "compact" ? 7 : doc.spacing === "relaxed" ? 16 : 11;
    const pages = [];
    let commands = [];
    let y = PAGE.height - margin;
    const center = meta.layout === "executive" || meta.layout === "graduate";
    const beginPage = () => {
      commands = [];
      pages.push(commands);
      y = PAGE.height - margin;
      if (pages.length > 1) {
        const name = cv.fullName || "Curriculum Vitae";
        commands.push(rgbCommand(color), `BT /F2 9 Tf ${margin} ${y} Td ${pdfLiteral(name)} Tj ET`);
        y -= 11;
        commands.push("0.84 0.87 0.90 RG 0.6 w", `${margin} ${y} m ${PAGE.width - margin} ${y} l S`);
        y -= 15;
      }
    };
    const ensure = (height) => { if (y - height < margin) beginPage(); };
    const drawText = (text, { size = 10.5, bold = false, color: textColor = "#202833", indent = 0, leading = size * 1.4, centerText = false, font: requestedFont = doc.font } = {}) => {
      const fontPair = TEMPLATE_FONTS[requestedFont] || fonts;
      const fontName = bold ? fontPair[1] : fontPair[0];
      const maxWidth = PAGE.width - margin * 2 - indent;
      const wrapped = wrapText(text, maxWidth, size, requestedFont);
      wrapped.forEach((line) => {
        ensure(leading);
        const x = centerText ? Math.max(margin, (PAGE.width - approxWidth(line, size, requestedFont)) / 2) : margin + indent;
        commands.push(rgbCommand(textColor), `BT /${fontName === regularFont ? "F1" : "F2"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfLiteral(line)} Tj ET`);
        y -= leading;
      });
    };
    const drawRightAlignedHeading = (title, date) => {
      const size = 10.2, leading = 14, maxWidth = PAGE.width - margin * 2;
      const dateWidth = approxWidth(date, 9.2, doc.font);
      const titleLines = wrapText(title, Math.max(70, maxWidth - dateWidth - 14), size, doc.font);
      titleLines.forEach((line, index) => {
        ensure(leading);
        const fontName = fonts[1];
        commands.push(rgbCommand("#202833"), `BT /${fontName === regularFont ? "F1" : "F2"} ${size} Tf ${margin} ${y.toFixed(2)} Td ${pdfLiteral(line)} Tj ET`);
        if (index === 0) commands.push(rgbCommand("#4f5b68"), `BT /${fonts[0] === regularFont ? "F1" : "F2"} 9.2 Tf ${(PAGE.width - margin - dateWidth).toFixed(2)} ${y.toFixed(2)} Td ${pdfLiteral(date)} Tj ET`);
        y -= leading;
      });
    };
    const separator = (thickness = 0.7) => { ensure(12); commands.push(rgbCommand(color, true), `${thickness} w`, `${margin} ${y.toFixed(2)} m ${PAGE.width - margin} ${y.toFixed(2)} l S`); y -= 9; };
    beginPage();
    const nameSize = meta.layout === "executive" ? 27 : meta.layout === "graduate" ? 24 : 22;
    if (cv.fullName) drawText(cv.fullName, { size: nameSize, bold: true, color: "#111111", leading: nameSize * 1.2, centerText: center });
    if (cv.headline) drawText(cv.headline, { size: 11.5, color, leading: 17, centerText: center });
    const contact = [cv.email, cv.phone, cv.city, cv.website].filter(Boolean).join("  ·  ");
    if (contact) drawText(contact, { size: 9.2, color: "#4f5b68", leading: 14, centerText: center });
    if (cv.fullName || contact || cv.headline) { y -= 2; separator(meta.layout === "minimal" ? 0.45 : 0.9); }
    const sections = getSections(doc);
    sections.forEach((section) => {
      ensure(36);
      y -= gap;
      drawText(section.title.toLocaleUpperCase(), { size: 10.5, bold: true, color, leading: 14 });
      separator(meta.layout === "minimal" ? 0.35 : 0.7);
      if (section.key === "skills" || section.key === "certificates") {
        const combined = section.entries.map((entry) => entry.body).join("  ·  ");
        drawText(combined, { size: 9.8, color: "#202833", leading: 14 });
      } else {
        section.entries.forEach((entry) => {
          if (entry.title && entry.date) drawRightAlignedHeading(entry.title, entry.date);
          else if (entry.title) drawText(entry.title, { size: 10.2, bold: true, color: "#202833", leading: 14 });
          else if (entry.date) drawText(entry.date, { size: 9.2, color: "#4f5b68", leading: 14 });
          if (entry.subtitle) drawText(entry.subtitle, { size: 9.4, color: "#4f5b68", leading: 13 });
          if (entry.extra) drawText(entry.extra, { size: 9.2, color: "#5e6975", leading: 13 });
          if (entry.bullets && entry.bullets.length) entry.bullets.forEach((bullet) => drawText(`•  ${bullet}`, { size: 9.7, color: "#29333d", leading: 13.5, indent: 8 }));
          if (entry.body) drawText(entry.body, { size: 9.7, color: "#29333d", leading: 13.5, indent: 8 });
          y -= 5;
        });
      }
    });
    const objectBodies = [];
    objectBodies[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    const pageObjectIds = pages.map((_, index) => 9 + index * 2);
    objectBodies[2] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
    objectBodies[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objectBodies[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objectBodies[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>";
    objectBodies[6] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>";
    objectBodies[7] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>";
    objectBodies[8] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>";
    pages.forEach((page, index) => {
      const pageId = pageObjectIds[index]; const streamId = pageId + 1;
      const content = page.join("\n");
      objectBodies[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width.toFixed(2)} ${PAGE.height.toFixed(2)}] /Resources << /Font << /F1 ${doc.font === "mono" ? "7 0 R" : doc.font === "serif" ? "5 0 R" : "3 0 R"} /F2 ${doc.font === "mono" ? "8 0 R" : doc.font === "serif" ? "6 0 R" : "4 0 R"} >> /ProcSet [/PDF /Text] >> /Contents ${streamId} 0 R >>`;
      objectBodies[streamId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    });
    let binary = "%PDF-1.4\n%PipelineCV\n";
    const offsets = [0];
    for (let id = 1; id < objectBodies.length; id++) {
      if (!objectBodies[id]) continue;
      offsets[id] = binary.length;
      binary += `${id} 0 obj\n${objectBodies[id]}\nendobj\n`;
    }
    const xrefOffset = binary.length;
    binary += `xref\n0 ${objectBodies.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objectBodies.length; id++) binary += `${String(offsets[id] || 0).padStart(10, "0")} 00000 ${offsets[id] ? "n" : "f"} \n`;
    binary += `trailer\n<< /Size ${objectBodies.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return toByteArray(binary);
  }

  function bytes(value) { return new TextEncoder().encode(String(value)); }
  const CRC_TABLE = (() => { const table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); table[n] = c >>> 0; } return table; })();
  function crc32(data) { let crc = 0xffffffff; for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
  function put16(view, offset, value) { view.setUint16(offset, value, true); }
  function put32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }
  function zipStore(files) {
    const localParts = []; const centralParts = []; let offset = 0;
    for (const file of files) {
      const name = bytes(file.name); const data = typeof file.data === "string" ? bytes(file.data) : file.data; const checksum = crc32(data);
      const header = new Uint8Array(30 + name.length); const view = new DataView(header.buffer);
      put32(view, 0, 0x04034b50); put16(view, 4, 20); put16(view, 6, 0x0800); put16(view, 8, 0); put16(view, 10, 0); put16(view, 12, 0x21);
      put32(view, 14, checksum); put32(view, 18, data.length); put32(view, 22, data.length); put16(view, 26, name.length); put16(view, 28, 0); header.set(name, 30);
      localParts.push(header, data);
      const central = new Uint8Array(46 + name.length); const cv = new DataView(central.buffer);
      put32(cv, 0, 0x02014b50); put16(cv, 4, 20); put16(cv, 6, 20); put16(cv, 8, 0x0800); put16(cv, 10, 0); put16(cv, 12, 0); put16(cv, 14, 0x21);
      put32(cv, 16, checksum); put32(cv, 20, data.length); put32(cv, 24, data.length); put16(cv, 28, name.length); put16(cv, 30, 0); put16(cv, 32, 0); put16(cv, 34, 0); put16(cv, 36, 0); put32(cv, 38, 0); put32(cv, 42, offset); central.set(name, 46);
      centralParts.push(central); offset += header.length + data.length;
    }
    const centralBytes = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer); put32(ev, 0, 0x06054b50); put16(ev, 4, 0); put16(ev, 6, 0); put16(ev, 8, files.length); put16(ev, 10, files.length); put32(ev, 12, centralBytes); put32(ev, 16, offset); put16(ev, 20, 0);
    const total = offset + centralBytes + end.length; const output = new Uint8Array(total); let cursor = 0;
    [...localParts, ...centralParts, end].forEach((part) => { output.set(part, cursor); cursor += part.length; });
    return output;
  }
  function xmlRun(text, options = {}) {
    const props = [];
    if (options.bold) props.push("<w:b/>");
    if (options.italic) props.push("<w:i/>");
    if (options.color) props.push(`<w:color w:val="${options.color.replace("#", "")}"/>`);
    if (options.size) props.push(`<w:sz w:val="${Math.round(options.size * 2)}"/><w:szCs w:val="${Math.round(options.size * 2)}"/>`);
    if (options.font) props.push(`<w:rFonts w:ascii="${escXml(options.font)}" w:hAnsi="${escXml(options.font)}"/>`);
    const runProps = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
    const chunks = String(text == null ? "" : text).split("\n");
    const body = chunks.map((chunk, index) => `${index ? "<w:br/>" : ""}<w:t xml:space="preserve">${escXml(chunk)}</w:t>`).join("");
    return `<w:r>${runProps}${body}</w:r>`;
  }
  function xmlParagraph(text, options = {}) {
    const pProps = [];
    if (options.style) pProps.push(`<w:pStyle w:val="${options.style}"/>`);
    if (options.align) pProps.push(`<w:jc w:val="${options.align}"/>`);
    if (options.before || options.after || options.line) pProps.push(`<w:spacing w:before="${options.before || 0}" w:after="${options.after == null ? 100 : options.after}"${options.line ? ` w:line="${options.line}" w:lineRule="auto"` : ""}/>`);
    if (options.indent) pProps.push(`<w:ind w:left="${options.indent}"/>`);
    if (options.rightTab) pProps.push(`<w:tabs><w:tab w:val="right" w:pos="${options.rightTab}"/></w:tabs>`);
    const runs = Array.isArray(text) ? text.map((entry) => xmlRun(entry.text, entry)).join("") : xmlRun(text, options);
    return `<w:p>${pProps.length ? `<w:pPr>${pProps.join("")}</w:pPr>` : ""}${runs}</w:p>`;
  }
  function buildDocxBytes(value) {
    const doc = getDocument(value); const { cv, meta, color } = doc;
    const font = FONT_NAMES[doc.font] || "Georgia";
    const margin = doc.margin === "narrow" ? 680 : doc.margin === "wide" ? 1360 : 1020;
    const gap = doc.spacing === "compact" ? 60 : doc.spacing === "relaxed" ? 180 : 100;
    const center = meta.layout === "executive" || meta.layout === "graduate";
    const paragraphs = [];
    if (cv.fullName) paragraphs.push(xmlParagraph(cv.fullName, { style: "Title", color, font, size: meta.layout === "executive" ? 25 : 21, bold: true, align: center ? "center" : "left", after: 60 }));
    if (cv.headline) paragraphs.push(xmlParagraph(cv.headline, { color, font, size: 11, align: center ? "center" : "left", after: 60 }));
    const contact = [cv.email, cv.phone, cv.city, cv.website].filter(Boolean).join("  ·  ");
    if (contact) paragraphs.push(xmlParagraph(contact, { color: "4F5B68", font, size: 9, align: center ? "center" : "left", after: 100 }));
    const sections = getSections(doc);
    sections.forEach((section) => {
      paragraphs.push(xmlParagraph(section.title, { style: "Heading1", color, font, size: 11, bold: true, before: gap + 40, after: 70 }));
      if (section.key === "skills" || section.key === "certificates") {
        section.entries.forEach((entry) => paragraphs.push(xmlParagraph([{ text: "•  ", color, font }, { text: entry.body, font }], { font, size: 10, after: 50, indent: 260 })));
      } else {
        section.entries.forEach((entry) => {
          const top = [];
          if (entry.title) top.push({ text: entry.title, bold: true, font, size: 10.5 });
          if (entry.date) top.push({ text: `\t${entry.date}`, italic: true, color: "596575", font, size: 9 });
          if (top.length) paragraphs.push(xmlParagraph(top, { after: 25, rightTab: 11906 - margin * 2 }));
          if (entry.subtitle) paragraphs.push(xmlParagraph(entry.subtitle, { color: "4F5B68", font, size: 9.5, after: 20 }));
          if (entry.extra) paragraphs.push(xmlParagraph(entry.extra, { color: "657181", font, size: 9, after: 20 }));
          if (entry.bullets && entry.bullets.length) entry.bullets.forEach((bullet) => paragraphs.push(xmlParagraph([{ text: "•  ", color, font }, { text: bullet, font }], { font, size: 10, after: 35, indent: 180 })));
          if (entry.body) paragraphs.push(xmlParagraph(entry.body, { font, size: 10, after: 70, indent: 180 }));
        });
      }
    });
    if (!paragraphs.length) paragraphs.push(xmlParagraph("Your CV will appear here after you add your own details.", { font, size: 10, color: "777777" }));
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="420" w:footer="420" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${escXml(font)}" w:hAnsi="${escXml(font)}"/><w:sz w:val="20"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${gap}" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const files = [
      { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
      { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
      { name: "word/document.xml", data: documentXml },
      { name: "word/styles.xml", data: stylesXml },
      { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` }
    ];
    return zipStore(files);
  }
  function fileStem(value) {
    const doc = getDocument(value); const raw = txt(doc.cv.fullName || "my-cv", 80).toLowerCase();
    return raw.normalize ? raw.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "my-cv" : raw.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "my-cv";
  }
  function download(name, data, mime) {
    if (typeof document === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") return false;
    const blob = new Blob([data], { type: mime }); const url = URL.createObjectURL(blob); const link = document.createElement("a");
    link.href = url; link.download = name; link.hidden = true; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500); return true;
  }
  function downloadPDF(value) { return download(`${fileStem(value)}-cv.pdf`, buildPdfBytes(value), PDF_MIME); }
  function downloadDOCX(value) { return download(`${fileStem(value)}-cv.docx`, buildDocxBytes(value), DOCX_MIME); }

  const api = Object.freeze({ buildPdfBytes, buildDocxBytes, downloadPDF, downloadDOCX, zipStore, PDF_MIME, DOCX_MIME });
  if (typeof window !== "undefined") window.PipelineResumeExport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
