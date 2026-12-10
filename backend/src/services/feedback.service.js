const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");

const TYPES = new Set(["STAR_RATING", "SINGLE_CHOICE", "SHORT_PARAGRAPH"]);
const PROGRAMME_TYPES = ["NORMAL_TRAINING", "ASSESSOR_TRAINING", "INDUCTION_TRAINING"];

const normalizeQuestions = questions => {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 50) {
    throw new ApiError(400, "Add between 1 and 50 feedback questions.");
  }
  return questions.map((question, position) => {
    const prompt = String(question.prompt || "").trim();
    if (!prompt || prompt.length > 500) throw new ApiError(400, `Question ${position + 1} must be between 1 and 500 characters.`);
    if (!TYPES.has(question.type)) throw new ApiError(400, `Question ${position + 1} has an invalid type.`);
    let options;
    if (question.type === "SINGLE_CHOICE") {
      options = [...new Set((Array.isArray(question.options) ? question.options : [])
        .map(option => String(option).trim()).filter(Boolean))];
      if (options.length < 2 || options.length > 20 || options.some(option => option.length > 200)) {
        throw new ApiError(400, `Question ${position + 1} needs 2 to 20 unique choices.`);
      }
    }
    return { prompt, type: question.type, required: question.required !== false, position, ...(options ? { options } : {}) };
  });
};

const templateInclude = { questions: { orderBy: { position: "asc" } }, assignments: true };

const getLibrary = async () => ({
  forms: await prisma.feedbackTemplate.findMany({ include: templateInclude, orderBy: { updatedAt: "desc" } }),
  assignments: await prisma.feedbackTemplateAssignment.findMany({ include: { template: { select: { id: true, name: true, version: true } } }, orderBy: { programmeType: "asc" } }),
});

const getTemplate = async (id, programmeType = "NORMAL_TRAINING") => {
  if (id) return prisma.feedbackTemplate.findUnique({ where: { id: Number(id) }, include: templateInclude });
  const assignment = await prisma.feedbackTemplateAssignment.findUnique({ where: { programmeType }, include: { template: { include: templateInclude } } });
  return assignment?.template || prisma.feedbackTemplate.findFirst({ include: templateInclude, orderBy: { id: "asc" } });
};

const createTemplate = async (name, questions) => {
  const normalizedName = String(name || "").trim();
  if (!normalizedName || normalizedName.length > 160) throw new ApiError(400, "Form name must be between 1 and 160 characters.");
  const normalized = normalizeQuestions(questions);
  return prisma.feedbackTemplate.create({ data: { name: normalizedName, questions: { create: normalized } }, include: templateInclude });
};

const updateTemplate = async (id, name, questions) => {
  const templateId = Number(id);
  const normalizedName = String(name || "").trim();
  if (!normalizedName || normalizedName.length > 160) throw new ApiError(400, "Form name must be between 1 and 160 characters.");
  if (!await prisma.feedbackTemplate.findUnique({ where: { id: templateId } })) throw new ApiError(404, "Feedback form not found.");
  const normalized = normalizeQuestions(questions);
  return prisma.$transaction(async tx => {
    await tx.feedbackTemplate.update({ where: { id: templateId }, data: { name: normalizedName, version: { increment: 1 } } });
    await tx.feedbackTemplateQuestion.deleteMany({ where: { templateId } });
    await tx.feedbackTemplateQuestion.createMany({
      data: normalized.map(question => ({ ...question, templateId })),
    });
    return tx.feedbackTemplate.findUnique({
      where: { id: templateId }, include: templateInclude,
    });
  });
};

const deleteTemplate = async id => {
  const templateId = Number(id);
  const assigned = await prisma.feedbackTemplateAssignment.findFirst({ where: { templateId } });
  if (assigned) throw new ApiError(409, "Assign another form to every programme using this form before deleting it.");
  await prisma.feedbackTemplate.delete({ where: { id: templateId } }).catch(error => { if (error.code === "P2025") throw new ApiError(404, "Feedback form not found."); throw error; });
  return { id: templateId, deleted: true };
};

