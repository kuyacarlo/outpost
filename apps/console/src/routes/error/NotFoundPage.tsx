import { Link } from '@tanstack/react-router';

// Console 404 for unknown paths and missing records.
export function NotFoundPage() {
  return (
    <main>
      <h1>Page not found</h1>
      <Link to="/overview">Back to Overview</Link>
    </main>
  );
}
