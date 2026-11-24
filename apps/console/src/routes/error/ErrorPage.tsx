import { Link } from '@tanstack/react-router';

// Stub: console-auth lane adds the error id and "Export diagnostics". Never a stack trace.
export function ErrorPage() {
  return (
    <main>
      <h1>Something went wrong</h1>
      <p>The node couldn’t finish this request. No data was changed.</p>
      <Link to="/overview">Back to Overview</Link>
    </main>
  );
}
