import { useState } from 'react';
import useFetch from '../utils/useFetch';
import { Loader, ErrorBox, PageHead } from '../components/ui';

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const { data, loading, error } = useFetch(`/audit-logs?page=${page}`);

  return (
    <>
      <PageHead title="Audit Log" sub="Every login, change and attendance edit is recorded here." />
      <ErrorBox message={error} />
      {loading && !data ? <Loader /> : (
        <section className="card table-card">
          <table className="table compact">
            <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Record</th><th className="hide-sm">Details</th></tr></thead>
            <tbody>
              {data.data.map((l) => (
                <tr key={l.id} className={l.action === 'EDIT_AFTER_CLOSE' ? 'warn-row' : ''}>
                  <td className="nowrap small">{l.created_at}</td>
                  <td>{l.user_name || '-'} <span className="muted small">{l.role}</span></td>
                  <td><span className="mono small">{l.action}</span></td>
                  <td className="small">{l.entity} #{l.entity_id}</td>
                  <td className="hide-sm small muted ellipsis">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            <button className="btn btn-sm btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
            <span className="small">Page {page}</span>
            <button className="btn btn-sm btn-ghost" disabled={data.data.length < 50} onClick={() => setPage(page + 1)}>Older</button>
          </div>
        </section>
      )}
    </>
  );
}