const assignTemplate = async (programmeType, templateId) => {
  if (!PROGRAMME_TYPES.includes(programmeType)) throw new ApiError(400, "Choose a valid training type.");
  const id = Number(templateId);
  if (!await prisma.feedbackTemplate.findUnique({ where: { id } })) throw new ApiError(404, "Feedback form not found.");
  return prisma.feedbackTemplateAssignment.upsert({ where: { programmeType }, create: { programmeType, templateId: id }, update: { templateId: id }, include: { template: { select: { id: true, name: true, version: true } } } });
};

const ensureForm = async trainingId => {
  const id = Number(trainingId);
  const existing = await prisma.trainingFeedbackForm.findUnique({
    where: { trainingId: id }, include: { questions: { orderBy: { position: "asc" } } },
  });
  if (existing) return existing;
  const template = await getTemplate();
  if (!template?.questions.length) throw new ApiError(409, "The feedback template has not been configured.");
  try {
    return await prisma.trainingFeedbackForm.create({
      data: {
        trainingId: id, sourceTemplateVersion: template.version,
        questions: { create: template.questions.map(({ prompt, type, required, position, options }) => ({ prompt, type, required, position, options })) },
      },
      include: { questions: { orderBy: { position: "asc" } } },
    });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    return prisma.trainingFeedbackForm.findUnique({
      where: { trainingId: id }, include: { questions: { orderBy: { position: "asc" } } },
    });
  }
};

const getCertificateContext = async (certificateId, userId) => {
  const certificate = await prisma.certificate.findFirst({
    where: { id: Number(certificateId), status: "VALID", application: { userId: Number(userId) } },
    include: { attendee: true, application: { include: { training: true, feedback: true } } },
  });
  if (!certificate?.attendee) throw new ApiError(404, "A certificate attendee could not be found.");
  return certificate;
};

const getApplicationFeedbackContext = async (applicationId, userId) => {
  const application = await prisma.application.findFirst({
    where: { id: Number(applicationId), userId: Number(userId) },
    include: {
      training: true,
      attendees: true,
      feedback: true,
      feedbackSubmissions: { include: { answers: true } },
    },
  });
  if (!application) throw new ApiError(404, "Training registration not found.");
  if (new Date(application.training.endTime) >= new Date()) {
    throw new ApiError(400, "Feedback becomes available after the training is completed.");
  }
  if (!application.feedbackRequired) return { application, form: null, submission: null };
  if (!application.attendees.length) throw new ApiError(409, "No registered attendee was found.");
  const form = await ensureForm(application.trainingId);
  return {
    application,
    form,
    submission: application.feedbackSubmissions.find(item => item.formId === form.id) || null,
  };
};

const getApplicationFeedback = async (applicationId, userId) => {
  const context = await getApplicationFeedbackContext(applicationId, userId);
  return {
    form: context.form,
    submission: context.submission,
    feedbackRequired: context.application.feedbackRequired,
    trainingTitle: context.application.training.title,
    scope: context.application.attendees.length > 1 ? "ORGANISATION" : "INDIVIDUAL",
  };
};

const getFormForCertificate = async (certificateId, userId) => {
  const certificate = await getCertificateContext(certificateId, userId);
  const form = await ensureForm(certificate.application.trainingId);
  const submission = await prisma.trainingFeedbackSubmission.findUnique({
    where: { formId_attendeeId: { formId: form.id, attendeeId: certificate.attendee.id } },
    include: { answers: true },
  });
  return { form, submission, trainingTitle: certificate.application.training.title, attendeeName: certificate.attendee.fullName };
};

