import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowLeft, Award, Check, ChevronRight, Download, Eye, FileText, LockKeyhole, RefreshCw, Trash2, UnlockKeyhole, Upload } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import LoadError from '../../components/ui/LoadError';
import { formatDate, formatDateTime } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';
import useCertificateBatch from '../../hooks/useCertificateBatch';

const isEligible = (application) => (
  application.training?.status !== 'CANCELLED'
  &&
  application.status === 'APPROVED'
  && (
    application.paymentSummary?.fullyPaid
    || application.paymentWaived
    || Number(application.training?.price) === 0
  )
  && application.training?.endTime
  && new Date(application.training.endTime).getTime() <= Date.now()
);

const requiresAttendanceConfirmation = application => (
  ['ADMIN_LATE', 'SUPER_ADMIN_RETROACTIVE'].includes(application.enrollmentSource)
  && !application.attendanceConfirmed
);
const feedbackReady = application => application.feedbackRequired === false
  || Boolean(application.feedback)
  || Boolean(application.feedbackSubmissions?.length);

const accountName = user => user?.accountType === 'ORGANISATION'
  ? user.organizationName
  : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

export default function ManageCertificates({ initialTrainingId = null, trainingContext = null, embedded = false, programmeWorkspace = false }) {
  const [loadError, setLoadError] = useState('');
  const [certificates, setCertificates] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTrainingId, setSelectedTrainingId] = useState(null);
  const [activeSection, setActiveSection] = useState('remaining');
  const [selectedIds, setSelectedIds] = useState([]);
  const [withholdTarget, setWithholdTarget] = useState(null);
  const [reissueTarget, setReissueTarget] = useState(null);
  const [attendanceTarget, setAttendanceTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [actioning, setActioning] = useState(false);
  const [materialFiles, setMaterialFiles] = useState([]);
  const [materialActioning, setMaterialActioning] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [sort, setSort] = useState('DATE_DESC');
  const toast = useToast();

  const certificatesByApplication = useMemo(() => {
    const map = new Map();
    certificates.forEach(certificate => {
      const applicationId = certificate.application?.id;
      if (!map.has(applicationId)) map.set(applicationId, []);
      map.get(applicationId).push(certificate);
    });
    return map;
  }, [certificates]);

  const trainingGroups = useMemo(() => {
    const groups = new Map();
    const query = deferredSearch.trim().toLowerCase();
    applications
      .filter(isEligible)
      .filter(application => !query || [
        application.applicationNumber,
        application.training?.title,
        application.user?.firstName,
        application.user?.lastName,
        application.user?.organizationName,
        application.user?.email,
        ...(certificatesByApplication.get(application.id) || []).map(certificate => certificate.certificateNumber),
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .forEach(application => {
      const training = application.training;
      if (!training) return;
      if (!groups.has(training.id)) {
        groups.set(training.id, { training, applications: [], remaining: [], withheld: [], issued: [] });
      }
      const group = groups.get(training.id);
      const applicationCertificates = certificatesByApplication.get(application.id) || application.certificates || [];
      const row = { ...application, certificates: applicationCertificates, certificate: applicationCertificates[0] || null };
      group.applications.push(row);
      applicationCertificates.forEach(certificate => group.issued.push({ ...row, certificate }));
      if (application.certificateWithheld) group.withheld.push(row);
      else if (applicationCertificates.length < (application.attendees?.length || 1)) group.remaining.push(row);
    });
    return [...groups.values()].sort((first, second) => {
      if (sort === 'DATE_ASC') {
        return new Date(first.training.trainingDate) - new Date(second.training.trainingDate);
      }
      if (sort === 'TITLE') return first.training.title.localeCompare(second.training.title);
      return new Date(second.training.trainingDate) - new Date(first.training.trainingDate);
    });
  }, [applications, certificatesByApplication, deferredSearch, sort]);

  const selectedGroup = trainingGroups.find(group => group.training.id === selectedTrainingId)
    || (initialTrainingId && trainingContext ? { training: trainingContext, applications: [], remaining: [], withheld: [], issued: [] } : null);
  const selectedRemainingIds = selectedGroup?.remaining
    .filter(application => !requiresAttendanceConfirmation(application) && feedbackReady(application))
    .map(application => application.id) || [];
  const allRemainingSelected = selectedRemainingIds.length > 0
    && selectedRemainingIds.every(id => selectedIds.includes(id));

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [certificateResponse, applicationResponse] = await Promise.all([
        api.get('/certificates', { params: { trainingId: initialTrainingId || undefined } }),
        api.get('/v1/applications', { params: { trainingId: initialTrainingId || undefined } }),
      ]);
      setCertificates(certificateResponse.data.data);
      setApplications(applicationResponse.data.data);
      setSelectedIds([]);
    } catch (error) {
      setLoadError(error.response?.data?.message || 'Unable to load certificates.');
    } finally {
      setLoading(false);
    }
  }, [initialTrainingId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (initialTrainingId) setSelectedTrainingId(Number(initialTrainingId));
  }, [initialTrainingId]);

  const runAction = async (request, successMessage) => {
    setActioning(true);
    try {
      await request();
      toast.success(successMessage);
      setWithholdTarget(null);
      setReissueTarget(null);
      setAttendanceTarget(null);
      setReason('');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'The certificate action failed.');
    } finally {
      setActioning(false);
    }
  };

  const certificateBatch = useCertificateBatch('GENERAL_ISSUE', load);
  const issueSelected = () => certificateBatch.start(selectedIds);

  const toggleAll = () => {
    setSelectedIds(allRemainingSelected ? [] : selectedRemainingIds);
  };

  const toggleOne = (id) => {
    setSelectedIds(current => current.includes(id)
      ? current.filter(selectedId => selectedId !== id)
      : [...current, id]);
  };

  const closeReasonModal = () => {
    if (actioning) return;
    setWithholdTarget(null);
    setReissueTarget(null);
    setAttendanceTarget(null);
    setReason('');
  };

  const uploadMaterial = async () => {
    if (!materialFiles.length || !selectedGroup) return;
    setMaterialActioning(true);
    try {
      const body = new FormData();
      materialFiles.forEach(file => body.append('materials', file));
      await api.put(`/v1/trainings/${selectedGroup.training.id}/material`, body);
      toast.success('Training material uploaded.');
      setMaterialFiles([]);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to upload training material.');
    } finally {
      setMaterialActioning(false);
    }
  };

  const removeMaterial = async material => {
    if (!selectedGroup || !material) return;
    setMaterialActioning(true);
    try {
      await api.delete(`/v1/trainings/${selectedGroup.training.id}/materials/${material.id}`);
      toast.success('Training material removed.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to remove training material.');
    } finally {
      setMaterialActioning(false);
    }
  };

  const Person = ({ application }) => (
    <>
      <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>
        {accountName(application.user)}
      </div>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{application.user?.email}</div>
    </>
  );

  const CertificatePreviews = ({ application }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {(application.attendees || []).map(attendee => {
        const path = `/api/certificates/applications/${application.id}/attendees/${attendee.id}/preview`;
        return <span key={attendee.id} style={{ display: 'inline-flex', gap: 4 }}>
          <a className="btn btn-secondary btn-sm" href={path} target="_blank" rel="noreferrer" title={`Preview for ${attendee.fullName}`}><Eye size={13} /> Preview {attendee.fullName}</a>
          <a className="btn btn-secondary btn-sm" href={`${path}?download=1`} title={`Download preview for ${attendee.fullName}`}><Download size={13} /></a>
        </span>;
      })}
    </div>
  );

  if (loading) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={load}/>;

  return (
    <div>
      {certificateBatch.panel}
      {!embedded && !programmeWorkspace && <div className="page-header">
        <h1 className="page-title">{selectedGroup ? selectedGroup.training.title : 'Certificates by Training'}</h1>
        <p className="page-subtitle">
          {selectedGroup
            ? `${selectedGroup.applications.length} eligible participant${selectedGroup.applications.length === 1 ? '' : 's'}`
            : `${trainingGroups.length} completed training${trainingGroups.length === 1 ? '' : 's'} · ${certificates.length} certificates issued`}
        </p>
      </div>}
      {programmeWorkspace && <div className="workspace-inline-actions"><div><strong>Certificates and materials</strong><span>Generate, preview, issue, reissue, and manage records across all general trainings.</span></div></div>}

      {embedded && <div className="workspace-inline-actions"><div><strong>Certificates and materials</strong><span>Preview, issue, reissue, and manage participant material for this training.</span></div></div>}

      {!embedded && <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search participant, email, application, certificate, or training"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'DATE_DESC', label: 'Training date: latest' },
          { value: 'DATE_ASC', label: 'Training date: earliest' },
          { value: 'TITLE', label: 'Training title: A–Z' },
        ]}
        onClear={() => { setSearch(''); setSort('DATE_DESC'); }}
        resultCount={trainingGroups.reduce((total, group) => total + group.applications.length, 0)}
        totalCount={applications.filter(isEligible).length}
      />}

      {selectedGroup ? (
        <>
          {!embedded && <button className="btn btn-secondary btn-sm" style={{ marginBottom: 18 }}
            onClick={() => { setSelectedTrainingId(null); setSelectedIds([]); }}>
            <ArrowLeft size={14} /> All Trainings
          </button>}
          <div className="card" style={{ marginBottom: 18, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            {formatDate(selectedGroup.training.trainingDate, selectedGroup.training.timezone)}
            {selectedGroup.training.timezone ? ` · ${selectedGroup.training.timezone}` : ''}
            {' · '}<Badge value={selectedGroup.training.mode} type="mode" />
          </div>
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="section-header" style={{ marginBottom: 12 }}>
              <span className="section-title"><FileText size={16} /> Participant Training Material</span>
              {selectedGroup.issued.some(item => item.certificate.status === 'VALID') && (
                <a className="btn btn-primary btn-sm"
                  href={`/api/certificates/trainings/${selectedGroup.training.id}/download-zip`}>
                  <Archive size={14} /> Download All Certificates (ZIP)
                </a>
              )}
            </div>
            {selectedGroup.training.materials?.length ? (
              <div style={{ display: 'grid', gap: 8 }}>
                {selectedGroup.training.materials.map(material => <div key={material.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>{material.originalName}</strong>
                  <a className="btn btn-secondary btn-sm" href={`/api/v1/trainings/${selectedGroup.training.id}/materials/${material.id}`}>
                    <Eye size={13} /> Download
                  </a>
                  <button className="btn btn-danger btn-sm" disabled={materialActioning} onClick={() => removeMaterial(material)}>
                    <Trash2 size={13} /> Remove
                  </button>
                </div>)}
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                No participant material uploaded. Users will not see a material button.
              </p>
            )}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
              <input type="file" multiple accept=".ppt,.pptx,.pdf,.zip"
                onChange={event => setMaterialFiles(Array.from(event.target.files || []))} />
              <button className="btn btn-secondary btn-sm" disabled={!materialFiles.length || materialActioning}
                onClick={uploadMaterial}>
                {materialActioning ? <InlineLoader /> : <><Upload size={13} /> Upload {materialFiles.length || ''} Material{materialFiles.length === 1 ? '' : 's'}</>}
              </button>
            </div>
          </div>
          <div className="application-status-grid">
            {[
              ['remaining', 'Remaining', selectedGroup.remaining.length, 'var(--amber)'],
              ['withheld', 'Withheld', selectedGroup.withheld.length, 'var(--rose)'],
              ['issued', 'Issued', selectedGroup.issued.length, 'var(--emerald)'],
            ].map(([key, label, count, color]) => (
              <button key={key} className="card" aria-pressed={activeSection === key}
                onClick={() => { setActiveSection(key); setSelectedIds([]); }}
                style={{ cursor: 'pointer', textAlign: 'left', borderColor: activeSection === key ? color : 'var(--border)', boxShadow: activeSection === key ? `0 0 0 1px ${color}` : 'none' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ color, fontWeight: 800, fontSize: '1.6rem', marginTop: 4 }}>{count}</div>
              </button>
            ))}
          </div>

          <div className="section-header">
            <span className="section-title" style={{ textTransform: 'capitalize' }}>{activeSection} Certificates</span>
            {activeSection === 'remaining' && selectedGroup.remaining.length > 0 && (
              <button className="btn btn-success btn-sm" disabled={selectedIds.length === 0 || actioning || certificateBatch.busy} onClick={issueSelected}>
                {actioning ? <InlineLoader /> : <><Award size={14} /> Issue Selected ({selectedIds.length})</>}
              </button>
            )}
          </div>

          {selectedGroup[activeSection].length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Award size={30} /></div>
              <div className="empty-title">No {activeSection} certificates</div>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  {activeSection === 'remaining' && (
                    <tr>
                      <th>
                        <input type="checkbox" checked={allRemainingSelected} onChange={toggleAll}
                          disabled={selectedRemainingIds.length === 0}
                          aria-label="Select all remaining participants" />
                      </th>
                      <th>Participant</th><th>Application</th><th>Payment</th><th>Feedback</th><th>Actions</th>
                    </tr>
                  )}
                  {activeSection === 'withheld' && (
                    <tr><th>Participant</th><th>Application</th><th>Reason</th><th>Withheld At</th><th>Actions</th></tr>
                  )}
                  {activeSection === 'issued' && (
                    <tr><th>Certificate</th><th>Participant</th><th>Issued At</th><th>Feedback</th><th>Issued By</th><th>Actions</th></tr>
                  )}
                </thead>
                <tbody>
                  {activeSection === 'remaining' && selectedGroup.remaining.map(application => (
                    <tr key={application.id}>
                      <td>
                        <input type="checkbox" checked={selectedIds.includes(application.id)}
                          onChange={() => toggleOne(application.id)}
                          disabled={requiresAttendanceConfirmation(application) || !feedbackReady(application)}
                          aria-label={`Select ${accountName(application.user)}`} />
                      </td>
                      <td><Person application={application} /></td>
                      <td><code style={{ color: 'var(--indigo-light)', fontSize: '0.8rem' }}>{application.applicationNumber}</code></td>
                      <td>
                        <Badge value={application.paymentSummary?.state || (application.paymentWaived ? 'WAIVED' : 'PAID')} />
                        {requiresAttendanceConfirmation(application) && <div style={{ marginTop: 6 }}><span className="badge badge-pending">Attendance confirmation required</span></div>}
                      </td>
                      <td><Badge value={application.feedbackRequired === false ? 'NOT_REQUIRED' : feedbackReady(application) ? 'COMPLETED' : 'PENDING'} /></td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          <CertificatePreviews application={application} />
                          {requiresAttendanceConfirmation(application) && (
                            <button className="btn btn-primary btn-sm" onClick={() => { setAttendanceTarget(application); setReason(''); }}>
                              <Check size={13} /> Confirm Attendance
                            </button>
                          )}
                          <button className="btn btn-danger btn-sm" onClick={() => { setWithholdTarget(application); setReason(''); }}>
                            <LockKeyhole size={13} /> Withhold
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {activeSection === 'withheld' && selectedGroup.withheld.map(application => (
                    <tr key={application.id}>
                      <td><Person application={application} /></td>
                      <td><code style={{ color: 'var(--indigo-light)', fontSize: '0.8rem' }}>{application.applicationNumber}</code></td>
                      <td style={{ maxWidth: 300, whiteSpace: 'normal' }}>{application.certificateWithheldReason || '—'}</td>
                      <td>{formatDateTime(application.certificateWithheldAt, application.training?.timezone)}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          <CertificatePreviews application={application} />
                          <button className="btn btn-secondary btn-sm" disabled={actioning}
                            onClick={() => runAction(
                              () => api.patch(`/certificates/applications/${application.id}/release`, {}),
                              'Certificate released to the remaining list.'
                            )}>
                            <UnlockKeyhole size={13} /> Release
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {activeSection === 'issued' && selectedGroup.issued.map(application => (
                    <tr key={application.certificate.id}>
                      <td><code style={{ color: 'var(--indigo-light)', fontSize: '0.8rem' }}>{application.certificate?.certificateNumber}</code></td>
                      <td><strong>{application.certificate.recipientName}</strong><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{accountName(application.user)}</div></td>
                      <td>{formatDateTime(application.certificate?.issuedAt, application.training?.timezone)}</td>
                      <td style={{ maxWidth: 260, whiteSpace: 'normal' }}>
                        {application.feedbackRequired === false
                          ? <span className="badge badge-approved">Not required</span>
                          : application.feedback
                            ? <><strong>{'★'.repeat(application.feedback.rating)}{'☆'.repeat(5 - application.feedback.rating)}</strong><div style={{ color: 'var(--text-muted)', marginTop: 4 }}>{application.feedback.writtenFeedback}</div></>
                            : application.feedbackSubmissions?.length
                              ? <span className="badge badge-approved">Submitted</span>
                              : <span className="badge badge-pending">Awaiting feedback</span>}
                      </td>
                      <td>{application.certificate?.issuedBy ? `${application.certificate.issuedBy.firstName} ${application.certificate.issuedBy.lastName}` : '—'}</td>
                      <td>
                        {application.certificate.status === 'VALID' ? (
                          <a className="btn btn-primary btn-sm" href={`/api/certificates/${application.certificate.id}/file`}
                            target="_blank" rel="noreferrer" style={{ marginRight: 6 }}>
                            <Eye size={13} /> View
                          </a>
                        ) : <span className="badge badge-pending" style={{ marginRight: 6 }}>Legacy — reissue required</span>}
                        <button className="btn btn-secondary btn-sm" onClick={() => { setReissueTarget(application.certificate); setReason(''); }}>
                          <RefreshCw size={13} /> Reissue
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : trainingGroups.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Award size={32} /></div>
          <div className="empty-title">No completed trainings with eligible participants</div>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Training</th><th>Date</th><th>Eligible</th><th>Remaining</th><th>Withheld</th><th>Issued</th><th>Open</th></tr></thead>
            <tbody>
              {trainingGroups.map(group => (
                <tr key={group.training.id}>
                  <td><div style={{ fontWeight: 700 }}>{group.training.title}</div><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{group.training.timezone}</div></td>
                  <td>{formatDate(group.training.trainingDate, group.training.timezone)}</td>
                  <td style={{ fontWeight: 800 }}>{group.applications.length}</td>
                  <td><span className="badge badge-pending">{group.remaining.length}</span></td>
                  <td><span className="badge badge-rejected">{group.withheld.length}</span></td>
                  <td><span className="badge badge-approved">{group.issued.length}</span></td>
                  <td>
                    <button className="btn btn-secondary btn-sm"
                      onClick={() => { setSelectedTrainingId(group.training.id); setActiveSection('remaining'); setSelectedIds([]); }}>
                      Manage Certificates <ChevronRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!withholdTarget} onClose={closeReasonModal} title="Withhold Certificate">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Explain why the certificate for {accountName(withholdTarget?.user)} is being withheld.
        </p>
        <label className="form-label" htmlFor="withhold-reason">Reason</label>
        <textarea id="withhold-reason" className="form-control" rows="4" maxLength="1000"
          value={reason} onChange={event => setReason(event.target.value)} />
        <div className="modal-footer">
          <button className="btn btn-secondary" disabled={actioning} onClick={closeReasonModal}>Cancel</button>
          <button className="btn btn-danger" disabled={actioning || !reason.trim()}
            onClick={() => runAction(
              () => api.patch(`/certificates/applications/${withholdTarget.id}/withhold`, { reason }),
              'Certificate withheld.'
            )}>
            {actioning ? <InlineLoader /> : <><LockKeyhole size={14} /> Withhold</>}
          </button>
        </div>
      </Modal>

      <Modal open={!!reissueTarget} onClose={closeReasonModal} title="Reissue Certificate">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Reissuing invalidates certificate number <strong>{reissueTarget?.certificateNumber}</strong> and creates a new number.
        </p>
        <label className="form-label" htmlFor="reissue-reason">Reason</label>
        <textarea id="reissue-reason" className="form-control" rows="4" maxLength="1000"
          value={reason} onChange={event => setReason(event.target.value)} />
        <div className="modal-footer">
          <button className="btn btn-secondary" disabled={actioning} onClick={closeReasonModal}>Cancel</button>
          <button className="btn btn-primary" disabled={actioning || !reason.trim()}
            onClick={() => runAction(
              () => api.patch(`/certificates/${reissueTarget.id}/reissue`, { reason }),
              'Certificate reissued with a new number.'
            )}>
            {actioning ? <InlineLoader /> : <><RefreshCw size={14} /> Reissue</>}
          </button>
        </div>
      </Modal>

      <Modal open={!!attendanceTarget} onClose={closeReasonModal} title="Confirm Attendance">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Confirm that {accountName(attendanceTarget?.user)} attended {attendanceTarget?.training?.title}. The certificate will still require a separate admin issuance action.
        </p>
        <label className="form-label" htmlFor="certificate-attendance-reason">Confirmation Reason</label>
        <textarea id="certificate-attendance-reason" className="form-control" rows="4" maxLength="1000"
          value={reason} onChange={event => setReason(event.target.value)} />
        <div className="modal-footer">
          <button className="btn btn-secondary" disabled={actioning} onClick={closeReasonModal}>Cancel</button>
          <button className="btn btn-primary" disabled={actioning || !reason.trim()}
            onClick={() => runAction(
              () => api.patch(`/v1/applications/${attendanceTarget.id}/attendance`, { reason: reason.trim() }),
              'Attendance confirmed. The certificate is ready for manual issuance.'
            )}>
            {actioning ? <InlineLoader /> : <><Check size={14} /> Confirm Attendance</>}
          </button>
        </div>
      </Modal>
    </div>
  );
}
