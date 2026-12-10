import { Download, Smartphone } from "lucide-react";
import { Link } from "react-router";
import { Logo } from "../components/ui";
import { APK_URL } from "../components/PhoneAppSettings";

/**
 * /app used to be an installable web app. It's been replaced by the Android app, so anyone who
 * still has the old one on their home screen lands here.
 */
export function GetTheAppPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-5 py-10">
      <main className="w-full max-w-[420px] text-center animate-rise">
        <div className="flex justify-center"><Logo /></div>
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-2xl bg-primary-container text-primary"><Smartphone className="size-7" /></span>
        <h1 className="mt-5 text-[26px] font-semibold tracking-tight text-ink">CodeAtlas is now an Android app</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          This web version has been retired. The app has everything it had, plus quizzes, reminders, a home-screen widget and voice notes.
        </p>
        <a href={APK_URL} className="btn-primary mt-7 w-full justify-center"><Download className="size-4" /> Download the Android app</a>
        <ol className="mt-6 space-y-2 text-left text-[14px] text-ink-2">
          <li>1. Open the download and tap <b>Install</b> (allow installs from your browser if asked).</li>
          <li>2. Sign in with your email, or with a code from <b>Settings → Phone app</b> on the website.</li>
          <li>3. If you added the old web app to your home screen, long-press its icon and remove it.</li>
        </ol>
        <Link to="/dashboard" className="mt-8 inline-block text-[14px] font-semibold text-primary hover:underline">Continue to the website</Link>
      </main>
    </div>
  );
}
