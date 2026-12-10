const safeTrainingSelect = {
  id: true,
  title: true,
  description: true,
  trainerId: true,
  trainingDate: true,
  registrationDeadline: true,
  startTime: true,
  endTime: true,
  timezone: true,
  mode: true,
  price: true,
  priceUSD: true,
  capacity: true,
  certificatePrefix: true,
  imageUrl: true,
  status: true,
  isActive: true,
  materials: {
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true, uploadedAt: true },
    orderBy: { uploadedAt: "asc" },
  },
  trainer: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
  trainerAssignments: {
    select: {
      trainer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  },
};

module.exports = { safeTrainingSelect };
