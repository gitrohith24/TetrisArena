import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { PlayPage } from './pages/PlayPage';
import { VersusPage } from './pages/VersusPage';
import { ProfilePage } from './pages/ProfilePage';
import { LeaderboardsPage } from './pages/LeaderboardsPage';
import { ReplayViewerPage } from './pages/ReplayViewerPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { useProfileStore } from './stores/profileStore';

export default function App() {
  const initSession = useProfileStore((s) => s.initSession);

  useEffect(() => {
    void initSession();
  }, [initSession]);

  return (
    <BrowserRouter>
      <SettingsModal />
      <AuthModal />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/versus" element={<VersusPage />} />
        <Route path="/tournaments" element={<TournamentsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/leaderboards" element={<LeaderboardsPage />} />
        <Route path="/replays/:runId" element={<ReplayViewerPage />} />
      </Routes>
    </BrowserRouter>
  );
}