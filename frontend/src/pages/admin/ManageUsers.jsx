import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Award, Clock3, GraduationCap, Power, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import LoadError from '../../components/ui/LoadError';
import { formatDateTime } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';
import DataToolbar from '../../components/ui/DataToolbar';
import useQueryState from '../../hooks/useQueryState';
import ParticipantSupport from '../../components/auth/ParticipantSupport';
import { Link } from 'react-router-dom';

const ROLES = ['USER', 'TRAINER', 'ADMIN', 'SUPER_ADMIN'];
const SECTION_KEYS = ['general', 'trainers', 'assessors', 'assessor-accounts', 'induction-accounts', 'admins', 'recent'];
const normalizeSection = value => value === 'users' ? 'general' : value;

export default function ManageUsers({ embedded = false }) {
  const [loadError, setLoadError] = useState('');
  const queryState = useQueryState();
  const [directory, setDirectory] = useState(null);
  const requestVersion = useRef(0);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleModal, setRoleModal] = useState(null);
  const [activationModal, setActivationModal] = useState(null);
  const [activationReason, setActivationReason] = useState('');
  const [activationError, setActivationError] = useState('');
  const [activationSaving, setActivationSaving] = useState(false);
  const [newRoles, setNewRoles] = useState([]);
  const [roleReason, setRoleReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [profileModal, setProfileModal] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [certificateName, setCertificateName] = useState('');
  const [certificateReason, setCertificateReason] = useState('');
  const [certificateSaving, setCertificateSaving] = useState(false);
  const [memberCertificateEdit, setMemberCertificateEdit] = useState(null);
  const [memberCertificateName, setMemberCertificateName] = useState('');
  const [memberCertificateReason, setMemberCertificateReason] = useState('');
  const [memberCertificateSaving, setMemberCertificateSaving] = useState(false);
  const [totpResetUser, setTotpResetUser] = useState(null);
  const [totpResetCode, setTotpResetCode] = useState('');
  const [totpResetSaving, setTotpResetSaving] = useState(false);
  const [page, setPage] = queryState('page', '1');
  const filter = (key, fallback) => {
    const [value, setValue] = queryState(key, fallback);
    return [value, next => { setValue(next); setPage('1'); }];
  };
  const [requestedSection, setActiveSection] = filter('section', 'general');
  const activeSection = SECTION_KEYS.includes(normalizeSection(requestedSection)) ? normalizeSection(requestedSection) : 'general';
  const [recentWindow, setRecentWindow] = filter('recentDays', '7');
  const [search, setSearch] = filter('search', '');
  const [accountTypeFilter, setAccountTypeFilter] = filter('accountType', 'ALL');
  const [activityFilter, setActivityFilter] = filter('activity', 'ALL');
  const [sort, setSort] = filter('sort', 'JOINED_DESC');
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  const load = useCallback(() => {
    const version = ++requestVersion.current;
    setLoading(true);
    setLoadError('');
    return api.get('/v1/users/directory', { params: { section: activeSection, page, recentDays: recentWindow, search, accountType: accountTypeFilter, activity: activityFilter, sort } })
      .then(res => { if (version === requestVersion.current) { setUsers(res.data.data.users); setDirectory(res.data.data); } })
      .catch(() => { if (version === requestVersion.current) setLoadError('Unable to load accounts.'); })
      .finally(() => { if (version === requestVersion.current) setLoading(false); });
  }, [activeSection, page, recentWindow, search, accountTypeFilter, activityFilter, sort]);
  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => { clearTimeout(timer); requestVersion.current += 1; };
  }, [load]);

  const openRoleModal = (u) => {
    setRoleModal(u);
    setNewRoles(u.roles?.length ? u.roles : [u.role]);
    setRoleReason('');
  };

  const toggleRole = role => {
    setNewRoles(current => {
      if (['ADMIN', 'SUPER_ADMIN'].includes(role)) {
        return current.length === 1 && current[0] === role ? [] : [role];
      }
      const nonPrivileged = current.filter(item => !['ADMIN', 'SUPER_ADMIN'].includes(item));
      return nonPrivileged.includes(role)
        ? nonPrivileged.filter(item => item !== role)
        : [...nonPrivileged, role];
    });
  };

  const handleRoleUpdate = async () => {
    setSaving(true);
    try {
      await api.put(`/v1/users/${roleModal.id}/roles`, { roles: newRoles, reason: roleReason.trim() });
      toast.success('Account access updated. Existing sessions were signed out.');
      setRoleModal(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update role.');
    } finally { setSaving(false); }
  };

  const openActivationModal = (user) => {
    setActivationModal(user);
    setActivationReason('');
    setActivationError('');
  };

  const closeActivationModal = () => {
    if (activationSaving) return;
    setActivationModal(null);
    setActivationReason('');
    setActivationError('');
  };

  const handleTrainerActivation = async () => {
    const isDeactivation = activationModal.isActive;
    const action = isDeactivation ? 'deactivate' : 'reactivate';
    setActivationSaving(true);
    setActivationError('');
    try {
      await api.patch(`/v1/users/${activationModal.id}/activation`, {
        isActive: !activationModal.isActive,
        reason: activationReason.trim() || undefined,
      });
      toast.success(`Trainer ${isDeactivation ? 'deactivated' : 'reactivated'} successfully.`);
      setActivationModal(null);
      setActivationReason('');
      setActivationError('');
      load();
    } catch (err) {
      setActivationError(err.response?.data?.message || `Failed to ${action} trainer.`);
    } finally {
      setActivationSaving(false);
    }
  };

  const openProfileModal = async (user) => {
    setProfileModal(user);
    setCertificateName(user.certificateDisplayName || '');
    setCertificateReason('');
    setMemberCertificateEdit(null);
    setProfileLoading(true);
    try {
      const response = await api.get(`/v1/users/${user.id}`);
      const profile = response.data.data;
      setProfileModal(profile);
      setCertificateName(profile.certificateDisplayName || '');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load the account profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const updateCertificateName = async () => {
    setCertificateSaving(true);
    try {
      await api.patch(`/v1/users/${profileModal.id}/certificate-display-name`, {
        certificateDisplayName: certificateName.trim(),
        reason: certificateReason.trim(),
      });
      toast.success('Certificate display name corrected.');
      setProfileModal(null);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update certificate display name.');
    } finally {
      setCertificateSaving(false);
    }
  };

  const openMemberCertificateEdit = (member) => {
    setMemberCertificateEdit(member);
    setMemberCertificateName(member.certificateDisplayName);
    setMemberCertificateReason('');
  };

  const updateMemberCertificateName = async () => {
    setMemberCertificateSaving(true);
    try {
      const response = await api.patch(
        `/v1/users/${profileModal.id}/organization-members/${memberCertificateEdit.id}/certificate-display-name`,
        {
          certificateDisplayName: memberCertificateName.trim(),
          reason: memberCertificateReason.trim(),
        }
      );
      setProfileModal(previous => ({
        ...previous,
        organizationMembers: previous.organizationMembers.map(member => (
          member.id === response.data.data.id ? response.data.data : member
        )),
      }));
      setMemberCertificateEdit(null);
      toast.success('Member certificate display name corrected.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to correct member certificate name.');
    } finally {
      setMemberCertificateSaving(false);
    }
  };

  const resetAdministratorTotp = async () => {
    setTotpResetSaving(true);
    try {
      await api.post(`/v1/users/${totpResetUser.id}/totp/reset`, { totpCode: totpResetCode });
      toast.success('Authenticator reset. Existing sessions were revoked and new enrollment is required.');
      setTotpResetUser(null);
      setTotpResetCode('');
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to reset two-step verification.');
    } finally { setTotpResetSaving(false); }
  };

  if (loading && !directory) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={load}/>;

  const sections = [
    {
      key: 'general',
      label: 'General Training Accounts',
      description: 'Accounts using general training',
      color: 'var(--emerald)',
      icon: <UserRound size={20} />,
    },
    {
      key: 'assessors',
      label: 'Assessors',
      description: 'Approved IQAS assessors',
      color: 'var(--cyan)',
      icon: <Award size={20} />,
    },
    {
      key: 'assessor-accounts',
      label: 'Assessor Training Accounts',
      description: 'Active assessor training pathways',
      color: 'var(--amber)',
      icon: <GraduationCap size={20} />,
    },
    {
      key: 'induction-accounts',
      label: 'Induction Accounts',
      description: 'Active induction pathways',
      color: 'var(--violet)',
      icon: <GraduationCap size={20} />,
    },
    {
      key: 'trainers',
      label: 'Trainers',
      description: 'Active and inactive trainers',
      color: 'var(--violet)',
      icon: <UsersRound size={20} />,
    },
    {
      key: 'admins',
      label: 'Admins',
      description: 'Admins and Super Admins',
      color: 'var(--indigo-light)',
      icon: <ShieldCheck size={20} />,
    },
    {
      key: 'recent',
      label: 'Recently Added',
      description: `Joined in the last ${recentWindow === '1' ? '24 hours' : recentWindow === '7' ? '7 days' : '30 days'}`,
      color: 'var(--indigo-light)',
      icon: <Clock3 size={20} />,
    },
  ];
  const selectedSection = sections.find(section => section.key === activeSection) || sections[0];
  const programmeSummary = member => {
    if (member.assessorAccount?.isAssessor) return 'Approved Assessor';
    const applications = member.assessorAccount?.applications || [];
    if (!applications.length) return (member.roles || [member.role]).includes('USER') ? 'General Training Account' : 'No programme activity';
    return applications.map(application => `${application.pathway === 'INDUCTION' ? 'Induction' : 'Assessor Training'} · ${application.status.replaceAll('_', ' ').toLowerCase()}`).join('; ');
  };
  const visibleMembers = users;

  return (
    <div>
      {!embedded && <div className="page-header">
        <h1 className="page-title">Manage Users</h1>
        <p className="page-subtitle">{directory?.totalAccounts || 0} accounts organized by role</p>
        <Link className="btn btn-primary" to="/dashboard/admin/managed-accounts/new">Create managed account</Link>
      </div>}

      <div className="people-account-tabs" role="tablist" aria-label="Account directory sections">
        {sections.map(section => (
          <button
            key={section.key}
            type="button"
            role="tab"
            aria-selected={activeSection === section.key}
            className={activeSection === section.key ? 'active' : ''}
            onClick={() => {
              setActiveSection(section.key);
            }}
            style={{ '--account-tab-tone': section.color }}
          >
            <span className="people-account-tab-icon">{section.icon}</span>
            <span className="people-account-tab-copy"><strong>{section.label}</strong><small>{section.description}</small></span>
            <span className="people-account-tab-count">{directory?.counts?.[section.key] || 0}</span>
          </button>
        ))}
      </div>

      {activeSection === 'recent' && <div className="people-recent-filter" aria-label="Recently added period">
        {[['1','Last 24 hours'],['7','Last 7 days'],['30','Last 30 days']].map(([value,label])=><button type="button" key={value} className={recentWindow===value?'active':''} onClick={()=>setRecentWindow(value)}>{label}</button>)}
      </div>}

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search name, email, phone, or organisation"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'JOINED_DESC', label: 'Recently joined' },
          { value: 'JOINED_ASC', label: 'Oldest joined' },
          { value: 'NAME', label: 'Name: A–Z' },
        ]}
        onClear={() => {
          setSearch(''); setAccountTypeFilter('ALL'); setActivityFilter('ALL'); setSort('JOINED_DESC');
        }}
        resultCount={visibleMembers.length}
        totalCount={directory?.total || 0}
      >
        <select className="form-input data-toolbar-select" value={accountTypeFilter} onChange={event => setAccountTypeFilter(event.target.value)} aria-label="Filter account type">
          <option value="ALL">All account types</option>
          <option value="INDIVIDUAL">Individual</option>
          <option value="ORGANISATION">Organisation</option>
        </select>
        <select className="form-input data-toolbar-select" value={activityFilter} onChange={event => setActivityFilter(event.target.value)} aria-label="Filter account activity">
          <option value="ALL">Active and inactive</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </DataToolbar>

      <nav aria-label="Account pages" style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '1rem 0' }}>
        <button className="btn btn-secondary btn-sm" disabled={loading || (directory?.page || 1) <= 1} onClick={() => setPage(String(directory.page - 1))}>Previous</button>
        <span role="status">{loading ? 'Updating accounts…' : `Page ${directory?.page || 1} of ${directory?.pageCount || 1}`}</span>
        <button className="btn btn-secondary btn-sm" disabled={loading || (directory?.page || 1) >= (directory?.pageCount || 1)} onClick={() => setPage(String(directory.page + 1))}>Next</button>
      </nav>

      <div className="section-header">
        <span className="section-title">{selectedSection.label}</span>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
          {visibleMembers.length} account{visibleMembers.length === 1 ? '' : 's'}
        </span>
      </div>

      {visibleMembers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">{selectedSection.icon}</div>
          <div className="empty-title">No {selectedSection.label.toLowerCase()} found</div>
        </div>
      ) : (
        <div className="table-wrap" role="tabpanel">
          <table>
            <thead>
              <tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Access</th><th>Programme</th><th>Account</th><th>Joined</th><th>Action</th></tr>
            </thead>
            <tbody>
              {visibleMembers.map((u, idx) => (
                <tr key={u.id}>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{((directory?.page || 1) - 1) * 25 + idx + 1}</td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{u.firstName} {u.lastName}</div>
                    {u.managementMode === 'ADMIN_MANAGED' && <Link to={`/dashboard/admin/managed-accounts/${u.id}`} style={{ fontSize: '0.8125rem' }}>Admin-managed · Open workspace</Link>}
                  </td>
                  <td style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>{u.email}</td>
                  <td style={{ fontSize: '0.8125rem' }}>{u.phone || '—'}</td>
                  <td><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{(u.roles || [u.role]).map(role => <Badge key={role} value={role} type="role" />)}</div></td>
                  <td style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{programmeSummary(u)}</td>
                  <td>
                    <span className={`badge ${u.isActive ? 'badge-approved' : 'badge-rejected'}`}>
                      {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(u.createdAt)}</td>
                  <td>
                    {isSuperAdmin ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => openProfileModal(u)}>View Profile</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => openRoleModal(u)}>Manage Access</button>
                        {(u.roles || [u.role]).some(role => ['ADMIN', 'SUPER_ADMIN'].includes(role)) && u.id !== currentUser?.id && (
                          <button className="btn btn-danger btn-sm" onClick={() => { setTotpResetUser(u); setTotpResetCode(''); }}>
                            Reset Authenticator
                          </button>
                        )}
                        {(u.roles || [u.role]).includes('TRAINER') && (
                          <button
                            className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-success'}`}
                            onClick={() => openActivationModal(u)}
                          >
                            {u.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <button className="btn btn-secondary btn-sm" onClick={() => openProfileModal(u)}>View Profile</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Change Role Modal */}
      <Modal open={!!profileModal} onClose={() => !certificateSaving && setProfileModal(null)} title="Account Profile" size="lg">
        {profileModal && (
          <div>
            {profileLoading && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 18 }}>
                <InlineLoader />
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                ['Full Name', `${profileModal.firstName} ${profileModal.lastName}`],
                ['Email', profileModal.email],
                ['Phone', profileModal.phone],
                ['Account Type', profileModal.accountType],
                ['Organisation', profileModal.organizationName],
                ['Designation', profileModal.designation],
                ['Address', profileModal.addressLine],
                ['City', profileModal.city],
                ['State', profileModal.state],
                ['Country', profileModal.addressCountry],
                ['Postal Code', profileModal.postalCode],
                ['GST Number', profileModal.gstNumber],
                ['Programme', programmeSummary(profileModal)],
                ['Assessor Certificate Name', profileModal.assessorAccount?.certificateName],
                ['Assessor Application Types', profileModal.assessorAccount?.applicationTypes?.map(value => value.replaceAll('_', ' ').toLowerCase()).join(', ')],
              ].map(([label, value]) => (
                <div key={label} style={{ padding: 10, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{label}</div>
                  <div style={{ fontWeight: 600, marginTop: 3, overflowWrap: 'anywhere' }}>{value || '—'}</div>
                </div>
              ))}
            </div>
            {!profileLoading && ![profileModal.role, ...(profileModal.roles || [])].some(role => ['ADMIN', 'SUPER_ADMIN', 'TRAINER'].includes(role)) && <><Link className="btn btn-secondary" to={`/dashboard/admin/managed-accounts/${profileModal.id}`}>{profileModal.managementMode === 'ADMIN_MANAGED' ? 'Manage this account' : 'Set up admin management'}</Link>{profileModal.managementMode !== 'ADMIN_MANAGED' && <ParticipantSupport key={profileModal.id} user={profileModal} />}</>}
            {profileModal.accountType === 'ORGANISATION' && !profileLoading && (
              <section style={{ marginTop: 22 }}>
                <div className="section-header">
                  <span className="section-title">Organisation Members</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                    {profileModal.organizationMembers?.length || 0} member{profileModal.organizationMembers?.length === 1 ? '' : 's'}
                  </span>
                </div>
                {!profileModal.organizationMembers?.length ? (
                  <div className="empty-state" style={{ padding: 24 }}>
                    <div className="empty-icon"><UsersRound size={22} /></div>
                    <div className="empty-title">No organisation members added</div>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Member Name</th>
                          <th>Email</th>
                          <th>Certificate Display Name</th>
                          <th>Added</th>
                          {isSuperAdmin && <th>Action</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {profileModal.organizationMembers.map((member, index) => (
                          <tr key={member.id}>
                            <td style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{index + 1}</td>
                            <td style={{ fontWeight: 600 }}>{member.fullName}</td>
                            <td>{member.email || '—'}</td>
                            <td>{member.certificateDisplayName}</td>
                            <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(member.createdAt)}</td>
                            {isSuperAdmin && (
                              <td>
                                <button
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openMemberCertificateEdit(member)}
                                >
                                  Correct Name
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {isSuperAdmin && memberCertificateEdit && (
                  <div style={{ marginTop: 16, padding: 16, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                    <div style={{ fontWeight: 700, marginBottom: 12 }}>
                      Correct certificate name for {memberCertificateEdit.fullName}
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="member-certificate-correction">
                        Certificate Display Name
                      </label>
                      <input
                        id="member-certificate-correction"
                        className="form-input"
                        maxLength={120}
                        value={memberCertificateName}
                        onChange={event => setMemberCertificateName(event.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ marginTop: 12 }}>
                      <label className="form-label" htmlFor="member-certificate-reason">Correction Reason</label>
                      <textarea
                        id="member-certificate-reason"
                        className="form-input"
                        maxLength={1000}
                        value={memberCertificateReason}
                        onChange={event => setMemberCertificateReason(event.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
                      <button className="btn btn-secondary" onClick={() => setMemberCertificateEdit(null)}>
                        Cancel
                      </button>
                      <button
                        className="btn btn-primary"
                        onClick={updateMemberCertificateName}
                        disabled={
                          memberCertificateSaving
                          || !memberCertificateName.trim()
                          || !memberCertificateReason.trim()
                          || memberCertificateName.trim() === memberCertificateEdit.certificateDisplayName
                        }
                      >
                        {memberCertificateSaving ? <InlineLoader /> : 'Save Correction'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
            {profileModal.role === 'USER' && profileModal.accountType === 'INDIVIDUAL' && (
              <>
                <div className="form-group" style={{ marginTop: 18 }}>
                  <label className="form-label" htmlFor="certificate-display-name">Certificate Display Name</label>
                  <input id="certificate-display-name" className="form-input" maxLength={120}
                    value={certificateName} disabled={!isSuperAdmin}
                    onChange={event => setCertificateName(event.target.value)} />
                </div>
                {isSuperAdmin && (
                  <>
                <div className="form-group" style={{ marginTop: 12 }}>
                  <label className="form-label" htmlFor="certificate-name-reason">Correction Reason</label>
                  <textarea id="certificate-name-reason" className="form-input" maxLength={1000}
                    value={certificateReason} onChange={event => setCertificateReason(event.target.value)}
                    placeholder="Explain why this locked certificate name is being changed." />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                  <button className="btn btn-primary" onClick={updateCertificateName}
                    disabled={certificateSaving || !certificateName.trim() || !certificateReason.trim() || certificateName.trim() === profileModal.certificateDisplayName}>
                    {certificateSaving ? <InlineLoader /> : 'Correct Certificate Name'}
                  </button>
                </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Change Role Modal */}
      <Modal open={!!roleModal} onClose={() => setRoleModal(null)} title="Manage Account Access">
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 16 }}>
          Participant, trainer, and assessor access can share one identity. Administration accounts must remain dedicated. Updating access signs out current sessions.
        </p>
        <div className="form-group" style={{ marginBottom: 20 }}>
          <label className="form-label">Workspaces for {roleModal?.firstName} {roleModal?.lastName}</label>
          <div className="role-choice-grid">{ROLES.map(role => <label key={role} className="choice-row">
            <input type="checkbox" checked={newRoles.includes(role)} onChange={() => toggleRole(role)} />
            <span><strong>{role.replace('_', ' ')}</strong><small>{role === 'TRAINER' ? 'Can be combined with participant and assessor access; verification is still required.' : ['ADMIN', 'SUPER_ADMIN'].includes(role) ? 'Dedicated access that cannot be combined with another identity.' : 'Can be combined with trainer and assessor access.'}</small></span>
          </label>)}</div>
        </div>
        <div className="form-group" style={{ marginBottom: 20 }}>
          <label className="form-label">Reason for access change</label>
          <textarea className="form-input" rows="3" maxLength="1000" value={roleReason} onChange={event => setRoleReason(event.target.value)} placeholder="Recorded in the audit log" />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={() => setRoleModal(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={handleRoleUpdate} disabled={saving || !newRoles.length || !roleReason.trim()}>
            {saving ? <InlineLoader /> : 'Save Access'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!activationModal}
        onClose={closeActivationModal}
        title={activationModal?.isActive ? 'Deactivate Trainer' : 'Reactivate Trainer'}
      >
        {activationModal && (
          <div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 16 }}>
              You are about to {activationModal.isActive ? 'deactivate' : 'reactivate'}{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {activationModal.firstName} {activationModal.lastName}
              </strong>.
            </p>

            {activationModal.isActive ? (
              <div style={{ padding: 14, border: '1px solid rgba(245,158,11,0.35)', borderRadius: 'var(--radius-md)', background: 'rgba(245,158,11,0.08)', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--amber)', fontWeight: 700, marginBottom: 8 }}>
                  <AlertTriangle size={17} /> Before deactivating
                </div>
                <ul style={{ margin: 0, paddingLeft: 20, color: 'var(--text-secondary)', fontSize: '0.8125rem', lineHeight: 1.65 }}>
                  <li>The trainer will no longer be able to sign in.</li>
                  <li>Existing training and audit records will be preserved.</li>
                  <li>Deactivation will be blocked if the trainer is assigned to an upcoming or ongoing training. Reassign or cancel that training first.</li>
                </ul>
              </div>
            ) : (
              <div style={{ padding: 14, border: '1px solid rgba(16,185,129,0.3)', borderRadius: 'var(--radius-md)', background: 'rgba(16,185,129,0.06)', color: 'var(--text-secondary)', fontSize: '0.8125rem', lineHeight: 1.6, marginBottom: 16 }}>
                Reactivation restores the trainer’s ability to sign in. It does not automatically assign them to any training.
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="activation-reason">
                Reason {activationModal.isActive ? '' : '(optional)'}
              </label>
              <textarea
                id="activation-reason"
                className="form-input"
                maxLength="1000"
                value={activationReason}
                onChange={event => {
                  setActivationReason(event.target.value);
                  setActivationError('');
                }}
                placeholder={activationModal.isActive
                  ? 'Explain why this trainer is being deactivated…'
                  : 'Add a note explaining the reactivation…'}
              />
              {activationModal.isActive && (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
                  This reason will be recorded in the Super Admin audit log.
                </div>
              )}
            </div>

            {activationError && (
              <div role="alert" style={{ color: 'var(--rose)', background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.3)', borderRadius: 'var(--radius-md)', padding: 12, fontSize: '0.8125rem', marginTop: 14 }}>
                <strong>Unable to {activationModal.isActive ? 'deactivate' : 'reactivate'} trainer:</strong>{' '}
                {activationError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button className="btn btn-secondary" disabled={activationSaving} onClick={closeActivationModal}>Cancel</button>
              <button
                className={`btn ${activationModal.isActive ? 'btn-danger' : 'btn-success'}`}
                disabled={activationSaving || (activationModal.isActive && !activationReason.trim())}
                onClick={handleTrainerActivation}
              >
                {activationSaving
                  ? <InlineLoader />
                  : <><Power size={14} /> {activationModal.isActive ? 'Deactivate Trainer' : 'Reactivate Trainer'}</>}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!totpResetUser} onClose={() => !totpResetSaving && setTotpResetUser(null)} title="Reset Administrator Authenticator">
        {totpResetUser && <>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            This will invalidate {totpResetUser.firstName} {totpResetUser.lastName}’s authenticator, recovery codes, and all active sessions. They must privately enroll a new authenticator at next login.
          </p>
          <div className="form-group">
            <label className="form-label">Your Super Admin authenticator code *</label>
            <input className="form-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totpResetCode} onChange={event => setTotpResetCode(event.target.value.replace(/\D/g, ''))} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button className="btn btn-secondary" disabled={totpResetSaving} onClick={() => setTotpResetUser(null)}>Cancel</button>
            <button className="btn btn-danger" disabled={totpResetSaving || totpResetCode.length !== 6} onClick={resetAdministratorTotp}>
              {totpResetSaving ? <InlineLoader /> : 'Reset & Revoke Sessions'}
            </button>
          </div>
        </>}
      </Modal>
    </div>
  );
}
