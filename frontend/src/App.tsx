import { lazy } from 'react'
import { BrowserRouter, Outlet, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { RequireSignedOut, RequireSignIn } from './auth/routes'
import { AppLayout } from './components/AppLayout'
import { ChatPage } from './pages/ChatPage'
import { HomePage } from './pages/HomePage'
import { LandingPage } from './pages/LandingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProfilePage } from './pages/ProfilePage'
import { ProfileProvider } from './profile/ProfileProvider'
import { RequireCompletedProfile } from './profile/RequireCompletedProfile'

// Loaded on demand: a reference for developers, not part of the product bundle.
const DesignSystemPage = lazy(
  () => import('./pages/design-system/DesignSystemPage'),
)

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<RequireSignedOut />}>
            <Route index element={<LandingPage />} />
          </Route>
          <Route element={<RequireSignIn />}>
            <Route
              element={
                <ProfileProvider>
                  <Outlet />
                </ProfileProvider>
              }
            >
              <Route element={<RequireCompletedProfile />}>
                <Route path="home" element={<HomePage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
              <Route path="chat" element={<ChatPage />} />
            </Route>
          </Route>
          <Route element={<AppLayout />}>
            <Route path="design-system" element={<DesignSystemPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
