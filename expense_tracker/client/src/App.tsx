import { useState, useEffect } from 'react';
import { User } from './types';
import { errorMessage, fetchConfig, fetchSession, login, setUnauthorizedHandler } from './api';
import UserSelector from './components/UserSelector';
import Dashboard from './components/Dashboard';

export default function App() {
  // null while checking for an existing session
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [error, setError] = useState('');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [user1Name, setUser1Name] = useState('User 1');
  const [user2Name, setUser2Name] = useState('User 2');

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthenticated(false));
    fetchSession()
      .then((session) => setAuthenticated(session.authenticated))
      .catch((err) => {
        setAuthenticated(false);
        setError(errorMessage(err));
      });
  }, []);

  useEffect(() => {
    if (authenticated) {
      fetchConfig()
        .then((config) => {
          setUser1Name(config.user1Name);
          setUser2Name(config.user2Name);
        })
        // The default names still work, and the dashboard reports connection problems
        .catch(() => {});
    }
  }, [authenticated]);

  async function handlePassphraseSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await login(passphrase);
      setPassphrase('');
      setAuthenticated(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (authenticated === null) return null;

  if (!authenticated) {
    return (
      <div className="passphrase-screen">
        <h1 className="app-title">Better Have My Money</h1>
        <form onSubmit={handlePassphraseSubmit}>
          <div className="passphrase-input-wrapper">
            <input
              type={showPassphrase ? 'text' : 'password'}
              placeholder="Enter passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
            />
            <button
              type="button"
              className="toggle-visibility-btn"
              onClick={() => setShowPassphrase(!showPassphrase)}
              tabIndex={-1}
            >
              {showPassphrase ? 'Hide' : 'Show'}
            </button>
          </div>
          <button type="submit">Enter</button>
        </form>
        {error && <p className="passphrase-error" role="alert">{error}</p>}
      </div>
    );
  }

  if (!currentUser) {
    return <UserSelector onSelect={setCurrentUser} user1Name={user1Name} user2Name={user2Name} />;
  }

  return (
    <Dashboard
      currentUser={currentUser}
      onSwitchUser={() => setCurrentUser(currentUser === 'user1' ? 'user2' : 'user1')}
      user1Name={user1Name}
      user2Name={user2Name}
    />
  );
}
