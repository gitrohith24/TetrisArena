import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { PlayPage } from './pages/PlayPage';
import { VersusPage } from './pages/VersusPage';
import { Navbar } from './components/Navbar';
import { SettingsModal } from './components/SettingsModal';

function ComingNext({ title, milestone }: { title: string; milestone: string }) {
  return (
    <div className="arena-grid-bg flex min-h-screen flex-col">
      <Navbar />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="font-display text-xs tracking-[0.25em] text-[#00F0FF] uppercase">
          Building in {milestone}
        </span>
        <h1 className="font-display text-3xl font-bold text-white">{title}</h1>
        <Link
          to="/"
          className="font-mono-tech mt-2 rounded border border-white/20 px-5 py-2 text-xs text-slate-300 hover:border-[#00F0FF] hover:text-[#00F0FF]"
        >
          ← Back to Home
        </Link>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SettingsModal />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/versus" element={<VersusPage />} />
        <Route
          path="/profile"
          element={<ComingNext title="Player Profile & XP" milestone="Phase 3" />}
        />
        <Route
          path="/leaderboards"
          element={<ComingNext title="Global Leaderboards" milestone="Phase 4" />}
        />
      </Routes>
    </BrowserRouter>
  );
}