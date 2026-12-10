const fs = require("fs/promises");
const path = require("path");
const QRCode = require("qrcode");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const templatePath = path.resolve(__dirname, "../assets/certificates/assessor-certificate-template.jpg");
const standards = {
  TESTING_CALIBRATION: "ISO/IEC 17025:2017", MEDICAL_TESTING: "ISO 15189:2022",
  PROFICIENCY_TESTING_PROVIDER: "ISO/IEC 17043", REFERENCE_MATERIAL_PRODUCER: "ISO 17034",
  INSPECTION_BODY: "ISO/IEC 17020",
};
const center = (page,text,font,size,y) => page.drawText(text,{x:(841.89-font.widthOfTextAtSize(text,size))/2,y,size,font,color:rgb(0.03,0.03,0.04)});
const fit = (font,text,max,size=25,minSize=12) => { while(font.widthOfTextAtSize(text,size)>max&&size>minSize) size-=.5; return size; };
const centeredIn = (page,text,font,size,y,left,width,color=rgb(0.03,0.03,0.04)) => page.drawText(text,{x:left+(width-font.widthOfTextAtSize(text,size))/2,y,size,font,color});
const generateAssessorCertificatePdf = async ({ certificateNumber, name, course, type, verificationUrl, printDetails = {}, documentIdentity }) => {
  const doc=await PDFDocument.create(); const page=doc.addPage([841.89,595.28]);
  if (documentIdentity) doc.setSubject(documentIdentity);
  const bg=await doc.embedJpg(await fs.readFile(templatePath)); page.drawImage(bg,{x:0,y:0,width:841.89,height:595.28});
  const regular=await doc.embedFont(StandardFonts.Helvetica); const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  center(page,`Certificate No.: ${certificateNumber}`,regular,10,515);
  center(page,"Organised by",bold,11,405);
  const organiser=String(printDetails.organisationName||"INTERNATIONAL QUALITY AND ACCREDITATION SERVICES").toUpperCase();
  const organiserSize=fit(bold,organiser,700,15);page.drawText(organiser,{x:(841.89-bold.widthOfTextAtSize(organiser,organiserSize))/2,y:382,size:organiserSize,font:bold,color:rgb(0.07,0.38,0.72)});
  center(page,"This is to certify that",bold,14,360);
  const upper=String(name).toUpperCase(); center(page,upper,regular,fit(regular,upper,650,25),320); page.drawLine({start:{x:175,y:303},end:{x:667,y:303},thickness:.7,color:rgb(.1,.1,.1)});
  const outcomeWording=type==="PARTICIPATION"?printDetails.participationWording:type==="INDUCTION_INTERNAL"?printDetails.inductionWording:printDetails.successfulWording;
  center(page,outcomeWording||(type==="PARTICIPATION"?"has participated in":"has successfully completed"),bold,13,278);
  const standard=printDetails.applicableStandard||standards[course.applicationType]||"the applicable standard";
  const baseTitle=printDetails.printedTitle||(type==="INDUCTION_INTERNAL"?"INDUCTION TRAINING COURSE":"ASSESSOR TRAINING COURSE");
  const title=`${baseTitle}${printDetails.includeStandard===false?"":` FOR ${standard}`}`.toUpperCase();
  center(page,title,regular,fit(regular,title,740,23),235);
  const mode=printDetails.modeText||(course.mode==="ONLINE"?"virtual mode":course.mode.toLowerCase());
  const dates=printDetails.dateText||(course.startTime?`${new Date(course.startTime).toLocaleDateString("en-GB")} to ${new Date(course.endTime).toLocaleDateString("en-GB")}`:"schedule announced by IQAS");
  const venue=printDetails.venueText??course.location;
  const held=`held ${dates} (${mode})${venue?` at ${venue}`:""}.`;
  center(page,held,regular,fit(regular,held,700,11),135);
  const qr=await doc.embedPng(Buffer.from((await QRCode.toDataURL(verificationUrl,{margin:1,width:300})).split(",")[1],"base64")); page.drawImage(qr,{x:18,y:42,width:72,height:72});
  page.drawLine({start:{x:115,y:76},end:{x:255,y:76},thickness:.7,color:rgb(.1,.1,.1)}); page.drawLine({start:{x:625,y:76},end:{x:765,y:76},thickness:.7,color:rgb(.1,.1,.1)});
  const signerOne=String(printDetails.signatoryOneName||"Pooja Aggarwal"),signerTwo=String(printDetails.signatoryTwoName||"R. S. Rana");
  const signerOneTitle=String(printDetails.signatoryOneTitle||"Director, IQAS"),signerTwoTitle=String(printDetails.signatoryTwoTitle||"Director, IQAS");
  centeredIn(page,signerOne,bold,fit(bold,signerOne,150,8,6),61,110,150);centeredIn(page,signerTwo,bold,fit(bold,signerTwo,150,8,6),61,620,150);
  centeredIn(page,signerOneTitle,regular,fit(regular,signerOneTitle,150,8,6),49,110,150);centeredIn(page,signerTwoTitle,regular,fit(regular,signerTwoTitle,150,8,6),49,620,150);
  const office=String(printDetails.officeAddress||"Registered Office: 611, 6th Floor, D-Mall, Netaji Subhash Place, New Delhi - 110034");center(page,office,regular,fit(regular,office,720,7,5),26);
  center(page,printDetails.website||"www.iqasglobal.com",regular,7,16);
  return Buffer.from(await doc.save());
};
module.exports={generateAssessorCertificatePdf};