const validateAnswer = (question, rawValue) => {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    if (question.required) throw new ApiError(400, `Answer required: ${question.prompt}`);
    return null;
  }
  if (question.type === "STAR_RATING") {
    const value = Number(rawValue);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new ApiError(400, `Choose 1 to 5 stars for: ${question.prompt}`);
    return value;
  }
  const value = String(rawValue).trim();
  if (!value && question.required) throw new ApiError(400, `Answer required: ${question.prompt}`);
  if (question.type === "SINGLE_CHOICE" && !question.options.includes(value)) throw new ApiError(400, `Choose a listed option for: ${question.prompt}`);
  if (question.type === "SHORT_PARAGRAPH" && value.split(/\s+/).filter(Boolean).length > 100) throw new ApiError(400, `Keep your answer to 100 words for: ${question.prompt}`);
  return value || null;
};

const submitForCertificate = async (certificateId, userId, answers) => {
  const certificate = await getCertificateContext(certificateId, userId);
  if (certificate.application.feedback) throw new ApiError(409, "Feedback was already submitted for this training.");
  const form = await ensureForm(certificate.application.trainingId);
  if (!Array.isArray(answers)) throw new ApiError(400, "Feedback answers are required.");
  const supplied = new Map(answers.map(answer => [Number(answer.questionId), answer.value]));
  const data = form.questions.map(question => ({ question, value: validateAnswer(question, supplied.get(question.id)) }))
    .filter(answer => answer.value !== null);
  try {
    return await prisma.trainingFeedbackSubmission.create({
      data: {
        formId: form.id, applicationId: certificate.applicationId, attendeeId: certificate.attendee.id,
        answers: { create: data.map(({ question, value }) => ({ questionId: question.id, value })) },
      }, include: { answers: true },
    });
  } catch (error) {
    if (error.code === "P2002") throw new ApiError(409, "Feedback has already been submitted for this participant.");
    throw error;
  }
};

const submitApplicationFeedback = async (applicationId, userId, answers) => {
  const context = await getApplicationFeedbackContext(applicationId, userId);
  if (!context.application.feedbackRequired) throw new ApiError(409, "Feedback is not required for this registration.");
  if (context.application.feedback || context.submission) throw new ApiError(409, "Feedback has already been submitted for this training.");
  if (!Array.isArray(answers)) throw new ApiError(400, "Feedback answers are required.");
  const supplied = new Map(answers.map(answer => [Number(answer.questionId), answer.value]));
  const data = context.form.questions
    .map(question => ({ question, value: validateAnswer(question, supplied.get(question.id)) }))
    .filter(answer => answer.value !== null);
  try {
    return await prisma.trainingFeedbackSubmission.create({
      data: {
        formId: context.form.id,
        applicationId: context.application.id,
        // A single response covers the entire organisation registration.
        attendeeId: context.application.attendees[0].id,
        answers: { create: data.map(({ question, value }) => ({ questionId: question.id, value })) },
      },
      include: { answers: true },
    });
  } catch (error) {
    if (error.code === "P2002") throw new ApiError(409, "Feedback has already been submitted for this training.");
    throw error;
  }
};

const assessorProgrammeType = pathway => pathway === "INDUCTION" ? "INDUCTION_TRAINING" : "ASSESSOR_TRAINING";
const assessorCourseCompleted = course => course.status === "COMPLETED" || Boolean(course.endTime && new Date(course.endTime) < new Date());
const ensureAssessorForm = async courseId => {
  const id = Number(courseId);
  const existing = await prisma.assessorCourseFeedbackForm.findUnique({ where: { courseId: id }, include: { questions: { orderBy: { position: "asc" } } } });
  if (existing) return existing;
  const course = await prisma.assessorCourse.findUnique({ where: { id } });
  if (!course) throw new ApiError(404, "Course not found.");
  const template = await getTemplate(null, assessorProgrammeType(course.pathway));
  if (!template?.questions.length) throw new ApiError(409, "The feedback form for this programme has not been configured.");
  try {
    return await prisma.assessorCourseFeedbackForm.create({
      data: { courseId: id, sourceTemplateVersion: template.version, questions: { create: template.questions.map(({ prompt, type, required, position, options }) => ({ prompt, type, required, position, options })) } },
      include: { questions: { orderBy: { position: "asc" } } },
    });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    return prisma.assessorCourseFeedbackForm.findUnique({ where: { courseId: id }, include: { questions: { orderBy: { position: "asc" } } } });
  }
};

