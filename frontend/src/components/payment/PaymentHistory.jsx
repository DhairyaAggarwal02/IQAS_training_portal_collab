import { formatCurrency, formatDateTime } from "../../utils/formatters";

export default function PaymentHistory({ item, admin = false }) {
  const submissions = item.paymentSubmissions || [];
  if (!submissions.length) return null;
  const base = admin
    ? "/api/assessor-programme/admin"
    : "/api/assessor-programme";
  return (
    <details className="payment-history">
      <summary>Payment history ({submissions.length})</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Submitted</th>
              <th>Reference</th>
              <th>Received</th>
              <th>Decision</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {submissions.map((submission) => (
              <tr key={submission.id}>
                <td>{formatDateTime(submission.createdAt)}</td>
                <td>{submission.transactionId}</td>
                <td>
                  {formatCurrency(
                    submission.receivedAmount || 0,
                    submission.currency,
                  )}
                </td>
                <td>
                  {submission.status === "PENDING"
                    ? "Awaiting review"
                    : submission.status === "SUCCESS"
                      ? "Accepted"
                      : "Rejected"}
                  {submission.remarks && (
                    <small className="text-muted">{submission.remarks}</small>
                  )}
                  {submission.reviewedAt && (
                    <small className="text-muted">
                      Reviewed {formatDateTime(submission.reviewedAt)}
                      {submission.reviewedById
                        ? ` · Admin #${submission.reviewedById}`
                        : ""}
                    </small>
                  )}
                </td>
                <td>
                  {submission.proofStorageKey ? (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={`${base}/pre-registrations/${item.id}/documents/payment?submission=${submission.id}`}
                    >
                      View proof
                    </a>
                  ) : (
                    "Legacy evidence unavailable"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
