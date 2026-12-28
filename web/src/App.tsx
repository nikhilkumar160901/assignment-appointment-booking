import { Link, NavLink, Route, Routes } from 'react-router';
import { BookPage } from './pages/BookPage';
import { ConfirmationPage } from './pages/ConfirmationPage';
import { MentorSchedulePage } from './pages/MentorSchedulePage';

export function App() {
  return (
    <>
      <header className="site-header">
        <div className="container site-header__inner">
          <Link to="/" className="brand">
            <span aria-hidden="true">🎓</span> Codeyoung <span className="brand__sub">Trial classes</span>
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Book a trial
            </NavLink>
            <NavLink to="/mentors">Mentor schedule</NavLink>
          </nav>
        </div>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<BookPage />} />
          <Route path="/bookings/:id" element={<ConfirmationPage />} />
          <Route path="/mentors" element={<MentorSchedulePage />} />
          <Route
            path="*"
            element={
              <div className="card center">
                <h1>Page not found</h1>
                <Link to="/" className="btn btn--primary">
                  Book a trial class
                </Link>
              </div>
            }
          />
        </Routes>
      </main>
      <footer className="site-footer container">Demo app · class links are placeholders</footer>
    </>
  );
}
