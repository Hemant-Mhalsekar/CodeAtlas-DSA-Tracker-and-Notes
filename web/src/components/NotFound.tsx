import { Link } from "react-router";

/** The app's 404 view. */
export function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <p className="font-display text-5xl font-bold text-brand-soft">404</p>
        <p className="mt-2 text-ink-2">This page doesn't exist.</p>
        <Link to="/dashboard" className="btn-primary mt-5">Back to dashboard</Link>
      </div>
    </div>
  );
}