const getAssessorFeedback = async (enrollmentId, accountId) => {
  const enrollment = await prisma.assessorEnrollment.findFirst({ where: { id: Number(enrollmentId), accountId }, include: { course: true, feedbackSubmission: { include: { answers: true } } } });
  if (!enrollment) throw new ApiError(404, "Course registration not found.");
  if (!enrollment.feedbackRequired) throw new ApiError(409, "Feedback has been waived for this course.");
  if (!assessorCourseCompleted(enrollment.course)) throw new ApiError(400, "Feedback becomes available after the course is completed.");
  const form = await ensureAssessorForm(enrollment.courseId);
  return { form, submission: enrollment.feedbackSubmission, courseTitle: enrollment.course.title };
};

const submitAssessorFeedback = async (enrollmentId, accountId, answers) => {
  const context = await getAssessorFeedback(enrollmentId, accountId);
  if (context.submission) throw new ApiError(409, "Feedback has already been submitted for this course.");
  if (!Array.isArray(answers)) throw new ApiError(400, "Feedback answers are required.");
  const supplied = new Map(answers.map(answer => [Number(answer.questionId), answer.value]));
  const data = context.form.questions.map(question => ({ question, value: validateAnswer(question, supplied.get(question.id)) })).filter(answer => answer.value !== null);
  return prisma.assessorCourseFeedbackSubmission.create({
    data: { formId: context.form.id, enrollmentId: Number(enrollmentId), answers: { create: data.map(({ question, value }) => ({ questionId: question.id, value })) } },
    include: { answers: true },
  });
};

const getCompletedAssessorCourses = async () => {
  const courses = await prisma.assessorCourse.findMany({
    where: { enrollments: { some: {} }, OR: [{ status: "COMPLETED" }, { endTime: { lt: new Date() } }] },
    include: { enrollments: { include: { feedbackSubmission: true } } }, orderBy: { endTime: "desc" },
  });
  return courses.map(course => ({ id: course.id, title: course.title, pathway: course.pathway, startTime: course.startTime, endTime: course.endTime, timezone: course.timezone, total: course.enrollments.length, completed: course.enrollments.filter(item => item.feedbackSubmission || !item.feedbackRequired).length, pending: course.enrollments.filter(item => item.feedbackRequired && !item.feedbackSubmission).length }));
};

const getAssessorCourseReport = async courseId => {
  const course = await prisma.assessorCourse.findUnique({
    where: { id: Number(courseId) },
    include: { feedbackForm: { include: { questions: { orderBy: { position: "asc" } } } }, enrollments: { include: { account: true, feedbackSubmission: { include: { answers: true } } } } },
  });
  if (!course) throw new ApiError(404, "Course not found.");
  const form = course.feedbackForm || await ensureAssessorForm(course.id);
  return { course: { id: course.id, title: course.title, pathway: course.pathway, endTime: course.endTime, timezone: course.timezone }, questions: form.questions, participants: course.enrollments.map(enrollment => ({ enrollmentId: enrollment.id, name: `${enrollment.account.firstName} ${enrollment.account.lastName}`, email: enrollment.account.email, status: !enrollment.feedbackRequired ? "WAIVED" : enrollment.feedbackSubmission ? "COMPLETED" : "PENDING", submittedAt: enrollment.feedbackSubmission?.submittedAt || enrollment.feedbackWaivedAt || null, answers: enrollment.feedbackSubmission?.answers || [] })) };
};

const getCompletedTrainings = async () => {
  const trainings = await prisma.training.findMany({
    where: { endTime: { lt: new Date() }, applications: { some: { status: "APPROVED" } } },
    include: {
      applications: { where: { status: "APPROVED" }, include: { feedbackSubmissions: true, feedback: true } },
    }, orderBy: { endTime: "desc" },
  });
  return trainings.map(training => {
    const completed = training.applications.filter(application => !application.feedbackRequired || application.feedback || application.feedbackSubmissions.length).length;
    return { id: training.id, title: training.title, startTime: training.startTime, endTime: training.endTime, timezone: training.timezone, total: training.applications.length, completed, pending: training.applications.length - completed };
  });
};

