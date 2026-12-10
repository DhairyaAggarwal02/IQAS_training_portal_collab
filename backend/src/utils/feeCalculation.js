const GST_RATE = 18;

const calculateFee = (baseValue, currency = "INR") => {
  if (!["INR", "USD"].includes(currency)) {
    throw new Error("Unsupported payment currency.");
  }
  const baseFee = Number(Number(baseValue || 0).toFixed(2));
  const gstRate = baseFee > 0 && currency === "INR" ? GST_RATE : 0;
  const gstAmount = Number((baseFee * gstRate / 100).toFixed(2));
  return {
    baseFee,
    gstRate,
    gstAmount,
    totalFee: Number((baseFee + gstAmount).toFixed(2)),
  };
};

module.exports = { GST_RATE, calculateFee };
