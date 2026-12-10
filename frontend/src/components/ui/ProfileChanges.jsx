const display = (value) =>
  Array.isArray(value)
    ? value.join(", ")
    : value == null || value === ""
      ? "—"
      : String(value);
const normalized = (key, value) =>
  key === "dateOfBirth" ? String(value || "").slice(0, 10) : display(value);
export default function ProfileChanges({
  current,
  proposed,
  human = (value) => value.replace(/([A-Z])/g, " $1"),
}) {
  const changes = Object.entries(proposed || {}).filter(
    ([key, value]) =>
      normalized(key, value) !== normalized(key, current?.[key]),
  );
  return changes.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Verified information</th>
            <th>Proposed change</th>
          </tr>
        </thead>
        <tbody>
          {changes.map(([key, value]) => (
            <tr key={key}>
              <th>{human(key)}</th>
              <td>{normalized(key, current?.[key])}</td>
              <td className="profile-proposed">{normalized(key, value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>No information has changed.</p>
  );
}