const getTrainingReport = async trainingId => {
  const training = await prisma.training.findUnique({
    where: { id: Number(trainingId) },
    include: {
      applications: { where: { status: "APPROVED" }, include: { user: true, feedback: true, feedbackSubmissions: { include: { answers: true } }, attendees: true } },
      feedbackForm: { include: { questions: { orderBy: { position: "asc" } } } },
    },
  });
  if (!training) throw new ApiError(404, "Training not found.");
  const form = training.feedbackForm || await ensureForm(training.id);
  const participants = training.applications.map(application => {
    const submission = application.feedbackSubmissions[0];
    return {
      attendeeId: application.user.accountType === "ORGANISATION" ? null : application.attendees[0]?.id,
      name: application.user.accountType === "ORGANISATION"
        ? application.user.organizationName
        : application.attendees[0]?.fullName || `${application.user.firstName} ${application.user.lastName}`,
      email: application.user.email,
      applicationNumber: application.applicationNumber,
      status: !application.feedbackRequired ? "NOT_REQUIRED" : submission || application.feedback ? "COMPLETED" : "PENDING",
      submittedAt: submission?.submittedAt || application.feedback?.submittedAt || null,
      legacy: !submission && Boolean(application.feedback),
      answers: submission?.answers || (application.feedback ? [
        { questionId: null, label: "Rating", value: application.feedback.rating },
        { questionId: null, label: "Written feedback", value: application.feedback.writtenFeedback },
      ] : []),
    };
  });
  return { training: { id: training.id, title: training.title, endTime: training.endTime, timezone: training.timezone }, questions: form.questions, participants };
};

const csvCell = value => {
  let safe = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
  return `"${safe.replaceAll('"', '""')}"`;
};
const getTrainingCsv = async trainingId => {
  const report = await getTrainingReport(trainingId);
  const headers = ["Participant", "Email", "Application", "Status", "Submitted at", ...report.questions.map(question => question.prompt)];
  const rows = report.participants.map(participant => {
    const values = new Map(participant.answers.filter(answer => answer.questionId).map(answer => [answer.questionId, answer.value]));
    const legacy = participant.legacy ? participant.answers.map(answer => `${answer.label}: ${answer.value}`).join(" | ") : "";
    return [participant.name, participant.email, participant.applicationNumber, participant.status, participant.submittedAt?.toISOString?.() || participant.submittedAt || "", ...report.questions.map((question, index) => values.get(question.id) ?? (index === 0 ? legacy : ""))];
  });
  return { filename: `${report.training.title.replace(/[^a-z0-9]+/gi, "-")}-feedback.csv`, csv: `\uFEFF${[headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n")}` };
};

const getAssessorCourseCsv = async courseId => {
  const report = await getAssessorCourseReport(courseId);
  const headers = ["Participant", "Email", "Programme", "Status", "Submitted at", ...report.questions.map(question => question.prompt)];
  const rows = report.participants.map(participant => {
    const values = new Map(participant.answers.map(answer => [answer.questionId, answer.value]));
    return [participant.name, participant.email, report.course.pathway, participant.status, participant.submittedAt?.toISOString?.() || participant.submittedAt || "", ...report.questions.map(question => values.get(question.id) ?? "")];
  });
  return { filename: `${report.course.title.replace(/[^a-z0-9]+/gi, "-")}-feedback.csv`, csv: `\uFEFF${[headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n")}` };
};

module.exports = { getLibrary, getTemplate, createTemplate, updateTemplate, deleteTemplate, assignTemplate, getFormForCertificate, submitForCertificate, getApplicationFeedback, submitApplicationFeedback, getCompletedTrainings, getTrainingReport, getTrainingCsv, getAssessorFeedback, submitAssessorFeedback, getCompletedAssessorCourses, getAssessorCourseReport, getAssessorCourseCsv };
