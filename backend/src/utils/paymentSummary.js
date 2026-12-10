const summarizePayments = (application) => {
  const payments = application.payments || [];
  const fee = Number(application.feeAmount ?? application.training?.price ?? 0);
  const baseFee = Number(application.baseFeeAmount ?? fee);
  const gstRate = Number(application.gstRate ?? 0);
  const gstAmount = Number(application.gstAmount ?? 0);
  const approved = payments
    .filter((payment) => payment.status === "SUCCESS")
    .reduce((total, payment) => total + Number(payment.receivedAmount ?? payment.amount), 0);
  const pending = payments
    .filter((payment) => payment.status === "PENDING")
    .reduce((total, payment) => total + Number(payment.amount), 0);
  const remaining = application.paymentWaived
    ? 0
    : Math.max(0, Number((fee - approved).toFixed(2)));

  return {
    fee,
    baseFee,
    gstRate,
    gstAmount,
    approved: Number(approved.toFixed(2)),
    pending: Number(pending.toFixed(2)),
    remaining,
    fullyPaid: application.paymentWaived || fee === 0 || approved >= fee,
    state: application.paymentWaived
      ? "WAIVED"
      : fee === 0 || approved >= fee
        ? "PAID"
        : approved > 0
          ? "PARTIALLY_PAID"
          : pending > 0
            ? "PAYMENT_PENDING"
            : "UNPAID",
  };
};

const withPaymentSummary = (application) => {
  const payments = application.payments || [];
  const latestPayment = [...payments].sort(
    (first, second) => new Date(second.createdAt) - new Date(first.createdAt)
  )[0] || null;
  return {
    ...application,
    payment: latestPayment,
    paymentSummary: summarizePayments(application),
  };
};

module.exports = { summarizePayments, withPaymentSummary };
