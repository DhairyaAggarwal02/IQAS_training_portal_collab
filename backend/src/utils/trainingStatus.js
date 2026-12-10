const calculateTrainingStatus = (training) => {
  if (training.status === "CANCELLED") {
    return "CANCELLED";
  }

  const now = new Date();

  const startTime = new Date(training.startTime);
  const endTime = new Date(training.endTime);

  if (now < startTime) {
    return "UPCOMING";
  }

  if (now >= startTime && now <= endTime) {
    return "ONGOING";
  }

  return "COMPLETED";
};

module.exports = calculateTrainingStatus;