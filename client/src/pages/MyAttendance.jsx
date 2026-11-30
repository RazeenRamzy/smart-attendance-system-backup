import useFetch from '../utils/useFetch';
import { Loader, ErrorBox, PageHead } from '../components/ui';
import { StudentDetail } from './Reports';

export default function MyAttendance() {
  const { data, loading, error } = useFetch('/reports/me');
  if (loading) return <Loader />;
  if (error) return <ErrorBox message={error} />;

  return (
    <>
      <PageHead title="My Attendance" sub={`Minimum ${data.limit}% is needed in each module to sit for assessments.`} />
      <section className="card"><StudentDetail data={data} /></section>
    </>
  );
}
