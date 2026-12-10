const fs = require("fs/promises");
const path = require("path");
const QRCode = require("qrcode");
const { PDFDocument, StandardFonts, rgb, degrees } = require("pdf-lib");

const TEMPLATE_VERSION = "IQAS-2026-07-v1";
const templatePath = path.resolve(__dirname, "../assets/certificates/iqas-certificate-template.jpg");
const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;

const dateParts = (value, timezone) => new Intl.DateTimeFormat("en-GB", {
  timeZone: timezone,
  day: "2-digit",
  month: "long",
  year: "numeric",
}).format(new Date(value));

const localDateKey = (value, timezone) => new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date(value));

const trainingDateText = (start, end, timezone) => (
  localDateKey(start, timezone) === localDateKey(end, timezone)
    ? dateParts(start, timezone)
    : `${dateParts(start, timezone)} to ${dateParts(end, timezone)}`
);

const wrapText = (text, font, size, maxWidth) => {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
};

const drawFittedParagraph = (page, text, font, options) => {
  let size = options.maxSize;
  let lines = wrapText(text, font, size, options.maxWidth);
  while ((lines.length > options.maxLines || lines.some(line => font.widthOfTextAtSize(line, size) > options.maxWidth)) && size > options.minSize) {
    size -= 0.5;
    lines = wrapText(text, font, size, options.maxWidth);
  }
  const lineHeight = size * 1.28;
  lines.slice(0, options.maxLines).forEach((line, index) => {
    page.drawText(line, {
      x: options.x,
      y: options.y - index * lineHeight,
      size,
      font,
      color: rgb(0.16, 0.16, 0.18),
    });
  });
};

const generateCertificatePdf = async ({
  certificateNumber,
  recipientName,
  trainingTitle,
  startTime,
  endTime,
  timezone,
  issuedAt,
  verificationUrl,
  preview = false,
}) => {
  const document = await PDFDocument.create();
  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const backgroundBytes = await fs.readFile(templatePath);
  const background = await document.embedJpg(backgroundBytes);
  page.drawImage(background, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });

  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  page.drawText(`Certificate No.: ${certificateNumber}`, {
    x: 72, y: 445, size: 11, font: regular, color: rgb(0.08, 0.08, 0.1),
  });
  const issueText = `Dated: ${new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "2-digit", year: "numeric", timeZone: timezone,
  }).format(new Date(issuedAt))}`;
  page.drawText(issueText, {
    x: PAGE_WIDTH - 72 - regular.widthOfTextAtSize(issueText, 11),
    y: 445, size: 11, font: regular, color: rgb(0.08, 0.08, 0.1),
  });

  const dateText = trainingDateText(startTime, endTime, timezone);
  drawFittedParagraph(page, "This is to certify that", regular, {
    x: 58, y: 292, maxWidth: 725, maxLines: 1, maxSize: 15, minSize: 10,
  });
  drawFittedParagraph(page, recipientName, bold, {
    x: 58, y: 267, maxWidth: 725, maxLines: 1, maxSize: 15, minSize: 10,
  });
  const statement = `successfully completed the training "${trainingTitle}" conducted by IQAS Knowledge Centre held on ${dateText}.`;
  drawFittedParagraph(page, statement, regular, {
    x: 58, y: 238, maxWidth: 725, maxLines: 3, maxSize: 15, minSize: 10,
  });

  if (preview) {
    page.drawText("PREVIEW — NOT ISSUED", {
      x: 145, y: 185, size: 48, font: bold, color: rgb(0.75, 0.08, 0.08),
      opacity: 0.16, rotate: degrees(18),
    });
  } else {
    const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 320,
      color: { dark: "#000000", light: "#FFFFFF" },
    });
    const qr = await document.embedPng(Buffer.from(qrDataUrl.split(",")[1], "base64"));
    page.drawImage(qr, { x: 18, y: 78, width: 76, height: 76 });
  }
  return Buffer.from(await document.save({ useObjectStreams: true }));
};

module.exports = {
  TEMPLATE_VERSION,
  generateCertificatePdf,
  trainingDateText,
};
