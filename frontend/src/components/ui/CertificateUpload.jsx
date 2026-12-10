import { useEffect, useState } from "react";
import api from "../../api/axios";
import Modal from "./Modal";

export default function CertificateUpload({ onSaved, toast }) {
  const [files, setFiles] = useState([]);
  const [results, setResults] = useState(null);
  const [selected, setSelected] = useState(0);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!files[selected]) return;
    const url = URL.createObjectURL(files[selected]);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [files, selected]);
  const send = async (chosen, preview) => {
    const body = new FormData();
    chosen.forEach((file) => body.append("certificates", file));
    body.append("preview", String(preview));
    if (!preview) body.append("confirmations", JSON.stringify(results));
    setBusy(true);
    try {
      const response = await api.post(
        "/assessor-programme/admin/certificates/upload",
        body,
        { timeout: 120000 },
      );
      if (preview) setResults(response.data.data);
      else {
        setFiles([]);
        setResults(null);
        toast.success(
          "Reviewed PDFs saved. Eligible certificates can now be issued.",
        );
        await onSaved();
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "The PDFs could not be checked. Your selected files are still available.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <label className="btn btn-secondary btn-sm">
        Review signed PDFs
        <input
          aria-label="Choose signed certificate PDFs"
          hidden
          type="file"
          multiple
          accept=".pdf,application/pdf"
          onChange={(event) => {
            const chosen = [...event.target.files];
            event.target.value = "";
            if (!chosen.length) return;
            setFiles(chosen);
            setSelected(0);
            setResults(null);
            send(chosen, true);
          }}
        />
      </label>
      <Modal
        open={files.length > 0}
        onClose={() => {
          if (!busy) {
            setFiles([]);
            setResults(null);
          }
        }}
        title="Review certificate matching"
        size="xl"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        <div className="modal-body">
          <p>
            Confirm the name, course and revision in each PDF. DSC signing is
            performed externally; this check verifies matching, not the
            cryptographic signature.
          </p>
          <p>Open each PDF in your trusted digital-signature viewer first. Check both expected signers, signature validity and whether the document was modified after signing. The preview below cannot verify DSC signatures.</p>
          <div className="certificate-upload-review">
            <div>
              {files.map((file, index) => (
                <button
                  className={`btn btn-secondary ${selected === index ? "active" : ""}`}
                  key={`${file.name}-${index}`}
                  onClick={() => setSelected(index)}
                >
                  {file.name}
                </button>
              ))}
            </div>
            <div>
              {results?.[selected] && (
                <p>
                  {results[selected].matched
                    ? `${results[selected].recipientName} · ${results[selected].courseTitle} · Revision ${results[selected].revision}`
                    : results[selected].reason}
                </p>
              )}
              {previewUrl && (
                <iframe title="Certificate PDF preview" src={previewUrl} />
              )}
              {results?.[selected]?.matched && <label><input type="checkbox" checked={results[selected].signatureReviewed === true} onChange={event => setResults(current => current.map((item, index) => index === selected ? { ...item, signatureReviewed: event.target.checked } : item))} /> I checked both expected DSC signatures and document integrity for this PDF in a signature-verifying application.</label>}
            </div>
          </div>
          {!results && !busy && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => send(files, true)}
            >
              Retry matching check
            </button>
          )}
          {results?.some((item) => !item.matched) && (
            <p role="alert">
              Resolve the unmatched or duplicate files and choose the corrected
              batch before saving.
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => setFiles([])}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || !results || results.some((item) => !item.matched || !item.signatureReviewed)}
            onClick={() => send(files, false)}
          >
            {busy ? "Checking…" : "Confirm matches and save PDFs"}
          </button>
        </div>
      </Modal>
    </>
  );
}
